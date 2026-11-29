# Question Bank / CBT integration repair

## What changed

- Student-facing Question Library reads now use `public_question_bank` only.
- Reads use an explicit projection of safe columns; they do not embed `question_options(*)` or `question_images(*)`.
- The safe view's `options` JSON object is normalized into the option-record shape expected by the existing UI.
- Available `visual_assets` are merged into the existing image pipeline and continue to use signed URLs for the private `neet-source-pdfs` bucket.
- Chapter lookups and dashboard counts use `public_question_bank`.
- `/api/chapters` uses `public_question_bank`, with paginated row retrieval and count-query error handling.
- CBT generation uses `create_cbt_test_session`; answer keys and solutions remain server-side until submission.
- CBT scoring uses `submit_and_score_exam` against the canonical unified bank.
- The historical `generate_random_neet_test` API is retained as a compatibility RPC, but now reads from the unified bank rather than empty legacy subject tables.
- Numeric answer history constraints accept MCQ letters, integers, and decimal values.
- Question difficulty values are normalized to the UI's `Easy` / `Medium` / `Hard` labels.

## Production database changes already applied

The following Supabase migrations have already been applied to the connected NEET production project:

- `restore_cbt_unified_question_bank_engine`
- `fix_decimal_numeric_answer_constraints`
- `migrate_legacy_neet_generator_to_unified_bank`

No question records were inserted, updated, or deleted by the verification tests. Test-session and scoring checks were run inside transactions and rolled back.

## Verification completed

- `public_question_bank` returned 15,815 questions in live role tests for both `anon` and `authenticated`.
- The safe view returned the options object and safe visual metadata, without answer-key or solution columns.
- The main CBT RPC generated questions without answer keys or solutions, and the scoring RPC scored a submitted test inside a rolled-back transaction.
- A 200-question JEE Main Physics Hard test was generated and transactionally scored, including 55 numerical/integer questions.
- A decimal JEE answer (`282.84`) passed through the scoring path in a rolled-back test.
- The legacy generator compatibility RPC returned four questions (one per NEET subject) with a sanitized payload in a rolled-back test.
- The compatibility `generate_random_neet_test` RPC returned four sanitized questions (one per NEET subject) and no answer-key fields in a rolled-back test.
- Modified TypeScript files passed parser/syntax checks. A targeted TypeScript check of the Question Bank service and Supabase provider passed with external package type stubs.

## Build limitation in this environment

The uploaded project did not include `node_modules`. Dependency installation timed out, so the full `npm run lint` and `npm run build` commands could not complete here: `vite/client` types and the Vite executable were unavailable. Run `npm install` and then `npm run lint && npm run build` in the deployment environment before publishing.

## Important security rule

Do not grant broad `SELECT` on `public.question_bank`. The base table contains answer keys and explanations. Do not add raw `question_options(*)` / `question_images(*)` relationship embeds to student-facing reads. Use `public_question_bank` and its safe `options` and `visual_assets` fields.

## 2026-11-27 — Visual asset identity repair

- Root cause: the safe `public_question_bank.visual_assets` projection and the CBT/test-session RPC payloads exposed each private Storage path but omitted the original imported figure URL and local filename. Those source identifiers are what appear in `question_html` (`/neet/figures/...`) and in legacy `images[]`. Since the storage object filename is a separate UUID, the frontend could not reliably match an embedded `<img>` to its signed Storage object.
- Fix: `visual_assets` now also returns `source_original_url` and `source_local_path`; CBT and practice RPCs carry the same fields; `mergeQuestionImages()` matches the source URL/local path to those fields before rendering.
- The storage audit found 1,308/1,308 active NEET `question_images` records marked available with corresponding objects present in `storage.objects`.
- Repaired `NEET-ZOO-ANIMALKI-2020-002`: ingestion had dropped the question's two-column Organisms/Characteristics table. Its actual table content is restored in `question_html`, `question_text` and `raw_payload`. This is missing question content, not a broken image.
- Migration: `20261127123000_fix_question_visual_asset_identity_and_restore_missing_neet_table.sql`.
