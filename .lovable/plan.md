# Limit how often one person can contact you

## What changes
- Each person (signed-in account, or guest on the same device/connection) can send at most **3 questions per hour** and **6 per day** (rolling 24 hours). This covers General and Care questions, which email you.
- When someone reaches a limit, the form doesn't send. It tells them which limit they hit and when they can send again.
- Other feedback types (problems, listings, accessibility) keep the existing 5-per-hour limit and still never email you.
- The Contact & feedback page explains the limits under the question types.

## Technical details
- `src/lib/feedback.ts`: add `QUESTION_LIMITS = { hour: 3, day: 6 }` and a pure `questionLimitResult(hourCount, dayCount, oldestTimes)` returning `{ limited, window, retryAt }`.
- `src/lib/feedback.functions.ts`: for question/care kinds, count rows with same `sender_hash` and kind in (question, care) over 1h and 24h before insert; return `{ saved:false, limited:true, window, retryAt }`. Signed-in users keyed by account ID via existing `viewerId`.
- `src/routes/feedback.tsx`: show the limit message with local reset time; static note about limits.
- Tests in `src/lib/feedback.test.ts`: 3rd in hour allowed, 4th blocked; 6th in day allowed, 7th blocked across hours; non-question kinds unaffected.
- Live check: submit 4 questions as a guest, confirm the 4th is refused; delete test rows.
