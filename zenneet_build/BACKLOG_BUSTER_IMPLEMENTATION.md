# Zenneet Learning Intelligence — implementation and verification notes

## What this build connects

The Backlog Buster frontend in this source archive has been aligned to the version-2 learning system already present in the connected Supabase project. It is not a second client-side planner and does not call a paid AI API for learning decisions. Supabase owns assessment creation, scoring, evidence updates, task progression, and mastery gates; the React app renders the state and starts the corresponding server-owned activities.

### Student flow

1. **Preparation intake** — records target AIR, target score, exam date, available daily hours, current preparation state, and self-reported NCERT chapter coverage. Self-report is explicitly not treated as mastery.
2. **Baseline diagnostic** — creates a 60-question NEET test through `create_cbt_test_session` in `backlog_diagnostic` mode. The live RPC selects 15 questions from each of Physics, Chemistry, Botany, and Zoology. The normal secure CBT submission path scores it; only then does the app call `record_my_backlog_diagnostic` to persist the baseline and chapter-level diagnostic evidence. The resulting `/720` value is a low-confidence planning index, not an official full-length mock score or rank prediction.
3. **NCERT route generation** — creates a version-2 plan document with a stable chapter roadmap and server-owned task IDs. The order is Class XI before Class XII, and preserves the order within the current in-app subject catalog. Chapters enter the executable route only where a NEET question-bank mapping has been matched. Unmapped chapters remain visible in intake and are not falsely completed.
4. **Evidence-sized practice** — the local deterministic builder sizes a fresh-question block using the live per-chapter ZALE estimate: below 50 uses up to 20 questions, 50–74.9 uses up to 15, and 75 or above uses up to 10. Each target is capped by the currently mapped question count. The builder spaces chapter blocks using the configured daily hours and rejects a schedule that would extend beyond the selected exam date. Study-time estimates are explicit planning assumptions, not measured learning speed.
5. **NCERT study block** — the student confirms NCERT reading and closed-book recall in the UI. The app then calls `create_backlog_study_quiz`. That RPC verifies the current plan, the chapter's position in the route, task due date and prior study blocks; it selects fresh answer-keyed questions and stores a plan-owned practice session. The existing `submit_chapter_practice_answer` RPC checks each answer. The task is not completed by a checkbox; the database records its required graded attempts.
6. **Mastery gate** — after the chapter's study task has been recorded, the app calls `create_backlog_chapter_quiz`. The server checks that the chapter is the first unfinished NCERT chapter, that its study tasks are complete, and that at least five verified questions are available. The mastery check requires at least 75% under the live database gate. A failed check does not unlock later chapters.
7. **Scheduled tests** — existing plan tasks of type `chapter_test`, `part_test`, or `full_mock` are created through `create_backlog_scheduled_test_session`. After normal secure CBT scoring, the app calls `complete_my_backlog_test_task` with the originating task ID and test ID.
8. **Mistake revision** — the route links to the existing revision queue rather than generating synthetic revision items.

## Live Supabase contracts used by the frontend

The frontend calls these existing RPCs:

- `get_my_backlog_status`
- `get_my_backlog_intake`
- `get_my_active_backlog_plan`
- `get_my_backlog_learning_intelligence`
- `save_my_backlog_intake`
- `save_my_backlog_plan`
- `activate_my_backlog_plan`
- `create_cbt_test_session`
- `record_my_backlog_diagnostic`
- `create_backlog_study_quiz`
- `create_backlog_chapter_quiz`
- `create_backlog_scheduled_test_session`
- `complete_my_backlog_test_task`
- `submit_and_score_exam`
- `submit_chapter_practice_answer`

The ZALE RPC returns chapter evidence and a `nextRecommendedChapter`. Its estimate uses diagnostic evidence (20%), practice accuracy (45%), confidence (15%), practice volume (10%), and recency (10%). The value is a transparent heuristic. A score of 75 or above means ready for a mastery check, not mastered. Only the separate server-side assessment can set the mastered state.

## Question-bank audit performed for this integration

A read-only query against the connected NEET Supabase project on 27 November 2026 found:

- 5,990 active NEET question rows
- 87 subject/chapter-slug combinations
- 5,990 rows meeting the exact answer-key and question-format predicate used by the study/mastery RPCs

This establishes that all active rows met that predicate at audit time. It does not certify content quality, syllabus correctness, explanation quality, or the mapping of every NCERT title. The UI therefore retains unmapped chapters and uses a curated alias map for known split/renamed question-bank chapters. The catalog is reloaded for already-saved intake so question targets are not based on a missing local count.

## Recalculation and scheduling limits

The frontend reloads ZALE evidence from Supabase when the Backlog Buster view opens or the student refreshes evidence. Scored attempts update the server-side evidence, which changes the next recommendation and chapter estimate.

**Calendar auto-rebalancing is now implemented for open plan work.** On opening Today or My Plan, Zenneet detects overdue study, mastery, scheduled assessment and revision tasks, rebuilds the remaining schedule against the syllabus-completion date and calls `update_my_active_backlog_plan` to update the existing plan in place. Completed study blocks and their evidence are retained; overdue revision assignments are preserved and moved to the next available Sunday. The scheduler holds a 25% capacity buffer and reports when the syllabus deadline cannot be met. The app still needs real authenticated journey testing to verify this with actual student data.

Routine calendar changes now use `update_my_active_backlog_plan` to update the active plan in place. This preserves the plan ID referenced by in-progress practice sessions and keeps completed study blocks and Sunday-created revision assignments. A fresh plan should only be created deliberately through onboarding/replanning, not as a side effect of ordinary recalibration.

## Database migration warning

The archive contains earlier Backlog Buster and CBT migrations, followed by the corrective and ZALE migrations listed in `ZALE_IMPLEMENTATION.md`. The connected NEET Supabase project has these new ZALE migrations already applied. Do not re-run older baseline migrations against that live project. This repository is a patch series for the existing Zenneet schema, not a complete one-shot bootstrap for a blank Supabase project; for a fresh project, apply and review the full migration history in order.

## Validation performed

- `tests/backlogPlanBuilder.test.ts` — 12/12 tests passed using the installed global TypeScript loader.
- TypeScript/TSX syntax transpilation — 56 files, 0 syntax diagnostics.
- Live Supabase migrations and RPC definitions were inspected; the new ZALE migrations were applied to the connected NEET project.
- Supabase security and performance advisors were inspected. They continue to report broader existing project findings, including RLS-enabled tables intentionally accessed through owner-checked RPCs, authenticated SECURITY DEFINER endpoints, extension placement and older foreign-key/index findings. These were not silently treated as fixed by the learning-engine change.
- The live question-bank audit described above was rechecked.

A full `npm run build`, full dependency-aware type check, authenticated browser test, and real student diagnostic-to-mastery journey were **not** completed. `node_modules` is absent from the uploaded source archive, and dependency installation timed out in this environment. The app still needs a proper authenticated QA run after installing dependencies and validating the project's environment variables.

## Local setup

1. Install Node.js 22 or a supported current LTS version.
2. Run `npm install`.
3. Copy `.env.example` to `.env.local` and provide the Supabase URL and publishable key for the project whose database contains the current learning RPCs.
4. Run `npm run dev`.
5. Sign in with a permanent student account; the Backlog Buster RPCs enforce the existing authenticated-student requirement.

The learning engine described here has no paid AI API dependency. Other unrelated app features may have their own configuration requirements.
