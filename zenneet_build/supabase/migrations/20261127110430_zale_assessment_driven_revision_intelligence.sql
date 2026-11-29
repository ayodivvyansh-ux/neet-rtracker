-- ZALE assessment feedback: evidence-based weak/strong classification and revision scheduling.

ALTER TABLE public.student_backlog_chapter_states
  ADD COLUMN IF NOT EXISTS assessment_accuracy numeric,
  ADD COLUMN IF NOT EXISTS assessment_attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_assessed_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_assessment_test_id uuid,
  ADD COLUMN IF NOT EXISTS revision_priority text,
  ADD COLUMN IF NOT EXISTS next_revision_date date,
  ADD COLUMN IF NOT EXISTS revision_interval_days integer;

DO $constraints$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.student_backlog_chapter_states'::regclass
      AND conname='student_backlog_chapter_states_assessment_accuracy_check'
  ) THEN
    ALTER TABLE public.student_backlog_chapter_states
      ADD CONSTRAINT student_backlog_chapter_states_assessment_accuracy_check
      CHECK (assessment_accuracy IS NULL OR assessment_accuracy BETWEEN 0 AND 100);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.student_backlog_chapter_states'::regclass
      AND conname='student_backlog_chapter_states_assessment_attempts_check'
  ) THEN
    ALTER TABLE public.student_backlog_chapter_states
      ADD CONSTRAINT student_backlog_chapter_states_assessment_attempts_check
      CHECK (assessment_attempts >= 0);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.student_backlog_chapter_states'::regclass
      AND conname='student_backlog_chapter_states_revision_priority_check'
  ) THEN
    ALTER TABLE public.student_backlog_chapter_states
      ADD CONSTRAINT student_backlog_chapter_states_revision_priority_check
      CHECK (revision_priority IS NULL OR revision_priority IN ('high','normal','low'));
  END IF;
END;
$constraints$;

CREATE INDEX IF NOT EXISTS student_backlog_chapter_states_revision_due_idx
  ON public.student_backlog_chapter_states(user_id,next_revision_date)
  WHERE next_revision_date IS NOT NULL;

COMMENT ON COLUMN public.student_backlog_chapter_states.assessment_accuracy IS
  'Latest chapter accuracy from a scheduled or cumulative CBT assessment; distinct from mastery gate accuracy.';
COMMENT ON COLUMN public.student_backlog_chapter_states.revision_priority IS
  'Deterministic revision priority: high for low accuracy with >=3 attempts, normal for incomplete evidence, low for strong retention.';

