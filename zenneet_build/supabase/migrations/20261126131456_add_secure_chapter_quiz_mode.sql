-- Zenneet Quiz Mode: chapter-wise independent answers with immediate server feedback.
-- Students never receive answer keys in the quiz-start payload. The answer and
-- explanation are returned only after a user-owned question has been submitted.

CREATE TABLE IF NOT EXISTS public.practice_quiz_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  exam_source text NOT NULL CHECK (exam_source IN ('NEET','JEE_MAIN')),
  subject text NOT NULL CHECK (subject IN ('PHYSICS','CHEMISTRY','BOTANY','ZOOLOGY')),
  chapter_slug text NOT NULL,
  chapter_name text NOT NULL,
  difficulty text NOT NULL DEFAULT 'ALL' CHECK (difficulty IN ('ALL','EASY','MEDIUM','HARD')),
  question_ids uuid[] NOT NULL,
  question_count integer NOT NULL CHECK (question_count BETWEEN 1 AND 50),
  answered_count integer NOT NULL DEFAULT 0 CHECK (answered_count >= 0),
  correct_count integer NOT NULL DEFAULT 0 CHECK (correct_count >= 0),
  incorrect_count integer NOT NULL DEFAULT 0 CHECK (incorrect_count >= 0),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','expired')),
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '2 hours')
);

CREATE TABLE IF NOT EXISTS public.practice_quiz_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.practice_quiz_sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES public.question_bank(id) ON DELETE RESTRICT,
  submitted_answer text NOT NULL,
  status text NOT NULL CHECK (status IN ('correct','incorrect','answer_key_unavailable')),
  is_correct boolean,
  answered_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, question_id)
);

