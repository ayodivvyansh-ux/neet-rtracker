# Zenneet NEET CBT & Learning Platform

A React 19, TypeScript and Supabase application for NEET question practice, CBT tests, secure scoring, mistake revision, student analytics, and NCERT-ordered learning progression.

## Local development

**Prerequisite:** Node.js 22 or a supported current LTS release.

1. Install dependencies: `npm install`
2. Copy `.env.example` to `.env.local`.
3. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` to the Supabase project configured with the current Zenneet database migrations and RPCs.
4. Start the application: `npm run dev`

## Product direction

See `PRODUCT_UI_CHANGELOG.md` for the current Command Centre UI scope and `ZALE_IMPLEMENTATION.md` for the full deterministic learning-engine design, live migrations and remaining limitations.

Zenneet is organised around a preparation command centre: the student sees the next assigned mission, the reason for it, due and overdue work, their NCERT route, and the evidence required to progress. The visual language intentionally stays warm and minimal (paper background, white surfaces, restrained lime accents, rounded cards and subtle motion) rather than switching to a generic sci-fi dashboard.

The primary navigation is focused on Today, My Plan, Curriculum, Practice, Revision, Exams and Insights. Study Rooms/chat and Duels are parked outside the primary experience for this phase; their existing source and database features are retained, not deleted.

## Learning Intelligence

The preparation-plan flow uses a balanced baseline diagnostic, a deterministic NCERT route builder, evidence-sized question targets, secure answer submission, and database-enforced mastery gates. The learning engine does not require a paid AI API. Four subject lanes advance independently, overdue work is recalibrated in place with completed evidence preserved, Sunday assessments are generated from mastered chapters, and Mellow provides app-level/browser reminders while Zenneet is running.

Read `BACKLOG_BUSTER_IMPLEMENTATION.md` before applying migrations or deploying this archive. In particular, the archive's initial Backlog Buster migration predates the additional migrations already present in the connected project and must not be blindly re-applied to that database.
