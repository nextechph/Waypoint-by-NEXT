# Project chat, notes and files

For an existing Waypoint database, apply each pending migration once in order
(`202612250001_project_items.sql`, `202612260001_team_tools.sql`, then `202612270001_accounts.sql`) through the project's
migration process. The repository's root schema drops tables and must never
be rerun on a populated project to enable this feature.

The migration expects the existing boards table and the functions
`public.is_board_collaborator(text)` and `public.get_board_role(text)`.
Configure the client with the project URL and anon key shown in
`.env.example`. Keep service role credentials out of the client.

## Acceptance checks in a staging project

1. As the owner, create a board and invite a member and an observer.
2. Open Chat in two signed-in browser profiles. Send and reply. The other
   active window refreshes within about four seconds. A nonmember must
   receive no rows when querying this board with their own session.
3. Edit the same note in two profiles. Save one version. The second edit
   should offer to keep a copy instead of overwriting the saved version.
4. Upload a small text file, move it into a folder and download from the
   second account. Verify observers can read but cannot write. Members
   may delete their own items. Owners and admins may delete any item.
5. Delete the test board and check its project_items rows were removed.

## Storage and limits

Direct uploads are capped at 5 MiB per file and stored as base64 in
project_items. Downloads fetch the payload separately. Budget for encoding
overhead and use a private object store before enabling large-file workloads.
Folders are labels on uploaded files. Empty folders are temporary.
Chat uses polling, and replies quote the original message. Notes and files
refresh on window focus and every 20 seconds. Drafts are tab-local.

With no Supabase configuration, demo items live in IndexedDB under the
current account and project. Demo content does not synchronize or migrate
to cloud accounts.

## Collaboration checks

Use three authenticated staging accounts on one project. Send a direct
message between two members. Verify the third member, even an owner,
cannot read it in Chat, search results or the project_items API. Check that
the sender and recipient can both find it. A local demo has no authenticated
peers, so direct messaging is disabled there.

Channels are project-wide and persist with their first message. Chat
presence is a heartbeat every 15 seconds while visible, expiring after 45
seconds. Notes refresh every four seconds. Separate line edits merge on a
saved revision. Overlaps require a decision, and no live keystrokes are sent.

Upload versions as separate rows grouped by series. Each version is a
separate download. Removing a current version reveals the previous one.
Personal notes and reminders stay in local browser storage per account,
including for cloud accounts. They are not encrypted or available on other
devices. Reminders are in-app only and appear on return if overdue.

## Account workspace

Apply the accounts migration to enable project-independent Messages, Drive and
shared notes. These have separate access rules from project content. Message
participants and share recipients are identified by normalized account email.
Use verified addresses. Membership follows the address, so test email changes
and reassignment against your account policies before production. The app does
not send invitation emails.

Use three accounts with no shared projects. Send one direct message and one
group message. Check the unrelated account sees only the group item, including
through the database API. Share a file, download a previous version, revoke
access, and verify the other account cannot download any version. Test that
viewers cannot edit and an editor can update only the shared note title and
body. The account feed refreshes every six seconds in visible windows.

The local demo uses browser storage to simulate multiple accounts. This is
not an authentication boundary. Do not store private data in the demo.
Notifications about account content are generated on receipt and dismissed
per browser. Downloaded copies cannot be recalled by revoking viewer access.

### Native meetings and personal tasks

After the accounts migration, apply `migrations/202612270002_meetings.sql` once. It adds scheduled meetings and personal tasks. Then apply `migrations/202612270003_meeting_admission.sql` before deploying the updated function. Keep existing data and skip the reset schema.

Configure the Supabase Edge Function secrets `LIVEKIT_URL` (wss), `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` and `WAYPOINT_ORIGIN` (exact HTTPS app origin without a trailing slash). Keep credentials out of client builds. Deploy with `supabase functions deploy meeting-token`.

Meeting codes use a three-four-three letter format. Verified guest accounts request admission, and the host approves or declines from the meeting. Direct calls use the conversation’s email addresses as the guest list. The Edge Function checks access before issuing a room-scoped token. Old invitations are no longer valid once the updated function is deployed. Recreate an instant link or edit a previously scheduled meeting to issue a new code.

Verify with two separate accounts over HTTPS. Confirm that a guest remains in the waiting room until admitted and that declining prevents token issuance. Also check that an uninvited account cannot join a direct call. Demo calls only connect tabs in the same browser profile on the same origin.

## Gmail SMTP notifications

The hosted worker delivers task assignments, completion and reopening alerts,
card comment mentions, and project deadlines within 24 hours on either side of
the due time. The **Day planner reminders** toggle sends one private email for
each dated personal task due within the next 24 hours. The worker uses committed
Supabase data, so leaving Waypoint does not stop the scheduler.
Each reminder is deduplicated by task, due date, type, and recipient. Email
preferences belong to the recipient's verified account and default to off.

### Deploy

1. Apply `migrations/202612270005_email_notifications.sql` and then
   `migrations/202612270006_planner_email_reminders.sql` after the previous
   migrations. The destructive root schema is for initial setup only.
2. Use a Gmail account that supports app passwords. Enable 2-Step Verification
   and create an app password. Set `GMAIL_SMTP_USER` (the full address),
   `GMAIL_SMTP_APP_PASSWORD`, and a long random
   `WAYPOINT_EMAIL_CRON_SECRET` in Supabase Edge Function secrets. Use the
   Supabase dashboard or `supabase secrets set --env-file <private-file>`.
   SMTP uses implicit TLS on `smtp.gmail.com:465`. Supabase Edge Functions
   block ports 25 and 587. Credentials belong in Edge Function secrets and
   Supabase Vault. Browser environment variables are public.
3. From the linked Supabase project, deploy with
   `supabase functions deploy email-notifications --no-verify-jwt`. The worker
   requires the dedicated cron secret in the request header. It accepts no
   recipient or message from the request and uses the built-in service role
   only to claim and update server-generated jobs.
4. In Supabase Vault create `waypoint_email_project_url` with the project’s
   HTTPS URL and `waypoint_email_cron_secret` with the same cron secret.
   Run `scripts/schedule-email-notifications.sql` in the SQL Editor. Check
   that the named job runs once per minute in Supabase Cron.
5. Set `VITE_SERVER_EMAIL=true` in the hosted frontend environment and
   rebuild. The Email Updates page uses account-level preferences and
   suppresses browser webhook sends. Accounts can opt in and queue a test to
   their own verified address. The legacy webhook remains available to
   deployments that leave the flag off.

### Verify delivery

Send a test from **Settings → Email Updates** using a verified account you
control and allow for the next scheduler run. Check the Edge Function logs and
the inbox. With two opted-in staging accounts, verify assignments, status
changes and mentions. Give a task a due date within 24 hours, close all app
tabs, and confirm the reminder still arrives. The scheduled worker retries
failed sends up to five attempts. SMTP has no exactly-once guarantee if a
message is accepted immediately before the worker loses its database
connection. Gmail sending limits apply.

For planner reminders, turn on both **Enable Email Delivery** and **Day planner
reminders**, add a dated personal task in Today or Calendar, and close all app tabs.
Verify that a completed, trashed, or rescheduled task does not send a stale reminder.

Local demo data and personal notes stay browser-local and are outside this
server queue.