ALTER TABLE public.practice_quiz_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.practice_quiz_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.practice_quiz_sessions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.practice_quiz_attempts FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_chapter_practice_catalog(p_exam_source text, p_subject text)
RETURNS TABLE (
  chapter_slug text,
  chapter_name text,
  question_count bigint,
  mcq_count bigint,
  numerical_count bigint
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $function$
  SELECT
    q.chapter_slug,
    coalesce(max(q.chapter_name), q.chapter_slug) AS chapter_name,
    count(*)::bigint AS question_count,
    count(*) FILTER (
      WHERE coalesce(q.answer_format,'SINGLE_CHOICE') = 'SINGLE_CHOICE'
        AND q.question_type NOT IN ('integer','numerical')
    )::bigint AS mcq_count,
    count(*) FILTER (
      WHERE q.question_type IN ('integer','numerical')
         OR q.answer_format IN ('INTEGER','NUMERICAL')
    )::bigint AS numerical_count
  FROM public.question_bank q
  WHERE q.is_active = true
    AND q.exam_source = CASE
      WHEN upper(replace(coalesce(p_exam_source,''),' ','_')) IN ('JEE','JEE_MAIN') THEN 'JEE_MAIN'
      ELSE 'NEET'
    END
    AND q.subject = upper(coalesce(p_subject,''))
    AND q.chapter_slug IS NOT NULL
    AND (SELECT auth.uid()) IS NOT NULL
  GROUP BY q.chapter_slug
  ORDER BY coalesce(max(q.chapter_name), q.chapter_slug);
$function$;
REVOKE ALL ON FUNCTION public.get_chapter_practice_catalog(text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_chapter_practice_catalog(text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.create_chapter_practice_quiz(
  p_exam_source text,
  p_subject text,
  p_chapter_slug text,
  p_difficulty text DEFAULT 'ALL',
  p_question_count integer DEFAULT 10
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_exam_source text;
  v_subject text := upper(coalesce(p_subject,''));
  v_difficulty text := upper(coalesce(p_difficulty,'ALL'));
  v_chapter_name text;
  v_session_id uuid := gen_random_uuid();
  v_question_ids uuid[];
  v_questions jsonb := '[]'::jsonb;
  v_available bigint;
  v_count integer;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Sign-in session required. Refresh the page and try again.'; END IF;
  v_exam_source := CASE
    WHEN upper(replace(coalesce(p_exam_source,''),' ','_')) IN ('JEE','JEE_MAIN') THEN 'JEE_MAIN'
    ELSE 'NEET'
  END;
  IF v_subject NOT IN ('PHYSICS','CHEMISTRY','BOTANY','ZOOLOGY') THEN RAISE EXCEPTION 'Invalid subject selection'; END IF;
  IF v_exam_source = 'JEE_MAIN' AND v_subject NOT IN ('PHYSICS','CHEMISTRY') THEN RAISE EXCEPTION 'JEE Main practice is available for Physics and Chemistry'; END IF;
  IF p_chapter_slug IS NULL OR btrim(p_chapter_slug) = '' THEN RAISE EXCEPTION 'Select a chapter first'; END IF;
  IF v_difficulty NOT IN ('ALL','EASY','MEDIUM','HARD') THEN RAISE EXCEPTION 'Invalid difficulty selection'; END IF;
  IF p_question_count IS NULL OR p_question_count < 1 OR p_question_count > 50 THEN RAISE EXCEPTION 'Choose between 1 and 50 questions'; END IF;

  SELECT count(*), max(q.chapter_name) INTO v_available, v_chapter_name
  FROM public.question_bank q
  WHERE q.is_active = true AND q.exam_source = v_exam_source AND q.subject = v_subject
    AND q.chapter_slug = p_chapter_slug
    AND (v_difficulty = 'ALL' OR upper(q.difficulty) = v_difficulty)
    AND (q.question_type IN ('single','integer','numerical') OR q.answer_format IN ('SINGLE_CHOICE','INTEGER','NUMERICAL'));
  IF coalesce(v_available,0) = 0 THEN RAISE EXCEPTION 'No practice questions are currently available for this chapter and difficulty'; END IF;
  v_count := least(p_question_count, v_available::integer);

  SELECT array_agg(picked.id ORDER BY picked.random_order) INTO v_question_ids
  FROM (
    SELECT q.id, random() AS random_order
    FROM public.question_bank q
    WHERE q.is_active = true AND q.exam_source = v_exam_source AND q.subject = v_subject
      AND q.chapter_slug = p_chapter_slug
      AND (v_difficulty = 'ALL' OR upper(q.difficulty) = v_difficulty)
      AND (q.question_type IN ('single','integer','numerical') OR q.answer_format IN ('SINGLE_CHOICE','INTEGER','NUMERICAL'))
    ORDER BY random() LIMIT v_count
  ) picked;
  IF coalesce(array_length(v_question_ids,1),0) = 0 THEN RAISE EXCEPTION 'No questions could be selected for this quiz'; END IF;

  DELETE FROM public.practice_quiz_sessions WHERE user_id = v_user_id AND status = 'active' AND expires_at < now();
  INSERT INTO public.practice_quiz_sessions (
    id,user_id,exam_source,subject,chapter_slug,chapter_name,difficulty,question_ids,question_count
  ) VALUES (
    v_session_id,v_user_id,v_exam_source,v_subject,p_chapter_slug,coalesce(v_chapter_name,p_chapter_slug),
    v_difficulty,v_question_ids,array_length(v_question_ids,1)
  );

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id',q.id,'question_code',q.question_code,'exam_source',q.exam_source,'subject',q.subject,
    'chapter_slug',q.chapter_slug,'chapter_name',q.chapter_name,'question_type',q.question_type,
    'answer_format',q.answer_format,'difficulty',q.difficulty,'question_text',q.question_text,
    'question_html',q.question_html,'images',q.images,
    'visual_assets',coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id',qi.id,'storage_bucket',qi.storage_bucket,'storage_path',qi.storage_path,
        'mime_type',qi.mime_type,'width',qi.width,'height',qi.height,'is_available',qi.is_available
      ) ORDER BY qi.created_at)
      FROM public.question_images qi WHERE qi.question_id=q.id AND qi.is_available=true
    ),'[]'::jsonb),
    'options',coalesce((
      SELECT jsonb_object_agg(o.option_key,coalesce(nullif(o.option_html,''),o.option_text) ORDER BY o.sort_order)
      FROM public.question_options o WHERE o.question_id=q.id
    ),'{}'::jsonb)
  ) ORDER BY array_position(v_question_ids,q.id)), '[]'::jsonb)
  INTO v_questions
  FROM public.question_bank q WHERE q.id=ANY(v_question_ids);

  RETURN jsonb_build_object(
    'sessionId',v_session_id,'examSource',v_exam_source,'subject',v_subject,
    'chapterSlug',p_chapter_slug,'chapterName',coalesce(v_chapter_name,p_chapter_slug),
    'difficulty',v_difficulty,'questionCount',v_count,'questions',v_questions
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.create_chapter_practice_quiz(text,text,text,text,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_chapter_practice_quiz(text,text,text,text,integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.submit_chapter_practice_answer(p_session_id uuid, p_question_id uuid, p_answer text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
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
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Sign-in session required. Refresh the page and try again.'; END IF;
  SELECT * INTO v_session FROM public.practice_quiz_sessions WHERE id=p_session_id AND user_id=v_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Quiz session not found'; END IF;
  IF NOT (p_question_id = ANY(v_session.question_ids)) THEN RAISE EXCEPTION 'This question does not belong to the current quiz'; END IF;
  SELECT * INTO v_question FROM public.question_bank WHERE id=p_question_id AND is_active=true;
  IF NOT FOUND THEN RAISE EXCEPTION 'Question is no longer available'; END IF;

  v_is_numeric := (v_question.question_type IN ('integer','numerical') OR v_question.answer_format IN ('INTEGER','NUMERICAL'));
  SELECT * INTO v_existing FROM public.practice_quiz_attempts WHERE session_id=p_session_id AND question_id=p_question_id;

  IF v_existing.id IS NOT NULL THEN
    -- Idempotent response for a previously submitted question, even if it completed the quiz.
    v_answer := v_existing.submitted_answer;
    v_status := v_existing.status;
    v_is_correct := coalesce(v_existing.is_correct,false);
  ELSE
    IF v_session.status <> 'active' OR v_session.expires_at < now() THEN RAISE EXCEPTION 'This quiz session has expired or is already complete'; END IF;
    IF v_answer = '' THEN RAISE EXCEPTION 'Select or enter an answer before submitting'; END IF;
    IF v_is_numeric THEN
      IF v_answer !~ '^-?[0-9]+(\.[0-9]+)?$' THEN RAISE EXCEPTION 'Enter a valid numerical answer'; END IF;
      v_correct_answer := nullif(btrim(coalesce(v_question.correct_answer_value,v_question.correct_option,'')),'');
    ELSE
      v_answer := upper(v_answer);
      IF v_answer NOT IN ('A','B','C','D') THEN RAISE EXCEPTION 'Select one of the available options'; END IF;
      IF NOT EXISTS (SELECT 1 FROM public.question_options o WHERE o.question_id=p_question_id AND upper(o.option_key)=v_answer) THEN
        RAISE EXCEPTION 'That option is not available for this question';
      END IF;
      v_correct_answer := upper(nullif(btrim(coalesce(v_question.correct_option,v_question.correct_answer_value,'')) ,''));
    END IF;

    IF v_correct_answer IS NULL OR upper(v_correct_answer)='UNKNOWN' THEN
      v_status := 'answer_key_unavailable'; v_is_correct := false;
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

    INSERT INTO public.practice_quiz_attempts(session_id,user_id,question_id,submitted_answer,status,is_correct)
    VALUES (p_session_id,v_user_id,p_question_id,v_answer,v_status,CASE WHEN v_status='answer_key_unavailable' THEN null ELSE v_is_correct END);
    UPDATE public.practice_quiz_sessions
    SET answered_count=answered_count+1,
        correct_count=correct_count+CASE WHEN v_status='correct' THEN 1 ELSE 0 END,
        incorrect_count=incorrect_count+CASE WHEN v_status='incorrect' THEN 1 ELSE 0 END,
        status=CASE WHEN answered_count+1 >= question_count THEN 'completed' ELSE 'active' END,
        completed_at=CASE WHEN answered_count+1 >= question_count THEN now() ELSE null END
    WHERE id=p_session_id;
  END IF;

  SELECT answered_count,correct_count,incorrect_count INTO v_answered_count,v_correct_count,v_incorrect_count
  FROM public.practice_quiz_sessions WHERE id=p_session_id;
  IF v_is_numeric THEN
    v_correct_answer := nullif(btrim(coalesce(v_question.correct_answer_value,v_question.correct_option,'')),'');
  ELSE
    v_correct_answer := upper(nullif(btrim(coalesce(v_question.correct_option,v_question.correct_answer_value,'')) ,''));
  END IF;

  RETURN jsonb_build_object(
    'questionId',p_question_id,'submittedAnswer',v_answer,
    'isCorrect',CASE WHEN v_status='answer_key_unavailable' THEN null ELSE v_is_correct END,
    'status',v_status,'correctAnswer',CASE WHEN v_status='answer_key_unavailable' THEN null ELSE v_correct_answer END,
    'solutionText',v_question.solution_text,'solutionHtml',v_question.solution_html,
    'answeredCount',v_answered_count,'correctCount',v_correct_count,'incorrectCount',v_incorrect_count,
    'questionCount',v_session.question_count,'isComplete',(v_answered_count >= v_session.question_count)
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.submit_chapter_practice_answer(uuid,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_chapter_practice_answer(uuid,uuid,text) TO authenticated;

NOTIFY pgrst, 'reload schema';
