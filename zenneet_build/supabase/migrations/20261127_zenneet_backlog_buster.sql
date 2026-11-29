CREATE TABLE IF NOT EXISTS public.student_backlog_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','paused','replaced')),
  target_rank integer NOT NULL CHECK (target_rank BETWEEN 1 AND 1000000),
  target_score integer NOT NULL CHECK (target_score BETWEEN 0 AND 720),
  exam_date date NOT NULL,
  start_date date NOT NULL DEFAULT current_date,
  daily_study_hours numeric(4,1) NOT NULL CHECK (daily_study_hours BETWEEN 1 AND 16),
  current_score integer CHECK (current_score BETWEEN -180 AND 720),
  plan_version integer NOT NULL DEFAULT 1,
  plan_data jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
CREATE INDEX IF NOT EXISTS student_backlog_plans_user_status_idx
  ON public.student_backlog_plans(user_id,status,updated_at DESC);
ALTER TABLE public.student_backlog_plans ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.student_backlog_plans FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.save_my_backlog_plan(
  p_target_rank integer,p_target_score integer,p_exam_date date,p_daily_study_hours numeric,
  p_current_score integer,p_plan_data jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
DECLARE
  v_user_id uuid := private.require_permanent_student();
  v_id uuid;
  v_days integer;
BEGIN
  IF p_target_rank NOT BETWEEN 1 AND 1000000 THEN RAISE EXCEPTION 'Target rank is invalid'; END IF;
  IF p_target_score NOT BETWEEN 0 AND 720 THEN RAISE EXCEPTION 'Target score must be between 0 and 720'; END IF;
  IF p_exam_date<=current_date OR p_exam_date>current_date+interval '400 days' THEN RAISE EXCEPTION 'Choose a future exam date within the next 400 days'; END IF;
  IF p_daily_study_hours<1 OR p_daily_study_hours>16 THEN RAISE EXCEPTION 'Daily study time must be between 1 and 16 hours'; END IF;
  IF p_current_score IS NOT NULL AND p_current_score NOT BETWEEN -180 AND 720 THEN RAISE EXCEPTION 'Current score is invalid'; END IF;
  IF jsonb_typeof(p_plan_data)<>'object' OR jsonb_typeof(p_plan_data->'weeks')<>'array'
     OR jsonb_typeof(p_plan_data->'tasks')<>'array' OR jsonb_array_length(p_plan_data->'tasks')=0 THEN
    RAISE EXCEPTION 'The generated plan is incomplete';
  END IF;
  v_days := p_exam_date-current_date;
  IF jsonb_array_length(p_plan_data->'tasks')>v_days*8 THEN RAISE EXCEPTION 'The plan contains too many tasks'; END IF;
  UPDATE public.student_backlog_plans SET status='replaced',updated_at=now()
  WHERE user_id=v_user_id AND status='active';
  INSERT INTO public.student_backlog_plans(user_id,target_rank,target_score,exam_date,start_date,daily_study_hours,current_score,plan_data)
  VALUES(v_user_id,p_target_rank,p_target_score,p_exam_date,current_date,p_daily_study_hours,p_current_score,p_plan_data)
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('id',v_id,'status','active','createdAt',now());
END;
$function$;
REVOKE ALL ON FUNCTION public.save_my_backlog_plan(integer,integer,date,numeric,integer,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_my_backlog_plan(integer,integer,date,numeric,integer,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_active_backlog_plan()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
DECLARE v_user_id uuid := private.require_permanent_student(); v_result jsonb;
BEGIN
  SELECT jsonb_build_object('id',id,'status',status,'targetRank',target_rank,'targetScore',target_score,
    'examDate',exam_date,'startDate',start_date,'dailyStudyHours',daily_study_hours,'currentScore',current_score,
    'planVersion',plan_version,'planData',plan_data,'createdAt',created_at,'updatedAt',updated_at)
  INTO v_result FROM public.student_backlog_plans
  WHERE user_id=v_user_id AND status='active' ORDER BY created_at DESC LIMIT 1;
  RETURN coalesce(v_result,'null'::jsonb);
END;
$function$;
REVOKE ALL ON FUNCTION public.get_my_active_backlog_plan() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_my_active_backlog_plan() TO authenticated;

CREATE OR REPLACE FUNCTION public.update_my_backlog_task(p_task_id text,p_completed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
DECLARE
  v_user_id uuid := private.require_permanent_student();
  v_plan public.student_backlog_plans%ROWTYPE;
  v_tasks jsonb;
  v_found boolean := false;
  v_done integer;
  v_total integer;
BEGIN
  IF p_task_id IS NULL OR length(p_task_id)>120 THEN RAISE EXCEPTION 'Invalid task'; END IF;
  SELECT * INTO v_plan FROM public.student_backlog_plans
  WHERE user_id=v_user_id AND status='active' ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No active Backlog Buster plan'; END IF;
  SELECT coalesce(jsonb_agg(CASE WHEN task->>'id'=p_task_id THEN
    (task-'completedAt'-'completed')||jsonb_build_object('completed',p_completed,
      'completedAt',CASE WHEN p_completed THEN to_jsonb(now()) ELSE 'null'::jsonb END)
    ELSE task END ORDER BY ord),'[]'::jsonb),bool_or(task->>'id'=p_task_id)
  INTO v_tasks,v_found
  FROM jsonb_array_elements(v_plan.plan_data->'tasks') WITH ORDINALITY AS t(task,ord);
  IF NOT coalesce(v_found,false) THEN RAISE EXCEPTION 'Task not found in your active plan'; END IF;
  v_done := (SELECT count(*) FROM jsonb_array_elements(v_tasks) t WHERE (t->>'completed')::boolean IS TRUE);
  v_total := jsonb_array_length(v_tasks);
  UPDATE public.student_backlog_plans SET plan_data=jsonb_set(plan_data,'{tasks}',v_tasks,true),updated_at=now(),
    status=CASE WHEN v_done=v_total THEN 'completed' ELSE 'active' END,
    completed_at=CASE WHEN v_done=v_total THEN now() ELSE NULL END WHERE id=v_plan.id;
  RETURN jsonb_build_object('completedTasks',v_done,'totalTasks',v_total,'progressPercent',round(100.0*v_done/nullif(v_total,0),1));
END;
$function$;
REVOKE ALL ON FUNCTION public.update_my_backlog_task(text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.update_my_backlog_task(text,boolean) TO authenticated;
NOTIFY pgrst,'reload schema';
