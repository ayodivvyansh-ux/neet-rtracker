-- Idempotent answer submission: a retried request returns the first answer,
-- even when it was the last question and the quiz is now marked completed.
CREATE OR REPLACE FUNCTION public.submit_chapter_practice_answer(
  p_session_id uuid,
  p_question_id uuid,
  p_answer text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_session public.practice_quiz_sessions%ROWTYPE;
  v_question public.question_bank%ROWTYPE;
  v_existing public.practice_quiz_attempts%ROWTYPE;
  v_answer text := btrim(coalesce(p_answer,''));
  v_correct_answer text;
  v_is_numeric boolean;
  v_is_correct boolean := false;
  v_status text;
  v_answered_count integer := 0;
  v_correct_count integer := 0;
  v_incorrect_count integer := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Sign-in session required. Refresh the page and try again.';
  END IF;

  SELECT * INTO v_session
  FROM public.practice_quiz_sessions
  WHERE id=p_session_id AND user_id=v_user_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Quiz session not found'; END IF;
  IF NOT (p_question_id = ANY(v_session.question_ids)) THEN
    RAISE EXCEPTION 'This question does not belong to the current quiz';
  END IF;

  SELECT * INTO v_question
  FROM public.question_bank
  WHERE id=p_question_id AND is_active=true;
  IF NOT FOUND THEN RAISE EXCEPTION 'Question is no longer available'; END IF;

  v_is_numeric := (
    v_question.question_type IN ('integer','numerical')
    OR v_question.answer_format IN ('INTEGER','NUMERICAL')
  );

  SELECT * INTO v_existing
  FROM public.practice_quiz_attempts
  WHERE session_id=p_session_id AND question_id=p_question_id;

  IF v_existing.id IS NOT NULL THEN
    v_answer := v_existing.submitted_answer;
    v_status := v_existing.status;
    v_is_correct := coalesce(v_existing.is_correct,false);
  ELSE
    IF v_session.status <> 'active' OR v_session.expires_at < now() THEN
      RAISE EXCEPTION 'This quiz session has expired or is already complete';
    END IF;
    IF v_answer = '' THEN RAISE EXCEPTION 'Select or enter an answer before submitting'; END IF;

    IF v_is_numeric THEN
      IF v_answer !~ '^-?[0-9]+(\.[0-9]+)?$' THEN
        RAISE EXCEPTION 'Enter a valid numerical answer';
      END IF;
      v_correct_answer := nullif(btrim(coalesce(v_question.correct_answer_value,v_question.correct_option,'')),'');
    ELSE
      v_answer := upper(v_answer);
      IF v_answer NOT IN ('A','B','C','D') THEN
        RAISE EXCEPTION 'Select one of the available options';
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM public.question_options o
        WHERE o.question_id=p_question_id AND upper(o.option_key)=v_answer
      ) THEN
        RAISE EXCEPTION 'That option is not available for this question';
      END IF;
      v_correct_answer := upper(nullif(btrim(coalesce(v_question.correct_option,v_question.correct_answer_value,'')) ,''));
    END IF;

    IF v_correct_answer IS NULL OR upper(v_correct_answer)='UNKNOWN' THEN
      v_status := 'answer_key_unavailable';
      v_is_correct := false;
    ELSIF v_is_numeric THEN
      BEGIN
        v_is_correct := abs(v_answer::numeric-v_correct_answer::numeric) < 0.001;
      EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN
        v_is_correct := false;
      END;
      v_status := CASE WHEN v_is_correct THEN 'correct' ELSE 'incorrect' END;
    ELSE
      v_is_correct := v_answer=v_correct_answer;
      v_status := CASE WHEN v_is_correct THEN 'correct' ELSE 'incorrect' END;
    END IF;

    INSERT INTO public.practice_quiz_attempts(
      session_id,user_id,question_id,submitted_answer,status,is_correct
    ) VALUES (
      p_session_id,v_user_id,p_question_id,v_answer,v_status,
      CASE WHEN v_status='answer_key_unavailable' THEN null ELSE v_is_correct END
    );

    UPDATE public.practice_quiz_sessions
    SET answered_count=answered_count+1,
        correct_count=correct_count+CASE WHEN v_status='correct' THEN 1 ELSE 0 END,
        incorrect_count=incorrect_count+CASE WHEN v_status='incorrect' THEN 1 ELSE 0 END,
        status=CASE WHEN answered_count+1 >= question_count THEN 'completed' ELSE 'active' END,
        completed_at=CASE WHEN answered_count+1 >= question_count THEN now() ELSE null END
    WHERE id=p_session_id;
  END IF;

  SELECT answered_count,correct_count,incorrect_count
  INTO v_answered_count,v_correct_count,v_incorrect_count
  FROM public.practice_quiz_sessions
  WHERE id=p_session_id;

  IF v_is_numeric THEN
    v_correct_answer := nullif(btrim(coalesce(v_question.correct_answer_value,v_question.correct_option,'')),'');
  ELSE
    v_correct_answer := upper(nullif(btrim(coalesce(v_question.correct_option,v_question.correct_answer_value,'')) ,''));
  END IF;

  RETURN jsonb_build_object(
    'questionId',p_question_id,
    'submittedAnswer',v_answer,
    'isCorrect',CASE WHEN v_status='answer_key_unavailable' THEN null ELSE v_is_correct END,
    'status',v_status,
    'correctAnswer',CASE WHEN v_status='answer_key_unavailable' THEN null ELSE v_correct_answer END,
    'solutionText',v_question.solution_text,
    'solutionHtml',v_question.solution_html,
    'answeredCount',v_answered_count,
    'correctCount',v_correct_count,
    'incorrectCount',v_incorrect_count,
    'questionCount',v_session.question_count,
    'isComplete',(v_answered_count >= v_session.question_count)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.submit_chapter_practice_answer(uuid,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_chapter_practice_answer(uuid,uuid,text) TO authenticated;
NOTIFY pgrst, 'reload schema';
