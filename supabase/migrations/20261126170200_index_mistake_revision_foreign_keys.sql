CREATE INDEX IF NOT EXISTS idx_mistake_revisions_question_id
  ON public.practice_mistake_revisions(question_id);

CREATE INDEX IF NOT EXISTS idx_mistake_revision_reviews_revision_id
  ON public.practice_mistake_revision_reviews(revision_id);
