-- ZALE v2: independent NCERT progression lanes and server-owned learning programme.
-- This migration extends the connected Backlog Buster schema. It does not delete legacy social features or CBT data.

ALTER TABLE public.student_backlog_chapter_states
  ADD COLUMN IF NOT EXISTS learning_subject text;

UPDATE public.student_backlog_chapter_states
SET learning_subject = CASE
  WHEN chapter_id ~* '^(11th|12th)-physics-' THEN 'Physics'
  WHEN chapter_id ~* '^(11th|12th)-chemistry-' THEN 'Chemistry'
  WHEN chapter_id ~* '^(11th|12th)-botany-' THEN 'Botany'
  WHEN chapter_id ~* '^(11th|12th)-zoology-' THEN 'Zoology'
  WHEN stream = 'Physics' THEN 'Physics'
  WHEN stream = 'Chemistry' THEN 'Chemistry'
  WHEN bank_subject = 'BOTANY' THEN 'Botany'
  WHEN bank_subject = 'ZOOLOGY' THEN 'Zoology'
  ELSE 'Physics'
END
WHERE learning_subject IS NULL;

ALTER TABLE public.student_backlog_chapter_states
  ALTER COLUMN learning_subject SET NOT NULL;

DO $constraint$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.student_backlog_chapter_states'::regclass
      AND conname = 'student_backlog_chapter_states_learning_subject_check'
  ) THEN
    ALTER TABLE public.student_backlog_chapter_states
      ADD CONSTRAINT student_backlog_chapter_states_learning_subject_check
      CHECK (learning_subject IN ('Physics','Chemistry','Botany','Zoology'));
  END IF;
END;
$constraint$;

CREATE INDEX IF NOT EXISTS student_backlog_chapter_states_lane_idx
  ON public.student_backlog_chapter_states(user_id, learning_subject, book, ncert_chapter);

