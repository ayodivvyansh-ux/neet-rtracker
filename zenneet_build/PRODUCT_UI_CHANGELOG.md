# Zenneet Command Centre UI pass

## Product hierarchy

- The default signed-in landing page is now the preparation Command Centre.
- The primary navigation is focused on Today, My Plan, Curriculum, Practice, Revision, Exams and Insights.
- Study Rooms/chat and Duels have been removed from the primary navigation and signed-in route surface for this phase. Their component files and database objects remain intact for a possible later return.

## Command Centre

- Reads the student's backlog status, active plan and learning intelligence from the existing Supabase RPCs.
- Prioritises due and overdue tasks using the active plan's stored dates.
- Directly launches plan-owned NCERT study quizzes, eligible mastery assessments and scheduled test sessions through existing handlers.
- Displays the current chapter route, mastery coverage and daily capacity.
- Provides contextual Mellow guidance based on the loaded plan state and chapter evidence.
- Keeps an app-level reminder service mounted while the student navigates; it checks due mission times and can show in-app/browser notifications while Zenneet is running.
- Includes Mellow's cropped expression artwork as a reusable mentor asset set.
- Keeps extra question practice, revision, curriculum and insights available as supporting tools.

## Visual direction

The existing Zenneet identity is retained: warm paper background, white surfaces, restrained lime accents, rounded cards, soft shadows, subtle motion and the current typography. The main hero uses a deep botanical green to provide hierarchy without turning the product into a neon sci-fi dashboard.

## Engagement and backend scope

The deterministic ZALE engine now uses four independent NCERT learning lanes, a deadline-aware weekly programme, an in-place recalibration RPC, an idempotent Sunday cumulative-assessment RPC and a scheduled Supabase Cron job. Mellow's reminder service is mounted at the app level and continues while the student navigates between screens. It sends in-app and browser notifications while Zenneet is running. It does **not** send push notifications while the browser is fully closed; a web-push subscription and VAPID configuration remain a future deployment task.

Sunday tests are based only on chapters that have passed server-side mastery. Assessment results create chapter revision tasks. Weak priority requires at least three graded answers and accuracy below 60%; strong monthly recall requires at least three graded answers and accuracy of at least 85%; smaller samples remain in the weekly cycle.

## Validation

- Learning-plan tests: 12 passed.
- TypeScript/TSX syntax transpilation: 56 files, 0 syntax diagnostics.
- Full Vite production build: not verified. The uploaded archive has no `node_modules`, and dependency installation timed out in this environment.
