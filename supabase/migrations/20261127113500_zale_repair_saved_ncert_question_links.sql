-- Repair the three legacy NCERT chapter rows that were saved without bank slugs.
-- Each link is verified against the active NEET question bank and requires at
-- least five questions before the row is made executable.
UPDATE public.student_backlog_chapter_states s
SET bank_subject='CHEMISTRY', bank_slugs=ARRAY['practical-chemistry']::text[], updated_at=now()
WHERE s.chapter_id='12th-chemistry-11-principles-related-to-practical-chemistry'
  AND coalesce(array_length(s.bank_slugs,1),0)=0
  AND EXISTS (
    SELECT 1 FROM public.question_bank q
    WHERE q.is_active=true AND q.exam_source='NEET'
      AND q.subject='CHEMISTRY' AND q.chapter_slug='practical-chemistry'
    GROUP BY q.chapter_slug HAVING count(*)>=5
  );

UPDATE public.student_backlog_chapter_states s
SET bank_subject='PHYSICS', bank_slugs=ARRAY['work-power-energy']::text[], updated_at=now()
WHERE s.chapter_id='11th-physics-5-work-energy-and-power'
  AND coalesce(array_length(s.bank_slugs,1),0)=0
  AND EXISTS (
    SELECT 1 FROM public.question_bank q
    WHERE q.is_active=true AND q.exam_source='NEET'
      AND q.subject='PHYSICS' AND q.chapter_slug='work-power-energy'
    GROUP BY q.chapter_slug HAVING count(*)>=5
  );

UPDATE public.student_backlog_chapter_states s
SET bank_subject='PHYSICS', bank_slugs=ARRAY['dual-nature-of-matter']::text[], updated_at=now()
WHERE s.chapter_id='12th-physics-11-dual-nature-of-radiation-and-matter'
  AND coalesce(array_length(s.bank_slugs,1),0)=0
  AND EXISTS (
    SELECT 1 FROM public.question_bank q
    WHERE q.is_active=true AND q.exam_source='NEET'
      AND q.subject='PHYSICS' AND q.chapter_slug='dual-nature-of-matter'
    GROUP BY q.chapter_slug HAVING count(*)>=5
  );

NOTIFY pgrst, 'reload schema';