-- Recreate the weekly assessment generator with per-chapter coverage (up to five
-- fresh questions per mastered chapter, capped at 45 per subject / 180 total).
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
  WHERE user_id=v_user_id
    AND backlog_task_id=p_task_id
    AND test_purpose='backlog_scheduled_test'
  ORDER BY started_at DESC
  LIMIT 1;

  IF FOUND THEN
    v_is_existing := true;
    IF v_test.is_submitted THEN
      RETURN jsonb_build_object(
        'ready',true,'alreadySubmitted',true,'testId',v_test.id,
        'taskId',p_task_id,'title',v_test.title
      );
    END IF;
    v_test_id := v_test.id;
    v_question_ids := v_test.question_ids;
    v_title := v_test.title;
    v_duration := v_test.duration_minutes;
  ELSE
    WITH completed AS (
      SELECT DISTINCT
        c.chapter_id,c.learning_subject,c.bank_subject,c.bank_slugs
      FROM public.student_backlog_chapter_states c
      JOIN jsonb_array_elements(v_plan.plan_data->'chapterRoadmap') route(item)
        ON route.item->>'id'=c.chapter_id
      WHERE c.user_id=v_user_id
        AND c.mastered_at IS NOT NULL
        AND coalesce((route.item->>'completed')::boolean,false)=true
        AND coalesce(array_length(c.bank_slugs,1),0)>0
    ),
    candidates AS (
      SELECT DISTINCT q.id,completed.chapter_id,completed.learning_subject
      FROM completed
      JOIN public.question_bank q
        ON q.subject=completed.bank_subject
       AND q.chapter_slug=ANY(completed.bank_slugs)
      WHERE q.is_active=true
        AND q.exam_source='NEET'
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
      FROM chapter_ranked
      WHERE chapter_rank<=5
    )
    SELECT array_agg(id::text ORDER BY learning_subject,subject_rank)
    INTO v_question_ids
    FROM subject_ranked
    WHERE subject_rank<=45;

    SELECT array_agg(DISTINCT c.chapter_id ORDER BY c.chapter_id),
           array_agg(DISTINCT slug ORDER BY slug)
    INTO v_chapter_ids,v_slugs
    FROM public.student_backlog_chapter_states c
    JOIN jsonb_array_elements(v_plan.plan_data->'chapterRoadmap') route(item)
      ON route.item->>'id'=c.chapter_id
    CROSS JOIN LATERAL unnest(c.bank_slugs) AS slug
    WHERE c.user_id=v_user_id
      AND c.mastered_at IS NOT NULL
      AND coalesce((route.item->>'completed')::boolean,false)=true;

    v_question_count := coalesce(cardinality(v_question_ids),0);
    IF v_question_count < 5 THEN
      RETURN jsonb_build_object(
        'ready',false,'taskId',p_task_id,
        'reason','Complete and pass at least one chapter mastery check before the first cumulative test. Sunday is also your protected catch-up and revision day.'
      );
    END IF;

    v_title := coalesce(v_task->>'title','Sunday cumulative NEET assessment');
    v_duration := greatest(15,least(180,v_question_count*2));
    v_test_id := gen_random_uuid();

    SELECT coalesce(jsonb_agg(
      CASE WHEN task->>'id'=p_task_id THEN
        task || jsonb_build_object(
          'chapterSlugs',to_jsonb(coalesce(v_slugs,ARRAY[]::text[])),
          'completedChapterIds',to_jsonb(coalesce(v_chapter_ids,ARRAY[]::text[])),
          'questionTarget',v_question_count,
          'durationMinutes',v_duration,
          'scheduledStartTime','10:00',
          'weeklySnapshotAt',now()
        )
      ELSE task END ORDER BY ord
    ),'[]'::jsonb)
    INTO v_tasks
    FROM jsonb_array_elements(v_plan.plan_data->'tasks') WITH ORDINALITY AS items(task,ord);

    UPDATE public.student_backlog_plans
    SET plan_data=jsonb_set(plan_data,'{tasks}',v_tasks,true),updated_at=now()
    WHERE id=v_plan.id AND user_id=v_user_id;

    INSERT INTO public.neet_tests(
      id,user_id,title,mode,subject,selected_chapters,question_ids,
      duration_minutes,is_submitted,started_at,test_purpose,backlog_task_id
    ) VALUES(
      v_test_id,v_user_id,v_title,'custom','All',
      coalesce(v_slugs,ARRAY[]::text[]),v_question_ids,
      v_duration,false,now(),'backlog_scheduled_test',p_task_id
    );
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id',q.id,'question_code',q.question_code,'exam_source',q.exam_source,
    'subject',q.subject,'chapter_name',q.chapter_name,'chapter_slug',q.chapter_slug,
    'year',q.year,'paper_slug',q.paper_slug,'difficulty',initcap(q.difficulty),
    'question_type',q.question_type,'question_text',q.question_text,
    'question_html',q.question_html,'images',q.images,
    'visual_assets',coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id',qi.id,'storage_bucket',qi.storage_bucket,'storage_path',qi.storage_path,
        'mime_type',qi.mime_type,'width',qi.width,'height',qi.height,'is_available',qi.is_available
      ) ORDER BY qi.created_at)
      FROM public.question_images qi
      WHERE qi.question_id=q.id AND qi.is_available=true
    ),'[]'::jsonb),
    'options',coalesce((
      SELECT jsonb_object_agg(o.option_key,coalesce(nullif(o.option_html,''),o.option_text) ORDER BY o.sort_order)
      FROM public.question_options o WHERE o.question_id=q.id
    ),'{}'::jsonb)
  ) ORDER BY array_position(v_question_ids,q.id::text)),'[]'::jsonb)
  INTO v_questions
  FROM public.question_bank q
  WHERE q.id::text=ANY(v_question_ids);

  RETURN jsonb_build_object(
    'ready',true,'alreadyCreated',v_is_existing,
    'testId',v_test_id,'questionCount',coalesce(cardinality(v_question_ids),0),
    'durationMinutes',v_duration,'questions',v_questions,
    'title',v_title,'taskId',p_task_id,'testPurpose','backlog_scheduled_test',
    'weeklySnapshot',jsonb_build_object(
      'chapterIds',to_jsonb(coalesce(v_chapter_ids,ARRAY[]::text[])),
      'chapterSlugs',to_jsonb(coalesce(v_slugs,ARRAY[]::text[]))
    )
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.complete_my_backlog_test_task(p_task_id text,p_test_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := private.require_permanent_student();
  v_plan public.student_backlog_plans%ROWTYPE;
  v_test public.neet_tests%ROWTYPE;
  v_result public.neet_test_results%ROWTYPE;
  v_task jsonb;
  v_tasks jsonb;
  v_done integer;
  v_total integer;
  v_next text;
  v_chapter record;
  v_attempts integer;
  v_correct integer;
  v_accuracy numeric;
  v_priority text;
  v_interval integer;
  v_due_date date;
  v_revision_id text;
  v_revision_count integer := 0;
  v_revision_task jsonb;
BEGIN
  SELECT * INTO v_test
  FROM public.neet_tests
  WHERE id=p_test_id AND user_id=v_user_id AND is_submitted=true
    AND test_purpose='backlog_scheduled_test' AND backlog_task_id=p_task_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Submit the exact scheduled assessment from your NCERT plan before completing this task';
  END IF;

  SELECT * INTO v_result
  FROM public.neet_test_results
  WHERE test_id=p_test_id AND user_id=v_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'The submitted test result is not available yet'; END IF;

  SELECT * INTO v_plan
  FROM public.student_backlog_plans
  WHERE user_id=v_user_id AND status='active'
  ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No active recovery plan'; END IF;

  SELECT value INTO v_task
  FROM jsonb_array_elements(v_plan.plan_data->'tasks') AS items(value)
  WHERE value->>'id'=p_task_id;
  IF v_task IS NULL OR v_task->>'type' NOT IN ('chapter_test','part_test','full_mock') THEN
    RAISE EXCEPTION 'The selected task is not a scheduled NEET assessment';
  END IF;
  IF v_test.title IS DISTINCT FROM v_task->>'title' THEN
    RAISE EXCEPTION 'This test title does not match the scheduled task';
  END IF;
  IF coalesce(v_task->>'date',current_date::text)>current_date::text THEN
    RAISE EXCEPTION 'This assessment is scheduled for a future date';
  END IF;
  IF coalesce(v_task->>'type','')='full_mock' AND v_test.mode<>'fresh' THEN
    RAISE EXCEPTION 'The scheduled full mock was not submitted in full-syllabus mode';
  END IF;
  IF coalesce(v_task->>'type','')<>'full_mock'
     AND NOT (v_test.selected_chapters @> ARRAY(SELECT jsonb_array_elements_text(v_task->'chapterSlugs'))) THEN
    RAISE EXCEPTION 'The submitted test did not cover the scheduled NCERT chapter set';
  END IF;

  SELECT coalesce(jsonb_agg(
    CASE WHEN task->>'id'=p_task_id THEN
      task || jsonb_build_object(
        'completed',true,'completedAt',now(),'score',v_result.total_score,
        'accuracy',v_result.accuracy,'correctCount',v_result.correct_count,
        'incorrectCount',v_result.incorrect_count,'unattemptedCount',v_result.unattempted_count,
        'testId',p_test_id
      )
    ELSE task END ORDER BY ord
  ),'[]'::jsonb)
  INTO v_tasks
  FROM jsonb_array_elements(v_plan.plan_data->'tasks') WITH ORDINALITY AS items(task,ord);

  -- At least three graded responses are required before a chapter can be labelled
  -- weak or strong. Smaller samples stay in the normal weekly review cycle.
  IF coalesce(v_task->>'assessmentKind','')='weekly_cumulative'
     OR coalesce(v_task->>'revisionKind','') IN ('weak_sunday_revisit','weekly_consolidation','monthly_strong_recall') THEN
    FOR v_chapter IN
      SELECT
        c.chapter_id,c.learning_subject,c.chapter_name,c.bank_subject,c.bank_slugs,
        count(*) FILTER(WHERE a.status IN ('correct','incorrect'))::integer AS attempts,
        count(*) FILTER(WHERE a.status='correct')::integer AS correct
      FROM public.student_backlog_chapter_states c
      JOIN public.question_bank q
        ON q.subject=c.bank_subject AND q.chapter_slug=ANY(c.bank_slugs)
      JOIN public.neet_question_attempts a
        ON a.question_id=q.id::text
       AND a.test_id=p_test_id
       AND a.user_id=v_user_id
      WHERE c.user_id=v_user_id
      GROUP BY c.chapter_id,c.learning_subject,c.chapter_name,c.bank_subject,c.bank_slugs
      HAVING count(*) FILTER(WHERE a.status IN ('correct','incorrect')) > 0
    LOOP
      v_attempts := v_chapter.attempts;
      v_correct := v_chapter.correct;
      v_accuracy := round(100.0*v_correct/nullif(v_attempts,0),1);
      IF v_attempts >= 3 AND v_accuracy < 60 THEN
        v_priority := 'high';
        v_interval := 7;
      ELSIF v_attempts >= 3 AND v_accuracy >= 85 THEN
        v_priority := 'low';
        v_interval := 30;
      ELSE
        v_priority := 'normal';
        v_interval := 7;
      END IF;

      IF v_interval=30 THEN
        v_due_date := current_date + 30;
        v_due_date := v_due_date + ((7 - extract(dow FROM v_due_date)::integer) % 7);
      ELSE
        v_due_date := current_date + (7 - extract(dow FROM current_date)::integer);
        IF v_due_date <= current_date THEN v_due_date := current_date + 7; END IF;
      END IF;

      UPDATE public.student_backlog_chapter_states
      SET assessment_accuracy=v_accuracy,
          assessment_attempts=v_attempts,
          last_assessed_at=now(),
          last_assessment_test_id=p_test_id,
          revision_priority=v_priority,
          revision_interval_days=v_interval,
          next_revision_date=v_due_date,
          updated_at=now()
      WHERE user_id=v_user_id AND chapter_id=v_chapter.chapter_id;

      IF v_due_date <= v_plan.exam_date AND coalesce(array_length(v_chapter.bank_slugs,1),0)>0 THEN
        v_revision_id := 'revision-'||v_chapter.chapter_id||'-'||to_char(v_due_date,'YYYYMMDD');
        IF NOT EXISTS (
          SELECT 1 FROM jsonb_array_elements(v_tasks) AS current_task(item)
          WHERE item->>'id'=v_revision_id
        ) THEN
          v_revision_task := jsonb_build_object(
            'id',v_revision_id,
            'type','chapter_test',
            'title',CASE
              WHEN v_priority='high' THEN 'Mellow follow-up: rebuild '||v_chapter.chapter_name
              WHEN v_priority='low' THEN 'Monthly recall: '||v_chapter.chapter_name
              ELSE 'Consolidate: '||v_chapter.chapter_name
            END,
            'date',v_due_date,
            'week',greatest(1,ceil((v_due_date-current_date)::numeric/7)::integer),
            'chapterId',v_chapter.chapter_id,
            'learningSubject',v_chapter.learning_subject,
            'chapterSlugs',to_jsonb(v_chapter.bank_slugs),
            'questionTarget',least(15,greatest(5,v_attempts)),
            'durationMinutes',30,
            'scheduledStartTime',CASE WHEN v_priority='low' THEN '10:30' ELSE '08:30' END,
            'revisionKind',CASE WHEN v_priority='high' THEN 'weak_sunday_revisit' WHEN v_priority='low' THEN 'monthly_strong_recall' ELSE 'weekly_consolidation' END,
            'revisionPriority',v_priority,
            'sourceAssessmentTestId',p_test_id,
            'completed',false,
            'detail',CASE
              WHEN v_priority='high' THEN 'This chapter scored below 60% with at least three graded questions. Revisit the NCERT concepts, review the mistakes, then complete this targeted retest.'
              WHEN v_priority='low' THEN 'This chapter has shown strong retention. Complete a short monthly recall test to keep it available in long-term memory.'
              ELSE 'The Sunday sample was too small or accuracy was still developing. Revisit the chapter next Sunday and gather more evidence.'
            END
          );
          v_tasks := v_tasks || jsonb_build_array(v_revision_task);
          v_revision_count := v_revision_count + 1;
        END IF;
      END IF;
    END LOOP;
  END IF;

  UPDATE public.student_backlog_plans
  SET plan_data=jsonb_set(plan_data,'{tasks}',v_tasks,true),updated_at=now()
  WHERE id=v_plan.id AND user_id=v_user_id;

  SELECT count(*)::integer INTO v_done
  FROM jsonb_array_elements(v_tasks) AS item
  WHERE coalesce((item->>'completed')::boolean,false)=true;
  v_total := jsonb_array_length(v_tasks);

  SELECT item->>'id' INTO v_next
  FROM jsonb_array_elements(v_plan.plan_data->'chapterRoadmap') WITH ORDINALITY AS items(item,ord)
  WHERE coalesce((item->>'completed')::boolean,false)=false
  ORDER BY ord LIMIT 1;

  RETURN jsonb_build_object(
    'completed',true,'score',v_result.total_score,'accuracy',v_result.accuracy,
    'completedTasks',v_done,'totalTasks',v_total,'nextChapterId',v_next,
    'revisionTasksCreated',v_revision_count
  );
END;
$function$;

-- Expose the assessment feedback fields to the authenticated student's own planner.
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
  FROM public.student_backlog_profiles WHERE user_id=v_user_id;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id',chapter_id,'stream',stream,'learningSubject',learning_subject,
    'book',book,'ncertChapter',ncert_chapter,'name',chapter_name,
    'bankSubject',bank_subject,'bankSlugs',bank_slugs,
    'state',self_reported_state,'diagnosticQuestions',diagnostic_questions,
    'diagnosticCorrect',diagnostic_correct,'diagnosticAccuracy',diagnostic_accuracy,
    'questionsAttempted',questions_attempted,'correctAnswers',correct_answers,
    'lastAttemptedAt',last_attempted_at,'confidenceScore',confidence_score,
    'masteredAt',mastered_at,'masteryAccuracy',mastery_accuracy,
    'masterySessionId',mastery_session_id,
    'assessmentAccuracy',assessment_accuracy,'assessmentAttempts',assessment_attempts,
    'lastAssessedAt',last_assessed_at,'revisionPriority',revision_priority,
    'nextRevisionDate',next_revision_date,'revisionIntervalDays',revision_interval_days
  ) ORDER BY learning_subject,book,ncert_chapter),'[]'::jsonb)
  INTO v_chapters
  FROM public.student_backlog_chapter_states WHERE user_id=v_user_id;

  RETURN jsonb_build_object('profile',v_profile,'chapters',v_chapters,
    'needsDiagnostic',coalesce((v_profile->>'baselineCompletedAt') IS NULL,true));
