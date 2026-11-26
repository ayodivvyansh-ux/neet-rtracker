-- Permit A-D MCQ answers and integer/decimal numeric answers in CBT history.
-- This is intentionally column data only; it does not change any question-bank records.
ALTER TABLE public.neet_test_answers
  DROP CONSTRAINT IF EXISTS neet_test_answers_user_answer_check;
ALTER TABLE public.neet_test_answers
  ADD CONSTRAINT neet_test_answers_user_answer_check
  CHECK (
    user_answer IS NULL
    OR user_answer ~ '^[A-D]$'
    OR user_answer ~ '^-?[0-9]+(\.[0-9]+)?$'
  );

ALTER TABLE public.neet_question_attempts
  DROP CONSTRAINT IF EXISTS neet_question_attempts_user_answer_check;
ALTER TABLE public.neet_question_attempts
  ADD CONSTRAINT neet_question_attempts_user_answer_check
  CHECK (
    user_answer IS NULL
    OR user_answer ~ '^[A-D]$'
    OR user_answer ~ '^-?[0-9]+(\.[0-9]+)?$'
  );
