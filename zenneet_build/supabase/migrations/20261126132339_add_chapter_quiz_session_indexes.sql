-- Small indexes for recent per-user practice sessions and quiz attempt lookup.
-- This migration has already been applied to the connected production Supabase project.
CREATE INDEX IF NOT EXISTS practice_quiz_sessions_user_started_idx
  ON public.practice_quiz_sessions(user_id, started_at DESC);

CREATE INDEX IF NOT EXISTS practice_quiz_attempts_user_session_idx
  ON public.practice_quiz_attempts(user_id, session_id);
