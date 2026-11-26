-- Automatic Mistake Revision for Zenneet.
-- Wrong answers from Chapter Quiz and NTA CBT enter a private per-user queue.
-- The queue and review history are never directly readable through the Data API.

CREATE TABLE IF NOT EXISTS public.practice_mistake_revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES public.question_bank(id) ON DELETE RESTRICT,
  exam_source text NOT NULL CHECK (exam_source IN ('NEET','JEE_MAIN')),
  subject text NOT NULL CHECK (subject IN ('PHYSICS','CHEMISTRY','BOTANY','ZOOLOGY')),
  chapter_slug text NOT NULL,
  chapter_name text NOT NULL,
  last_wrong_answer text NOT NULL,
  wrong_count integer NOT NULL DEFAULT 1 CHECK (wrong_count >= 1),
  correct_streak smallint NOT NULL DEFAULT 0 CHECK (correct_streak BETWEEN 0 AND 5),
  next_review_at timestamptz,
  first_wrong_at timestamptz NOT NULL DEFAULT now(),
  last_wrong_at timestamptz NOT NULL DEFAULT now(),
  last_reviewed_at timestamptz,
  last_source text NOT NULL CHECK (last_source IN ('chapter_quiz','cbt_exam')),
  last_source_id uuid,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','mastered','dismissed')),
  mastered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, question_id)
);

CREATE TABLE IF NOT EXISTS public.practice_mistake_revision_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  revision_id uuid NOT NULL REFERENCES public.practice_mistake_revisions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  request_id uuid NOT NULL,
  submitted_answer text NOT NULL,
  is_correct boolean NOT NULL,
  reviewed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, request_id)
);

ALTER TABLE public.practice_mistake_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.practice_mistake_revision_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.practice_mistake_revisions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.practice_mistake_revision_reviews FROM PUBLIC, anon, authenticated;

CREATE INDEX IF NOT EXISTS idx_mistake_revisions_user_due
  ON public.practice_mistake_revisions(user_id, status, next_review_at);
CREATE INDEX IF NOT EXISTS idx_mistake_revision_reviews_user_time
  ON public.practice_mistake_revision_reviews(user_id, reviewed_at DESC);

