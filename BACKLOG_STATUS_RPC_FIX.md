# Backlog Buster status RPC fix

## Symptom
The onboarding screen failed with `column "current_status" does not exist`.

## Root cause
`public.get_my_backlog_status()` was written against an older profile schema. The live `public.student_backlog_profiles` table stores `current_state` and does not contain `current_status`, `class11_completion`, or `class12_completion`.

## Fix
Migration `20261127100039_fix_backlog_status_rpc_column_mismatch.sql` replaces the stale RPC to read the current columns while preserving the response keys expected by the frontend (`setupComplete`, `baselineComplete`, `profile`, `baseline`, `activePlan`). It keeps the permanent-student guard, empty `search_path`, and authenticated-only execute grant.

## Deployment status
This migration has already been applied to the connected Supabase project `NEET` on 2026-11-27. It is included in this source archive to keep future schema deployments aligned. Do not manually reapply the same migration to the already-updated project.