CREATE OR REPLACE FUNCTION private.is_first_incomplete_backlog_chapter_for_lane(
  p_user_id uuid,
  p_plan_data jsonb,
  p_chapter_id text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  WITH route AS (
    SELECT
      item->>'id' AS chapter_id,
      coalesce(item->>'learningSubject', state.learning_subject) AS learning_subject,
      ord,
      coalesce((item->>'completed')::boolean,false) AS completed,
      state.mastered_at
    FROM jsonb_array_elements(coalesce(p_plan_data->'chapterRoadmap','[]'::jsonb))
      WITH ORDINALITY AS items(item,ord)
    JOIN public.student_backlog_chapter_states state
      ON state.user_id = p_user_id
     AND state.chapter_id = item->>'id'
  ),
  first_by_lane AS (
    SELECT learning_subject, min(ord) AS first_ord
    FROM route
    WHERE NOT completed AND mastered_at IS NULL
    GROUP BY learning_subject
  )
  SELECT EXISTS (
    SELECT 1
    FROM route target
    JOIN first_by_lane first
      ON first.learning_subject = target.learning_subject
     AND first.first_ord = target.ord
    WHERE target.chapter_id = p_chapter_id
      AND NOT target.completed
      AND target.mastered_at IS NULL
  );
$function$;

REVOKE ALL ON FUNCTION private.is_first_incomplete_backlog_chapter_for_lane(uuid,jsonb,text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.save_my_backlog_intake(
  p_target_rank integer,
  p_target_score integer,
  p_exam_date date,
  p_daily_study_hours numeric,
  p_current_state text,
  p_chapter_states jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := private.require_permanent_student();
  v_row jsonb;
  v_count integer := 0;
  v_profile public.student_backlog_profiles%ROWTYPE;
  v_learning_subject text;
BEGIN
  IF p_target_rank NOT BETWEEN 1 AND 1000000 THEN
    RAISE EXCEPTION 'Target AIR must be between 1 and 1,000,000';
  END IF;
  IF p_target_score NOT BETWEEN 0 AND 720 THEN
    RAISE EXCEPTION 'Target score must be between 0 and 720';
  END IF;
  IF p_exam_date <= current_date OR p_exam_date > current_date + 400 THEN
    RAISE EXCEPTION 'Choose a future examination date within 400 days';
  END IF;
  IF p_daily_study_hours < 1 OR p_daily_study_hours > 16 THEN
    RAISE EXCEPTION 'Daily study time must be between 1 and 16 hours';
  END IF;
  IF p_current_state NOT IN ('starting_fresh','returning_after_break','partial_syllabus','first_pass_done') THEN
    RAISE EXCEPTION 'Choose your current preparation state';
  END IF;
  IF jsonb_typeof(p_chapter_states) <> 'array' OR jsonb_array_length(p_chapter_states) > 120 THEN
    RAISE EXCEPTION 'Invalid NCERT chapter coverage selection';
  END IF;

  INSERT INTO public.student_backlog_profiles(
    user_id,target_rank,target_score,exam_date,daily_study_hours,current_state,updated_at
  ) VALUES (
    v_user_id,p_target_rank,p_target_score,p_exam_date,p_daily_study_hours,p_current_state,now()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    target_rank=EXCLUDED.target_rank,
    target_score=EXCLUDED.target_score,
    exam_date=EXCLUDED.exam_date,
    daily_study_hours=EXCLUDED.daily_study_hours,
    current_state=EXCLUDED.current_state,
    updated_at=now();

  FOR v_row IN SELECT value FROM jsonb_array_elements(p_chapter_states)
  LOOP
    v_learning_subject := coalesce(
      nullif(v_row->>'learningSubject',''),
      CASE
        WHEN (v_row->>'id') ~* '^(11th|12th)-physics-' THEN 'Physics'
        WHEN (v_row->>'id') ~* '^(11th|12th)-chemistry-' THEN 'Chemistry'
        WHEN (v_row->>'id') ~* '^(11th|12th)-botany-' THEN 'Botany'
        WHEN (v_row->>'id') ~* '^(11th|12th)-zoology-' THEN 'Zoology'
        WHEN v_row->>'stream' = 'Physics' THEN 'Physics'
        WHEN v_row->>'stream' = 'Chemistry' THEN 'Chemistry'
        WHEN v_row->>'bankSubject' = 'BOTANY' THEN 'Botany'
        WHEN v_row->>'bankSubject' = 'ZOOLOGY' THEN 'Zoology'
        ELSE NULL
      END
    );

    IF coalesce(v_row->>'id','') = ''
       OR coalesce(v_row->>'name','') = ''
       OR coalesce(v_row->>'book','') = ''
       OR coalesce(v_row->>'stream','') NOT IN ('Biology','Physics','Chemistry')
       OR coalesce(v_row->>'bankSubject','') NOT IN ('PHYSICS','CHEMISTRY','BOTANY','ZOOLOGY')
       OR coalesce(v_row->>'state','not_started') NOT IN ('not_started','read_once','revised','confident')
       OR v_learning_subject NOT IN ('Physics','Chemistry','Botany','Zoology') THEN
      RAISE EXCEPTION 'A chapter coverage entry is invalid or is missing its learning subject';
    END IF;

    INSERT INTO public.student_backlog_chapter_states(
      user_id,chapter_id,stream,book,ncert_chapter,chapter_name,
      bank_subject,bank_slugs,self_reported_state,learning_subject,updated_at
    ) VALUES (
      v_user_id,v_row->>'id',v_row->>'stream',v_row->>'book',
      greatest(1,coalesce((v_row->>'ncertChapter')::integer,1)),
      v_row->>'name',v_row->>'bankSubject',
      ARRAY(SELECT jsonb_array_elements_text(coalesce(v_row->'bankSlugs','[]'::jsonb))),
      coalesce(v_row->>'state','not_started'),v_learning_subject,now()
    )
    ON CONFLICT(user_id,chapter_id) DO UPDATE SET
      stream=EXCLUDED.stream,book=EXCLUDED.book,ncert_chapter=EXCLUDED.ncert_chapter,
      chapter_name=EXCLUDED.chapter_name,bank_subject=EXCLUDED.bank_subject,
      bank_slugs=EXCLUDED.bank_slugs,self_reported_state=EXCLUDED.self_reported_state,
      learning_subject=EXCLUDED.learning_subject,
      updated_at=now();
    v_count := v_count + 1;
  END LOOP;

  SELECT * INTO v_profile
  FROM public.student_backlog_profiles WHERE user_id=v_user_id;

  RETURN jsonb_build_object(
    'saved',true,'chapterStatesSaved',v_count,
    'diagnosticCompleted',(v_profile.baseline_completed_at IS NOT NULL)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.save_my_backlog_intake(integer,integer,date,numeric,text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_my_backlog_intake(integer,integer,date,numeric,text,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_backlog_intake()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := private.require_permanent_student();
  v_profile jsonb;
  v_chapters jsonb;
BEGIN
  SELECT jsonb_build_object(
    'targetRank',target_rank,'targetScore',target_score,'examDate',exam_date,
    'dailyStudyHours',daily_study_hours,'currentState',current_state,
    'baselineTestId',baseline_test_id,'baselineScore',baseline_score,
    'baselineMaxScore',baseline_max_score,'baselineSubjectScores',baseline_subject_scores,
    'baselineCompletedAt',baseline_completed_at,'activePlanId',active_plan_id,
    'planGeneratedAt',plan_generated_at,'lastAiReviewAt',last_ai_review_at
  )
  INTO v_profile
  FROM public.student_backlog_profiles
  WHERE user_id=v_user_id;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id',chapter_id,'stream',stream,'learningSubject',learning_subject,
    'book',book,'ncertChapter',ncert_chapter,'name',chapter_name,
    'bankSubject',bank_subject,'bankSlugs',bank_slugs,
    'state',self_reported_state,'diagnosticQuestions',diagnostic_questions,
    'diagnosticCorrect',diagnostic_correct,'diagnosticAccuracy',diagnostic_accuracy,
    'questionsAttempted',questions_attempted,'correctAnswers',correct_answers,
    'lastAttemptedAt',last_attempted_at,'confidenceScore',confidence_score,
    'masteredAt',mastered_at,'masteryAccuracy',mastery_accuracy,
    'masterySessionId',mastery_session_id
  ) ORDER BY learning_subject,book,ncert_chapter),'[]'::jsonb)
  INTO v_chapters
  FROM public.student_backlog_chapter_states
  WHERE user_id=v_user_id;

  RETURN jsonb_build_object(
    'profile',v_profile,'chapters',v_chapters,
    'needsDiagnostic',coalesce((v_profile->>'baselineCompletedAt') IS NULL,true)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_my_backlog_intake() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_backlog_intake() TO authenticated;

-- Replace the old global first-incomplete gate with one gate per learning subject.
DO $study_gate$
DECLARE
  v_definition text;
  v_old text := $old$
  IF NOT EXISTS(
    SELECT 1
    FROM jsonb_array_elements(v_plan.plan_data->'chapterRoadmap') WITH ORDINALITY AS route(item,ord)
    WHERE item->>'id'=v_chapter_id
      AND coalesce((item->>'completed')::boolean,false)=false
      AND ord=(
        SELECT min(route2.ord)
        FROM jsonb_array_elements(v_plan.plan_data->'chapterRoadmap') WITH ORDINALITY AS route2(item,ord)
        WHERE coalesce((route2.item->>'completed')::boolean,false)=false
      )
  ) THEN
    RAISE EXCEPTION 'You must finish the current NCERT chapter before starting a later chapter';
  END IF;
$old$;
  v_new text := $new$
  IF NOT private.is_first_incomplete_backlog_chapter_for_lane(v_user_id,v_plan.plan_data,v_chapter_id) THEN
    RAISE EXCEPTION 'Complete the current NCERT chapter in this subject before starting a later chapter';
  END IF;
$new$;
BEGIN
  v_definition := pg_get_functiondef('public.create_backlog_study_quiz(text,boolean)'::regprocedure);
  IF position(v_old in v_definition)=0 THEN
    RAISE EXCEPTION 'Could not locate the old global NCERT gate in create_backlog_study_quiz; no function replacement was made';
  END IF;
  EXECUTE replace(v_definition,v_old,v_new);
END;
$study_gate$;

DO $mastery_gate$
DECLARE
  v_definition text;
  v_old text := $old$
  SELECT value INTO v_next_chapter
  FROM jsonb_array_elements(v_plan.plan_data->'chapterRoadmap') WITH ORDINALITY AS items(value,ord)
  WHERE coalesce((value->>'completed')::boolean,false)=false
  ORDER BY ord
  LIMIT 1;
  IF v_next_chapter->>'id' IS DISTINCT FROM p_chapter_id THEN
    RAISE EXCEPTION 'NCERT route locked: complete % before moving ahead',coalesce(v_next_chapter->>'name','the previous chapter');
  END IF;
$old$;
  v_new text := $new$
  IF NOT private.is_first_incomplete_backlog_chapter_for_lane(v_user_id,v_plan.plan_data,p_chapter_id) THEN
    RAISE EXCEPTION 'NCERT route locked: complete the previous chapter in this subject before moving ahead';
  END IF;
$new$;
BEGIN
  v_definition := pg_get_functiondef('public.create_backlog_chapter_quiz(text,integer)'::regprocedure);
  IF position(v_old in v_definition)=0 THEN
    RAISE EXCEPTION 'Could not locate the old global NCERT gate in create_backlog_chapter_quiz; no function replacement was made';
  END IF;
  EXECUTE replace(v_definition,v_old,v_new);
END;
$mastery_gate$;

CREATE OR REPLACE FUNCTION public.get_my_backlog_learning_intelligence()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := private.require_permanent_student();
  v_profile jsonb;
  v_chapters jsonb;
  v_next jsonb;
  v_next_by_lane jsonb;
  v_plan_data jsonb;
  v_total integer := 0;
  v_mastered integer := 0;
  v_measured integer := 0;
BEGIN
  SELECT jsonb_build_object(
    'targetScore',p.target_score,'targetRank',p.target_rank,'examDate',p.exam_date,
    'dailyStudyHours',p.daily_study_hours,'baselineScore',p.baseline_score,
    'baselineCompletedAt',p.baseline_completed_at,'activePlanId',p.active_plan_id
  ), plan.plan_data
  INTO v_profile,v_plan_data
  FROM public.student_backlog_profiles p
  LEFT JOIN public.student_backlog_plans plan
    ON plan.id=p.active_plan_id AND plan.user_id=p.user_id
  WHERE p.user_id=v_user_id;

  WITH scored AS (
    SELECT c.*,
      CASE
        WHEN c.questions_attempted>0 THEN round((
          coalesce(c.diagnostic_accuracy,0)*0.20
          +(c.correct_answers::numeric/greatest(c.questions_attempted,1)*100)*0.45
          +coalesce(c.confidence_score,0)*0.15
          +least(c.questions_attempted::numeric/30,1)*100*0.10
          +case when c.last_attempted_at is null then 0
                when c.last_attempted_at>=now()-interval '7 days' then 100
                when c.last_attempted_at>=now()-interval '21 days' then 70
                when c.last_attempted_at>=now()-interval '45 days' then 40 else 15 end*0.10
        ),1)
        WHEN c.diagnostic_questions>0 THEN round(coalesce(c.diagnostic_accuracy,0)*0.70,1)
        ELSE NULL
      END AS algorithmic_mastery
    FROM public.student_backlog_chapter_states c
    WHERE c.user_id=v_user_id
  )
  SELECT count(*),
    count(*) FILTER (WHERE mastered_at IS NOT NULL),
    count(*) FILTER (WHERE algorithmic_mastery IS NOT NULL),
    coalesce(jsonb_agg(jsonb_build_object(
      'chapterId',chapter_id,'stream',stream,'learningSubject',learning_subject,
      'book',book,'ncertChapter',ncert_chapter,'chapterName',chapter_name,
      'bankSubject',bank_subject,'bankSlugs',bank_slugs,
      'status',case when mastered_at is not null then 'mastered'
        when algorithmic_mastery is null then 'unmeasured'
        when algorithmic_mastery<50 then 'needs_foundation'
        when algorithmic_mastery<75 then 'needs_practice'
        else 'ready_for_mastery_check' end,
      'masteryEstimate',algorithmic_mastery,'attempted',questions_attempted,
      'correct',correct_answers,'diagnosticAccuracy',diagnostic_accuracy,
      'lastAttemptedAt',last_attempted_at,'masteredAt',mastered_at
    ) ORDER BY learning_subject,book,ncert_chapter),'[]'::jsonb)
  INTO v_total,v_mastered,v_measured,v_chapters
  FROM scored;

  IF jsonb_typeof(v_plan_data->'chapterRoadmap')='array' THEN
    SELECT coalesce(jsonb_agg(recommendation ORDER BY lane_order),'[]'::jsonb)
    INTO v_next_by_lane
    FROM (
      SELECT DISTINCT ON (c.learning_subject)
        CASE WHEN c.questions_attempted=0 AND c.diagnostic_questions=0 THEN 1
             WHEN coalesce(c.confidence_score,0)<50 THEN 2
             WHEN c.questions_attempted>0 AND c.correct_answers::numeric/greatest(c.questions_attempted,1)<0.60 THEN 3
             ELSE 4 END AS lane_order,
        jsonb_build_object(
          'chapterId',c.chapter_id,'chapterName',c.chapter_name,
          'stream',c.stream,'learningSubject',c.learning_subject,
          'book',c.book,'ncertChapter',c.ncert_chapter,
          'reason',case
            when c.questions_attempted=0 and c.diagnostic_questions=0 then 'start_with_foundation'
            when coalesce(c.confidence_score,0)<50 then 'rebuild_concepts'
            when c.questions_attempted>0 and c.correct_answers::numeric/greatest(c.questions_attempted,1)<0.60 then 'targeted_practice'
            else 'complete_chapter_learning_block' end
        ) AS recommendation
      FROM jsonb_array_elements(v_plan_data->'chapterRoadmap') WITH ORDINALITY AS route(item,ord)
      JOIN public.student_backlog_chapter_states c
        ON c.user_id=v_user_id AND c.chapter_id=route.item->>'id'
      WHERE coalesce((route.item->>'completed')::boolean,false)=false
        AND c.mastered_at IS NULL
      ORDER BY c.learning_subject,route.ord
    ) recommendations;
  ELSE
    SELECT coalesce(jsonb_agg(recommendation ORDER BY learning_subject),'[]'::jsonb)
    INTO v_next_by_lane
    FROM (
      SELECT DISTINCT ON (c.learning_subject)
        c.learning_subject,
        jsonb_build_object(
          'chapterId',c.chapter_id,'chapterName',c.chapter_name,
          'stream',c.stream,'learningSubject',c.learning_subject,
          'book',c.book,'ncertChapter',c.ncert_chapter,
          'reason',case
            when c.questions_attempted=0 and c.diagnostic_questions=0 then 'start_with_foundation'
            when coalesce(c.confidence_score,0)<50 then 'rebuild_concepts'
            when c.questions_attempted>0 and c.correct_answers::numeric/greatest(c.questions_attempted,1)<0.60 then 'targeted_practice'
            else 'complete_chapter_learning_block' end
        ) AS recommendation
      FROM public.student_backlog_chapter_states c
      WHERE c.user_id=v_user_id AND c.mastered_at IS NULL
      ORDER BY c.learning_subject,c.book,c.ncert_chapter
    ) recommendations;
  END IF;

  v_next := coalesce(v_next_by_lane->0,'null'::jsonb);
  RETURN jsonb_build_object(
    'engine','zale_rules_v2_parallel_lanes','aiRequired',false,
    'profile',coalesce(v_profile,'{}'::jsonb),
    'summary',jsonb_build_object(
      'totalChapters',v_total,'masteredChapters',v_mastered,
      'measuredChapters',v_measured,
      'masteryCoveragePercent',case when v_total=0 then 0 else round(v_mastered::numeric/v_total*100,1) end
    ),
    'nextRecommendedChapter',v_next,
    'nextRecommendedChapters',coalesce(v_next_by_lane,'[]'::jsonb),
    'chapters',coalesce(v_chapters,'[]'::jsonb),
    'methodology',jsonb_build_object(
      'weights',jsonb_build_object('diagnostic',20,'practiceAccuracy',45,'confidence',15,'practiceVolume',10,'recency',10),
      'masteryGate',75,
      'note','Transparent progress heuristic only. Each subject advances through its own NCERT lane; mastery remains controlled by the server-scored 75% assessment gate.'
    )
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_my_backlog_learning_intelligence() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_backlog_learning_intelligence() TO authenticated;

CREATE OR REPLACE FUNCTION public.update_my_active_backlog_plan(p_plan_data jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := private.require_permanent_student();
  v_plan public.student_backlog_plans%ROWTYPE;
  v_task_count integer;
BEGIN
  IF coalesce(jsonb_typeof(p_plan_data),'') <> 'object'
     OR coalesce(p_plan_data->>'version','') <> '2'
     OR coalesce((p_plan_data->>'scheduleVersion')::integer,0) <> 3 THEN
    RAISE EXCEPTION 'Unsupported Zenneet learning programme version';
  END IF;
  IF coalesce(jsonb_typeof(p_plan_data->'chapterRoadmap'),'') <> 'array'
     OR jsonb_array_length(p_plan_data->'chapterRoadmap')=0 THEN
    RAISE EXCEPTION 'The learning programme needs a chapter roadmap';
  END IF;
  IF coalesce(jsonb_typeof(p_plan_data->'tasks'),'') <> 'array'
     OR jsonb_array_length(p_plan_data->'tasks')=0 THEN
    RAISE EXCEPTION 'The learning programme needs scheduled missions';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_plan_data->'chapterRoadmap') item
    WHERE coalesce(item->>'id','')='' OR coalesce(item->>'name','')=''
      OR coalesce(item->>'learningSubject','') NOT IN ('Physics','Chemistry','Botany','Zoology')
  ) THEN
    RAISE EXCEPTION 'The chapter route contains an invalid subject or chapter';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_plan_data->'tasks') item
    WHERE coalesce(item->>'id','')=''
      OR coalesce(item->>'type','') NOT IN ('study','chapter_mastery','chapter_test','part_test','full_mock')
  ) THEN
    RAISE EXCEPTION 'The mission list contains an unsupported task';
  END IF;

  SELECT * INTO v_plan
  FROM public.student_backlog_plans
  WHERE user_id=v_user_id AND status='active'
  ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No active preparation programme is available to recalibrate'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.student_backlog_profiles p
    WHERE p.user_id=v_user_id AND p.active_plan_id=v_plan.id
      AND p.baseline_completed_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Complete your baseline diagnostic before recalibrating';
  END IF;

  v_task_count := jsonb_array_length(p_plan_data->'tasks');
  IF v_task_count > greatest(1,(v_plan.exam_date-current_date)*8) THEN
    RAISE EXCEPTION 'The recalibrated programme contains too many missions for the remaining exam window';
  END IF;

  UPDATE public.student_backlog_plans
  SET plan_data=p_plan_data,updated_at=now()
  WHERE id=v_plan.id AND user_id=v_user_id AND status='active';

  RETURN jsonb_build_object(
    'updated',true,'planId',v_plan.id,'taskCount',v_task_count,
    'scheduleVersion',3,'keptPlanIdentity',true
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.update_my_active_backlog_plan(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_my_active_backlog_plan(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.create_my_weekly_assessment(p_task_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := private.require_permanent_student();
  v_plan public.student_backlog_plans%ROWTYPE;
  v_task jsonb;
  v_tasks jsonb;
  v_test public.neet_tests%ROWTYPE;
  v_test_id uuid;
  v_title text;
  v_question_ids text[];
  v_slugs text[];
  v_chapter_ids text[];
  v_question_count integer;
  v_duration integer;
  v_questions jsonb;
  v_is_existing boolean := false;
BEGIN
  IF coalesce(p_task_id,'')='' OR length(p_task_id)>120 THEN
    RAISE EXCEPTION 'Invalid weekly assessment task';
  END IF;

  SELECT * INTO v_plan
  FROM public.student_backlog_plans
  WHERE user_id=v_user_id AND status='active'
  ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND OR v_plan.plan_data->>'version'<>'2'
     OR coalesce((v_plan.plan_data->>'scheduleVersion')::integer,0)<>3 THEN
    RAISE EXCEPTION 'An active Zenneet preparation programme is required';
  END IF;

  SELECT value INTO v_task
  FROM jsonb_array_elements(v_plan.plan_data->'tasks') AS items(value)
  WHERE value->>'id'=p_task_id;
  IF v_task IS NULL OR v_task->>'type'<>'part_test'
     OR coalesce(v_task->>'assessmentKind','')<>'weekly_cumulative'
     OR coalesce((v_task->>'weekly')::boolean,false) IS NOT TRUE THEN
    RAISE EXCEPTION 'This is not a scheduled Sunday cumulative assessment';
  END IF;
  IF coalesce((v_task->>'date')::date,current_date)>current_date THEN
    RAISE EXCEPTION 'This weekly assessment is not due yet';
  END IF;

  SELECT * INTO v_test
  FROM public.neet_tests
  WHERE user_id=v_user_id AND backlog_task_id=p_task_id
    AND test_purpose='backlog_scheduled_test'
  ORDER BY started_at DESC LIMIT 1;

  IF FOUND THEN
    v_is_existing := true;
    IF v_test.is_submitted THEN
      RETURN jsonb_build_object('ready',true,'alreadySubmitted',true,'testId',v_test.id,
        'taskId',p_task_id,'title',v_test.title);
    END IF;
    v_test_id := v_test.id;
    v_question_ids := v_test.question_ids;
    v_title := v_test.title;
    v_duration := v_test.duration_minutes;
  ELSE
    WITH completed AS (
      SELECT DISTINCT c.chapter_id,c.learning_subject,c.bank_subject,c.bank_slugs
      FROM public.student_backlog_chapter_states c
      JOIN jsonb_array_elements(v_plan.plan_data->'chapterRoadmap') route(item)
        ON route.item->>'id'=c.chapter_id
      WHERE c.user_id=v_user_id AND c.mastered_at IS NOT NULL
        AND coalesce((route.item->>'completed')::boolean,false)=true
        AND coalesce(array_length(c.bank_slugs,1),0)>0
    ),
    candidates AS (
      SELECT DISTINCT q.id,completed.chapter_id,completed.learning_subject
      FROM completed
      JOIN public.question_bank q ON q.subject=completed.bank_subject
        AND q.chapter_slug=ANY(completed.bank_slugs)
      WHERE q.is_active=true AND q.exam_source='NEET'
        AND upper(coalesce(q.correct_option,q.correct_answer_value,'')) NOT IN ('','UNKNOWN')
        AND (q.question_type IN ('single','integer','numerical')
          OR q.answer_format IN ('SINGLE_CHOICE','INTEGER','NUMERICAL'))
    ),
    chapter_ranked AS (
      SELECT id,chapter_id,learning_subject,
        row_number() OVER(PARTITION BY chapter_id ORDER BY random()) AS chapter_rank
      FROM candidates
    ),
    subject_ranked AS (
      SELECT id,chapter_id,learning_subject,
        row_number() OVER(PARTITION BY learning_subject ORDER BY random()) AS subject_rank
      FROM chapter_ranked WHERE chapter_rank<=5
    )
    SELECT array_agg(id::text ORDER BY learning_subject,subject_rank)
    INTO v_question_ids
    FROM subject_ranked WHERE subject_rank<=45;

    SELECT array_agg(DISTINCT c.chapter_id ORDER BY c.chapter_id),
           array_agg(DISTINCT slug ORDER BY slug)
    INTO v_chapter_ids,v_slugs
    FROM public.student_backlog_chapter_states c
    JOIN jsonb_array_elements(v_plan.plan_data->'chapterRoadmap') route(item)
      ON route.item->>'id'=c.chapter_id
    CROSS JOIN LATERAL unnest(c.bank_slugs) AS slug
    WHERE c.user_id=v_user_id AND c.mastered_at IS NOT NULL
      AND coalesce((route.item->>'completed')::boolean,false)=true;

    v_question_count := coalesce(cardinality(v_question_ids),0);
    IF v_question_count < 5 THEN
      RETURN jsonb_build_object('ready',false,'taskId',p_task_id,
        'reason','Complete and pass more chapter mastery checks before the first cumulative test. Sunday is also your protected catch-up and revision day.');
    END IF;

    v_title := coalesce(v_task->>'title','Sunday cumulative NEET assessment');
    v_duration := greatest(15,least(180,v_question_count*2));
    v_test_id := gen_random_uuid();

    SELECT coalesce(jsonb_agg(
      CASE WHEN task->>'id'=p_task_id THEN task || jsonb_build_object(
        'chapterSlugs',to_jsonb(coalesce(v_slugs,ARRAY[]::text[])),
        'completedChapterIds',to_jsonb(coalesce(v_chapter_ids,ARRAY[]::text[])),
        'questionTarget',v_question_count,'durationMinutes',v_duration,
        'scheduledStartTime','10:00','weeklySnapshotAt',now())
      ELSE task END ORDER BY ord),'[]'::jsonb)
    INTO v_tasks
    FROM jsonb_array_elements(v_plan.plan_data->'tasks') WITH ORDINALITY AS items(task,ord);

    UPDATE public.student_backlog_plans
    SET plan_data=jsonb_set(plan_data,'{tasks}',v_tasks,true),updated_at=now()
    WHERE id=v_plan.id AND user_id=v_user_id;

    INSERT INTO public.neet_tests(
      id,user_id,title,mode,subject,selected_chapters,question_ids,
      duration_minutes,is_submitted,started_at,test_purpose,backlog_task_id
    ) VALUES (
      v_test_id,v_user_id,v_title,'custom','All',coalesce(v_slugs,ARRAY[]::text[]),
      v_question_ids,v_duration,false,now(),'backlog_scheduled_test',p_task_id
    );
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id',q.id,'question_code',q.question_code,'exam_source',q.exam_source,
    'subject',q.subject,'chapter_name',q.chapter_name,'chapter_slug',q.chapter_slug,
    'year',q.year,'paper_slug',q.paper_slug,'difficulty',initcap(q.difficulty),
    'question_type',q.question_type,'question_text',q.question_text,
    'question_html',q.question_html,'images',q.images,
    'visual_assets',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id',qi.id,'storage_bucket',qi.storage_bucket,'storage_path',qi.storage_path,
      'mime_type',qi.mime_type,'width',qi.width,'height',qi.height,'is_available',qi.is_available
    ) ORDER BY qi.created_at) FROM public.question_images qi
      WHERE qi.question_id=q.id AND qi.is_available=true),'[]'::jsonb),
    'options',coalesce((SELECT jsonb_object_agg(o.option_key,
      coalesce(nullif(o.option_html,''),o.option_text) ORDER BY o.sort_order)
      FROM public.question_options o WHERE o.question_id=q.id),'{}'::jsonb)
  ) ORDER BY array_position(v_question_ids,q.id::text)),'[]'::jsonb)
  INTO v_questions
  FROM public.question_bank q WHERE q.id::text=ANY(v_question_ids);

  RETURN jsonb_build_object(
    'ready',true,'alreadyCreated',v_is_existing,'testId',v_test_id,
    'questionCount',coalesce(cardinality(v_question_ids),0),
    'durationMinutes',v_duration,'questions',v_questions,'title',v_title,
    'taskId',p_task_id,'testPurpose','backlog_scheduled_test',
    'weeklySnapshot',jsonb_build_object(
      'chapterIds',to_jsonb(coalesce(v_chapter_ids,ARRAY[]::text[])),
      'chapterSlugs',to_jsonb(coalesce(v_slugs,ARRAY[]::text[]))
    )
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.create_my_weekly_assessment(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_my_weekly_assessment(text) TO authenticated;

NOTIFY pgrst, 'reload schema';
