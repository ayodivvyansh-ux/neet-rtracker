ZENNEET — REAL SOCIAL + INSIGHTS + SYLLABUS PATCH

Apply this patch to the current Zenneet project and overwrite matching paths.

Included frontend paths:
- src/components/chat/StudyRoomsView.tsx
- src/components/challenges/MockChallengesView.tsx
- src/components/trend/TrendAnalyticsView.tsx
- src/components/syllabus/SyllabusTrackerView.tsx
- src/services/socialService.ts
- src/App.tsx
- src/components/QuizModeView.tsx

Also included:
- SOCIAL_INSIGHTS_SCHEMA_AND_UI_NOTES.md

WHAT CHANGED
- Study rooms now show actual persisted messages and actual member counts. New rooms/messages are saved to Supabase. Empty rooms stay empty; no demo messages or fake people are shown.
- Student discovery is opt-in. Choose a username/display name on the Challenges screen before your profile can appear in searches.
- Friend requests and duels are backed by Supabase. Both duel participants get the same server-selected question set and their results are scored through the existing CBT scoring pipeline.
- Insights now has NEET/JEE Main modes, historical year presets, a subject-weightage donut chart, Top 15 chapter chart, complete searchable chapter list, year-by-year chapter breakdown, and personal Quiz + CBT performance.
- The 7-day ring counts days with answered questions only. Unattempted CBT items do not count as study activity.
- Syllabus subjects are all collapsed by default. Expand one subject at a time or use the subject filter/search.
- Clicking Practice from Insights passes the exam, subject, and chapter into Quiz Mode. NTA CBT remains separate.

SUPABASE
The required database migrations have already been applied to the currently connected Supabase project. Do NOT rerun them manually on that project. See SOCIAL_INSIGHTS_SCHEMA_AND_UI_NOTES.md for the migration names and behavior.

CHECKS
All 46 TS/TSX files passed TypeScript transpilation with zero syntax diagnostics, and all relative imports resolved. A full tsc/build could not be run in this extracted environment because project dependencies are not installed (the TypeScript command reports missing vite/client).
