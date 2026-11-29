ZENNEET — MISTAKE REVISION FEATURE PATCH
========================================

This patch adds a personal, automatic Mistake Revision queue to the current Zenneet source. It is designed to be merged into the latest refreshed Zenneet project that already contains the Chapter Quiz Mode integration.

WHAT IT DOES
------------
- Saves an incorrect answer from Chapter Quiz Mode or a submitted NTA CBT test to the signed-in user's own revision queue.
- Imports the existing incorrect Chapter Quiz / CBT attempts into the queue when the migration runs. The connected Supabase project currently contains 14 unique active revision items (11 backfilled earlier, plus three new unique mistakes captured during live testing).
- Shows due, upcoming and mastered counts, and presents one question at a time with the existing math and image rendering pipeline.
- Checks answers on Supabase, not in the browser. Correct answers and explanations are returned only after that revision question is submitted.
- Supports single-choice MCQs and numeric answers (including decimal numeric answers).
- Uses this spaced schedule: first review after 1 day; after a correct review, next intervals are 3, 7, 14 and 30 days. Five consecutive correct spaced reviews mark the question as mastered. A wrong review resets the streak and schedules it again for the next day.
- A later wrong answer in either practice mode reactivates a mastered question.

PATCH FILES
-----------
src/App.tsx
src/components/Navbar.tsx
src/components/QuizModeView.tsx
src/components/TestResults.tsx
src/components/MistakeRevisionView.tsx (new)
src/services/chapterQuizService.ts
supabase/migrations/20261126170000_add_automatic_mistake_revision.sql
supabase/migrations/20261126170200_index_mistake_revision_foreign_keys.sql

HOW TO APPLY IN GOOGLE AI STUDIO
--------------------------------
1. Back up your current Zenneet project.
2. Upload this ZIP into the EXISTING project and overwrite only matching paths. Do not create a new app or regenerate the refreshed design.
3. Keep the current Dashboard, styles, image resolver, question rendering, and all NTA CBT examination components. This patch adds a Mistakes navigation destination and a Mistake Revision page; it does not replace the CBT examination engine.
4. The two SQL migrations in this ZIP have ALREADY been applied to the connected Supabase project `pgesdqfpaujhalithcfw`. Do NOT apply them again to that same project. For a different Supabase project, run them in timestamp order after the existing Zenneet question-bank and Quiz Mode migrations.
5. Do not grant direct browser SELECT access to `practice_mistake_revisions`, `practice_mistake_revision_reviews`, `practice_quiz_attempts`, `practice_quiz_sessions`, or raw `question_bank`. The page must use the secure RPCs already included in the migration.
6. Run `npm install`, then `npm run lint` and `npm run build` in the project environment.

SMOKE TESTS
-----------
- Answer one NEET Chapter Quiz MCQ incorrectly, then open Mistakes and confirm it appears with its first review due in about 24 hours.
- Answer a JEE Main numerical question incorrectly and confirm numeric revision works.
- Submit an NTA CBT test with at least one incorrect answer, then confirm the incorrect answer appears in Mistakes after the results page.
- Answer a due revision correctly and confirm the next interval is 3 days.
- Answer a revision incorrectly and confirm its streak resets and its next review is about 24 hours later.
- Confirm five consecutive correct spaced reviews mark the item as Mastered.
- Sign in as a different user and confirm the first user's queue is not visible.
- Verify the NTA CBT question navigation, timer, submission, scoring and results still behave as before.

VALIDATION ALREADY PERFORMED
----------------------------
- Supabase migrations applied successfully to the connected project.
- Transactional database tests passed for both automatic capture triggers, safe queue payloads (no answer-key / solution fields before submission), answer checking, retry idempotency and wrong-answer rescheduling. Temporary test rows were rolled back.
- Database privilege check confirms anon/authenticated cannot directly SELECT the private mistake queue or review-history tables; authenticated users can call only the exposed queue / answer RPCs. Raw question_bank remains unreadable to anon/authenticated; public_question_bank remains the student-safe view.
- 45 TypeScript/TSX files passed TypeScript transpilation and all relative source imports resolved.
- A full `tsc --noEmit` and Vite production build could not be run in this container because this source copy has no installed dependencies (`vite/client` and `vite` are absent). Run the lint/build commands in AI Studio after dependency installation; do not treat syntax transpilation as a full typecheck or production build.
