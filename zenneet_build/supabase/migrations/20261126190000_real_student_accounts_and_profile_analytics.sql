-- Zenneet: persistent student profile goals and authenticated performance analytics.
-- This migration has already been applied to the connected production project.
-- Security: exposed RPCs require auth.uid(); no answer-key columns are returned.

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS target_exam text NOT NULL DEFAULT 'NEET'
    CHECK (target_exam IN ('NEET','JEE_MAIN')),
  ADD COLUMN IF NOT EXISTS target_year integer,
  ADD COLUMN IF NOT EXISTS target_score integer,
  ADD COLUMN IF NOT EXISTS daily_study_goal_minutes integer NOT NULL DEFAULT 240
    CHECK (daily_study_goal_minutes BETWEEN 15 AND 1440);

CREATE OR REPLACE FUNCTION public.get_my_student_profile()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_result jsonb;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Sign-in required'; END IF;
  SELECT jsonb_build_object(
    'id',p.id,'username',p.username,'displayName',p.display_name,
    'bio',coalesce(p.bio,''),'avatarUrl',p.avatar_url,
    'isDiscoverable',p.is_discoverable,'targetExam',p.target_exam,
    'targetYear',p.target_year,'targetScore',p.target_score,
    'dailyStudyGoalMinutes',p.daily_study_goal_minutes,'createdAt',p.created_at
  ) INTO v_result
  FROM public.user_profiles p WHERE p.id=v_user_id;
  IF v_result IS NULL THEN RAISE EXCEPTION 'Student profile was not found. Please refresh the app.'; END IF;
  RETURN v_result;
END;
$function$;
REVOKE ALL ON FUNCTION public.get_my_student_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_student_profile() TO authenticated;

