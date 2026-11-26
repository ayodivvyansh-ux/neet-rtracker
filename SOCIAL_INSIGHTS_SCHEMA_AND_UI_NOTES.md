# Zenneet — Social, Insights & Syllabus Update

## What changed in the frontend

- `StudyRoomsView` now loads real room/member/message data through Supabase RPCs. Messages are persisted. A room with no messages shows a genuine empty state; there are no seeded fake conversations or sample users.
- `MockChallengesView` now uses opt-in student profiles, real friend requests, and stored challenge invitations/results. Challenges use one shared server-selected question set for both students and flow through the existing CBT instruction, test, and scoring pipeline.
- `TrendAnalyticsView` now exposes NEET and JEE Main, historical year presets, subject distribution as a donut chart, a Top 15 chapter ranking, all chapter records with search/sort/subject filters, year-wise topic history, and the user's real Quiz + CBT performance. The green weekly ring counts answered questions only; unattempted CBT items do not create activity.
- `SyllabusTrackerView` now starts with every subject collapsed. Expand one subject at a time, or use the subject filter/search to navigate without a wall of chapter cards.
- Clicking Practice from Insights carries the selected exam source, subject, and chapter into Quiz Mode. The NTA CBT examination interface remains separate and unchanged.

## Database behavior

The following schema/function updates were already applied to the connected Supabase project:

- `real_social_features_and_student_insights`
- `correct_topic_yearly_frequency_and_student_search`
- `allow_persistent_guest_study_room_participation`
- `opt_in_discoverable_student_profiles`
- `exclude_unattempted_questions_from_insights_activity`

Do **not** manually rerun these migrations against the currently connected project. The browser is not granted direct access to social tables; it calls authenticated RPC functions instead.

## Social privacy and honest empty states

- The five default study rooms are channel definitions only; they do not contain fabricated members or messages.
- A user must explicitly opt in by choosing a username and display name before they become discoverable for friend search and duels. Existing anonymous test profiles are hidden until their owners opt in.
- Friend requests, accepted connections, messages, challenges, scores, and winners are only shown after real database records exist.
- Creating a duel requires an accepted study partner. Both students get the same question IDs; each student's result is independently scored by the existing secure CBT scoring function.

## Insights interpretation

Question distribution, subject shares, and chapter rankings are calculated from the active rows in the current question bank. They describe the dataset Zenneet currently holds; they are not official NTA weightage predictions. Personal accuracy and study activity are calculated only from the signed-in user's recorded Quiz and CBT answer events.
