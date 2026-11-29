-- Preserve the original source filenames on safe visual asset projections.
-- The image renderer uses those identifiers to map imported <img src> tags
-- to the verified private Supabase Storage object.
CREATE OR REPLACE VIEW public.public_question_bank
WITH (security_invoker=true)
AS
SELECT
  q.id,
  q.question_code,
  q.exam_source,
  q.subject,
  q.chapter_slug,
  q.chapter_name,
  q.year,
  q.paper_slug,
  q.source_question_id,
  q.source_name,
  q.source_url,
  q.question_type,
  q.difficulty,
  q.question_text,
  q.question_html,
  COALESCE((
    SELECT jsonb_object_agg(
      o.option_key,
      COALESCE(NULLIF(o.option_html,''),o.option_text)
      ORDER BY o.sort_order
    )
    FROM public.question_options o
    WHERE o.question_id=q.id
  ),'{}'::jsonb) AS options,
  q.images,
  COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'id',qi.id,
      'storage_bucket',qi.storage_bucket,
      'storage_path',qi.storage_path,
      'mime_type',qi.mime_type,
      'width',qi.width,
      'height',qi.height,
      'is_available',qi.is_available,
      'source_original_url',qi.source_original_url,
      'source_local_path',qi.source_local_path
    ) ORDER BY qi.created_at)
    FROM public.question_images qi
    WHERE qi.question_id=q.id AND qi.is_available=true
  ),'[]'::jsonb) AS visual_assets,
  q.difficulty_source,
  q.answer_format,
  q.created_at,
  q.updated_at
FROM public.question_bank q
WHERE q.is_active=true;

-- Test-session RPCs return this projection directly instead of querying the
-- public view, so carry the same source identity metadata through every path.
DO $fix_rpc_visual_identity$
DECLARE
  r record;
  v_definition text;
  v_updated text;
BEGIN
  FOR r IN
    SELECT p.oid
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public'
      AND p.prokind='f'
      AND p.proname IN (
        'create_backlog_chapter_quiz',
        'create_backlog_scheduled_test_session',
        'create_backlog_study_quiz',
        'create_cbt_test_session',
        'create_chapter_practice_quiz',
        'create_my_weekly_assessment',
        'get_mistake_revision_queue',
        'share_question_to_study_room',
        'start_study_challenge'
      )
  LOOP
    v_definition := pg_get_functiondef(r.oid);
    v_updated := regexp_replace(
      v_definition,
      $rx$'storage_path',[[:space:]]*qi[.]storage_path,[[:space:]]*'mime_type'$rx$,
      $replacement$'storage_path',qi.storage_path,'source_original_url',qi.source_original_url,'source_local_path',qi.source_local_path,'mime_type'$replacement$,
      'g'
    );

    IF v_updated <> v_definition THEN
      EXECUTE v_updated;
    END IF;
  END LOOP;
END;
$fix_rpc_visual_identity$;

-- This imported NEET 2020 matching question lost its two-column table during
-- ingestion. Restore the text from published NEET question sources rather than
-- generating or guessing a diagram.
DO $repair_question$
DECLARE
  v_html text := $html$
<h1 class="qtitle">Match the following group of organisms with their respective distinctive characteristics and select the correct option:</h1>
<div class="question-table-wrap">
  <table class="w-full border-collapse my-4 text-sm">
    <thead>
      <tr>
        <th class="border border-slate-300 bg-slate-50 px-3 py-2 text-left">Organisms</th>
        <th class="border border-slate-300 bg-slate-50 px-3 py-2 text-left">Characteristics</th>
      </tr>
    </thead>
    <tbody>
      <tr><td class="border border-slate-300 px-3 py-2">(a) Platyhelminthes</td><td class="border border-slate-300 px-3 py-2">(i) Cylindrical body with no segmentation</td></tr>
      <tr><td class="border border-slate-300 px-3 py-2">(b) Echinoderms</td><td class="border border-slate-300 px-3 py-2">(ii) Warm-blooded animals with direct development</td></tr>
      <tr><td class="border border-slate-300 px-3 py-2">(c) Hemichordates</td><td class="border border-slate-300 px-3 py-2">(iii) Bilateral symmetry with incomplete digestive system</td></tr>
      <tr><td class="border border-slate-300 px-3 py-2">(d) Aves</td><td class="border border-slate-300 px-3 py-2">(iv) Radial symmetry with indirect development</td></tr>
    </tbody>
  </table>
</div>
$html$;
  v_text text := 'Match the following group of organisms with their respective distinctive characteristics and select the correct option:' || E'\n' ||
    'Organisms | Characteristics' || E'\n' ||
    '(a) Platyhelminthes | (i) Cylindrical body with no segmentation' || E'\n' ||
    '(b) Echinoderms | (ii) Warm-blooded animals with direct development' || E'\n' ||
    '(c) Hemichordates | (iii) Bilateral symmetry with incomplete digestive system' || E'\n' ||
    '(d) Aves | (iv) Radial symmetry with indirect development';
BEGIN
  UPDATE public.question_bank
  SET question_html=v_html,
      question_text=v_text,
      raw_payload=jsonb_set(
        jsonb_set(coalesce(raw_payload,'{}'::jsonb),'{question_html}',to_jsonb(v_html),true),
        '{question_text}',to_jsonb(v_text),true
      ),
      updated_at=now()
  WHERE question_code='NEET-ZOO-ANIMALKI-2020-002'
    AND subject='ZOOLOGY'
    AND chapter_slug='animal-kingdom';
END;
$repair_question$;

NOTIFY pgrst, 'reload schema';
