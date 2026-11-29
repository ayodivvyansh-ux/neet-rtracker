CREATE OR REPLACE FUNCTION public.complete_my_backlog_baseline(p_test_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := private.require_permanent_student();
  v_test public.neet_tests%ROWTYPE;
  v_result public.neet_test_results%ROWTYPE;
  v_total_questions integer;
  v_subject_count integer;
  v_scores jsonb;
  v_insert public.student_backlog_baseline_assessments%ROWTYPE;
  v_estimated_score integer;
BEGIN
  SELECT * INTO v_test FROM public.neet_tests
  WHERE id=p_test_id AND user_id=v_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Diagnostic test not found for your account'; END IF;
  IF v_test.test_purpose<>'backlog_diagnostic' THEN RAISE EXCEPTION 'This test is not your Backlog Buster diagnostic'; END IF;
  IF NOT v_test.is_submitted THEN RAISE EXCEPTION 'Finish and submit the diagnostic before generating your baseline'; END IF;

  SELECT * INTO v_result FROM public.neet_test_results WHERE test_id=p_test_id AND user_id=v_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'The diagnostic score has not been saved yet'; END IF;

  SELECT count(*),count(DISTINCT q.subject)
  INTO v_total_questions,v_subject_count
  FROM public.neet_question_attempts a
  JOIN public.question_bank q ON q.id::text=a.question_id
  WHERE a.test_id=p_test_id AND a.user_id=v_user_id;

  IF v_total_questions<>60 OR v_subject_count<>4 THEN
    RAISE EXCEPTION 'The baseline must contain 60 scored questions across all four NEET subjects';
  END IF;

  SELECT jsonb_object_agg(subject,stats)
  INTO v_scores
  FROM (
    SELECT q.subject,
      jsonb_build_object(
        'score',sum(CASE WHEN a.status='correct' THEN 4 WHEN a.status='incorrect' THEN -1 ELSE 0 END),
        'maxScore',count(*)*4,
        'accuracy',CASE WHEN count(*) FILTER (WHERE a.status IN ('correct','incorrect'))=0 THEN 0
          ELSE round(100.0*count(*) FILTER (WHERE a.status='correct')/count(*) FILTER (WHERE a.status IN ('correct','incorrect')),1) END,
        'correct',count(*) FILTER (WHERE a.status='correct'),
        'incorrect',count(*) FILTER (WHERE a.status='incorrect'),
        'unattempted',count(*) FILTER (WHERE a.status='unattempted')
      ) AS stats
    FROM public.neet_question_attempts a
    JOIN public.question_bank q ON q.id::text=a.question_id
    WHERE a.test_id=p_test_id AND a.user_id=v_user_id
    GROUP BY q.subject
  ) subject_data;

  v_estimated_score := greatest(0,least(720,round(v_result.total_score*3)::integer));

  INSERT INTO public.student_backlog_baseline_assessments(
    user_id,test_id,question_count,raw_score,max_raw_score,estimated_score_720,
    subject_scores,correct_count,incorrect_count,unattempted_count,confidence
  ) VALUES (
    v_user_id,p_test_id,60,round(v_result.total_score)::integer,240,
    v_estimated_score,v_scores,
    v_result.correct_count,v_result.incorrect_count,v_result.unattempted_count,
    'low_balanced_60_question_diagnostic'
  )
  ON CONFLICT(test_id) DO UPDATE SET
    raw_score=EXCLUDED.raw_score,estimated_score_720=EXCLUDED.estimated_score_720,
    subject_scores=EXCLUDED.subject_scores,correct_count=EXCLUDED.correct_count,
    incorrect_count=EXCLUDED.incorrect_count,unattempted_count=EXCLUDED.unattempted_count
  RETURNING * INTO v_insert;

  RETURN jsonb_build_object(
    'id',v_insert.id,'testId',v_insert.test_id,'rawScore',v_insert.raw_score,
    'maxRawScore',v_insert.max_raw_score,'estimatedScore720',v_insert.estimated_score_720,
    'subjectScores',v_insert.subject_scores,'correct',v_insert.correct_count,
    'incorrect',v_insert.incorrect_count,'unattempted',v_insert.unattempted_count,
    'confidence',v_insert.confidence,'completedAt',v_insert.completed_at
  );
END;
$function$;

UPDATE public.student_backlog_baseline_assessments
SET estimated_score_720 = greatest(0,least(720,estimated_score_720))
WHERE estimated_score_720 < 0 OR estimated_score_720 > 720;

UPDATE public.student_backlog_profiles p
SET baseline_score = b.estimated_score_720,
    baseline_max_score = 720,
    updated_at = now()
FROM public.student_backlog_baseline_assessments b
WHERE p.user_id = b.user_id
  AND p.baseline_test_id = b.test_id
  AND (p.baseline_score < 0 OR p.baseline_score > 720);

NOTIFY pgrst, 'reload schema';
