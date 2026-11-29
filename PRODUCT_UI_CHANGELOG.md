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

## 2026-11-27 — Weekly mentor-led preparation experience

- Renamed the primary plan navigation to **Weekly plan** so the planner is discoverable.
- Added a Monday–Sunday planner with previous/next week navigation, daily subject missions, question targets, durations, completion states and a weekly mission progress bar.
- Added weekly goal totals for planned study hours and assigned questions, with completed-mission totals clearly distinguished from planned time.
- Added a NEET milestone timeline covering NCERT first pass, revision/weak-chapter repair, full-syllabus exam practice and the examination date.
- Added weekly progress to the Today command centre.
- Mellow reminders now include the assigned question target and can launch the mission directly from the reminder.
- The active plan loader rebuilds canonical NCERT mappings from the live question-bank catalogues, repairs stale version-1 plans in place when they have no completed tasks, and preserves legacy history metadata.
- Sunday cumulative assessments continue through the examination date.
- Corrected the scaled diagnostic baseline so the displayed estimate is clamped to 0–720 while retaining raw diagnostic marks for audit.

### Question figure rendering repair — 27 November 2026
- Fixed imported image identity mapping between legacy source filenames and private Supabase Storage object paths.
- Updated safe question projection and all question-serving RPCs to preserve source image identifiers.
- Restored the missing Organisms/Characteristics table in NEET-ZOO-ANIMALKI-2020-002.
- Added regression tests for source-URL-to-storage-asset matching and unmatched legacy image fallback.