-- Internal helper used only by the two attempt-capture triggers below.
CREATE OR REPLACE FUNCTION private.upsert_mistake_revision(
  p_user_id uuid,
  p_question_id uuid,
  p_wrong_answer text,
  p_source text,
  p_source_id uuid,
  p_attempted_at timestamptz DEFAULT now()
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_inserted integer;
BEGIN
  IF p_user_id IS NULL OR p_question_id IS NULL OR p_source NOT IN ('chapter_quiz','cbt_exam') THEN
    RETURN;
  END IF;

  INSERT INTO public.practice_mistake_revisions (
    user_id, question_id, exam_source, subject, chapter_slug, chapter_name,
    last_wrong_answer, wrong_count, correct_streak, next_review_at,
    first_wrong_at, last_wrong_at, last_source, last_source_id, status,
    mastered_at, updated_at
  )
  SELECT
    p_user_id, q.id, q.exam_source, q.subject, q.chapter_slug,
    coalesce(q.chapter_name, q.chapter_slug), coalesce(p_wrong_answer,''), 1, 0,
    p_attempted_at + interval '1 day', p_attempted_at, p_attempted_at,
    p_source, p_source_id, 'active', NULL, now()
  FROM public.question_bank q
  WHERE q.id = p_question_id AND q.is_active = true
  ON CONFLICT (user_id, question_id) DO UPDATE SET
    exam_source = EXCLUDED.exam_source,
    subject = EXCLUDED.subject,
    chapter_slug = EXCLUDED.chapter_slug,
    chapter_name = EXCLUDED.chapter_name,
    last_wrong_answer = EXCLUDED.last_wrong_answer,
    wrong_count = public.practice_mistake_revisions.wrong_count + 1,
    correct_streak = 0,
    next_review_at = EXCLUDED.next_review_at,
    last_wrong_at = EXCLUDED.last_wrong_at,
    last_source = EXCLUDED.last_source,
    last_source_id = EXCLUDED.last_source_id,
    status = 'active',
    mastered_at = NULL,
    updated_at = now();

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  IF v_inserted = 0 THEN
    RAISE WARNING 'Mistake revision not captured: active question % was not found', p_question_id;
  END IF;
END;
$function$;
REVOKE ALL ON FUNCTION private.upsert_mistake_revision(uuid,uuid,text,text,uuid,timestamptz) FROM PUBLIC, anon, authenticated;

-- Capture Chapter Quiz mistakes.
CREATE OR REPLACE FUNCTION private.capture_chapter_quiz_mistake()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NEW.status <> 'incorrect' OR NEW.user_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF (SELECT auth.uid()) IS NULL THEN
    RETURN NEW;
  END IF;
  IF NEW.user_id <> (SELECT auth.uid()) THEN
    RAISE EXCEPTION 'Attempt user does not match the authenticated user';
  END IF;

  PERFORM private.upsert_mistake_revision(
    NEW.user_id, NEW.question_id, NEW.submitted_answer,
    'chapter_quiz', NEW.session_id, NEW.answered_at
  );
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION private.capture_chapter_quiz_mistake() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_capture_chapter_quiz_mistake ON public.practice_quiz_attempts;
CREATE TRIGGER trg_capture_chapter_quiz_mistake
AFTER INSERT ON public.practice_quiz_attempts
FOR EACH ROW
WHEN (NEW.status = 'incorrect')
EXECUTE FUNCTION private.capture_chapter_quiz_mistake();

-- Capture NTA CBT mistakes without changing its scoring function or exam UI.
CREATE OR REPLACE FUNCTION private.capture_cbt_mistake()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_question_id uuid;
BEGIN
  IF NEW.status <> 'incorrect' OR NEW.user_id IS NULL OR NEW.user_answer IS NULL THEN
    RETURN NEW;
  END IF;
  IF (SELECT auth.uid()) IS NULL THEN
    RETURN NEW;
  END IF;
  IF NEW.user_id <> (SELECT auth.uid()) THEN
    RAISE EXCEPTION 'Attempt user does not match the authenticated user';
  END IF;

  BEGIN
    v_question_id := NEW.question_id::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    RETURN NEW;
  END;

  PERFORM private.upsert_mistake_revision(
    NEW.user_id, v_question_id, NEW.user_answer,
    'cbt_exam', NEW.test_id, NEW.attempted_at
  );
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION private.capture_cbt_mistake() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_capture_cbt_mistake ON public.neet_question_attempts;
CREATE TRIGGER trg_capture_cbt_mistake
AFTER INSERT ON public.neet_question_attempts
FOR EACH ROW
WHEN (NEW.status = 'incorrect')
EXECUTE FUNCTION private.capture_cbt_mistake();

-- Backfill existing wrong answers from both practice modes. Existing rows are
-- aggregated once per user/question; the next review is based on the latest error.
WITH all_wrong_attempts AS (
  SELECT
    a.user_id, a.question_id, a.submitted_answer AS wrong_answer,
    'chapter_quiz'::text AS source_kind, a.session_id AS source_id,
    a.answered_at AS attempted_at
  FROM public.practice_quiz_attempts a
  WHERE a.status = 'incorrect'

  UNION ALL

  SELECT
    a.user_id, a.question_id::uuid, a.user_answer,
    'cbt_exam'::text, a.test_id, a.attempted_at
  FROM public.neet_question_attempts a
  WHERE a.status = 'incorrect'
    AND a.user_answer IS NOT NULL
    AND a.question_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
), grouped AS (
  SELECT
    user_id, question_id,
    (array_agg(wrong_answer ORDER BY attempted_at DESC))[1] AS last_wrong_answer,
    count(*)::integer AS wrong_count,
    min(attempted_at) AS first_wrong_at,
    max(attempted_at) AS last_wrong_at,
    (array_agg(source_kind ORDER BY attempted_at DESC))[1] AS last_source,
    (array_agg(source_id ORDER BY attempted_at DESC))[1] AS last_source_id
  FROM all_wrong_attempts
  GROUP BY user_id, question_id
)
INSERT INTO public.practice_mistake_revisions (
  user_id, question_id, exam_source, subject, chapter_slug, chapter_name,
  last_wrong_answer, wrong_count, correct_streak, next_review_at,
  first_wrong_at, last_wrong_at, last_source, last_source_id, status
)
SELECT
  g.user_id, q.id, q.exam_source, q.subject, q.chapter_slug,
  coalesce(q.chapter_name,q.chapter_slug), g.last_wrong_answer, g.wrong_count,
  0, g.last_wrong_at + interval '1 day', g.first_wrong_at, g.last_wrong_at,
  g.last_source, g.last_source_id, 'active'
FROM grouped g
JOIN public.question_bank q ON q.id=g.question_id AND q.is_active=true
ON CONFLICT (user_id, question_id) DO NOTHING;

-- Return answer-key-free queue questions and aggregate counts for the owner only.
CREATE OR REPLACE FUNCTION public.get_mistake_revision_queue(p_limit integer DEFAULT 100)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_limit integer := greatest(1, least(coalesce(p_limit,100),100));
  v_result jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Sign-in session required. Refresh the app and try again.';
  END IF;

  SELECT jsonb_build_object(
    'activeCount', (SELECT count(*) FROM public.practice_mistake_revisions r WHERE r.user_id=v_user_id AND r.status='active'),
    'dueCount', (SELECT count(*) FROM public.practice_mistake_revisions r WHERE r.user_id=v_user_id AND r.status='active' AND r.next_review_at <= now()),
    'upcomingCount', (SELECT count(*) FROM public.practice_mistake_revisions r WHERE r.user_id=v_user_id AND r.status='active' AND r.next_review_at > now()),
    'masteredCount', (SELECT count(*) FROM public.practice_mistake_revisions r WHERE r.user_id=v_user_id AND r.status='mastered'),
    'items', coalesce((
      SELECT jsonb_agg(item ORDER BY due_sort DESC, next_review_at, last_wrong_at DESC)
      FROM (
        SELECT
          (r.next_review_at <= now())::boolean AS due_sort,
          r.next_review_at,
          r.last_wrong_at,
          jsonb_build_object(
            'revisionId', r.id,
            'questionId', q.id,
            'examSource', q.exam_source,
            'subject', q.subject,
            'chapterSlug', q.chapter_slug,
            'chapterName', coalesce(q.chapter_name,q.chapter_slug),
            'question_code', q.question_code,
            'question_type', q.question_type,
            'answer_format', q.answer_format,
            'difficulty', q.difficulty,
            'question_text', q.question_text,
            'question_html', q.question_html,
            'images', q.images,
            'visual_assets', coalesce((
              SELECT jsonb_agg(jsonb_build_object(
                'id', qi.id,
                'storage_bucket', qi.storage_bucket,
                'storage_path', qi.storage_path,
                'mime_type', qi.mime_type,
                'width', qi.width,
                'height', qi.height,
                'is_available', qi.is_available
              ) ORDER BY qi.created_at)
              FROM public.question_images qi
              WHERE qi.question_id=q.id AND qi.is_available=true
            ),'[]'::jsonb),
            'options', coalesce((
              SELECT jsonb_object_agg(o.option_key,coalesce(nullif(o.option_html,''),o.option_text) ORDER BY o.sort_order)
              FROM public.question_options o WHERE o.question_id=q.id
            ),'{}'::jsonb),
            'wrongCount', r.wrong_count,
            'correctStreak', r.correct_streak,
            'nextReviewAt', r.next_review_at,
            'firstWrongAt', r.first_wrong_at,
            'lastWrongAt', r.last_wrong_at,
            'lastReviewedAt', r.last_reviewed_at,
            'lastSource', r.last_source,
            'status', r.status,
            'isDue', r.next_review_at <= now()
          ) AS item
        FROM public.practice_mistake_revisions r
        JOIN public.question_bank q ON q.id=r.question_id AND q.is_active=true
        WHERE r.user_id=v_user_id AND r.status='active'
        ORDER BY (r.next_review_at <= now()) DESC, r.next_review_at ASC, r.last_wrong_at DESC
        LIMIT v_limit
      ) selected_items
    ),'[]'::jsonb)
  ) INTO v_result;

  RETURN v_result;
END;
$function$;
REVOKE ALL ON FUNCTION public.get_mistake_revision_queue(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_mistake_revision_queue(integer) TO authenticated;

-- A review is checked on the server. Each request_id makes retries idempotent.
-- Successful recall progresses through 3/7/14/30-day intervals, then mastery.
-- A failed review resets the streak and schedules the question again tomorrow.
CREATE OR REPLACE FUNCTION public.submit_mistake_revision_answer(
  p_revision_id uuid,
  p_answer text,
  p_request_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_revision public.practice_mistake_revisions%ROWTYPE;
  v_existing public.practice_mistake_revision_reviews%ROWTYPE;
  v_question public.question_bank%ROWTYPE;
  v_answer text := btrim(coalesce(p_answer,''));
  v_correct_answer text;
  v_is_numeric boolean;
  v_is_correct boolean := false;
  v_new_streak integer;
  v_new_status text;
  v_next_review_at timestamptz;
  v_rows integer;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Sign-in session required. Refresh the app and try again.'; END IF;
  IF p_revision_id IS NULL OR p_request_id IS NULL THEN RAISE EXCEPTION 'Missing revision or request identifier'; END IF;
  IF v_answer = '' THEN RAISE EXCEPTION 'Select or enter an answer before submitting'; END IF;

  SELECT * INTO v_revision
  FROM public.practice_mistake_revisions
  WHERE id=p_revision_id AND user_id=v_user_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Mistake revision item not found'; END IF;

  -- Return a previous result on a network retry without advancing the schedule twice.
  SELECT * INTO v_existing
  FROM public.practice_mistake_revision_reviews
  WHERE user_id=v_user_id AND request_id=p_request_id;
  IF FOUND THEN
    IF v_existing.revision_id <> p_revision_id THEN RAISE EXCEPTION 'Request identifier already used'; END IF;
    SELECT * INTO v_question FROM public.question_bank WHERE id=v_revision.question_id;
    v_correct_answer := CASE
      WHEN v_question.question_type IN ('integer','numerical') OR v_question.answer_format IN ('INTEGER','NUMERICAL')
        THEN nullif(btrim(coalesce(v_question.correct_answer_value,v_question.correct_option,'')),'')
      ELSE upper(nullif(btrim(coalesce(v_question.correct_option,v_question.correct_answer_value,'')),''))
    END;
    RETURN jsonb_build_object(
      'revisionId',p_revision_id,'submittedAnswer',v_existing.submitted_answer,
      'isCorrect',v_existing.is_correct,'correctAnswer',v_correct_answer,
      'solutionText',v_question.solution_text,'solutionHtml',v_question.solution_html,
      'correctStreak',v_revision.correct_streak,'status',v_revision.status,
      'nextReviewAt',v_revision.next_review_at,'mastered',(v_revision.status='mastered'),
      'idempotentReplay',true
    );
  END IF;

  IF v_revision.status <> 'active' THEN RAISE EXCEPTION 'This item is already mastered or archived'; END IF;
  SELECT * INTO v_question FROM public.question_bank WHERE id=v_revision.question_id AND is_active=true;
  IF NOT FOUND THEN RAISE EXCEPTION 'Question is no longer available'; END IF;

  v_is_numeric := (
    v_question.question_type IN ('integer','numerical')
    OR v_question.answer_format IN ('INTEGER','NUMERICAL')
  );
  IF v_is_numeric THEN
    IF v_answer !~ '^-?[0-9]+(\.[0-9]+)?$' THEN RAISE EXCEPTION 'Enter a valid numerical answer'; END IF;
    v_correct_answer := nullif(btrim(coalesce(v_question.correct_answer_value,v_question.correct_option,'')),'');
  ELSE
    v_answer := upper(v_answer);
    IF v_answer NOT IN ('A','B','C','D') THEN RAISE EXCEPTION 'Select one of the available options'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.question_options o WHERE o.question_id=v_question.id AND upper(o.option_key)=v_answer) THEN
      RAISE EXCEPTION 'That option is not available for this question';
    END IF;
    v_correct_answer := upper(nullif(btrim(coalesce(v_question.correct_option,v_question.correct_answer_value,'')),''));
  END IF;

  IF v_correct_answer IS NULL OR upper(v_correct_answer)='UNKNOWN' THEN
    RAISE EXCEPTION 'This question no longer has a verified answer key and cannot be scored';
  END IF;

  IF v_is_numeric THEN
    BEGIN
      v_is_correct := abs(v_answer::numeric-v_correct_answer::numeric) < 0.001;
    EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN
      v_is_correct := false;
    END;
  ELSE
    v_is_correct := v_answer=v_correct_answer;
  END IF;

  INSERT INTO public.practice_mistake_revision_reviews(revision_id,user_id,request_id,submitted_answer,is_correct)
  VALUES (p_revision_id,v_user_id,p_request_id,v_answer,v_is_correct)
  ON CONFLICT (user_id,request_id) DO NOTHING;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows = 0 THEN
    SELECT * INTO v_existing FROM public.practice_mistake_revision_reviews
    WHERE user_id=v_user_id AND request_id=p_request_id;
    IF v_existing.revision_id <> p_revision_id THEN RAISE EXCEPTION 'Request identifier already used'; END IF;
    v_is_correct := v_existing.is_correct;
  ELSE
    IF v_is_correct THEN
      v_new_streak := v_revision.correct_streak + 1;
      IF v_new_streak >= 5 THEN
        v_new_status := 'mastered';
        v_next_review_at := NULL;
      ELSE
        v_new_status := 'active';
        v_next_review_at := now() + CASE v_new_streak
          WHEN 1 THEN interval '3 days'
          WHEN 2 THEN interval '7 days'
          WHEN 3 THEN interval '14 days'
          ELSE interval '30 days'
        END;
      END IF;
      UPDATE public.practice_mistake_revisions
      SET correct_streak=v_new_streak,status=v_new_status,next_review_at=v_next_review_at,
          last_reviewed_at=now(),mastered_at=CASE WHEN v_new_status='mastered' THEN now() ELSE NULL END,
          updated_at=now()
      WHERE id=p_revision_id;
    ELSE
      UPDATE public.practice_mistake_revisions
      SET correct_streak=0,wrong_count=wrong_count+1,last_wrong_answer=v_answer,
          last_wrong_at=now(),next_review_at=now()+interval '1 day',last_reviewed_at=now(),
          status='active',mastered_at=NULL,updated_at=now()
      WHERE id=p_revision_id;
    END IF;
  END IF;

  SELECT * INTO v_revision FROM public.practice_mistake_revisions WHERE id=p_revision_id;
  RETURN jsonb_build_object(
    'revisionId',p_revision_id,'submittedAnswer',v_answer,'isCorrect',v_is_correct,
    'correctAnswer',v_correct_answer,'solutionText',v_question.solution_text,
    'solutionHtml',v_question.solution_html,'correctStreak',v_revision.correct_streak,
    'status',v_revision.status,'nextReviewAt',v_revision.next_review_at,
    'mastered',(v_revision.status='mastered'),'idempotentReplay',false
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.submit_mistake_revision_answer(uuid,text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_mistake_revision_answer(uuid,text,uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