CREATE OR REPLACE FUNCTION public.save_my_student_profile(
  p_username text,
  p_display_name text,
  p_bio text DEFAULT '',
  p_target_exam text DEFAULT 'NEET',
  p_target_year integer DEFAULT NULL,
  p_target_score integer DEFAULT NULL,
  p_daily_study_goal_minutes integer DEFAULT 240
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_username text := lower(btrim(coalesce(p_username,'')));
  v_display_name text := btrim(coalesce(p_display_name,''));
  v_target_exam text := upper(coalesce(p_target_exam,'NEET'));
  v_bio text := left(btrim(coalesce(p_bio,'')),240);
  v_goal integer := coalesce(p_daily_study_goal_minutes,240);
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Sign-in required'; END IF;
  IF v_username !~ '^[a-z0-9_]{3,24}$' THEN
    RAISE EXCEPTION 'Username must be 3–24 characters using lowercase letters, numbers and underscores';
  END IF;
  IF length(v_display_name)<2 OR length(v_display_name)>40 THEN
    RAISE EXCEPTION 'Display name must be between 2 and 40 characters';
  END IF;
  IF v_target_exam NOT IN ('NEET','JEE_MAIN') THEN RAISE EXCEPTION 'Choose NEET or JEE Main'; END IF;
  IF p_target_year IS NOT NULL AND (p_target_year<2026 OR p_target_year>2040) THEN
    RAISE EXCEPTION 'Target year must be between 2026 and 2040';
  END IF;
  IF p_target_score IS NOT NULL AND (
    p_target_score<0 OR p_target_score > CASE WHEN v_target_exam='NEET' THEN 720 ELSE 300 END
  ) THEN RAISE EXCEPTION 'Target score is outside the selected exam range'; END IF;
  IF v_goal<15 OR v_goal>1440 THEN RAISE EXCEPTION 'Daily goal must be between 15 minutes and 24 hours'; END IF;

  UPDATE public.user_profiles
  SET username=v_username,display_name=v_display_name,bio=v_bio,
      target_exam=v_target_exam,target_year=p_target_year,target_score=p_target_score,
      daily_study_goal_minutes=v_goal,updated_at=now()
  WHERE id=v_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Student profile could not be updated'; END IF;
  RETURN public.get_my_student_profile();
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'That username is already taken. Choose another one.';
END;
$function$;
REVOKE ALL ON FUNCTION public.save_my_student_profile(text,text,text,text,integer,integer,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_my_student_profile(text,text,text,text,integer,integer,integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_student_profile_analytics()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_result jsonb;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Sign-in required to load your student analysis'; END IF;

  WITH raw_attempts AS (
    SELECT q.subject,q.chapter_slug,
      coalesce(nullif(q.chapter_name,''),q.chapter_slug) AS chapter_name,
      coalesce(nullif(upper(q.difficulty),''),'UNKNOWN') AS difficulty,
      a.status,a.answered_at AS attempted_at,NULL::integer AS time_spent_seconds,
      'chapter_quiz'::text AS source
    FROM public.practice_quiz_attempts a
    JOIN public.question_bank q ON q.id=a.question_id
    WHERE a.user_id=v_user_id

    UNION ALL

    SELECT q.subject,q.chapter_slug,
      coalesce(nullif(q.chapter_name,''),q.chapter_slug) AS chapter_name,
      coalesce(nullif(upper(q.difficulty),''),'UNKNOWN') AS difficulty,
      a.status,a.attempted_at,a.time_spent_seconds,'cbt_exam'::text AS source
    FROM public.neet_question_attempts a
    JOIN public.question_bank q ON q.id=CASE
      WHEN a.question_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN a.question_id::uuid ELSE NULL END
    WHERE a.user_id=v_user_id
  ),
  answered AS (
    SELECT * FROM raw_attempts
    WHERE status IN ('correct','incorrect','unattempted','answer_key_unavailable')
  ),
  totals AS (
    SELECT
      count(*) FILTER (WHERE status IN ('correct','incorrect'))::integer AS answered_count,
      count(*) FILTER (WHERE status='correct')::integer AS correct_count,
      count(*) FILTER (WHERE status='incorrect')::integer AS incorrect_count,
      count(*) FILTER (WHERE status='unattempted')::integer AS unattempted_count,
      count(*) FILTER (WHERE status='answer_key_unavailable')::integer AS unknown_key_count,
      coalesce(sum(time_spent_seconds) FILTER (WHERE time_spent_seconds IS NOT NULL),0)::integer AS total_cbt_seconds,
      coalesce(avg(time_spent_seconds) FILTER (WHERE time_spent_seconds>0),0)::numeric AS avg_cbt_seconds
    FROM answered
  ),
  subject_names(subject) AS (VALUES ('PHYSICS'),('CHEMISTRY'),('BOTANY'),('ZOOLOGY')),
  subject_stats AS (
    SELECT s.subject,
      count(a.*) FILTER (WHERE a.status IN ('correct','incorrect','answer_key_unavailable'))::integer AS attempts,
      count(a.*) FILTER (WHERE a.status='correct')::integer AS correct_count,
      count(a.*) FILTER (WHERE a.status='incorrect')::integer AS incorrect_count,
      count(a.*) FILTER (WHERE a.status='unattempted')::integer AS unattempted_count,
      CASE WHEN count(a.*) FILTER (WHERE a.status IN ('correct','incorrect'))=0 THEN 0
        ELSE round(100.0*count(a.*) FILTER (WHERE a.status='correct') /
          count(a.*) FILTER (WHERE a.status IN ('correct','incorrect')),1) END AS accuracy
    FROM subject_names s LEFT JOIN answered a ON a.subject=s.subject
    GROUP BY s.subject
  ),
  chapter_stats AS (
    SELECT subject,chapter_slug,max(chapter_name) AS chapter_name,
      count(*) FILTER (WHERE status IN ('correct','incorrect','answer_key_unavailable'))::integer AS attempts,
      count(*) FILTER (WHERE status='correct')::integer AS correct_count,
      count(*) FILTER (WHERE status='incorrect')::integer AS incorrect_count,
      count(*) FILTER (WHERE status='unattempted')::integer AS unattempted_count,
      CASE WHEN count(*) FILTER (WHERE status IN ('correct','incorrect'))=0 THEN 0
        ELSE round(100.0*count(*) FILTER (WHERE status='correct') /
          count(*) FILTER (WHERE status IN ('correct','incorrect')),1) END AS accuracy
    FROM answered GROUP BY subject,chapter_slug
  ),
  difficulty_stats AS (
    SELECT difficulty,
      count(*) FILTER (WHERE status IN ('correct','incorrect','answer_key_unavailable'))::integer AS attempts,
      count(*) FILTER (WHERE status='correct')::integer AS correct_count,
      count(*) FILTER (WHERE status='incorrect')::integer AS incorrect_count,
      CASE WHEN count(*) FILTER (WHERE status IN ('correct','incorrect'))=0 THEN 0
        ELSE round(100.0*count(*) FILTER (WHERE status='correct') /
          count(*) FILTER (WHERE status IN ('correct','incorrect')),1) END AS accuracy
    FROM answered GROUP BY difficulty
  ),
  daily_counts AS (
    SELECT attempted_at::date AS activity_date,
      count(*) FILTER (WHERE status IN ('correct','incorrect','answer_key_unavailable'))::integer AS attempt_count
    FROM answered
    WHERE attempted_at>=current_date-29 AND attempted_at<current_date+1
    GROUP BY attempted_at::date
  ),
  daily_series AS (
    SELECT d.day::date AS activity_date,coalesce(c.attempt_count,0)::integer AS attempt_count
    FROM generate_series(current_date-29,current_date,interval '1 day') d(day)
    LEFT JOIN daily_counts c ON c.activity_date=d.day::date
  ),
  streak_groups AS (
    SELECT activity_date,activity_date-(row_number() over(order by activity_date))::integer AS streak_group
    FROM daily_counts WHERE attempt_count>0
  ),
  streak_summary AS (
    SELECT coalesce(max(streak_len),0)::integer AS longest_streak,
      coalesce(max(streak_len) FILTER (WHERE last_day>=current_date-1),0)::integer AS current_streak
    FROM (
      SELECT streak_group,count(*)::integer AS streak_len,max(activity_date) AS last_day
      FROM streak_groups GROUP BY streak_group
    ) groups
  ),
  cbt_results AS (
    SELECT r.test_id,r.total_score,r.max_score,r.accuracy,r.correct_count,r.incorrect_count,
      r.unattempted_count,coalesce(t.completed_at,t.started_at) AS completed_at,
      t.title,t.mode,t.subject
    FROM public.neet_test_results r
    JOIN public.neet_tests t ON t.id=r.test_id AND t.user_id=v_user_id
    WHERE r.user_id=v_user_id
  ),
  ranked_results AS (
    SELECT *,row_number() over(order by completed_at desc,test_id desc) AS recency_rank
    FROM cbt_results
  ),
  test_summary AS (
    SELECT count(*)::integer AS completed_tests,
      coalesce(max(total_score),0)::numeric AS best_score,
      coalesce(avg(total_score),0)::numeric AS average_score,
      coalesce(avg(accuracy),0)::numeric AS average_test_accuracy
    FROM cbt_results
  ),
  revision_summary AS (
    SELECT count(*) FILTER (WHERE status='active')::integer AS active_mistakes,
      count(*) FILTER (WHERE status='mastered')::integer AS mastered_mistakes,
      coalesce(sum(wrong_count),0)::integer AS recorded_wrong_answers
    FROM public.practice_mistake_revisions WHERE user_id=v_user_id
  ),
  review_summary AS (
    SELECT count(*)::integer AS review_count,
      count(*) FILTER (WHERE is_correct)::integer AS correct_reviews,
      count(*) FILTER (WHERE NOT is_correct)::integer AS incorrect_reviews
    FROM public.practice_mistake_revision_reviews WHERE user_id=v_user_id
  ),
  hourly_stats AS (
    SELECT extract(hour FROM attempted_at)::integer AS hour,
      count(*) FILTER (WHERE status IN ('correct','incorrect','answer_key_unavailable'))::integer AS attempts
    FROM answered GROUP BY extract(hour FROM attempted_at)::integer
  ),
  recent_activity AS (
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'date',activity_date,'attempts',attempt_count,'dayLabel',to_char(activity_date,'Dy'),
      'isToday',(activity_date=current_date)
    ) ORDER BY activity_date),'[]'::jsonb) AS days,
    count(*) FILTER (WHERE attempt_count>0)::integer AS active_days,
    coalesce(sum(attempt_count),0)::integer AS attempt_count
    FROM daily_series
  ),
  improvement AS (
    SELECT coalesce(avg(accuracy) FILTER (WHERE recency_rank<=5),0)::numeric AS recent_accuracy,
      coalesce(avg(accuracy) FILTER (WHERE recency_rank BETWEEN 6 AND 10),0)::numeric AS previous_accuracy,
      count(*) FILTER (WHERE recency_rank<=5)::integer AS recent_test_count,
      count(*) FILTER (WHERE recency_rank BETWEEN 6 AND 10)::integer AS previous_test_count
    FROM ranked_results
  )
  SELECT jsonb_build_object(
    'overview',jsonb_build_object(
      'totalAnswered',t.answered_count,'correct',t.correct_count,'incorrect',t.incorrect_count,
      'unattempted',t.unattempted_count,'unknownKeys',t.unknown_key_count,
      'accuracy',CASE WHEN t.correct_count+t.incorrect_count=0 THEN 0
        ELSE round(100.0*t.correct_count/(t.correct_count+t.incorrect_count),1) END,
      'completedMockTests',ts.completed_tests,'bestMockScore',ts.best_score,
      'averageMockScore',round(ts.average_score,1),'averageMockAccuracy',round(ts.average_test_accuracy,1),
      'totalCbtTimeSeconds',t.total_cbt_seconds,'averageCbtQuestionSeconds',round(t.avg_cbt_seconds,1),
      'quizSessions',(SELECT count(*)::integer FROM public.practice_quiz_sessions WHERE user_id=v_user_id),
      'mistakesToReview',rs.active_mistakes,'masteredMistakes',rs.mastered_mistakes
    ),
    'subjects',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'subject',subject,'attempts',attempts,'correct',correct_count,
      'incorrect',incorrect_count,'unattempted',unattempted_count,'accuracy',accuracy
    ) ORDER BY subject) FROM subject_stats),'[]'::jsonb),
    'chapters',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'subject',subject,'chapterSlug',chapter_slug,'chapterName',chapter_name,
      'attempts',attempts,'correct',correct_count,'incorrect',incorrect_count,
      'unattempted',unattempted_count,'accuracy',accuracy
    ) ORDER BY attempts DESC,accuracy ASC) FROM chapter_stats),'[]'::jsonb),
    'difficulty',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'difficulty',difficulty,'attempts',attempts,'correct',correct_count,
      'incorrect',incorrect_count,'accuracy',accuracy
    ) ORDER BY CASE difficulty WHEN 'EASY' THEN 1 WHEN 'MEDIUM' THEN 2 WHEN 'HARD' THEN 3 ELSE 4 END)
      FROM difficulty_stats),'[]'::jsonb),
    'activity',jsonb_build_object(
      'activeDaysLast30',(SELECT active_days FROM recent_activity),
      'answeredLast30',(SELECT attempt_count FROM recent_activity),
      'currentStreak',(SELECT current_streak FROM streak_summary),
      'longestStreak',(SELECT longest_streak FROM streak_summary),
      'days',(SELECT days FROM recent_activity)
    ),
    'tests',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'testId',test_id,'title',coalesce(title,'Mock Test'),'mode',mode,'subject',subject,
      'score',total_score,'maxScore',max_score,'accuracy',accuracy,'correct',correct_count,
      'incorrect',incorrect_count,'unattempted',unattempted_count,'completedAt',completed_at
    ) ORDER BY completed_at DESC) FROM ranked_results WHERE recency_rank<=12),'[]'::jsonb),
    'improvement',jsonb_build_object(
      'recentAccuracy',round(i.recent_accuracy,1),'previousAccuracy',round(i.previous_accuracy,1),
      'recentTests',i.recent_test_count,'previousTests',i.previous_test_count,
      'delta',round(i.recent_accuracy-i.previous_accuracy,1)
    ),
    'revision',jsonb_build_object(
      'active',rs.active_mistakes,'mastered',rs.mastered_mistakes,
      'recordedWrongAnswers',rs.recorded_wrong_answers,'reviews',rv.review_count,
      'correctReviews',rv.correct_reviews,'incorrectReviews',rv.incorrect_reviews,
      'reviewAccuracy',CASE WHEN rv.review_count=0 THEN 0
        ELSE round(100.0*rv.correct_reviews/rv.review_count,1) END
    ),
    'hourlyActivity',coalesce((SELECT jsonb_agg(jsonb_build_object('hour',hour,'attempts',attempts) ORDER BY hour)
      FROM hourly_stats),'[]'::jsonb),
    'analysis',jsonb_build_object(
      'dataMaturity',CASE WHEN t.answered_count<10 THEN 'starting' WHEN t.answered_count<50 THEN 'building' ELSE 'established' END,
      'strongestSubject',(SELECT jsonb_build_object('subject',subject,'accuracy',accuracy,'attempts',attempts)
        FROM subject_stats WHERE attempts>=5 AND correct_count+incorrect_count>=5
        ORDER BY accuracy DESC,attempts DESC LIMIT 1),
      'focusSubject',(SELECT jsonb_build_object('subject',subject,'accuracy',accuracy,'attempts',attempts)
        FROM subject_stats WHERE attempts>=5 AND correct_count+incorrect_count>=5
        ORDER BY accuracy ASC,attempts DESC LIMIT 1),
      'strongestChapter',(SELECT jsonb_build_object('subject',subject,'chapterName',chapter_name,'accuracy',accuracy,'attempts',attempts)
        FROM chapter_stats WHERE attempts>=5 AND correct_count+incorrect_count>=5
        ORDER BY accuracy DESC,attempts DESC LIMIT 1),
      'focusChapter',(SELECT jsonb_build_object('subject',subject,'chapterName',chapter_name,'accuracy',accuracy,'attempts',attempts)
        FROM chapter_stats WHERE attempts>=3 AND correct_count+incorrect_count>=3
        ORDER BY accuracy ASC,incorrect_count DESC LIMIT 1),
      'improvementLabel',CASE
        WHEN i.recent_test_count<2 OR i.previous_test_count=0 THEN 'Not enough mock tests to assess score trend'
        WHEN i.recent_accuracy-i.previous_accuracy>=3 THEN 'Mock test accuracy is improving'
        WHEN i.recent_accuracy-i.previous_accuracy<=-3 THEN 'Mock test accuracy has dipped'
        ELSE 'Mock test accuracy is broadly stable' END,
      'sampleNote',CASE
        WHEN t.answered_count<10 THEN 'Complete at least 10 answered questions to unlock meaningful performance signals.'
        WHEN t.answered_count<50 THEN 'Early pattern only. These signals will become more reliable with more practice.'
        ELSE 'Based on your recorded answered questions and submitted mock tests.' END
    )
  ) INTO v_result
  FROM totals t CROSS JOIN test_summary ts CROSS JOIN revision_summary rs
  CROSS JOIN review_summary rv CROSS JOIN improvement i;

  RETURN v_result;
END;
$function$;
REVOKE ALL ON FUNCTION public.get_student_profile_analytics() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_student_profile_analytics() TO authenticated;

NOTIFY pgrst,'reload schema';