END;
$function$;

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
    FROM public.student_backlog_chapter_states c WHERE c.user_id=v_user_id
  )
  SELECT count(*),count(*) FILTER(WHERE mastered_at IS NOT NULL),
    count(*) FILTER(WHERE algorithmic_mastery IS NOT NULL),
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
      'assessmentAccuracy',assessment_accuracy,'assessmentAttempts',assessment_attempts,
      'revisionPriority',revision_priority,'nextRevisionDate',next_revision_date,
      'lastAssessedAt',last_assessed_at,
      'lastAttemptedAt',last_attempted_at,'masteredAt',mastered_at
    ) ORDER BY learning_subject,book,ncert_chapter),'[]'::jsonb)
  INTO v_total,v_mastered,v_measured,v_chapters FROM scored;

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
      'revisionRules',jsonb_build_object('weakAccuracyBelow',60,'minimumSampleSize',3,'strongAccuracyAtLeast',85,'weakRevision','next Sunday','strongRevision','monthly'),
      'note','Transparent progress heuristic only. Mastery gates remain controlled by the server-scored chapter assessment. Sunday results set a revision priority only after at least three graded questions.'
    )
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.create_my_weekly_assessment(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_my_weekly_assessment(text) TO authenticated;
REVOKE ALL ON FUNCTION public.complete_my_backlog_test_task(text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_my_backlog_test_task(text,uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.get_my_backlog_intake() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_backlog_intake() TO authenticated;
REVOKE ALL ON FUNCTION public.get_my_backlog_learning_intelligence() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_backlog_learning_intelligence() TO authenticated;

NOTIFY pgrst, 'reload schema';
