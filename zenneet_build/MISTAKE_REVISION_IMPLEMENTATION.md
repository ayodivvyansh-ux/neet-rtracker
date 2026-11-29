# Zenneet Mistake Revision

## Data flow

1. A student submits an incorrect answer in Chapter Quiz Mode or submits an NTA CBT exam.
2. A database trigger records the question in `public.practice_mistake_revisions` under the authenticated user.
3. The browser requests the safe queue through `get_mistake_revision_queue`.
4. The student submits a revision answer through `submit_mistake_revision_answer`.
5. Supabase checks the answer against `question_bank` and returns the correctness, correct answer and explanation only after the answer has been submitted.

## Spaced schedule

| Event | Next review |
|---|---:|
| First wrong answer | 1 day |
| First correct spaced review | 3 days |
| Second consecutive correct spaced review | 7 days |
| Third consecutive correct spaced review | 14 days |
| Fourth consecutive correct spaced review | 30 days |
| Fifth consecutive correct spaced review | Mastered |

Any wrong review resets the correct streak and schedules the item one day later. A subsequent wrong answer from a practice quiz or CBT reactivates a mastered item.

## Security

- Direct SELECT/INSERT/UPDATE/DELETE from `anon` and `authenticated` are revoked on the revision queue and review-event tables.
- RLS is enabled on both tables with no client policies; the intended client access path is the authenticated RPCs.
- Queue payloads do not contain `correct_option`, `correct_answer_value`, `solution_text`, or `solution_html`.
- Only `submit_mistake_revision_answer` returns answer and explanation fields, and only after the submitted answer is checked.
- Raw `question_bank` permissions were not changed.

## Current live-project verification

- Both migrations are applied to Supabase project `pgesdqfpaujhalithcfw`.
- 14 unique active mistakes are currently recorded, including historic backfill and new live misses.
- Test attempts created during validation were rolled back; no named test session or test review event remains.
- Transactional checks passed for quiz and CBT capture, queue payload safety, answer validation, request idempotency and retry rescheduling.

## Frontend crash fix (2026-11-26)

- Fixed `MistakeRevisionView`: numeric-question detection now receives `selectedItem.question`, not the outer revision record. The incorrect argument caused a runtime exception whenever the queue contained at least one item, resulting in a blank screen.
