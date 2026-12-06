# Feedback page and admin Feedback tab

## What visitors get
- A new "Feedback" link in the site menu (visible to everyone, signed in or not) opening a /feedback page.
- A short form:
  - Type: General feedback, Report a problem, Wrong or outdated listing, Accessibility issue
  - Message (required, up to 2,000 characters)
  - Page it's about (optional, pre-filled with the page they came from)
  - Email for a reply (optional; signed-in users can choose to include theirs)
- A clear note: do not include medical details or personal health information; in a crisis call 988 and press 1 (links to the existing crisis drawer).
- A thank-you confirmation after sending. Guests are limited to a few submissions per hour to stop spam.

## What admins get
- A new "Feedback" tab on the Admin page, next to the existing tabs.
- A list of submissions, newest first, showing type, message, page, date, reply email if given, and status.
- Filters by status (New, Reviewing, Resolved) and type, plus a count of new items on the tab.
- Admins can change status and add a private admin note; each change is recorded in the audit log.

## Technical details
- New table `feedback`: id, kind, message, page, contact_email (nullable), user_id (nullable, plain uuid), status (default 'new'), admin_note, created_at, updated_at.
- RLS: nobody reads except admins (has_role, to authenticated); no direct inserts. Admin status/note updates via a security-definer RPC that checks admin and writes audit_log (account IDs only).
- Submission through a server function with zod validation (lengths, allowed kinds, email format) that inserts with the server admin client; guest rate limit reuses the hashed-key approach of guest_usage (separate key, e.g. 5 per hour).
- Admin tab: extend the tab union in src/routes/_authenticated/admin.tsx and add a FeedbackInbox component.
- Tests: validation/rate-limit unit test, admin tab rendered test, live browser check submitting as a guest and reviewing as admin.

## Optional ideas
- Email admins when new feedback arrives (needs an email sender domain, which isn't set up yet).
- CSV export of feedback.
