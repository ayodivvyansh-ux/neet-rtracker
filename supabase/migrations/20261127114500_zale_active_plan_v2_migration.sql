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
    WHERE coalesce(item->>'id','')=''
      OR coalesce(item->>'name','')=''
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
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No active preparation programme is available to recalibrate'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.student_backlog_profiles p
    WHERE p.user_id=v_user_id
      AND p.active_plan_id=v_plan.id
      AND p.baseline_completed_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Complete your baseline diagnostic before recalibrating';
  END IF;

  v_task_count := jsonb_array_length(p_plan_data->'tasks');
  IF v_task_count > greatest(1,(v_plan.exam_date-current_date)*8) THEN
    RAISE EXCEPTION 'The recalibrated programme contains too many missions for the remaining exam window';
  END IF;

  UPDATE public.student_backlog_plans
  SET plan_data=p_plan_data, plan_version=2, updated_at=now()
  WHERE id=v_plan.id AND user_id=v_user_id AND status='active';

  RETURN jsonb_build_object(
    'updated',true,'planId',v_plan.id,'taskCount',v_task_count,
    'scheduleVersion',3,'planVersion',2,'keptPlanIdentity',true
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.update_my_active_backlog_plan(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_my_active_backlog_plan(jsonb) TO authenticated;
NOTIFY pgrst, 'reload schema';
