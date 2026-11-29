# ZALE — Zenneet Autonomous Learning Engine

## Product contract

Zenneet is a preparation-management companion for NEET aspirants who need direction. It is not a timetable generator bolted onto a question bank. The student receives a guided NCERT programme, daily missions, evidence-led mastery checks, adaptive recovery, and weekly examinations. Mellow is the mentor voice and visual companion.

The core engine is deterministic and does not call a paid LLM API.

## Current implementation

### Onboarding and baseline
- The student saves a target AIR, target score, exam date, daily study hours, preparation state, and NCERT chapter coverage.
- A balanced 60-question diagnostic uses 15 questions each from Physics, Chemistry, Botany and Zoology.
- The diagnostic score is scaled to a 720-point baseline estimate and clearly labelled as a short-sample estimate, not an official NEET score or rank prediction.

### Four parallel NCERT lanes
- Physics, Chemistry, Botany and Zoology each have an independent NCERT progression gate.
- Original textbook subject (`learning_subject`) is stored separately from question-bank subject (`bank_subject`) because some Biology imports are catalogued in the opposite Botany/Zoology bank.
- A student can progress in Physics while still working on Chemistry, Botany or Zoology.
- Server-side study quiz and mastery RPCs enforce the lane gate; the frontend does not mark a chapter complete by checkbox.

### Deadline-based scheduler
- The student chooses a syllabus completion date separately from the exam date.
- The deterministic plan allocates available study capacity across remaining mapped chapters using transparent weights for subject, chapter complexity, question-bank coverage, and learning evidence.
- 25% of available subject capacity is held back for missed sessions, slower chapters and remediation.
- The student's daily hours are split across four subjects. Study missions are placed Monday–Saturday; Sunday is reserved for cumulative testing and recovery. Sunday cumulative tasks continue through the NEET exam date, not just the syllabus-finish date.
- If the target cannot fit, Zenneet reports the deadline as at risk rather than silently inflating hours or promising an impossible schedule.
- Recalibration updates the active plan in place and retains completed study blocks, scores and server-generated revision tasks. Existing version-1 plans with no completed tasks are automatically migrated in place to version 2 on load; legacy plans with completed tasks are not overwritten automatically.

### Daily execution and Mellow
- Daily work is represented as plan-owned study blocks with subject, chapter, date, time, duration and fresh-question target. The Weekly Plan screen shows Monday–Sunday, mission completion, planned hours, assigned question goals and previous/next-week navigation. The home screen also shows weekly goal progress.
- Before opening a block, the student confirms the assigned NCERT reading and closed-book recall; answers are graded through the secure practice RPC.
- Mellow reminders are app-level, so they continue while the student navigates between Zenneet screens.
- The browser reminder layer checks the schedule every 30 seconds while the app is running and displays an in-app mentor toast with a direct Start this mission action. Mellow's prompt includes the chapter and assigned question target. If browser notifications are permitted, it also shows Web Notifications.
- This build does **not** claim to send push notifications while the browser is completely closed. True closed-app Web Push still needs a push subscription flow and VAPID key configuration.

### Sunday assessment and revision
- Supabase Cron schedules the weekly assessment-generation job for Sunday 01:00 UTC (06:30 Asia/Kolkata).
- The Sunday RPC snapshots only chapters that have actually passed their server-side mastery gate.
- The weekly test samples questions per mastered chapter, up to five per chapter and 45 per subject (maximum 180 questions).
- Chapter-level revision priority requires at least three graded responses: below 60% becomes high priority (next Sunday), 85% or higher becomes low priority (monthly recall), and smaller/intermediate samples stay in the normal weekly review cycle.
- Revision tasks are inserted into the active plan and preserved during later recalibration.

## Relevant migrations

Apply these after the earlier Zenneet/Backlog Buster migrations in this repository:

1. `20261127100039_fix_backlog_status_rpc_column_mismatch.sql`
2. `20261127105407_zale_parallel_daily_programme_and_weekly_assessments.sql`
3. `20261127110028_zale_sunday_assessment_scheduler.sql`
4. `20261127110430_zale_assessment_driven_revision_intelligence.sql`
5. `20261127113000_zale_baseline_score_floor.sql`
6. `20261127113500_zale_repair_saved_ncert_question_links.sql`
7. `20261127114000_zale_repair_active_plan_pointer.sql`
8. `20261127114500_zale_active_plan_v2_migration.sql`

The connected NEET Supabase project already has all eight migrations above applied. Do not re-run older baseline migrations against that live database. For a fresh Supabase project, inspect and apply the complete migration history in order rather than applying only these four patch migrations.

## Important limitations / next engineering phase

- Web Push for a completely closed browser is not configured yet; in-app and browser notifications work while Zenneet is running.
- A full browser end-to-end run against a real student account has not been performed as part of this source package.
- The current source archive has no installed `node_modules`; the production Vite bundle must be built in the developer environment with `npm install` before deployment. TypeScript/TSX syntax transpilation was checked, but this is not a substitute for a dependency-complete production build.
- The My Plan screen includes a milestone timeline for NCERT first pass, revision/weak-chapter repair, full-syllabus exam practice and the NEET target date. These are phase milestones; full-length mock generation remains a separate next-phase implementation.
- Mellow's messaging uses deterministic templates based on student state. No generative AI API is needed for mission selection, scheduling, scoring, revision decisions or weekly assessment generation.
