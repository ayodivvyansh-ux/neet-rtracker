-- Create plan-owned Sunday cumulative assessments at 06:30 Asia/Kolkata.
-- This uses pg_cron already installed on the connected project; no paid AI service is involved.

CREATE OR REPLACE FUNCTION private.process_due_weekly_assessments()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_student record;
  v_task_id text;
  v_result jsonb;
  v_created integer := 0;
BEGIN
  FOR v_student IN
    SELECT p.user_id, plan.plan_data
    FROM public.student_backlog_profiles p
    JOIN public.student_backlog_plans plan
      ON plan.id = p.active_plan_id
     AND plan.user_id = p.user_id
    WHERE p.baseline_completed_at IS NOT NULL
      AND plan.status = 'active'
      AND plan.plan_data->>'version' = '2'
      AND coalesce((plan.plan_data->>'scheduleVersion')::integer,0) = 3
  LOOP
    v_task_id := NULL;

    SELECT item->>'id'
    INTO v_task_id
    FROM jsonb_array_elements(coalesce(v_student.plan_data->'tasks','[]'::jsonb)) AS tasks(item)
    WHERE item->>'type' = 'part_test'
      AND item->>'assessmentKind' = 'weekly_cumulative'
      AND coalesce((item->>'weekly')::boolean,false) = true
      AND coalesce((item->>'completed')::boolean,false) = false
      AND coalesce((item->>'date')::date,current_date) = current_date
    ORDER BY coalesce((item->>'date')::date,current_date)
    LIMIT 1;

    IF v_task_id IS NULL THEN
      CONTINUE;
    END IF;

    -- Reuse the authenticated, user-scoped and idempotent assessment RPC.
    PERFORM set_config('request.jwt.claim.sub', v_student.user_id::text, true);
    PERFORM set_config(
      'request.jwt.claims',
      jsonb_build_object(
        'sub',v_student.user_id::text,
        'role','authenticated',
        'is_anonymous',false
      )::text,
      true
    );

    BEGIN
      v_result := public.create_my_weekly_assessment(v_task_id);
      IF coalesce((v_result->>'ready')::boolean,false) THEN
        v_created := v_created + 1;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'Weekly Zenneet assessment skipped for student %: %',
        v_student.user_id, SQLERRM;
    END;
  END LOOP;

  RETURN v_created;
END;
$function$;

REVOKE ALL ON FUNCTION private.process_due_weekly_assessments() FROM PUBLIC, anon, authenticated;

DO $schedule$
DECLARE
  v_existing bigint;
BEGIN
  SELECT jobid INTO v_existing
  FROM cron.job
  WHERE jobname = 'zenneet-sunday-cumulative-assessments'
  LIMIT 1;

  IF v_existing IS NOT NULL THEN
    PERFORM cron.unschedule(v_existing);
  END IF;

  PERFORM cron.schedule(
    'zenneet-sunday-cumulative-assessments',
    '0 1 * * 0',
    'select private.process_due_weekly_assessments();'
  );
END;
$schedule$;
