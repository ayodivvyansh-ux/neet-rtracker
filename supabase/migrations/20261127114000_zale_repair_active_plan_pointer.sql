-- Restore the profile pointer for existing active programmes. The plan row remains
-- the same; this only makes the student's active_plan_id consistent with it so
-- authenticated recalibration can update the plan in place.
WITH latest_active AS (
  SELECT DISTINCT ON (user_id) user_id,id
  FROM public.student_backlog_plans
  WHERE status='active'
  ORDER BY user_id,created_at DESC
)
UPDATE public.student_backlog_profiles p
SET active_plan_id=latest_active.id,
    updated_at=now()
FROM latest_active
WHERE p.user_id=latest_active.user_id
  AND p.active_plan_id IS NULL
  AND p.baseline_completed_at IS NOT NULL;
