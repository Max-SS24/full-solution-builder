# Functionality test round for VA Navigator

## Goal
Test the whole app the way a veteran and an admin would use it, report every pass and failure, then fix the failures and rerun those tests.

## How it runs
1. Run the full automated test suite (64 test files today) and record the result as the baseline.
2. Run live checks in a real browser against the preview, at phone size (411 wide) and desktop size (1280 wide), as a guest and as a signed-in test account.
3. Give you a report: each test, pass / partly passed / failed, and what the person would see when it fails.
4. Fix the failures, add a small automated test for each rule that was broken, and rerun the failed tests plus the full suite.
5. Give you the final report with anything still open.

## What gets tested

### 1. Care search and chat
- Guest chat: one question at a time, VA / community / both choices, location and need understood, "Would you like to see your results now?" before results.
- Guest limit: 5 result sets in 24 hours, warning on the fourth, remaining count and reset time.
- Results: the three tabs, filters, compact and detailed cards, call links, official links, miles shown only when a location was given.
- "What am I looking at?" and questions about a selected clinic, including referral questions.
- "Show me different options", including "different than this one": new listings only, nothing repeated, earlier results not wiped.
- Safety: a current emergency gives 911 / Crisis Line guidance only, and the banner clears after a safe follow-up.
- Registered VA facility: saved facility, six nearby choices, picking a number, "none of these", ZIP entry.
- Territory search with no results shows the fixed official fallback contacts.
- Signed in: saved preferences applied and reviewable, search saved to History, reopened search rechecked with correct need labels, private-search mode saves nothing.
- Phone layout: pinned crisis banner, tabs and message bar with no gaps or overlap, including the short-screen keyboard layout.

### 2. Care Card and appointment prep
- Questionnaire answers carry into the chat and can be edited.
- Appointment prep: facts, official source links, VA-documentation notice, state kept after a refresh.
- Care Card: correct clinic details, "Hours may not be accurate", recheck before printing, print layout, PDF download opens as a real PDF.
- Crisis Line drawer and accessibility options (contrast, text size) on every page, keyboard only.

### 3. Accounts and security
- Sign-up password rules, sign-in, sign-out, password reset screen.
- Account pages redirect to sign-in when signed out; Admin refuses a non-admin account.
- Email sign-in codes: turning on and off, locked session blocked from personal data until the code is entered.
- Recovery codes: create, use once, cannot be reused.
- Download my data matches what the account holds.
- Account deletion: blocked without the code when email codes are on; full erase otherwise. Run only on a test account created for this round.

### 4. Admin and feedback
- Each Admin tab opens and loads: listings, weekly checks, analytics, feedback, sources, audit history.
- Listing counts on Admin match Analytics; date filters and CSV exports match what is shown.
- Weekly checks: filters, one single-listing recheck, manual validation with a note, reversal, and the audit history entry.
- Feedback page: all types submit, appear in the Admin Feedback tab, filters work, status and private notes save.
- Contact limit: 3 questions per hour and 6 per day, last-question warning, retry time; signed-out visitors see no count before sending.
- Development notice and its "feedback tab" link on every public page; sitemap still lists the 9 public pages.

## Care taken with your real data
- Only a test account and test rows created during this round are changed or removed, and they are cleaned up afterwards.
- No bulk recheck of provider websites is started; only one listing is rechecked.
- A few test questions will reach your inbox, marked as tests, while the contact form is checked.
- Steps that need a code read from a real email inbox cannot be done in the browser check; they are covered by the automated tests and listed as "not checked live".

## Technical details
- Baseline: `vitest run` with capped workers; existing Python Playwright scripts in `tests/` are reused and extended, new ones live under `/tmp/browser`.
- Signed-in checks use a managed test session; the admin checks use a temporary admin role on that test account, removed at the end. No `auth.users` rows are edited.
- Chat checks call the real server functions, so they use the live care listings and the configured AI provider.
- Fixes follow the existing structure; each broken rule gets one test beside the existing tests. Any route change that alters the sitemap is reported to you.
- Known risks from earlier work that get extra attention: reopened-chat appointment links, normal search versus replacement rules, numbered facility choices parsed from chat text, and linked feedback rows during download and deletion.
