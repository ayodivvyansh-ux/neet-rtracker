-- Restore CBT generation/scoring on the canonical question bank.
-- Student roles receive sanitized question payloads only; answer keys remain server-side.

ALTER TABLE public.neet_test_answers
  DROP CONSTRAINT IF EXISTS neet_test_answers_user_answer_check;
ALTER TABLE public.neet_test_answers
  ADD CONSTRAINT neet_test_answers_user_answer_check
  CHECK (
    user_answer IS NULL
    OR user_answer ~ '^[A-D]$'
    OR user_answer ~ '^-?[0-9]+(\.[0-9]+)?$'
  );

ALTER TABLE public.neet_question_attempts
  DROP CONSTRAINT IF EXISTS neet_question_attempts_user_answer_check;
ALTER TABLE public.neet_question_attempts
  ADD CONSTRAINT neet_question_attempts_user_answer_check
  CHECK (
    user_answer IS NULL
    OR user_answer ~ '^[A-D]$'
    OR user_answer ~ '^-?[0-9]+(\.[0-9]+)?$'
  );

CREATE OR REPLACE FUNCTION public.create_cbt_test_session(
  p_title text,
  p_exam_source text,
  p_subject text,
  p_difficulty text,
  p_chapter_slugs text[],
  p_question_count integer,
  p_duration_minutes integer,
  p_mode text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_test_id uuid := gen_random_uuid();
  v_exam_source text;
  v_subject text;
  v_difficulty text := lower(coalesce(p_difficulty, 'medium'));
  v_question_ids text[] := ARRAY[]::text[];
  v_questions jsonb := '[]'::jsonb;
  v_test_mode text;
  v_test_subject text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_question_count IS NULL OR p_question_count < 1 OR p_question_count > 200 THEN
    RAISE EXCEPTION 'Question count must be between 1 and 200';
  END IF;
  IF p_duration_minutes IS NULL OR p_duration_minutes < 1 OR p_duration_minutes > 720 THEN
    RAISE EXCEPTION 'Duration must be between 1 and 720 minutes';
  END IF;
  IF v_difficulty NOT IN ('easy', 'medium', 'hard') THEN
    RAISE EXCEPTION 'Invalid difficulty';
  END IF;

  v_exam_source := CASE
    WHEN upper(replace(coalesce(p_exam_source, ''), ' ', '_')) IN ('JEE_MAIN', 'JEE') THEN 'JEE_MAIN'
    ELSE 'NEET'
  END;

  v_subject := CASE
    WHEN lower(coalesce(p_subject, 'all')) IN ('all', '') THEN 'ALL'
    WHEN lower(p_subject) IN ('biology', 'bio') THEN 'BIOLOGY'
    WHEN lower(p_subject) = 'physics' THEN 'PHYSICS'
    WHEN lower(p_subject) = 'chemistry' THEN 'CHEMISTRY'
    WHEN lower(p_subject) = 'botany' THEN 'BOTANY'
    WHEN lower(p_subject) = 'zoology' THEN 'ZOOLOGY'
    ELSE upper(p_subject)
  END;

  IF v_subject NOT IN ('ALL', 'BIOLOGY', 'PHYSICS', 'CHEMISTRY', 'BOTANY', 'ZOOLOGY') THEN
    RAISE EXCEPTION 'Invalid subject';
  END IF;
  IF v_exam_source = 'JEE_MAIN' AND v_subject IN ('BOTANY', 'ZOOLOGY', 'BIOLOGY') THEN
    RAISE EXCEPTION 'JEE Main question bank contains Physics and Chemistry only';
  END IF;

  -- NEET Hard intentionally includes JEE Main Physics/Chemistry questions.
  -- Other NEET difficulty levels do not mix JEE questions into the pool.
  SELECT coalesce(array_agg(ranked.id::text ORDER BY ranked.pick_order), ARRAY[]::text[])
    INTO v_question_ids
  FROM (
    SELECT pool.id, row_number() OVER (ORDER BY random()) AS pick_order
    FROM (
      SELECT q.id
      FROM public.question_bank q
      WHERE q.is_active = true
        AND q.exam_source = v_exam_source
        AND lower(q.difficulty) = v_difficulty
        AND (
          v_subject = 'ALL'
          OR (v_subject = 'BIOLOGY' AND q.subject IN ('BOTANY', 'ZOOLOGY'))
          OR q.subject = v_subject
        )
        AND (
          coalesce(array_length(p_chapter_slugs, 1), 0) = 0
          OR q.chapter_slug = ANY(p_chapter_slugs)
        )
      UNION ALL
      SELECT q.id
      FROM public.question_bank q
      WHERE v_exam_source = 'NEET'
        AND v_difficulty = 'hard'
        AND q.is_active = true
        AND q.exam_source = 'JEE_MAIN'
        AND q.subject IN ('PHYSICS', 'CHEMISTRY')
        AND (v_subject IN ('ALL', 'PHYSICS', 'CHEMISTRY'))
        AND (v_subject = 'ALL' OR q.subject = v_subject)
        AND (
          coalesce(array_length(p_chapter_slugs, 1), 0) = 0
          OR q.chapter_slug = ANY(p_chapter_slugs)
        )
    ) pool
  ) ranked
  WHERE ranked.pick_order <= p_question_count;

  IF coalesce(array_length(v_question_ids, 1), 0) = 0 THEN
    RAISE EXCEPTION 'No active questions found for the selected exam, subject, difficulty and chapters';
  END IF;

  v_test_mode := CASE
    WHEN p_mode = 'full_syllabus' THEN 'fresh'
    ELSE 'custom'
  END;
  v_test_subject := CASE
    WHEN v_subject IN ('PHYSICS', 'CHEMISTRY', 'BOTANY', 'ZOOLOGY') THEN initcap(lower(v_subject))
    ELSE 'All'
  END;

  INSERT INTO public.neet_tests (
    id, user_id, title, mode, subject, selected_chapters,
    question_ids, duration_minutes, is_submitted, started_at
  ) VALUES (
    v_test_id,
    v_user_id,
    coalesce(nullif(p_title, ''), 'CBT Practice Test'),
    v_test_mode,
    v_test_subject,
    coalesce(p_chapter_slugs, ARRAY[]::text[]),
    v_question_ids,
    p_duration_minutes,
    false,
    now()
  );

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', q.id,
        'question_code', q.question_code,
        'exam_source', q.exam_source,
        'subject', q.subject,
        'chapter_name', q.chapter_name,
        'chapter_slug', q.chapter_slug,
        'year', q.year,
        'paper_slug', q.paper_slug,
        'difficulty', initcap(q.difficulty),
        'question_type', q.question_type,
        'question_text', q.question_text,
        'question_html', q.question_html,
        'images', q.images,
        'visual_assets', coalesce((
          SELECT jsonb_agg(
            jsonb_build_object(
              'id', qi.id,
              'storage_bucket', qi.storage_bucket,
              'storage_path', qi.storage_path,
              'mime_type', qi.mime_type,
              'width', qi.width,
              'height', qi.height,
              'is_available', qi.is_available
            ) ORDER BY qi.created_at
          )
          FROM public.question_images qi
          WHERE qi.question_id = q.id AND qi.is_available = true
        ), '[]'::jsonb),
        'options', coalesce((
          SELECT jsonb_object_agg(
            o.option_key,
            coalesce(nullif(o.option_html, ''), o.option_text)
            ORDER BY o.sort_order
          )
          FROM public.question_options o
          WHERE o.question_id = q.id
        ), '{}'::jsonb)
      ) ORDER BY array_position(v_question_ids, q.id::text)
    ),
    '[]'::jsonb
  ) INTO v_questions
  FROM public.question_bank q
  WHERE q.id::text = ANY(v_question_ids);

  RETURN jsonb_build_object(
    'testId', v_test_id,
    'questionCount', coalesce(array_length(v_question_ids, 1), 0),
    'durationMinutes', p_duration_minutes,
    'questions', v_questions
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.create_cbt_test_session(text, text, text, text, text[], integer, integer, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_cbt_test_session(text, text, text, text, text[], integer, integer, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.submit_and_score_exam(
  p_test_id uuid,
  p_user_responses jsonb,
  p_question_statuses jsonb,
  p_time_spent jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_test public.neet_tests%ROWTYPE;
  v_question_id text;
  v_question public.question_bank%ROWTYPE;
  v_user_answer text;
  v_input_status text;
  v_attempt_status text;
  v_correct_answer text;
  v_is_attempted boolean;
  v_is_correct boolean;
  v_marks numeric;
  v_total_score numeric := 0;
  v_correct_count integer := 0;
  v_incorrect_count integer := 0;
  v_unattempted_count integer := 0;
  v_unknown_key_count integer := 0;
  v_evaluation_status text := 'complete';
  v_evaluated_questions jsonb := '[]'::jsonb;
  v_subject_wise jsonb := '{}'::jsonb;
  v_chapter_wise jsonb := '{}'::jsonb;
  v_subject text;
  v_chapter text;
  v_time_spent integer;
  v_total_time integer := 0;
  v_max_score numeric;
  v_accuracy numeric;
  v_eval jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_test
  FROM public.neet_tests
  WHERE id = p_test_id
  FOR UPDATE;

  IF NOT FOUND OR v_test.user_id <> v_user_id THEN
    RAISE EXCEPTION 'Test not found';
  END IF;
  IF v_test.is_submitted THEN
    RAISE EXCEPTION 'Test already submitted';
  END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_object_keys(coalesce(p_user_responses, '{}'::jsonb)) AS k
    WHERE NOT (k = ANY(v_test.question_ids))
  ) OR EXISTS (
    SELECT 1 FROM jsonb_object_keys(coalesce(p_question_statuses, '{}'::jsonb)) AS k
    WHERE NOT (k = ANY(v_test.question_ids))
  ) OR EXISTS (
    SELECT 1 FROM jsonb_object_keys(coalesce(p_time_spent, '{}'::jsonb)) AS k
    WHERE NOT (k = ANY(v_test.question_ids))
  ) THEN
    RAISE EXCEPTION 'Submission contains question IDs not belonging to this test';
  END IF;

  FOREACH v_question_id IN ARRAY v_test.question_ids LOOP
    SELECT * INTO v_question
    FROM public.question_bank
    WHERE id::text = v_question_id AND is_active = true;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Question % is no longer available', v_question_id;
    END IF;

    v_subject := coalesce(v_question.subject, 'General');
    v_chapter := coalesce(v_question.chapter_name, v_question.chapter_slug, 'Unknown');
    v_user_answer := nullif(btrim(coalesce(p_user_responses ->> v_question_id, '')), '');
    v_input_status := coalesce(p_question_statuses ->> v_question_id, CASE WHEN v_user_answer IS NULL THEN 'NOT_ANSWERED' ELSE 'ANSWERED' END);
    v_time_spent := greatest(coalesce((p_time_spent ->> v_question_id)::integer, 0), 0);
    v_total_time := v_total_time + v_time_spent;

    IF v_input_status NOT IN ('NOT_VISITED', 'NOT_ANSWERED', 'ANSWERED', 'MARKED_FOR_REVIEW', 'ANSWERED_AND_MARKED_FOR_REVIEW') THEN
      RAISE EXCEPTION 'Invalid status for question %', v_question_id;
    END IF;

    IF coalesce(v_question.question_type, '') IN ('integer', 'numerical')
       OR coalesce(v_question.answer_format, '') IN ('INTEGER', 'NUMERICAL') THEN
      v_correct_answer := nullif(btrim(coalesce(v_question.correct_answer_value, v_question.correct_option, '')), '');
    ELSE
      v_correct_answer := nullif(upper(btrim(coalesce(v_question.correct_option, v_question.correct_answer_value, ''))), '');
    END IF;

    v_is_attempted := v_user_answer IS NOT NULL;
    v_is_correct := false;
    v_marks := 0;

    IF NOT v_is_attempted THEN
      v_unattempted_count := v_unattempted_count + 1;
      v_attempt_status := 'unattempted';
    ELSIF v_correct_answer IS NULL OR upper(v_correct_answer) = 'UNKNOWN' THEN
      v_unknown_key_count := v_unknown_key_count + 1;
      v_evaluation_status := 'HAS_UNKNOWN_KEYS';
      v_attempt_status := 'answer_key_unavailable';
    ELSE
      IF coalesce(v_question.question_type, '') IN ('integer', 'numerical')
         OR coalesce(v_question.answer_format, '') IN ('INTEGER', 'NUMERICAL') THEN
        BEGIN
          v_is_correct := abs(v_user_answer::numeric - v_correct_answer::numeric) < 0.001;
        EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN
          v_is_correct := false;
        END;
      ELSE
        v_is_correct := upper(v_user_answer) = upper(v_correct_answer);
      END IF;

      IF v_is_correct THEN
        v_marks := 4;
        v_correct_count := v_correct_count + 1;
        v_total_score := v_total_score + 4;
        v_attempt_status := 'correct';
      ELSE
        v_marks := -1;
        v_incorrect_count := v_incorrect_count + 1;
        v_total_score := v_total_score - 1;
        v_attempt_status := 'incorrect';
      END IF;
    END IF;

    v_eval := jsonb_build_object(
      'questionId', v_question_id,
      'questionCode', v_question.question_code,
      'subject', v_subject,
      'chapter', v_chapter,
      'questionType', v_question.question_type,
      'userAnswer', v_user_answer,
      'correctAnswer', CASE WHEN v_correct_answer = 'UNKNOWN' THEN null ELSE v_correct_answer END,
      'isCorrect', v_is_correct,
      'isAttempted', v_is_attempted,
      'status', v_attempt_status,
      'marksAwarded', v_marks,
      'solutionText', v_question.solution_text,
      'solutionHtml', v_question.solution_html,
      'timeSpentSeconds', v_time_spent
    );
    v_evaluated_questions := v_evaluated_questions || jsonb_build_array(v_eval);

    v_subject_wise := jsonb_set(
      v_subject_wise,
      ARRAY[v_subject],
      coalesce(v_subject_wise -> v_subject, '{}'::jsonb) || jsonb_build_object(
        'correct', coalesce((v_subject_wise -> v_subject ->> 'correct')::integer, 0) + CASE WHEN v_attempt_status = 'correct' THEN 1 ELSE 0 END,
        'incorrect', coalesce((v_subject_wise -> v_subject ->> 'incorrect')::integer, 0) + CASE WHEN v_attempt_status = 'incorrect' THEN 1 ELSE 0 END,
        'unattempted', coalesce((v_subject_wise -> v_subject ->> 'unattempted')::integer, 0) + CASE WHEN v_attempt_status = 'unattempted' THEN 1 ELSE 0 END,
        'score', coalesce((v_subject_wise -> v_subject ->> 'score')::numeric, 0) + v_marks,
        'maxScore', coalesce((v_subject_wise -> v_subject ->> 'maxScore')::numeric, 0) + 4
      ),
      true
    );

    v_chapter_wise := jsonb_set(
      v_chapter_wise,
      ARRAY[v_chapter],
      coalesce(v_chapter_wise -> v_chapter, '{}'::jsonb) || jsonb_build_object(
        'subject', v_subject,
        'correct', coalesce((v_chapter_wise -> v_chapter ->> 'correct')::integer, 0) + CASE WHEN v_attempt_status = 'correct' THEN 1 ELSE 0 END,
        'incorrect', coalesce((v_chapter_wise -> v_chapter ->> 'incorrect')::integer, 0) + CASE WHEN v_attempt_status = 'incorrect' THEN 1 ELSE 0 END,
        'unattempted', coalesce((v_chapter_wise -> v_chapter ->> 'unattempted')::integer, 0) + CASE WHEN v_attempt_status = 'unattempted' THEN 1 ELSE 0 END,
        'score', coalesce((v_chapter_wise -> v_chapter ->> 'score')::numeric, 0) + v_marks
      ),
      true
    );

    INSERT INTO public.neet_question_attempts (
      user_id, test_id, question_id, user_answer, status, time_spent_seconds
    ) VALUES (
      v_user_id, p_test_id, v_question_id, v_user_answer, v_attempt_status, v_time_spent
    );

    INSERT INTO public.neet_test_answers (
      test_id, question_id, user_id, user_answer, status, time_spent_seconds, answered_at
    ) VALUES (
      p_test_id, v_question_id, v_user_id, v_user_answer, v_input_status, v_time_spent,
      CASE WHEN v_user_answer IS NULL THEN null ELSE now() END
    )
    ON CONFLICT (test_id, question_id) DO UPDATE SET
      user_answer = EXCLUDED.user_answer,
      status = EXCLUDED.status,
      time_spent_seconds = EXCLUDED.time_spent_seconds,
      answered_at = EXCLUDED.answered_at;
  END LOOP;

  v_max_score := 4 * coalesce(array_length(v_test.question_ids, 1), 0);
  v_accuracy := CASE
    WHEN (v_correct_count + v_incorrect_count) = 0 THEN 0
    ELSE round((v_correct_count::numeric / (v_correct_count + v_incorrect_count)) * 100, 2)
  END;

  INSERT INTO public.neet_test_results (
    test_id, user_id, total_score, max_score, correct_count, incorrect_count,
    unattempted_count, unknown_key_count, accuracy, attempt_percentage,
    evaluation_status, subject_wise, chapter_wise
  ) VALUES (
    p_test_id, v_user_id, v_total_score, v_max_score, v_correct_count, v_incorrect_count,
    v_unattempted_count, v_unknown_key_count, v_accuracy,
    CASE WHEN v_max_score = 0 THEN 0 ELSE round(((v_correct_count + v_incorrect_count)::numeric / (v_max_score / 4)) * 100, 2) END,
    v_evaluation_status, v_subject_wise, v_chapter_wise
  )
  ON CONFLICT (test_id) DO UPDATE SET
    total_score = EXCLUDED.total_score,
    max_score = EXCLUDED.max_score,
    correct_count = EXCLUDED.correct_count,
    incorrect_count = EXCLUDED.incorrect_count,
    unattempted_count = EXCLUDED.unattempted_count,
    unknown_key_count = EXCLUDED.unknown_key_count,
    accuracy = EXCLUDED.accuracy,
    attempt_percentage = EXCLUDED.attempt_percentage,
    evaluation_status = EXCLUDED.evaluation_status,
    subject_wise = EXCLUDED.subject_wise,
    chapter_wise = EXCLUDED.chapter_wise;

  UPDATE public.neet_tests
  SET is_submitted = true, completed_at = now()
  WHERE id = p_test_id;

  RETURN jsonb_build_object(
    'testId', p_test_id,
    'totalScore', v_total_score,
    'maxScore', v_max_score,
    'correctCount', v_correct_count,
    'incorrectCount', v_incorrect_count,
    'unattemptedCount', v_unattempted_count,
    'unknownKeyCount', v_unknown_key_count,
    'accuracy', v_accuracy,
    'totalTimeSpentSeconds', v_total_time,
    'evaluationStatus', v_evaluation_status,
    'subjectWise', v_subject_wise,
    'chapterWise', v_chapter_wise,
    'evaluatedQuestions', v_evaluated_questions
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.submit_and_score_exam(uuid, jsonb, jsonb, jsonb)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_and_score_exam(uuid, jsonb, jsonb, jsonb)
  TO authenticated;

NOTIFY pgrst, 'reload schema';
