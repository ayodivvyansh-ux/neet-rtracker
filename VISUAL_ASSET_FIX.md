# Zenneet visual asset repair

## What was wrong

Two related data/rendering defects were identified:

1. Some CBT question payloads carried image references such as `/neet/figures/<source>.png`, while the safe `visual_assets` payload only carried the unrelated private Storage object path. The imported source filename and storage filename are distinct UUIDs, and the frontend did not have the mapping fields needed to pair them.
2. The screenshot question `NEET-ZOO-ANIMALKI-2020-002` had no images attached, but its imported statement was incomplete because the Organisms/Characteristics table was dropped during ingestion.

## What changed

- `public_question_bank.visual_assets` now includes `source_original_url` and `source_local_path`.
- The CBT, study quiz, chapter practice, backlog assessment, mistake revision, and shared-question RPC payloads now carry those two identifiers.
- `mergeQuestionImages()` now maps legacy source URLs/local paths to the verified private Storage asset before rendering.
- The missing two-column table for the Animal Kingdom question is restored in `question_html`, `question_text`, and its raw import payload.
- Added regression tests in `tests/questionImageMapping.test.ts`.

## Database verification

- The exact Animal Kingdom question now contains a table in `question_html`.
- The question's original image reference count remains zero; no image was fabricated for it.
- A separate visual sample returns 7 source-mapped assets.
- All 9 question-serving RPCs that return `visual_assets` include both source identity fields.
- Storage audit: 1,308 available image records and 1,308 corresponding Storage objects; zero marked-available records were missing from Storage.

## Installing

The migration has already been applied to the connected Supabase project. Do not rerun it there. Replace the project source with this archive, preserve `.env.local`, restart the preview, and create a new CBT session to reload the corrected question payload.

## Validation limitation

This build environment did not contain `node_modules`, so the full `npm test` and Vite production build could not be executed here. The modified TypeScript files were syntax-transpiled, and the live database payloads were queried after applying the migration. An authenticated browser test is still required to confirm the signed URLs load visually in the running app.
