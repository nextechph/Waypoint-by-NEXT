# Waypoint navigation audit

The previous desktop sidebar hid collaboration behind individual projects. Eight tabs competed with the member filter. On phones the planning menu offered just two destinations, and personal notes opened over the current page. These choices made the new tools difficult to find.

## Page or popup

| Feature | Recommended surface | Implementation and reason |
| --- | --- | --- |
| Today, My Work, Notifications | Full workspace pages | Keep. Each is a queue users return to and filter. |
| Projects, Timeline, Calendar | Full workspace pages | Keep. Comparing projects and scanning dates need space. |
| Messages | Full page plus project tab | Added direct navigation and project selection. Keep channels, replies, mentions, direct conversations and active members within Chat. |
| Meetings | Full page with a persistent call window | Create, copy, post or join a link. Minimize the room to navigate while connected. Schedule calls from Meetings and join from Calendar. Check devices in the lobby. |
| Drive | Full page plus project tab | Added project selector. Keep folders, search, previews, versions and task attachments together. |
| Notes | Full page | Personal notes open by default. Selecting a project opens shared notes. The project tab remains available. |
| Project overview, board, roadmap, milestones, calendar, activity | Full project views | Keep the selected project visible. Use a view selector where the tab strip is too wide. |
| Gantt and reports | Full roadmap views | Keep the chart and report preview at page width. Export is a button. |
| Task details, subtasks, comments and attachments | Side sheet | Keeps the originating board or list in place. |
| Project backlog | Drawer or docked panel | Keep beside the board while assigning work. |
| Search, new task, board or roadmap setup, new phase, deliverable, column and schedule edits | Dialog | These actions return to a specific place. Keep import review inside setup. |
| Date selection, filters, account menu, mobile project switcher | Popover or bottom sheet | Short selections need very little context. |
| Settings, project membership, email notifications and privacy | Dialog today | Settings is the next candidate for a dedicated page if account, integrations or permission management expands. Keep individual invites and confirmations short. |
| Success, error, warning, reminder, Undo | Toast | Keep actions visible, support dismissal, stop expiry during interaction and queue excess notices. |

## Access and deployment

Desktop exposes Notes under Personal, and Messages and Meetings under Communication, and Drive under Workspace. On phones use More. Messages and Drive open outside projects. Select a project for its chat or attachments. Notifications uses the bell and Backlog is reserved for project tasks. Personal notes and their drafts remain browser-local. The shared features require the migrations in the Supabase README.

Waypoint handles calls inside the app. Local demo calls connect tabs in the same browser profile and origin. Hosted calls require LiveKit and a signed-in account. Meeting guests wait for host approval, and direct calls are limited to the invited accounts. See supabase/README.md for deployment.
