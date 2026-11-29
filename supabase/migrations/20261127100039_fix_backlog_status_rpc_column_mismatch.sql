-- Keep the Backlog Buster status RPC aligned with the current profile schema.
-- The profile table stores current_state; legacy current_status and
-- class11_completion/class12_completion columns do not exist in this schema.

CREATE OR REPLACE FUNCTION public.get_my_backlog_status()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := private.require_permanent_student();
  v_profile jsonb;
  v_baseline jsonb;
  v_plan jsonb;
BEGIN
  SELECT jsonb_build_object(
    'targetRank', target_rank,
    'targetScore', target_score,
    'examDate', exam_date,
    'dailyStudyHours', daily_study_hours,
    'currentState', current_state,
    'currentStatus', current_state,
    'baselineTestId', baseline_test_id,
    'baselineScore', baseline_score,
    'baselineMaxScore', baseline_max_score,
    'baselineSubjectScores', baseline_subject_scores,
    'baselineCompletedAt', baseline_completed_at,
    'activePlanId', active_plan_id,
    'planGeneratedAt', plan_generated_at,
    'lastAiReviewAt', last_ai_review_at
  )
  INTO v_profile
  FROM public.student_backlog_profiles
  WHERE user_id = v_user_id;

  SELECT jsonb_build_object(
    'id', id,
    'testId', test_id,
    'rawScore', raw_score,
    'maxRawScore', max_raw_score,
    'estimatedScore720', estimated_score_720,
    'subjectScores', subject_scores,
    'correct', correct_count,
    'incorrect', incorrect_count,
    'unattempted', unattempted_count,
    'confidence', confidence,
    'completedAt', completed_at
  )
  INTO v_baseline
  FROM public.student_backlog_baseline_assessments
  WHERE user_id = v_user_id
  ORDER BY completed_at DESC
  LIMIT 1;

  SELECT jsonb_build_object(
    'id', id,
    'status', status,
    'targetRank', target_rank,
    'targetScore', target_score,
    'examDate', exam_date,
    'startDate', start_date,
    'dailyStudyHours', daily_study_hours,
    'currentScore', current_score,
    'planVersion', plan_version,
    'planData', plan_data,
    'createdAt', created_at,
    'updatedAt', updated_at
  )
  INTO v_plan
  FROM public.student_backlog_plans
  WHERE user_id = v_user_id
    AND status IN ('active', 'completed')
  ORDER BY created_at DESC
  LIMIT 1;

  RETURN jsonb_build_object(
    'setupComplete', v_profile IS NOT NULL,
    'baselineComplete', v_baseline IS NOT NULL,
    'profile', coalesce(v_profile, 'null'::jsonb),
    'baseline', coalesce(v_baseline, 'null'::jsonb),
    'activePlan', coalesce(v_plan, 'null'::jsonb)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_my_backlog_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_backlog_status() TO authenticated;

NOTIFY pgrst, 'reload schema';
