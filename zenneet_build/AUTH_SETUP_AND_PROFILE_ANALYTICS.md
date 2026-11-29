# Zenneet — Authentication and Student Intelligence

## Release status

- The profile and analytics schema migration has already been applied to the connected Supabase project. The matching SQL file is included under `supabase/migrations/` for source control and future environment setup; do not manually execute it again on the already-updated production project.
- The frontend uses Supabase Auth directly. No password is stored in application tables, localStorage, or profile metadata.
- Email/password account creation, sign-in, sign-out, and reset flows are implemented. The guest-to-permanent conversion path requires Manual Identity Linking to be enabled in Supabase Auth settings.

## Authentication behaviour

- Existing Supabase sessions are restored at app startup.
- New visitors see a Login-first authentication screen with Create account and Forgot password. There is no guest sign-in button.
- Email/password sign-up uses Supabase Auth. Email confirmation is handled by the Supabase project settings.
- Password recovery uses `resetPasswordForEmail` and `updateUser({ password })`.
- Existing anonymous sessions are routed to the authentication screen. A guest can choose Create account to link an email identity while preserving the same Supabase user ID and its existing records.
- A guest-to-email conversion is a two-step process: verify the email in the same browser, then set the password on the authentication screen. The app does not store passwords in localStorage or database tables.
- New accounts must be permanent verified-email accounts to enter the study workspace. Existing guest sessions are not silently deleted or converted.

## Required Supabase dashboard settings

Before releasing account creation to students, check these settings in the Supabase project:

1. **Authentication → Sign In / Providers → Email:** enable email/password sign-in.
2. **Authentication → URL Configuration:** set the Site URL to the deployed Zenneet origin and add the deployed origin to Redirect URLs. Also add the exact Google AI Studio preview origin and local development origin if you use them for testing; the app sends email confirmation/reset links back to the current origin.
3. **Authentication → Email / SMTP:** configure and test verification and password-recovery email delivery. The app displays a confirmation state but cannot deliver email by itself.
4. **Authentication → Sign In / Providers → User Sessions / Identity Linking:** enable **Manual Linking**. This is required for the guest-to-email conversion path that preserves the current user ID. Supabase documents anonymous-to-permanent conversion through identity linking: https://supabase.com/docs/guides/auth/auth-anonymous
5. Anonymous sign-ins may remain enabled in Supabase for existing session recovery during this migration, but Zenneet no longer offers anonymous sign-in and rejects anonymous sessions from protected study features.

Do not disable or delete existing anonymous accounts as part of this release. Existing guest users may have attempt history, mistake-queue items, and CBT records keyed to those IDs.

## Profile analytics data model

`public.get_student_profile_analytics()` is a `SECURITY DEFINER` RPC that checks `auth.uid()` and aggregates only that user's rows. It combines:

- `practice_quiz_attempts` — chapter-wise answer accuracy and attempts.
- `neet_question_attempts` — submitted CBT answers and timed response data.
- `neet_test_results` + `neet_tests` — submitted mock score history and recent accuracy trend.
- `practice_mistake_revisions` + `practice_mistake_revision_reviews` — active mistakes, mastered questions, and revision accuracy.

The RPC returns subject performance, chapter performance, difficulty breakdown, 30-day consistency, study-answer timing, mock-test progression, revision progress, and sample-size-qualified strengths / focus areas. It does not return answer keys or solutions.

`public.get_my_student_profile()` and `public.save_my_student_profile(...)` are user-scoped RPCs for the student's own profile and target settings.

## Interpreting the analysis

- Subject and chapter strengths require a minimum number of recorded attempts.
- Focus chapters require at least three answerable attempts.
- Mock test improvement compares the latest five submitted CBT results with the previous five; the UI explicitly reports when there is not enough data.
- Consistency uses actual answer events, not page opens or unattempted questions.
- Average response time uses CBT rows with a positive recorded timer. Chapter quiz time is not inferred.
- The page is descriptive analysis, not an exam-rank predictor.

## Frontend RPC contracts

- `get_my_student_profile()` → the current student's saved profile.
- `save_my_student_profile(p_username, p_display_name, p_bio, p_target_exam, p_target_year, p_target_score, p_daily_study_goal_minutes)` → saved current profile.
- `get_student_profile_analytics()` → private current-user analytics payload.


## Login enforcement and question sharing

The latest release applies these connected-database migrations:

- `require_permanent_student_sessions_and_share_questions_to_chat`
- `enforce_permanent_auth_for_revision_and_student_analytics_rpcs`
- `exclude_temporary_guest_sessions_from_room_member_counts`

Do not rerun these migrations on the connected project; they are already applied. New application sessions must be permanent Auth users. The workspace is gated in `App.tsx`, and server-side guards block anonymous access to Study Rooms, private profile analytics, Mistake Revision, and attempt/test writes. CBT and Chapter Quiz creation also hit database triggers that reject anonymous writes.

Every supported question display now has a **Share question** action: NTA CBT, Chapter Quiz, Mistake Revision, mock result review, and mistake-question review. Sharing calls `public.share_question_to_study_room(p_room_id, p_question_id, p_caption)`; it creates a structured question card in the selected room, auto-joining an open room when needed. The stored chat card contains question text, options, and available visuals, but not the answer key or solution.

The message history RPC returns `messageType` and `questionPayload`. The chat UI renders question messages as cards rather than plain text. Room member counts exclude anonymous temporary sessions, while their historical membership rows are preserved. The underlying chat and sharing tables remain unavailable for direct browser reads/writes; the app uses the SECURITY DEFINER RPCs.

## Existing guest account conversion

Supabase Manual Identity Linking is a project-level Auth setting, not a SQL setting. It must be enabled once by a project administrator before an existing anonymous session can link its email and retain the same user ID. Open the Supabase project at `https://supabase.com/dashboard/project/pgesdqfpaujhalithcfw/auth/providers`, then enable **Manual Linking** under the email provider's User Sessions / Identity Linking settings.

This release cannot toggle that dashboard setting through the connected database tools. Normal new email/password account creation does not depend on manual linking. Existing anonymous users should use the guest-aware Create account flow from the same browser, verify the email, and set a password when prompted. Do not delete their old anonymous auth rows; their question attempts and mistake records remain associated with those user IDs.
