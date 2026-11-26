-- Preserve the historical generate_random_neet_test API while sourcing questions
-- from the canonical unified bank and returning sanitized question content only.
CREATE OR REPLACE FUNCTION public.generate_random_neet_test(
  p_title text,
  p_mode text,
  p_config jsonb,
  p_duration_minutes integer DEFAULT 180
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_test_id uuid := gen_random_uuid();
  v_physics_chapters text[] := ARRAY(
    SELECT jsonb_array_elements_text(coalesce(p_config->'physicsChapters', '[]'::jsonb))
  );
  v_chemistry_chapters text[] := ARRAY(
    SELECT jsonb_array_elements_text(coalesce(p_config->'chemistryChapters', '[]'::jsonb))
  );
  v_botany_chapters text[] := ARRAY(
    SELECT jsonb_array_elements_text(coalesce(p_config->'botanyChapters', '[]'::jsonb))
  );
  v_zoology_chapters text[] := ARRAY(
    SELECT jsonb_array_elements_text(coalesce(p_config->'zoologyChapters', '[]'::jsonb))
  );
  v_physics_count integer := greatest(coalesce((p_config->>'physicsCount')::integer, 0), 0);
  v_chemistry_count integer := greatest(coalesce((p_config->>'chemistryCount')::integer, 0), 0);
  v_botany_count integer := greatest(coalesce((p_config->>'botanyCount')::integer, 0), 0);
  v_zoology_count integer := greatest(coalesce((p_config->>'zoologyCount')::integer, 0), 0);
  v_physics_ids text[] := ARRAY[]::text[];
  v_chemistry_ids text[] := ARRAY[]::text[];
  v_botany_ids text[] := ARRAY[]::text[];
  v_zoology_ids text[] := ARRAY[]::text[];
  v_selected_ids text[] := ARRAY[]::text[];
  v_selected_chapters text[] := ARRAY[]::text[];
  v_questions jsonb := '[]'::jsonb;
  v_total_count integer;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_mode NOT IN ('fresh', 'random', 'wrong', 'unattempted', 'repeat', 'custom') THEN
    RAISE EXCEPTION 'Invalid test mode';
  END IF;
  IF p_duration_minutes IS NULL OR p_duration_minutes < 1 OR p_duration_minutes > 720 THEN
    RAISE EXCEPTION 'Duration must be between 1 and 720 minutes';
  END IF;
  IF coalesce(array_length(v_physics_chapters, 1), 0) = 0
     OR coalesce(array_length(v_chemistry_chapters, 1), 0) = 0
     OR coalesce(array_length(v_botany_chapters, 1), 0) = 0
     OR coalesce(array_length(v_zoology_chapters, 1), 0) = 0 THEN
    RAISE EXCEPTION 'Select at least one chapter from Physics, Chemistry, Botany and Zoology';
  END IF;
  IF v_physics_count < 1 OR v_chemistry_count < 1 OR v_botany_count < 1 OR v_zoology_count < 1 THEN
    RAISE EXCEPTION 'Each subject must request at least one question';
  END IF;
  IF v_physics_count + v_chemistry_count + v_botany_count + v_zoology_count > 200 THEN
    RAISE EXCEPTION 'A test cannot contain more than 200 questions';
  END IF;

  SELECT coalesce(array_agg(id::text), ARRAY[]::text[]) INTO v_physics_ids
  FROM (
    SELECT q.id FROM public.question_bank q
    WHERE q.is_active = true AND q.exam_source = 'NEET' AND q.subject = 'PHYSICS'
      AND (q.chapter_slug = ANY(v_physics_chapters) OR q.chapter_name = ANY(v_physics_chapters))
    ORDER BY random() LIMIT v_physics_count
  ) selected;

  SELECT coalesce(array_agg(id::text), ARRAY[]::text[]) INTO v_chemistry_ids
  FROM (
    SELECT q.id FROM public.question_bank q
    WHERE q.is_active = true AND q.exam_source = 'NEET' AND q.subject = 'CHEMISTRY'
      AND (q.chapter_slug = ANY(v_chemistry_chapters) OR q.chapter_name = ANY(v_chemistry_chapters))
    ORDER BY random() LIMIT v_chemistry_count
  ) selected;

  SELECT coalesce(array_agg(id::text), ARRAY[]::text[]) INTO v_botany_ids
  FROM (
    SELECT q.id FROM public.question_bank q
    WHERE q.is_active = true AND q.exam_source = 'NEET' AND q.subject = 'BOTANY'
      AND (q.chapter_slug = ANY(v_botany_chapters) OR q.chapter_name = ANY(v_botany_chapters))
    ORDER BY random() LIMIT v_botany_count
  ) selected;

  SELECT coalesce(array_agg(id::text), ARRAY[]::text[]) INTO v_zoology_ids
  FROM (
    SELECT q.id FROM public.question_bank q
    WHERE q.is_active = true AND q.exam_source = 'NEET' AND q.subject = 'ZOOLOGY'
      AND (q.chapter_slug = ANY(v_zoology_chapters) OR q.chapter_name = ANY(v_zoology_chapters))
    ORDER BY random() LIMIT v_zoology_count
  ) selected;

  IF coalesce(array_length(v_physics_ids, 1), 0) < v_physics_count THEN
    RAISE EXCEPTION 'Not enough Physics questions in the selected chapters';
  END IF;
  IF coalesce(array_length(v_chemistry_ids, 1), 0) < v_chemistry_count THEN
    RAISE EXCEPTION 'Not enough Chemistry questions in the selected chapters';
  END IF;
  IF coalesce(array_length(v_botany_ids, 1), 0) < v_botany_count THEN
    RAISE EXCEPTION 'Not enough Botany questions in the selected chapters';
  END IF;
  IF coalesce(array_length(v_zoology_ids, 1), 0) < v_zoology_count THEN
    RAISE EXCEPTION 'Not enough Zoology questions in the selected chapters';
  END IF;

  v_selected_ids := v_physics_ids || v_chemistry_ids || v_botany_ids || v_zoology_ids;
  v_selected_chapters := v_physics_chapters || v_chemistry_chapters || v_botany_chapters || v_zoology_chapters;
  v_total_count := coalesce(array_length(v_selected_ids, 1), 0);

  INSERT INTO public.neet_tests(
    id, user_id, title, mode, subject, selected_chapters, question_ids,
    duration_minutes, is_submitted, started_at
  ) VALUES (
    v_test_id, v_user_id, coalesce(nullif(p_title, ''), 'NEET Practice Test'),
    p_mode, 'All', v_selected_chapters, v_selected_ids,
    p_duration_minutes, false, now()
  );

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', q.id::text,
    'text', q.question_text,
    'options', coalesce((
      SELECT jsonb_object_agg(
        o.option_key,
        coalesce(nullif(o.option_html, ''), o.option_text)
        ORDER BY o.sort_order
      )
      FROM public.question_options o WHERE o.question_id = q.id
    ), '{}'::jsonb),
    'subject', initcap(lower(q.subject)),
    'chapter', q.chapter_name,
    'subtopic', null,
    'difficulty', initcap(lower(q.difficulty)),
    'sourcePdf', q.source_name,
    'pageNumber', null,
    'createdAt', q.created_at
  ) ORDER BY array_position(v_selected_ids, q.id::text)), '[]'::jsonb)
  INTO v_questions
  FROM public.question_bank q
  WHERE q.id::text = ANY(v_selected_ids);

  RETURN jsonb_build_object(
    'testId', v_test_id,
    'questionCount', v_total_count,
    'durationMinutes', p_duration_minutes,
    'questions', v_questions
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.generate_random_neet_test(text, text, jsonb, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_random_neet_test(text, text, jsonb, integer)
  TO authenticated;

NOTIFY pgrst, 'reload schema';
