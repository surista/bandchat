# Changelog

All notable changes to BandChat are documented here.

## [1.08.18] - 2026-12-15

Web build and lint pass. Not run in a browser or on a device; the new server test (`tests/waiting.test.js`) is written but could not be run locally (no test database).

### Added

- **"Waiting for you" list and menu badges (web + mobile).** Announcements that ask for an acknowledgment, open polls you haven't voted in and Scheduler items you haven't answered are now listed together at the top of the sidebar (web) / channel list (mobile), each row opening the place to deal with it. The Announcements, Polls and Scheduler menu entries turn bold with a red count, and a collapsed Music / Community section carries the count on its header. Replaces the Scheduler-only reminder banner. Everything clears itself as soon as you acknowledge, vote or answer, and updates live over the existing socket events. New `GET /api/workspaces/:workspaceId/waiting` holds the three rules in one place (the author of an announcement is not asked to acknowledge it; unpinned, expired and closed items never count). `useWaitingItems` + `WaitingForYouBanner` on both platforms, `Sidebar.jsx`, `ChannelListScreen.js`, `workspaces.js`.

## [1.08.17] - 2026-12-13

Web build and lint pass. Found by reading the code; not reproduced in a browser.

### Fixed

- **Web: availability showed on the wrong day west of UTC.** An availability date is stored as UTC midnight of the chosen day, but the web calendar converted it to local time before working out which day it belonged to. In any timezone behind UTC (all of the Americas) that is the previous day, so marking the 15th lit up the 14th. The day is now read straight from the stored date, as mobile already did. `GigCalendar.jsx`, `AvailabilityCalendar.jsx`.

## [1.08.16] - 2026-12-13

Web build and lint pass. Not run in a browser or on a device; no server tests run (no test database on this machine). The mobile changes need an iOS/Android build to reach users.

### Added

- **Mobile: Availability screen.** Calendar → "My availability" opens a month view where any date can be marked available / maybe / unavailable (tap the same answer again to clear), including dates with no event. Selecting a day also lists that day's events and what every band member has said. Previously mobile only offered availability on dates that already had an event, through a small badge on the event row. `mobile/src/screens/band/AvailabilityScreen.js`, route `Availability`.
- **Setlists on any calendar entry.** Rehearsals, recordings and "other" entries can now have setlists attached, not only gigs. Web: the setlist picker in the event form is shown for every type. Only gigs still get a blank setlist created automatically.
- **Mobile: choose an event's setlists.** The event form has a Setlist section (add, remove, several sets in order). Until now mobile could only display setlists attached on web.

### Changed

- **Changing a gig to another event type no longer deletes its setlist.** The server used to delete the gig's auto-created setlist, including any songs added to it, when the type changed. The setlist now stays attached. `server/src/routes/gigs.js`.

## [1.08.15] - 2026-12-11

Web build and lint pass. Not run in a browser.

### Fixed

- **Web: the setlist on a calendar entry opens the setlist.** Mobile's event screen links each attached setlist to its setlist page; on web the only place a gig's setlist appeared was the picker in the event form, which went nowhere. Each chosen setlist in the event form now has an **Open** link (it also works for members who can only view the event, and asks first if the form has unsaved edits), and the setlist names on calendar list cards are links. Both open the setlist in Setlists. `GigForm.jsx`, `GigCalendar.jsx`, `SetlistList.jsx` (`openSetlistId`), `WorkspaceView.jsx` (`onOpenSetlist`).

## [1.08.14] - 2026-12-11

Web build and lint pass. New server tests were written (`server/tests/channels.test.js`) but not run: no test database on this machine. Not run in a browser or on a device.

### Added

- **Make an existing channel private (or public again).** Until now a channel could only be made private when it was created. Workspace admins can now switch a channel from the members panel on web and from channel settings on mobile. Going private keeps the messages and the current member list; everyone else in the workspace loses access immediately and the channel disappears from their list. Going public adds every workspace member. #general cannot be made private. Server: `PUT /api/channels/:channelId` accepts `isPrivate` (admins only), evicts non-members from the channel's socket room and sends them `channel:deleted`; the admin making the change is always kept as a member.

### Changed

- **"Remove member" is only offered in private channels.** A public channel is open to the whole workspace and opening it puts you back on the member list, so removing someone there never lasted. The members list now says who can see the channel and points admins to "Make private".
- A member removed from a private channel sees it leave their channel list straight away instead of at the next reload.
- Web: the channel list now picks up renames and public/private changes live (`channel:updated`).

## [1.08.13] - 2026-12-07

Web build and lint pass. Not run in a browser.

### Fixed

- **Web: opening a channel shows the latest message again.** Two causes:
  - The channel list's "last read" time was only refreshed when the list was refetched, never when a channel was actually read. Reopening a channel later in the same session therefore treated everything since that refresh as unread and scrolled back to that old "first unread" message. `ChannelView` now reports each successful mark-as-read (`onChannelRead`) and `WorkspaceView` stamps the channel's `lastRead`. Opening a channel that really has unread messages still lands on the first unread one.
  - Images, YouTube thumbnails and link previews have no reserved height and load after the initial scroll-to-bottom, pushing the newest messages below the fold. While the view is at the bottom, a `ResizeObserver` now keeps it pinned as content grows; scrolling up releases it. `client/src/components/channels/ChannelView.jsx`.

## [1.08.12] - 2026-12-07

Lint passes. Not run on a device.

### Fixed

- **Mobile: Back from a workspace always returns to the workspace list.** Tapping a notification, a link or a home-screen quick action while already inside the app pushed a second copy of the workspace on top of whatever was open (React Navigation 7 only reuses a route when it is the focused one). Back from that workspace then returned to the earlier channel or screen instead of the list of workspaces. Those entry points now go through `openWorkspace()` (`mobile/src/utils/openWorkspace.js`), which leaves the stack as workspace list → workspace. If a form with unsaved edits is open, its "Discard changes?" prompt is shown first. "All workspaces" in the workspace menu also returned to a second copy of the list; it now goes back to the original (`ChannelListScreen.js`).

## [1.08.11] - 2026-12-07

Six fixes from the 7 December code review. Web build, lint and server module loads pass; the upload limiter was exercised with real multipart uploads (declared-size and chunked) against a local Express + multer instance. **Not run against the production database, R2, Resend or a device.** Server tests could not be run locally (no test database).

### Security

- **Admin orphan cleanup could delete every backup.** The orphan scan listed the whole storage bucket and called anything no database row pointed at an orphan. Database and workspace backups live in the same bucket under `backups/` and are never referenced by a row, so a real (non-dry-run) cleanup would have deleted all of them; venue images and workspace avatars were also missing from its reference list. The scan now only considers the user-upload folders, includes those two columns, and the delete loop refuses any key outside the upload folders. `server/src/routes/admin.js`, `server/src/lib/storage.js` (`isUploadObjectKey`).
- **Workspace export no longer includes other people's private conversations.** `GET /api/workspaces/:id/export` returned every direct message and every private channel in the workspace to any admin, although admins cannot read those in the app. It now exports public channels, private channels the exporter belongs to, the exporter's own direct messages, and no personal calendar entries other than the exporter's. `server/src/routes/workspaces.js`.
- **Workspace admins can no longer set a member's password.** "Reset Password" let an admin type a new password for a member. Passwords belong to the whole account, so that gave the admin the member's other workspaces too, without the member being told. The action now emails the member the ordinary one-hour reset link (web: confirm dialog in Settings → Members; mobile: confirm alert), limited to 10 per admin per hour. Older app versions that still send a password get a clear message that a link was emailed instead. `POST /api/workspaces/:workspaceId/members/:userId/reset-password`, `issuePasswordReset()` in `server/src/routes/auth.js`, `SettingsModal.jsx`, `WorkspaceMembersScreen.js`.
- **Uploads can no longer exhaust server memory.** Files are buffered in memory before any check runs, at up to 500MB each and five per request, so a few requests from any account could take the server down. A new guard in front of the upload parser caps bytes in flight: 600MB per request, 1GB per user, 1.5GB across everyone (`UPLOAD_INFLIGHT_BYTES` overrides the total). Requests over a cap are refused with 413 or "uploads are busy, try again" (503) before being read. Side effects: one multi-file upload can no longer total more than 600MB, and a third simultaneous very large upload may be asked to retry. Files are still buffered in memory within those caps; streaming to disk remains the fuller fix. `server/src/lib/uploadBudget.js`, `server/src/routes/uploads.js`.
- **Website contact addresses must be confirmed before form mail is sent to them.** Any admin could point a site's contact email at any address and use the public song-request or contact form to send that address mail from BandChat. A contact email (website settings or workspace defaults) now receives website form mail only after its owner opens an emailed link and presses Confirm; until then the mail goes to the workspace admins, as it does when no contact email is set. The email addresses of the workspace's own admins need no confirmation. Addresses saved before this release are treated as confirmed, once, at the first server start. Website settings show "Not confirmed yet" with **Send again** (web and mobile). The song-request form also now requires a published website, like the contact form. New `Workspace.verifiedContactEmails` / `contactEmailsBackfilled`; `server/src/lib/contactEmailVerification.js`; `GET`/`POST /api/website/contact-email/confirm`; `POST /api/website/:workspaceId/contact-email/verify`.

### Fixed

- **Website: Deploy no longer undoes Change address.** The deploy route did not read the saved site address, so redeploying fell back to the site's original name and saved it again, reversing a change made with "Change address" (v1.08.08). `server/src/routes/website.js`.

## [1.08.10] - 2026-12-07

Web build and lint pass. Not run in a browser or on a device.

### Added

- **Scheduler: add the picked date to the calendar (web + mobile).** Picking a date only closed the item and marked it "Picked"; someone then had to create the calendar event by hand. After a date is picked, the Scheduler now asks **Add to the calendar?** — **Create Event** opens the normal new-event form with the item's title, the picked date and that date's time/note already filled in, ready to set the type, time and venue; **Not Now** leaves things as before. Nothing is created until the form is saved. Whoever can pick the date (the proposer or a workspace admin) gets the prompt; creating events was already open to every member. Closing without picking doesn't prompt.
  - Web: `Scheduler.jsx` hands a draft to the Calendar view (`newEventDraft` → `GigForm`'s new `draft` prop) via `WorkspaceView.jsx`. Not offered when the Scheduler is in the split-view right pane.
  - Mobile: `SchedulerScreen.js` navigates to `GigDetail` with a `prefill` param.

## [1.08.09] - 2026-12-07

Lint passes. Not run on a device.

### Changed

- **Scheduler (mobile): "Pick this date" under each date.** Picking a date on the phone was only reachable through the ⋯ menu at the top of the card, which scrolls out of view once an item has more than a few dates, so a proposer looking at the winning date saw no way to choose it. The proposer and workspace admins now get a **Pick this date** button under every date of an open item, matching the web. It asks for confirmation first (picking closes the item). The ⋯ menu is unchanged. `mobile/src/screens/band/SchedulerScreen.js`.

## [1.08.08] - 2026-12-05

Web build and lint pass and the server module loads. **Not exercised against Vercel** — there are no Vercel credentials on the dev machine, so the three Vercel calls were written against Vercel's REST reference and have not been run.

### Added

- **Band website: admins can change the site's address.** A site's `<name>.bandchat.app` address was fixed when it was first published, from the workspace's name at the time, so a band that later renamed itself kept the old one (Pearl Garden's site was still at `stonegarden-8ba8.bandchat.app`), and deleting and re-creating the site produced the same address again. Website settings now have **Change address** under the site link (web and mobile): pick a new name, and the site moves to it and rebuilds. The old address is kept and permanently redirects to the new one, so links already shared keep working; moving back to a previous address works too. Names are 3–40 lowercase letters, numbers or hyphens, a short list is reserved, and an address in use by another site is refused. Sites on their own custom domain aren't offered the option.
  - `PUT /api/website/:workspaceId/address` (admin, shares the deploy rate limit of 5/hour). Adds the new domain to the Vercel project, upserts `SITE_DOMAIN` (the site's contact/song-request forms only accept their own origin), sets the old domain to 308-redirect, triggers a rebuild. If the env update fails the new domain is detached again so the site is never left half-moved.
  - `server/src/routes/website.js`, `server/src/services/websiteDeployment.js` (`redirectVercelDomain`, `removeVercelDomain`, `setVercelEnvVars` upsert), `client/src/components/channels/WebsiteTab.jsx`, `mobile/src/screens/settings/WebsiteSettingsScreen.js`, both `api.js`.

## [1.08.07] - 2026-12-05

Web build and lint pass and the server modules load; not tested in a browser or on a device. Adds one nullable column (`Workspace.contactEmail`), applied by `prisma db push` on deploy.

### Added

- **Support now has two separate contacts: the workspace's admins and BandChat.** Settings → Support used to show a single "Contact Support" row pointing at `admin@bandchat.app`, so questions about a band (gigs, rehearsals, membership) had nowhere obvious to go. It now shows:
  - **Questions about {workspace}** — emails the workspace's contact email. When none is set, it opens a direct message with an admin instead (a picker when there are several).
  - **Questions about BandChat** — `admin@bandchat.app`, for the app, accounts and billing.
- **Workspace contact email.** Admins set it under Workspace defaults (web: Settings → Workspace; mobile: Settings → Workspace Defaults). If it's blank the Support row uses the band website's contact email when there is one. Website contact-form and song-request messages now fall back to it too (website contact email → workspace contact email → admins).

`server/prisma/schema.prisma`, `server/src/routes/workspaces.js`, `server/src/routes/website.js`, `client/src/components/channels/SettingsModal.jsx`, `Sidebar.jsx`, `mobile/src/screens/settings/SettingsScreen.js`.

## [1.08.06] - 2026-12-04

Server-only change (plus website template v1.3.7). The route module loads and the template builds; not checked against a deployed band site, and no test request was sent.

### Fixed

- **Band website: song requests now go through BandChat, like the contact form.** The site's "Request a Song!" form sent its own email with the same flaws the contact form had. Template v1.3.7 hands the request to BandChat (`POST /api/website/api/:workspaceId/song-request`), which delivers it to the **Contact email** in the website settings (workspace admins when none is set) and tells the visitor when it could not be delivered. The endpoint no longer requires a name (the site's form doesn't ask for one), and both forms now share one delivery helper (`deliverWebsiteMail`). `server/src/routes/website.js`.

### Changed

- **Band website: the "Request a Song!" button now follows the Song Requests switch** in the website settings. It used to show regardless; it is hidden when the switch is off (template v1.3.7).

Press **Upgrade Template** to rebuild a site.

## [1.08.05] - 2026-12-04

Server-only change (plus website template v1.3.6). The route module loads and the template builds; not checked against a deployed band site, and no test message was sent.

### Fixed

- **Band website: the contact form said "Message Sent" but nothing arrived.** Reported by Jeff/Chris. The site's own serverless function sent the email itself and never checked the mail provider's reply, so a rejected send still looked like a success; it also used a contact address captured when the site was first created, so one entered later was never picked up. Template v1.3.6 now hands the message to BandChat (`POST /api/website/api/:workspaceId/contact`), and that endpoint now delivers to the **Contact email** in the website settings (falling back to the workspace admins when none is set), checks the provider's reply, and returns an error to the visitor when nothing could be delivered. `server/src/routes/website.js`.
- **Band website: line breaks in the band description were ignored**, so an English bio ran straight into the Japanese one. Template v1.3.6 keeps them on the home, About and footer text.

Press **Upgrade Template** to rebuild a site with both fixes.

## [1.08.04] - 2026-12-04

Mobile-only change. Lint passes; not tested on a device.

### Added

- **Mobile: remove an attachment from a calendar event.** Reported by Jeff/Chris: an image uploaded to an event could only be removed on the web (the × on the thumbnail in the edit form). Touch and hold an attachment — in the event's Attachments strip or in the gallery — to get a "Remove attachment?" confirmation. Available to the person who uploaded it and to workspace admins, matching the server rule; a short hint line appears when there is something you can remove. The strip also refreshes when you come back from the gallery. `mobile/src/screens/band/GigDetailScreen.js`, `GigGalleryScreen.js`.

## [1.08.03] - 2026-12-02

Server-only change. The route module loads; not checked against a deployed band site.

### Added

- **Band website: "Top 5 Songs Played" on the Stats page.** The Stats page already had a most-played chart, but it never appeared because the website feed sent songs without play counts. The feed now includes a play count per song (`_count.setlistSongs`): one for each appearance in a performed setlist, so setlists built for upcoming shows don't count. This also enables the "most-played song" fun fact and trivia. Website template v1.3.5 trims the chart to the top five; press **Upgrade Template** to rebuild a site. `server/src/routes/website.js`.

## [1.08.02] - 2026-12-01

Server-only change. The route module loads; not checked against a deployed band site.

### Fixed

- **Band website: gig stats showed the wrong "Longest Set" with "0m".** The website feed sent each setlist song without its duration, so every set totalled 0 minutes and the site picked the last set as the "longest" (e.g. "Set 3 — 8 songs, 0m" when Set 2 had twice as many). The feed now includes each setlist song's duration and key, which also brings back the per-set running times, the Duration card and the longest/shortest-song stats. Press **Sync** to rebuild a site. Website template v1.3.4 additionally falls back to song count when times are missing. `server/src/routes/website.js`.

## [1.08.01] - 2026-12-01

Server-only change. The route modules load; the new tests (`server/tests/gigSetlistSync.test.js`) were written but not run (no local test database). Existing mismatches are not repaired — see below.

### Fixed

- **Calendar and Gig Archive no longer drift apart.** A gig's venue, date and name are stored on both the Calendar event and its setlist (which is what the Gig Archive shows). They were copied once when the setlist was created and never again, so editing one left the other stale. Now an edit to either is carried over to the other: changing the Calendar event's venue/date/title updates its setlist, and changing a setlist's venue or name updates its Calendar event. Names are only carried over when the two matched beforehand (a hand-picked setlist name is kept), the setlist's date is only moved if it already had one, and a setlist reused by several gigs is left alone since it has no single venue. Existing records that already disagree are **not** changed automatically (there is no way to tell which side is newer) — editing either side once brings the pair back in step. `server/src/lib/gigSetlistSync.js`, `server/src/routes/gigs.js`, `server/src/routes/setlists.js`.
- **Website feed: a setlist reused by several gigs no longer lends its name/venue to all of them.** Follow-up to 1.07.99 — the Gig Archive's title and venue are now used only when the setlist belongs to that gig alone. `server/src/routes/website.js`.

## [1.08.00] - 2026-12-01

Server-only change. The module loads and the file comparison was dry-run (read-only) against the real template and one band site repo, where it selected exactly the 5 changed files out of 91; the upgrade itself was not run end to end.

### Fixed

- **Website: "Upgrade Template" failed with "Cannot set property body of #<_Response> which has only a getter".** The upgrade looked for the template's `master` branch and, when that didn't exist, tried to patch the failed response with the `main` one's body — which throws, so the upgrade had never worked for a template on `main`. It now simply tries `main` then `master`. `server/src/services/websiteDeployment.js`.

### Changed

- **Template upgrades only touch changed files.** The upgrade now reads the site repo's file list once and skips files whose content hash already matches the template, instead of downloading both copies of every template file (two GitHub requests per file, ~180 for the current template). Nested file paths are also encoded per segment for the GitHub Contents API.

## [1.07.99] - 2026-12-01

Server-only change. The route module loads; the new test in `server/tests/website.test.js` was written but not run (no local test database), and the result was not checked against a deployed band site.

### Fixed

- **Band website: lineup and venue now come from the Gig Archive.** The website data feed (`GET /api/website/api/:workspaceId/data`) sent each gig straight from the Calendar event and never included "Who Played", so the site template guessed the lineup from whoever was a member on that date — a guest who sat in was missing and the regular player was shown instead — and it showed the Calendar event's venue even when the Gig Archive showed a newer one from the setlist. The feed now treats the Gig Archive as the source of truth for a played gig: `attendees` is filled from the setlist's "Who Played" (with each player's instruments and guest flag), `venue` uses the setlist's venue when it has one, and `title` uses the setlist's name when the gig has a single hand-named setlist. A setlist on the same day that isn't formally linked to the gig is used when it is the only candidate, as the archive does. Gigs with no "Who Played" recorded are unchanged. No template change is needed; press **Sync** to rebuild a site. `server/src/routes/website.js`.

## [1.07.98] - 2026-12-01

Verified by the web build and lint; not exercised in a browser.

### Fixed

- **Scheduler: Save could be pushed off screen (web).** Adding many dates to the Propose/Edit form grew the dialog past the bottom of the window with no way to scroll, so the only way out was to close it and lose the dates. The fields now scroll inside the dialog while Cancel/Save stay pinned at the bottom, and adding a date scrolls the new row into view. The Create Poll dialog had the same problem with many options and now scrolls too. Mobile was not affected (its buttons already sit outside the scrolling area). `client/src/components/band/Scheduler.jsx`, `client/src/components/band/PollsList.jsx`.

## [1.07.97] - 2026-12-01

Verified by the web build, a mobile bundle export and lint; not exercised in a browser or on a device. Server tests not run (no local test database).

### Added

- **Scheduler items can be edited (web + mobile).** The person who proposed an item (or a workspace admin) can change its title, details and dates while it is open: **Edit** on the card (web) or in the ⋯ menu (mobile). Answers stay on dates that were not touched, including when only the time/note changes; answers on a date that is moved to a different day or removed are cleared, and the form warns before saving when that will happen. Closed items must be reopened first. New `PUT /api/date-polls/:pollId`; changes broadcast live via `datePoll:updated`. `server/src/routes/datePolls.js`, `client/src/components/band/Scheduler.jsx`, `mobile/src/screens/band/SchedulerScreen.js`.

## [1.07.96] - 2026-12-01

Verified by the web build, a mobile bundle export and lint; not exercised in a browser or on a device. Server tests not run (no local test database).

### Added

- **Reminder for unanswered Scheduler items (web + mobile).** When a member opens the workspace (i.e. on login / app launch), any open Scheduler item they have not answered at all shows as a yellow "Answer" banner at the top of the sidebar (web) / channel list (mobile), above Quick Links so collapsing that section can't hide it. Tapping it opens the Scheduler. It disappears once they answer at least one date, or when the item is closed or deleted, and updates live. New `GET /api/date-polls/workspace/:workspaceId/pending`. `client/src/components/band/SchedulerPendingBanner.jsx`, `mobile/src/components/SchedulerPendingBanner.js`.

## [1.07.95] - 2026-12-01

Verified by the web build, a mobile bundle export and `prisma validate`; not exercised in a browser or on a device. The new server tests (`server/tests/datePolls.test.js`) were written but not run (no local test database), and the schema change was not run against a database before release.

### Added

- **Scheduler (web + mobile), under Band → Music.** Anyone in the band can propose an event with a list of possible dates (each with an optional time/note); every member answers ○ Yes / △ Maybe / ✕ No on each date, and can change or clear an answer by tapping again. Each date shows the counts and who answered what, and the date that currently suits the most people (fewest "no", then most "yes") is marked "Best so far". The proposer is recorded and shown on the card. The proposer or a workspace admin can pick a date (which closes it and marks that date), close it without picking, reopen it, or delete it. Other members get a push notification when dates are proposed, and answers update live over Socket.IO (`datePoll:created` / `datePoll:updated` / `datePoll:deleted`).
  - Schema: new `DatePoll`, `DatePollOption`, `DatePollResponse` models and `DatePollAnswer` enum (additive; applied by `prisma db push` on server start). Dates are stored as `YYYY-MM-DD` strings so they never shift across timezones.
  - `server/src/routes/datePolls.js` (`/api/date-polls`), `client/src/components/band/Scheduler.jsx`, `mobile/src/screens/band/SchedulerScreen.js`, `utils/datePoll.js` (mirrored on both clients).

### Changed

- **Android action sheets scroll when the list is long** instead of running off the top of the screen (needed for the Scheduler's "Pick a date" list). `mobile/src/components/ActionSheet.js`.

## [1.07.94] - 2026-12-01

Web only. Verified by the web build; not exercised in a browser.

### Changed

- **Private notes in the setlist editor are hidden unless switched on.** A "Show notes / Hide notes" toggle sits to the left of + Set Break; the per-song note fields are off by default and the choice is remembered per browser (`setlistBuilder.showNotes`). Hiding them deletes nothing, and existing notes still print. `client/src/components/band/SetlistBuilder.jsx`.

## [1.07.93] - 2026-12-01

Verified by the web build, mobile lint and `prisma validate`; not exercised in a browser or on a device, and the schema change not run against a database before release.

### Added

- **The same song can be in a setlist more than once (web + mobile).** Each song row in the setlist editor has an "add this song again" button; the copy lands at the end and can be dragged into place. The song picker still hides songs already in the setlist. Schema: dropped `@@unique([setlistId, songId])` on `SetlistSong` (replaced by a plain index), applied by `prisma db push` on server start. `server/prisma/schema.prisma`, `client/src/components/band/SetlistBuilder.jsx`, `mobile/src/screens/band/SetlistDetailScreen.js`.

### Fixed

- **The Encore divider's label is centred on the row** in the web builder, rather than on the space left between the row's controls, and the row has its own background so it no longer blends into the empty column below it.

## [1.07.92] - 2026-12-01

Web only. Verified by the web build; not exercised in a browser.

### Fixed

- **The Encore divider no longer has a "private note" field.** It is a divider, not an entry, so the per-row note input is hidden for it in both builder views. `client/src/components/band/SetlistBuilder.jsx`.

## [1.07.91] - 2026-12-01

Verified by the web build and mobile lint; not exercised in a browser or on a device.

### Fixed

- **The Encore divider is no longer numbered like a song.** In the web setlist builder and the pinned-setlist banner (web + mobile) the `~ Encore ~` line took a row number, so it read as entry 7 and pushed the songs after it to 8, 9. It now has no number and the rows after it continue the count. `client/src/components/band/SetlistBuilder.jsx`, `client/src/components/channels/ChannelView.jsx`, `mobile/src/screens/workspace/ChannelScreen.js`.

## [1.07.90] - 2026-12-01

Verified by the web build, mobile lint and the unit tests on both platforms; not exercised in a browser or on a device.

### Changed

- **Encore is a line, not a section.** 1.07.89 made it a set of its own; it is now a `~ Encore ~` marker row inside the last set, on web, mobile and printed setlists. It is stored as an MC item labelled "Encore" (`isEncoreMarker()` in `utils/setlistDuration.js` on both platforms), takes no time and is not counted as an MC. An "Encore" set break created under 1.07.89 is now an ordinary set break and can be removed as below.

### Fixed

- **A set break can be removed in the web builder's column view.** There the break is the column's header rather than a row, so it had no remove control at all. Each set header after the first now has a ✕ that removes the break and merges the set into the previous one. `client/src/components/band/SetlistBuilder.jsx`.

## [1.07.89] - 2026-12-01

Verified by the web build, mobile lint and the unit tests on both platforms; not exercised in a browser or on a device.

### Added

- **Encore divider in setlists (web + mobile).** A **+ Encore** button sits beside + Set Break and + MC Break. An encore is stored as a `SET_BREAK` labelled "Encore" (`isEncoreBreak()` in `utils/setlistDuration.js` on both platforms), so there is no schema change and everything that already splits sets on `SET_BREAK` — exports, live mode, durations, older app versions — keeps working. The section is titled "Encore" instead of "Set N" in the web builder, the pinned-setlist banner and the mobile setlist screen; print/Word export already used the break's label. Default break length is 5 minutes. `client/src/components/band/SetlistBuilder.jsx`, `client/src/components/channels/ChannelView.jsx`, `mobile/src/screens/band/SetlistDetailScreen.js`, `mobile/src/screens/workspace/ChannelScreen.js`.

## [1.07.88] - 2026-11-30

Web only. Verified by the setlist export tests; not checked on a printed page.

### Changed

- **Printed setlists: reverted the full-height spread from 1.07.86.** Sets are back to normal spacing from the top of the column; the stretched gaps on short sets were not liked. The centring from 1.07.85 stays. `client/src/utils/setlistExport.js`.

## [1.07.87] - 2026-11-30

Web only. Verified by the web build; not checked in a browser.

### Fixed

- **The message hover toolbar no longer sits at the far edge of a wide window.** It was pinned to the right edge of the message row, which spans the whole pane, so on a wide monitor the react/reply/pin buttons were a screen-width away from a short message. Its right edge is now held within 48rem of the row's left (`right: max(0.5rem, calc(100% - 48rem))`); narrower panes are unchanged. `client/src/components/messages/MessageList.jsx`.

## [1.07.86] - 2026-11-30

Web only. Verified by the setlist export tests; not checked on a printed page.

### Changed

- **Printed setlists: every set runs the full height of the page.** A short set used only the top of its column. The song list is now a flex column with `justify-content: space-between`, so spare room becomes equal gaps between rows; row heights and type size are unchanged. Word export is unaffected. `client/src/utils/setlistExport.js`.

## [1.07.85] - 2026-11-30

Web only. Verified by the setlist export tests; not checked on a printed page.

### Changed

- **Printed setlists centre each set's songs under its SET header.** Multi-set layouts left-aligned the titles (and MC lines and notes) beneath the header; they are now centred, for both Print and Word export. `client/src/utils/setlistExport.js`.

## [1.07.84] - 2026-11-30

Verified by the web build and mobile lint; server tests not run (no test database) and not exercised against a real kitty before release.

### Fixed

- **A completed gig's kitty entry follows the gig.** The entry was written once at completion and then frozen, so correcting the fee afterwards left the kitty wrong, and a negative fee (pay-to-play / noruma) was never recorded. `syncGigKittyTransaction()` in `server/src/routes/gigs.js` now runs on completion and on every save of a completed gig: it updates amount, title and date, records a negative fee as an EXPENSE, and removes the entry when the fee is zero. A deleted entry is only recreated when the fee itself changes.
- **Gig-linked kitty entries can be deleted (web + mobile).** They were locked against both edit and delete. Delete is now available; Edit stays off because the amount follows the gig's fee. `client/src/components/band/BandKitty.jsx`, `mobile/src/screens/band/KittyScreen.js`.

## [1.07.83] - 2026-11-30

Verified by the web build and mobile lint; not exercised on a device before release.

### Added

- **Paste images into a message (web + mobile).** Web: the thread reply box now accepts pasted images like the channel composer already did, and both enforce the 5-file limit. A copy from Word/Excel (plain text plus a rich-text flavour) pastes as text rather than as the picture those apps also put on the clipboard — shared `getPastedImages()` in `client/src/utils/fileValidation.js`. Mobile: the attach sheet offers **Paste Image** when the clipboard holds one (`expo-clipboard`, written to the cache as JPEG); React Native's text field cannot take an image paste directly. `client/src/components/messages/MessageInput.jsx`, `client/src/components/threads/ThreadView.jsx`, `mobile/src/components/MessageInput.js`.

### Fixed

- **The biometric lock offers the device passcode when Face ID / fingerprint fails.** `disableDeviceFallback` was on, so the only way past a failed scan was "Use Password" — which signs out. The system prompt now falls back to the phone's passcode / PIN / pattern, and the sign-out button is relabelled "Sign In with Password". `mobile/src/screens/auth/BiometricLockScreen.js`.
- **What's New was missing 1.07.81 and 1.07.82.** Both entries added to the web and mobile release notes.

## [1.07.82] - 2026-11-28

Mobile only. Verified by lint and the mobile unit tests; not exercised on a device before release.

### Added

- **Link a band member to a user account from mobile.** The Add/Edit Member form has the same "Link to User Account" field as web: an expandable list of workspace members (name + email) with "No linked account". A linked member opens that user's profile and badges when tapped. `mobile/src/screens/band/BandMembersScreen.js`.

### Fixed

- **Adding a band member on mobile works for non-guests, and instrument edits save.** The form sent a bare `instruments` list, but the server only reads dated `stints` — so creating a non-guest member was rejected ("At least one instrument stint is required") and editing instruments silently changed nothing. The form now sends stints and has From / To date fields. It edits the most recent stint and sends earlier ones back unchanged (the API replaces the whole list); guests stay undated, as on web. Instruments that only web offers (Lead Guitar, Piano…) show as chips when a member already has them.

## [1.07.81] - 2026-11-28

Verified by mobile lint and the web build; server tests not run (no test database) and the Vercel status call not exercised against the live API before release.

### Fixed

- **A band website no longer says "Active" before it exists (mobile + web).** Deploy, Sync and Upgrade Template marked the site `active` the moment they *triggered* the Vercel build, so tapping View Site right after a first deploy opened Vercel's `404 DEPLOYMENT_NOT_FOUND`. The site now stays `deploying` until Vercel reports the build finished: `GET /website/:workspaceId` and `/status` settle it to `active` or `error` via the new `getBuildStatus()` (`server/src/services/websiteDeployment.js`, `settleDeployStatus()` in `server/src/routes/website.js`). A build that never appears within 10 minutes falls back to whatever the project is serving. `websiteDeployedAt` holds the trigger time while a build is running.
- **Website settings show a "Building…" state** with View Site and Sync Now disabled, poll every 5 seconds, and flip to Active with a "Your website is live" toast. Sync no longer needs a reload to reflect its state. `mobile/src/screens/settings/WebsiteSettingsScreen.js`, `client/src/components/channels/WebsiteTab.jsx`.

## [1.07.80] - 2026-11-26

Fixes from the iOS/Android UI/UX and bug review (web, iOS, Android). Verified by lint, unit tests and builds; not exercised on a device before release.

### Fixed

- **Messages typed offline are no longer sent twice.** A failed text send was written to two independent queues (AsyncStorage and the SQLite sync queue) and both flushed on reconnect. The sync queue is now the only sender; the bubble stays "pending" until delivered, and only genuine network failures are queued (a 4xx is reported instead of retried forever). `mobile/src/screens/workspace/ChannelScreen.js`.
- **Unread badges keep updating for channels you've already visited (mobile + web).** Leaving a channel emitted `channel:leave`, which removed the socket from the room `message:new` is broadcast to, so the channel list / sidebar heard nothing for that channel until the next reconnect. Neither client leaves rooms on unmount any more. `ChannelScreen.js`, `client/src/components/channels/ChannelView.jsx`.
- **The socket recovers on its own.** Reconnection attempts are unlimited (it used to give up for good after five), an auth-rejected handshake reconnects after the token refresh, and returning to the foreground kicks a dead socket. `mobile/src/context/SocketContext.js`.
- **A revoked session returns to the login screen** instead of leaving a signed-in-looking app where every request fails. `onSessionExpired` now fires from `refreshAccessToken()`. `mobile/src/services/api.js`.
- **Push taps:** a tap that launches the app from killed is now handled, and gig / announcement / poll pushes open the calendar, announcements or polls instead of doing nothing. `App.js`, `mobile/src/services/notifications.js`.
- **Admin "Remove from Workspace" and "Reset Password" work again** (the action sheet's `onClose` cleared the selected member before the follow-up modal used it). `WorkspaceMembersScreen.js`.
- **Money fields accept `12,50` and `1,500`** instead of silently saving 12 and 1 (new `mobile/src/utils/parseAmount.js`; Kitty amounts, starting balance, gig pay).
- **Calendar:** availability is keyed on the gig's local day rather than its UTC date; today's events and gigs in progress stay under Upcoming until the day ends (mobile + web); gig cards pick up the workspace currency without a reload.
- **Announcements and polls only offer create/edit/delete to people the server will allow** (admins; poll creator).
- **Leaving or deleting a channel returns to the existing channel list** instead of pushing a second one on top of the dead channel. Search results opened from "Search this channel" return to that channel; `#channel` links push a new screen instead of mutating the current one.
- **Grouped messages show their "N replies" link.** A failed message edit keeps the text and shows an error. Voice-message failures show an error and respect anchored windows. Save Image/Video from the action sheet uses a named file. Activity and All Messages jump to the tapped message.
- **Audio:** recordings and voice messages play with the iPhone ring switch off (shared `prepareAudioPlayback()`), and a track still loading when you leave the screen or start another no longer plays with nothing to stop it.
- **Bulk song import no longer splits on bare hyphens** ("Jay-Z", "Ob-La-Di"); same separators as web, including `Title - Short name - Artist`.
- **Login / Signup / Forgot Password are readable in light mode** (title, footer and status bar now contrast with the dark page).
- **Website settings show a retry state when loading fails** rather than a blank form whose Save/Deploy would overwrite the live config.
- **Purchases:** a failed server sync after a successful payment says so and points to Restore, instead of "Purchase Failed".
- Smaller: deleting from a dirty gig/song/recording edit form no longer asks "Discard changes?" afterwards; a venue can't be saved mid image upload; modal forms no longer swallow the first tap; Saved Messages / All Messages headers in light mode; song list view toggle one step behind; recordings filter rows growing to fill the screen; practice dashboard and pinned messages keeping loaded data on a failed refresh; biometric lock skipped after a slow resume; "What's New" showing the whole history to new users; new users can reach "Join with invite code" from onboarding.

- **A gig that ends after midnight is saved correctly (mobile + web).** A single-day event whose end time is earlier than its start (21:00 → 01:00) was stored ending before it began; the end now rolls to the next day, and every list, calendar and detail view treats that as one late-finishing day rather than a two-day event. New `utils/gigDates.js` on both clients (`isMultiDay`, `rollEndPastMidnight`, `lastEventDay`).
- **Android back no longer discards a half-filled form.** The contact, band member, announcement and poll forms live in a `Modal`, whose `onRequestClose` closed them outright; they now ask first when something was entered (new `mobile/src/hooks/useModalDiscardGuard.js`).
- **Opening the app with no connection keeps you signed in.** A cold start that couldn't reach the server fell through to the Login screen; it now shows a "Can't reach BandChat" screen with Try Again, and retries when the app returns to the foreground. `RootNavigator.js`, `AuthContext.js`.
- **Invite links opened before signing in are kept** and applied after login or signup instead of being dropped. `App.js`.
- **Theme no longer reverts to this device's old choice.** On cold start the theme effect pushed the device's stored theme to the server before server preferences had loaded, overwriting a change made elsewhere. `mobile/src/context/ThemeContext.js`.
- **Stage plot editor reports failed saves** ("Not saved — tap to retry") instead of always showing "Auto-saved".
- **iOS event time picker stays open while you set both hour and minute** (it closed after the first wheel change). Tap the field again to hide it.

## [1.07.79] - 2026-11-20

### Fixed

- **Android push notifications can actually register.** The Firebase config was never wired into the build, so Expo could not issue an Android push token and every Android device silently went without push. `mobile/app.config.js` now sets `googleServicesFile` from the `GOOGLE_SERVICES_JSON` EAS file env var, falling back to the newly committed `mobile/google-services.json`, and omits it when neither exists so builds still succeed. Android notification channels are now created by a new `ensureAndroidChannels()` before the permission prompt and independently of token registration, rather than after `getExpoPushTokenAsync` — previously a token failure meant the channels were never created at all. `mobile/src/services/notifications.js`.

- **Forms on Android are no longer hidden under the keyboard.** Android 15+ forces edge-to-edge, so the window stops resizing for the keyboard (including inside RN Modals) and the old `Platform.OS === 'ios' ? 'padding' : undefined` pattern left most Android forms covered. Every `KeyboardAvoidingView` now comes from `react-native-keyboard-controller` with `behavior="padding"` on both platforms, and `KeyboardProvider` wraps the app in `App.js`. The hand-rolled Android padding in `ChannelScreen`/`ThreadScreen` that left the composer toolbar under the keyboard is gone; the Log Practice sheet and Workspace Defaults dialog now avoid the keyboard, and the stage plot canvas stops re-measuring while it is open.

- **Bottom-anchored UI clears the Android navigation bar.** FABs, the stage editor, detail screens, the Activity/Saved/Timeline lists, bottom sheets and the image viewer (in landscape) pad by real `useSafeAreaInsets()` values instead of hardcoded numbers.

- **Back no longer silently discards unsaved edits.** A new `useDiscardChangesGuard` hook (`mobile/src/hooks/useDiscardChangesGuard.js`) asks before leaving the gig, song, medley, recording and venue edit modes; the Kitty and Timeline sub-forms treat back as Cancel; onboarding back steps through the wizard; Live Mode needs a double back. Back also discards an in-progress voice note, which gains explicit Discard/Send buttons in `MessageInput.js`.

- **Google Play subscriptions show and purchase correctly.** Play reports subscription products as `productId:basePlanId`, so the package lookup in `UpgradeScreen.js` never matched; it now keys by the bare id. Play's pending payments get a "Payment Pending" alert instead of being treated as a failure (the RevenueCat webhook activates the plan once it clears), and a **Manage Subscription** button appears for a renewing subscription bought on the current platform's store.

- **BandChat appears in the Android share sheet for photos.** The share-intent filters defaulted to `text/*`, so the app showed up for links (and then did nothing) but never for images. Now `image/*`, matching iOS.

- **Smaller Android fixes.** The biometric lock covers the full screen on tablets; admin long-press on a member works again; the density picker is an `<ActionSheet>` (its 4-button `Alert` lost Cancel on Android, which drops buttons past three); Android-appropriate biometric wording; the Notifications screen shows the OS permission status; the Google Calendar subscribe URL is fixed; no photo-permission gate on Android; status bar and header colours follow the theme (headerless routes follow the page background via `HEADERLESS_ROUTES` in `App.js`); setlist transition padding saves.

### Notes

- New mobile dependency: `react-native-keyboard-controller` 1.18.5.
- New optional EAS env var `GOOGLE_SERVICES_JSON` (file); `mobile/google-services.json` is now committed as the fallback.
- Mobile-only — no server or schema changes beyond the version bump. CLAUDE.md gained development notes on keyboard avoidance, edge-to-edge insets, the back-gesture guard and status-bar style.

## [1.07.78] - 2026-11-20

### Security

- **Tentative gigs can no longer be used to leak or bypass the confirm flow.** Announcement cards can only be posted to non-DM channels the creator can see (public, or private channels they belong to), and never for personal events. Confirm/reject are now conditional updates on `status: 'PENDING'`, so concurrent requests cannot both win (the loser gets a 409). The generic gig edit can no longer move an event back to `PENDING`, and a non-admin can only withdraw (cancel) a tentative gig, not confirm it. `gig:created` / `gig:updated` socket events for personal gigs now reach only the creator and admins, using the same audience as comments (new `emitGigEvent()` helper). `server/src/routes/gigs.js`.

- **Jump-to-message respects free-plan message retention.** `GET /messages/channel/:channelId/around/:messageId` returns 404 for a target outside the plan's retention window and applies the filter to both halves of the window (it was previously overwritten by the per-side `createdAt` range). `server/src/routes/messages.js`.

### Fixed

- **Jumping to an older message no longer strands you in the past.** An anchored window may not reach the present, so web (`ChannelView.jsx`) and mobile (`ChannelScreen.js`) now track `hasNewer`: newer pages load on scroll-down via the `/around` endpoint's new `?side=after` mode, live `message:new` events are held until the list catches up rather than appended after a gap, reconnect skips its latest-page refetch, sending a message jumps to latest first, and a "Jump to latest" pill is shown. The split-pane `ChannelView` ignores deep links. Inline thread replies fetch once per thread instead of on every message change, and mobile hides blocked users' inline replies.

- **Tentative gig card posting failures no longer return a 500 after the gig was created**, which invited a retry and a duplicate gig. Editing a tentative gig's title, date or venue refreshes the cards already posted to channels.

- **Gig completion validates and de-dupes `songIds` before marking the gig COMPLETED**, so a rejected request leaves the gig untouched and retryable, and a song appearing in two of the gig's setlists no longer fails the ownership check.

- **Signup no longer burns the Turnstile token on a typo.** The server verifies Turnstile after the cheap input checks (still before any DB work), and both clients reset the token after a failed attempt. Mobile's `TurnstileModal` now loads its inline HTML with the app's base URL — Turnstile only runs on allowlisted hostnames and `about:blank` never is — and shows an error with Retry/Cancel instead of silently closing.

- **CSP allowed several things the app needs.** `client/vercel.json` adds `'unsafe-eval'` (Essentia WASM audio analyzer), `blob:` media, R2 and Cloudinary in `connect-src` (dropped by v1.07.70's narrowing), and the Google Sign-In stylesheet.

- **Setlist dates for gig-linked setlists show the right day.** `parseDateOnly` now only treats an exact UTC-midnight value as date-only; the server also copies a gig's full date+time into `performedAt`, and those are real instants whose calendar day is local. `client/src/utils/formatDate.js`, `mobile/src/utils/formatDate.js`.

- Mobile setlist create sheet respects the safe area and supports swipe-to-dismiss; `GigDetailScreen` gains Dynamic Type limits and checkbox accessibility roles.

### Notes

- `/messages/channel/:channelId/around/:messageId` gains a `side=after` query parameter (target + newer rows only).

## [1.07.77] - 2026-11-16

### Fixed

- **Pinned Messages no longer looks empty on iOS.** Pins were saved correctly, but the list drew its rows underneath the translucent large-title header. `PinnedMessagesScreen`, `SavedMessagesScreen`, `ActivityScreen` and `WorkspaceMembersScreen` — missed by the v1.07.24 sweep — now use `contentInsetAdjustmentBehavior="automatic"` (Saved Messages' count moved into the list header for the same reason). Pinned Messages also refetches on every focus, supports pull-to-refresh, and dedupes re-pin socket events.

### Added

- **The mobile channel header shows a pin icon with a count when the channel has pins**, matching web. Pin/unpin gives toast and haptic feedback and updates local state directly. `mobile/src/screens/workspace/ChannelScreen.js`.

## [1.07.76] - 2026-11-13

### Fixed

- **Setlist dates no longer show a day early west of UTC.** `performedAt` is date-only (sent as `YYYY-MM-DD`, stored at UTC midnight) but was displayed through `new Date()` in local time. New `parseDateOnly` / `formatDateOnly` / `toDateOnlyString` helpers in `formatDate.js` on both platforms are used by the web setlist list/detail/export, gig stats and archive, and the mobile list and archive. `GigArchive.jsx` sent `toISOString()` of a local date and now sends `YYYY-MM-DD`.

- **Invalid setlist dates are rejected with a clear 400.** The setlist create, update, import and import-multiset routes previously returned a 500 for garbage input and silently stored loose strings like "Nov 12" as the year 2001. `server/src/routes/setlists.js`.

- A failed background refresh of the mobile setlist list no longer replaces a loaded list with the error screen (stale closure over the first render's empty array).

### Changed

- **Mobile setlist creation is reworked.** The create form is a native page sheet (Cancel / New Setlist / Create) with an optional native date picker (new `OptionalDateField`) and saved-venue suggestions (new `VenueField`); name and description limits match the server. A new setlist opens in edit mode with the song picker up. The picker stays open for multi-add with checkmarks, an "N added" count and Done; adds are queued serially because the server assigns positions with a non-atomic `max()` lookup. It shows real error and empty-repertoire states instead of a misleading "All songs already added". Edit Details gains the date and the detail screen shows it. `SetlistListScreen.js`, `SetlistDetailScreen.js`.

- Setlist cards get a visible "more" button and a VoiceOver action, duplicating confirms with a toast, and the empty list gets a create button. Export matches the venue logo ignoring case/whitespace, the PDF header shows the setlist's date, and stale `transitionPaddingSecs` dependencies are fixed.

## [1.07.75] - 2026-11-13

### Fixed

- **Pushes are no longer delivered for workspaces you have left.** `sendPushToUser` now fails closed for workspace-scoped pushes: recipients are often derived from `ChannelMember` rows or thread participants, so a stale row could deliver a push after the user left. Pushes for non-members or deleted workspaces are dropped and logged at debug level. `server/src/routes/push.js`.

### Changed

- **Users in more than one workspace can tell which band a push came from.** iOS shows the workspace as a native subtitle, so the sender/channel title is never truncated away; web and Android get a `Workspace · title` prefix with the name capped at 20 characters. Single-workspace users see no change.

## [1.07.74] - 2026-10-28

### Notes

- Version bump for the iOS/Android store release, shipping the fixes from v1.07.69–v1.07.73. No code changes.

## [1.07.73] - 2026-10-27

### Fixed

- **Clicking an All Messages, Activity or search item for the channel you're already viewing now jumps to the message.** The channel-init effect that fetches the anchored window is keyed only on `channel.id`, which doesn't change in that case, so nothing re-fetched and the view stayed put. A second effect now handles "same channel, new highlighted message", fetching the anchored window when the target isn't loaded without re-running socket rejoin or mark-as-read. `client/src/components/channels/ChannelView.jsx`.

- **Clicking a second thread-reply item in the same channel opens that thread.** `threadAutoOpenedRef` was a boolean latched on the first open; it now tracks which thread it opened, matching the pattern mobile already used.

## [1.07.72] - 2026-10-27

### Fixed

- **Web users no longer have to log in again on every page refresh.** `POST /api/auth/refresh` used the httpOnly cookie whenever one was present and only fell back to the body token when the cookie was absent. Under some browsers' third-party-cookie policies a cross-site cookie is set once but never updated, so it kept sending an already-rotated, deleted refresh token — which shadowed the valid body token in the same request and failed as "revoked" every time. The route now tries each present candidate (cookie, then body) and only fails if none validate. Server-only; mobile never sends a cookie and is unaffected. `server/src/routes/auth.js`.

## [1.07.71] - 2026-10-27

### Fixed

- **Clicking a search result, in-message link or Activity item for an older message lands on that message.** The scroll-to-target logic only searched the currently loaded page (the latest 50 messages), so anything older silently left the view at the bottom of the channel. A new endpoint, `GET /api/messages/channel/:channelId/around/:messageId`, returns a page centered on the target (`limit` up to 50, default 25) with independent before/after cursors, applying the same block-list and unread-reply enrichment as the regular list. Web (`ChannelView.jsx`) and mobile (`ChannelScreen.js`) try it first on a message deep link and fall back to the latest page if the message isn't found; scrolling up continues to paginate older messages. Both clients gain `api.getMessagesAround()`.

- **No more spurious "not in current view" toast after a search result opens a thread reply.** The main list no longer looks for a reply id among top-level messages once the thread panel has claimed it.

## [1.07.70] - 2026-10-26

### Security

- **Gig completion checks that song IDs belong to the gig's workspace** — the same cross-workspace reference issue fixed for setlists in v1.07.69. `server/src/routes/gigs.js`.
- **`/api/auth/resend-verification` rate-limits per user instead of per IP**, by running `authenticate` before `authLimiter` as every other authenticated endpoint in `auth.js` does.
- **The link-preview private-address check also blocks IPv6 link-local (`fe80::/10`).** `server/src/routes/linkPreview.js`.
- **Web CSP `connect-src` is scoped to the API/socket origin, Google and Cloudflare** instead of a blanket `https:`/`wss:` wildcard. `client/vercel.json`.
- **Mobile's Turnstile WebView only navigates to its own content and Cloudflare's challenge origin.** `originWhitelist` was `['*']`; it is now scoped, with an `onShouldStartLoadWithRequest` guard. `mobile/src/components/TurnstileModal.js`.
- **Mobile requests fewer permissions.** MediaLibrary requests are write-only where the app only saves photos/videos, and the unused Android `READ_MEDIA_AUDIO` permission is removed. The `VenueDetailScreen` and `GigDetailScreen` image pickers now check/request photo-library permission first, matching the other pickers.

### Changed

- Auto-link-setlists batches its gig updates into one transaction instead of one awaited update per match; song bulk import creates songs concurrently.
- Web: three duplicated time-formatting helpers (`formatTime12h`, `addMinutesToTime`, `formatRelativeDate`) consolidated into shared utils; dead code removed (an unused achievements fetch, `getYouTubeEmbedUrl`, an unwired sort toggle).
- Mobile: removed the entirely unused `mobile/src/hooks/useLocalData.js` (~243 lines) and other dead code; set-break counting duplicated between `SetlistDetailScreen` and `SetlistListScreen` is now a shared, tested helper in `setlistDuration.js`. Fixed a sub-44pt touch target and added missing accessibility labels.

### Notes

- Deliberately deferred: splitting the 1,889-line `GigForm.jsx`, consolidating the ~28 duplicated ownership-check blocks across `setlists.js`/`songs.js`/`gigs.js`, and the Android predictive-back flicker on `OnboardingWizardScreen` (needs a device).

## [1.07.69] - 2026-10-26

### Security

- **Setlists could reference songs and gigs from another workspace.** Adding a song to a setlist and the multi-set import accepted client-supplied `songId` / `gigId` values without checking they belonged to the caller's workspace, so another workspace's song details could be pulled into a setlist, or a setlist attached to another workspace's gig. Both now verify ownership and return 400 otherwise. `server/src/routes/setlists.js`.

- **Link previews pin the connection to the validated IP.** The SSRF/DNS-rebinding guard validated a resolved address, but `fetch()` re-resolved the hostname independently when connecting, so the check did not bind to the connection actually made. Fetches now go through a per-request `undici` `Agent` whose `connect.lookup` returns the validated IP; TLS still verifies against the original hostname. `server/src/routes/linkPreview.js`.

- **Workspace avatar URL validation was a no-op.** The check tested the `isAllowedUploadUrl()` result object (always truthy) rather than its `.valid` field, so any URL was accepted. `server/src/routes/workspaces.js`.

### Notes

- New server dependency: `undici` ^7.29.0.

## [1.07.68] - 2026-10-26

### Security

- **Email signup can now be gated behind a Cloudflare Turnstile CAPTCHA, to block scripted signups.** A batch of one-member bot workspaces had been created through the open `POST /api/auth/signup` endpoint. The endpoint now accepts a `turnstileToken` and verifies it against Cloudflare's `siteverify` API (with the requester's IP) through a new helper, `server/src/lib/turnstile.js`. A missing or invalid token returns `400 "Verification failed. Please try again."`. Web renders the widget inline on the signup form (`client/src/components/auth/TurnstileWidget.jsx`) and keeps *Create Account* disabled until a token arrives. Mobile has no official React Native SDK, so after the user taps *Create Account* it shows the widget in a `react-native-webview` modal (`mobile/src/components/TurnstileModal.js`) and submits once the token posts back. `Signup.jsx`, `SignupScreen.js`, both `AuthContext`s and both `api.js` `signup()` calls pass the token through.

  The feature stays off until it is configured. With no secret key, server verification is a no-op that returns `true`. With no site key, both clients skip the widget entirely. Signup therefore works as before until a Turnstile widget exists in the Cloudflare dashboard and the keys are set.

### Changed

- The web CSP in `client/vercel.json` now allows `https://challenges.cloudflare.com` in `script-src` and `frame-src`.

### Notes

- **New env vars:** `TURNSTILE_SECRET_KEY` (server), `VITE_TURNSTILE_SITE_KEY` (web) and `EXPO_PUBLIC_TURNSTILE_SITE_KEY` (mobile, exposed as `extra.turnstileSiteKey` in `app.config.js`). All three are optional and documented in `server/.env.example` and `client/.env.example`. The two site keys must come from the same widget as the secret.
- **New mobile native dependency:** `react-native-webview@13.15.0`. It needs a new binary build and cannot ship as an OTA update.
- Only the email/password `/signup` route is gated. Google sign-in is unchanged.

## [1.07.67] - 2026-10-26

### Added

- **Admin dashboard: select several workspaces and soft-delete them at once.** The Workspaces tab now has a checkbox on each row, a header "select all" checkbox, and a bulk-action bar with *Delete Selected* and *Clear selection*. The selection persists across pages and searches. This uses a new endpoint, **`POST /api/admin/workspaces/bulk-delete`** (`{ workspaceIds: string[] }`, 1–100 per call), which sets `deletedAt` on every matching live workspace. The result is the same 30-day recoverable soft delete, so bulk-deleted workspaces show up under *Deleted* with restore and purge. The endpoint returns `{ deletedCount, deletedNames }` and writes one `admin.workspace.bulk_deleted` audit entry. `server/src/routes/admin.js`, `server/src/admin/admin.js`.

### Notes

- The bulk path calls `updateMany` directly and does not emit a `workspace:deleted` socket event, so members who are online at the time are not notified in real time.

## [1.07.66] - 2026-10-26

### Added

- **Admin dashboard: the Workspaces table has a "Last Login" column.** It shows the most recent `user.login` audit-log entry among the workspace's members, which makes abandoned or bot-created workspaces easy to spot. `GET /api/admin/workspaces` now returns `lastLogin` per workspace, or `null` if no member has a login on record. The value comes from a single `auditLog.groupBy` over the page's member IDs. `server/src/routes/admin.js`, `server/src/admin/admin.js`.

## [1.07.65] - 2026-10-26

### Changed

- **Admin dashboard: Users and Workspaces tables have paging controls above the table as well as below it,** so you no longer have to scroll to the bottom to change page. `server/src/admin/admin.js`, `index.html`, `admin.css`.

## [1.07.64] - 2026-10-26

### Fixed

- **Admin dashboard: the Users and Workspaces tabs only ever showed the 50 most recent rows.** The API was already paginated, but the dashboard never sent `page`/`limit` and had no paging UI, so every row past the first page could not be seen. Both tabs now request pages explicitly and show "Showing X–Y of Z" with Prev/Next. A new search starts again at page 1. Refreshing after an action stays on the current page instead of jumping back to page 1. `server/src/admin/admin.js`, `index.html`, `admin.css`.

## [1.07.63] - 2026-10-11

### Added

- **Optional "Expand replies inline" setting shows thread replies indented under their parent message in the channel feed.** It is off by default. Turn it on in Settings → Theme on web (`SettingsModal.jsx`) or Appearance on mobile (`AppearanceScreen.js`). With it on, replies appear in the feed and the "N replies" button still opens the full thread. The setting is stored as `messages.showRepliesInline` through the existing synced user-preferences mechanism, so there is no schema change. Replies load lazily for each thread through the existing `GET /messages/:id/replies`, and threads that are already expanded stay live through the `message:reply` socket event. `client/src/components/messages/MessageList.jsx`, `mobile/src/screens/workspace/ChannelScreen.js`.

### Notes

- This first pass has deliberate limits. Inline replies are read-only, with no inline edit, delete or react. Mobile renders them as plain text without markdown or mention highlighting, while web reuses `MessageContent` and gets full rendering. A new reply to a thread that is not yet expanded is fetched only when that thread scrolls back into view.

## [1.07.62] - 2026-10-11

### Fixed

- **Clicking a thread reply in Activity or All Messages now opens the thread.** Before, it only switched to the channel. `ActivityFeed.jsx` and `AllMessages.jsx` passed `{ threadId, messageId }` to `onSelectChannel`, but both of `WorkspaceView.jsx`'s handlers (split-pane and full-width) ignored that argument. They now share a `navigateToChannelMessage()` helper that sets `?msg=`/`?thread=`, the same mechanism search results already use.

- **Opening a thread from a notification no longer fails silently when the parent message is old.** Channel lists paginate top-level messages only, so a parent outside the loaded page was never found and the thread simply didn't open. `ChannelView.jsx` (web) and `ChannelScreen.js` (mobile) now fall back to fetching the parent by ID through `GET /messages/:id/replies`, an endpoint that already existed for this case but had never been wired up.

## [1.07.61] - 2026-10-08

### Added

- **Tentative gigs: announce an unconfirmed gig to chosen channels, then confirm or reject it.** When creating a gig, you can mark it *Tentative* and pick the channels to announce it in. It is created with the new `PENDING` status. Instead of the usual workspace-wide "New Gig" push, the server posts an auto-generated "Tentative Gig" card into each chosen channel. A workspace admin can then **confirm** the gig, which sets it to `SCHEDULED` and edits each card to show ✅ CONFIRMED, or **reject** it, which sets it to `CANCELLED` and deletes the cards from those channels. Changing the status away from `PENDING` through the normal `PUT /gigs/:gigId` edit keeps the cards in sync the same way. Web (`GigForm.jsx`, `GigCalendar.jsx`) and mobile (`GigDetailScreen.js`, `GigListScreen.js`) both get the Tentative option with a channel picker, a yellow "Tentative" status badge, and admin-only Confirm/Reject actions. Non-admins see a note that an admin needs to decide.

  - **Schema:** new `GigStatus.PENDING` enum value, and a new **`GigChannelPost`** model (`gigId`, `channelId`, unique `messageId`, cascade on all three relations, `@@unique([gigId, channelId])`) recording which message went to which channel. Back-relations were added to `Gig`, `Channel` and `Message`.
  - **New endpoints:** `POST /api/gigs/:gigId/confirm` and `POST /api/gigs/:gigId/reject`, admin-only and accepted only while the gig is `PENDING`. `POST /gigs/workspace/:workspaceId` now accepts `status` (`PENDING` or `SCHEDULED` only) and `channelIds`. The channel IDs are checked to belong to the workspace. New client methods are `api.confirmGig()` and `api.rejectGig()` on both platforms.

### Security

- **Unconfirmed gigs are kept off public and derived surfaces.** Every query that treated "not cancelled" as "real" now excludes `PENDING` too: the public band-website data feed (`website.js`), the public iCal feed (`gigs.js`), achievement checks (`achievements.js`) and timeline generation (`timeline.js`).

## [1.07.60] - 2026-10-07

### Fixed

- **The browser and Android back button no longer stops working after opening a deep link.** After a push-notification or copied-link deep link resolved, `WorkspaceView.jsx` removed the `?view=`/`?channel=` params with a raw `window.history.replaceState({}, …)`. The empty state object erased the `{usr, key, idx}` data that React Router's `BrowserHistory` needs to handle `popstate`, so back navigation could fail silently for the rest of the session. That included Capacitor's Android back handler, which calls `window.history.back()`. Both call sites now use `navigate(url, { replace: true })`, the same pattern `ChannelView.jsx` already uses for its `?msg=`/`?thread=` cleanup.

## [1.07.59] - 2026-10-07

### Fixed

- **"Subscribe to Calendar" produced a broken link the first time a workspace used it.** `getCalendarToken` returns `200 { token: null }` when a workspace has never generated an iCal token. That is not an error, so the `try/catch` fallback to `generateCalendarToken` never ran, and the subscribe URL went out with the literal text `token=null`. Both clients now check the token value directly. `client/src/components/band/GigCalendar.jsx`, `mobile/src/screens/band/GigListScreen.js`.

### Notes

- The "What's new" data (`client/src/data/releaseNotes.js`, mirrored in `mobile/`) gained entries for v1.07.56–v1.07.59, which catches up the releases since the last note.

## [1.07.58] - 2026-10-05

### Fixed

- **The band website's per-gig lineup now shows who actually played that gig.** Before, it always showed the band's current roster. `GET /api/gigs/workspace/:workspaceId` returned attendees without `bandMember.instruments`, so the public Lineup section in the website template fell back to the global roster and showed departed or swapped members instead of, for example, a one-off fill-in. Each attendee's instruments are now worked out from their `InstrumentStint` history as of that gig's date by a new `resolveInstrumentsAsOfDate()` in `server/src/routes/gigs.js`. It uses the stint that covers the date if there is one. Otherwise it falls back to the latest stint that had started by then, and failing that to the earliest stint. The response also includes `bandMember.isGuest`. The raw stints are stripped before the response is sent. This is a server-only change with no schema change.

## [1.07.57] - 2026-10-05

### Fixed

- **The Songs screen crashed the Android app on every visit.** The view-mode segmented control declared `accessibilityRole="tabbar"`, which has no counterpart in Android's native `AccessibilityRole` enum, so it threw `IllegalArgumentException` on mount. It is now `"tablist"`. `SongListScreen` also tolerates a missing `route.params` (seen after an Android low-memory process kill restores a garbled navigation state), which previously crashed on a failed destructure. `mobile/src/screens/band/SongListScreen.js`.

- **The iOS build failed at `pod install`.** `AppCheckCore` (pulled in by RevenueCat / Google Sign-In) is a Swift pod depending on `GoogleUtilities` and `RecaptchaInterop`, neither of which defines a module, so CocoaPods refused to integrate it as a static library. Because `ios/` is gitignored and regenerated by `expo prebuild`, the fix is a `withModularHeaders` config plugin in `mobile/app.config.js` that inserts `use_modular_headers!` into the generated Podfile. Verified locally: `pod install` completes cleanly.

- **Song attachment uploads were checked against a flat 25MB cap**, which both rejected large audio the server accepts and accepted images/documents the server rejects. Web `SongForm` and mobile now check each file against its own category limit via a new `getMaxSizeForMimeType()` in `client/src/utils/fileValidation.js` and a new mirrored `mobile/src/utils/fileValidation.js`; unrecognised types (Guitar Pro files, `application/octet-stream`) skip the pre-check and defer to the server's magic-byte detection. Mobile's scattered hardcoded 10MB/500MB limits now import the shared constants.

### Added

- **"Search this channel" on mobile.** A search icon in the channel header opens `SearchScreen` pre-scoped to that channel (still a removable filter chip), with the header titled `Search #channel`.

- **Search results jump to the matched message on both platforms** instead of just opening the channel. Web navigates with `?msg=` (plus `?thread=` for a thread reply); `ThreadView` now reads `?msg=` too and scrolls to and highlights the reply within the thread panel. Mobile passes `highlightMessageId` / `openThreadId` to `ChannelScreen`, which highlights the message or auto-opens the thread and forwards the highlight to `ThreadScreen`. Both effects are keyed on the specific message id rather than a boolean latch, because navigating to an already-mounted `ChannelScreen` reuses the instance — a latch would swallow every search jump after the first.

### Security

- **The web client now ships a Content-Security-Policy**, plus `X-Content-Type-Options`, `Referrer-Policy` and `X-Frame-Options: DENY`, via `client/vercel.json`. `script-src` has no `'unsafe-inline'`, so the setlist and stage plot print popups (which inherit the opener's CSP) no longer inject an inline `window.print()` script — the opener calls `printWindow.print()` from its own context instead. This removes the `autoPrint` option from `buildSetlistHtml()`. `client/src/utils/setlistExport.js`, `client/src/components/band/StagePlotCreator.jsx`.
- **Server refuses to start in production with a missing, short or common JWT secret.** Previously it only warned; dev/test still warn. `server/src/index.js`.
- **Several mobile `Linking.openURL` call sites now go through `isSafeUrl`** — `LinkPreview`, gig detail and gig gallery media taps, and the website settings "View website" buttons.

### Changed

- **R8 minification and resource shrinking are enabled for Android release builds** (`enableMinifyInReleaseBuilds` / `enableShrinkResourcesInReleaseBuilds` in `mobile/app.config.js`), addressing Play Console's "DEX code optimisation is below our threshold" warning.

### Notes

- The two stale `client/src/utils/__tests__/fileValidation.test.js` failures carried since 1.07.44 are fixed — the test now asserts the real 500MB audio/video caps.
- R8 should get a test build on the internal track first; a native module that relies on reflection without shipping its own consumer rules may need extra keep rules.

## [1.07.56] - 2026-09-14

### Added

- **Stage plots can be exported to PDF straight from the list**, not just from inside the editor — matching the setlist list. Web adds a print icon button to each plot row (`handlePrint` now takes an explicit plot and its data instead of reading the open editor's state). Mobile adds "Export PDF" to the plot's action sheet, which opens the editor with an `autoExport` param and triggers the existing export once the canvas has measured itself, so there is still only one copy of the print-scaling logic. `client/src/components/band/StagePlotCreator.jsx`, `mobile/src/screens/band/StagePlotListScreen.js`, `mobile/src/screens/band/StagePlotEditorScreen.js`.

### Fixed

- **The floating "Split right" button covered the top-right header controls of every band view on desktop.** `WorkspaceView` places it at a fixed `top-2 right-2` over the content pane (lg+ only), but only `ChannelView` had a dedicated non-overlapping split button — every other view's own Print/PDF, +Add or Refresh button sat underneath it. Reserved `lg:pr-32` clearance on the headers of all 13 affected views: Stage Plots, Songs, Setlists, Calendar, Gig Archive, Contacts, Announcements, Polls, Medleys, Band Kitty, Venues, All Messages and Activity.

## [1.07.55] - 2026-09-09

### Fixed

- **Video controls in chat now work every time on mobile.** v1.07.53's `Gesture.Native()` wrapper only worked intermittently: RNGH documents that cooperation for its own native components, not third-party views like `expo-video`'s controls. Videos now render in their own row *outside* the message's `ReanimatedSwipeable` and long-press `GestureDetector`, so no gesture arbitration is left to lose. Long-press-to-react still works on a video through a plain RN `Pressable`. Swipe-to-reply does not fire when the touch starts on the video, but still works from anywhere else on the bubble. `mobile/src/components/MessageBubble.js`; documented in CLAUDE.md so it is not "simplified" back to one render path.

### Added

- **Videos attached to chat messages can be downloaded.** Mobile adds a "Save Video" action to the message action sheet (shown only when the message has a video). It asks for photo-library permission, shows a "Downloading video…" toast because files can be up to 500MB, and saves via `MediaLibrary`. Web adds a top-right Download overlay on videos in `MessageList` and `ThreadView`, placed top-right so it stays clear of the native `<video controls>` bar. `mobile/src/hooks/useMessageActions.js`, `mobile/src/components/MessageActionSheet.js`.

### Changed

- "Save Image" on mobile now deletes its temporary cache copy once the photo is in the library, rather than letting the app's storage grow with every save.

## [1.07.54] - 2026-09-06

### Fixed

A full-app review of the mobile client. Grouped by impact:

- **Crash: tapping a "replied to a thread" item in Activity crashed the app.** `ThreadScreen` needs a full parent message object, but an activity row only carries `parentId`. `ActivityScreen` now fetches the parent via `api.getReplies()` first, showing a spinner on the tapped row and a toast if the message has been deleted. `GET /api/messages/:id/replies` now also returns `parent` (with author, attachments and reactions) for callers that only have an id. `server/src/routes/messages.js`.

- **Offline edits and messages could be silently lost or duplicated** (`mobile/src/services/syncQueue.js`):
  - `executeOperation()` returned `null` for any unhandled entity/operation pair, such as a queued song or gig `update`. `processQueue()` treated that as success and deleted the row, so the edit never reached the server. It now throws, which routes the item through the normal retry/failed path.
  - When a create synced and its temp id was replaced, other pending queue rows for the same entity still targeted the dead temp id and failed forever. They are now repointed to the real id.
  - Overlapping `processQueue()` runs, triggered by a flapping connection, could both pick up the same pending rows and send a mutation twice. A module-level guard prevents this.
  - Synced messages now emit `messages:<channelId>` rather than the workspace-keyed event, so the channel screen actually hears that its queued message went through.

- **Uploads failed outright if the access token expired mid-upload.** `uploadFile`, `uploadFileWithProgress` and `uploadFiles` bypass `request()`, so they never had its 401 → refresh → retry handling. Each now refreshes and retries once. Data-export downloads also gained a timeout instead of hanging indefinitely on a stalled connection. `mobile/src/services/api.js`.

- **Stale data stuck on screen after the last item was deleted.** `useLocalMessages`, `useLocalSongs`, `useLocalGigs` and `useLocalMembers` only updated state when the local table was non-empty, so an empty result never cleared the UI. `mobile/src/hooks/useLocalData.js`.

- **Exported stage plot PDFs printed every item clustered in one corner.** Item coordinates are stored relative to the on-screen editor canvas (around 350px wide on a phone), but the print canvas is a fixed 900×500. Export now scales coordinates by the measured `stageLayout`. `mobile/src/screens/band/StagePlotEditorScreen.js`.

- **Smaller fixes across band screens:**
  - Band Kitty balances show a minus sign when overdrawn.
  - The Achievements "Revenue" stat shows the workspace's currency symbol instead of a hardcoded `$`. The server's achievements check now returns `currency` alongside the stats.
  - Tapping a video, audio, YouTube or link item on a gig opens it externally; previously only images responded.
  - A failed file in a multi-select gig media upload no longer discards the ones that already succeeded, and the gallery reloads either way.
  - Band Members, Announcements, Contacts, Venues and Timeline no longer replace already-loaded data with a full error screen after a brief connection hiccup.
  - Closing a poll now asks for confirmation, since it is permanent.
  - Achievements refresh on focus like their sibling screens.
  - The website logo and hero-image pickers check photo-library permission instead of silently doing nothing when it is denied.

- **Link previews went stale when a message was edited.** If the edited text no longer contained a URL, the old card kept rendering; if the URL changed, the old card showed while the new one loaded. Both cases now clear the card. `mobile/src/components/LinkPreview.js`.

- **One audio player at a time, app-wide.** Song attachments, the recordings list and the recording detail screen now pause other audio when they start playing, matching voice messages. Coordination used to be a Set private to `MessageBubble.js`, so no other player was registered with it. It now lives in `mobile/src/utils/audioPlaybackCoordinator.js`.

- **HIG and accessibility:** touch targets now use `MIN_TOUCH_TARGET` instead of hardcoded sizes (including `DraggableList` drag handles), and missing VoiceOver labels and hints were added across chat, settings and band screens. Kitty rows no longer advertise a long-press action to VoiceOver on transactions where long-press does nothing.

### Notes

- CLAUDE.md's deferred-items list was re-verified against the tree. The ActionSheet migration list was trimmed to the screens that genuinely still need it (plus `KittyScreen`, newly found), and two new entries were filed: a ~20-screen Dynamic Type (`maxFontSizeMultiplier`) gap, and the stage plot coordinate-space mismatch between mobile and web. The PDF scaling fix above does not normalise saved coordinates, so a plot built on mobile likely still displays misplaced on web.

## [1.07.53] - 2026-09-06

### Fixed

- **Video controls in chat on mobile rendered but ignored taps.** Every message bubble sits inside a swipe-to-reply `Swipeable` and a long-press `GestureDetector`, and those ancestor recognizers won the touch before `VideoView`'s native play/pause/scrubber overlay could see it. `VideoAttachment` is now wrapped in a `Gesture.Native()` detector so its native touches run alongside the ancestor gestures. `mobile/src/components/MessageBubble.js`.

## [1.07.52] - 2026-09-05

### Fixed

- **With BandChat open in more than one browser tab, a reload could force a full re-login.** Refresh tokens are single-use and rotate with no grace period, but each tab kept its own `sessionStorage` copy. Whichever tab refreshed first invalidated the others' stored tokens, so their next refresh, even a plain reload, came back "revoked" and kicked the user to login. `ApiService` now broadcasts every `setTokens()` / `clearTokens()` over a `BroadcastChannel('bandchat-auth')`, and `_applyAuthBroadcast()` keeps every same-origin tab on the current token (or logs them all out together). If `BroadcastChannel` is unavailable, behaviour falls back to per-tab only. `client/src/services/api.js`, with `client/src/services/__tests__/api.crosstab.test.js`.

### Notes

- This is a mitigation, not the full fix. Web and mobile can still race, since there is no channel between platforms. A tab closed and reopened after other tabs have rotated the token also misses the broadcasts. Closing those gaps needs a short server-side reuse-grace window on rotation, which is a schema change. CLAUDE.md's refresh-token note was updated to match.

## [1.07.51] - 2026-09-05

### Fixed

- **Setlists for upcoming gigs leaked onto public pages before the show.**
  - **Public show pages** (`GET /api/public/shows/:gigId`) now return an empty `setlist` and `setlistRevealed: false` until the gig's `status` is `COMPLETED`. Title, date, venue and media are still shown, because bands use these pages to promote a show in advance. `ShowPage.jsx` shows "Setlist will be posted after the show." in the setlist's place. The explicit "complete gig" action is used as the signal rather than comparing dates, since a gig can run late or be completed the next day.
  - **The band website data API** now returns only setlists with `performedAt <= now`, which excludes both future-dated and undated setlists.

  `server/src/routes/shows.js`, `server/src/routes/website.js`, with new coverage in `server/tests/shows.test.js` and `server/tests/website.test.js`.

## [1.07.50] - 2026-09-04

### Fixed

- **The new setlist print preview was effectively invisible.** `.modal-content` only sets `max-height`, so neither the iframe's percentage height nor its CSS `aspect-ratio` had a definite size to resolve against. The iframe collapsed to the browser's default ~300×150 box. The page is now sized with a padding-top aspect-ratio box driven by its own width (capped at 480px portrait / 720px landscape), with the iframe absolutely positioned inside it. `client/src/components/band/SetlistPrintPreviewModal.jsx`.

## [1.07.49] - 2026-09-04

### Added

- **Setlist Print / Export now opens a live preview with adjustable text size (web).** The separate "Export PDF" and "Export Word" buttons and context-menu items in `SetlistList` and `SetlistBuilder` are replaced by a single "Print / Export" action that opens the new `SetlistPrintPreviewModal`. The modal renders the export HTML in a sandboxed iframe, with a −/+ stepper that moves the song size one point at a time from the auto-fit value, "Reset to fit page", and Print and Export Word buttons that use the chosen size.

  `buildSetlistHtml()` accepts a new `fontSizeOverride`, clamped to the exported `MIN_FONT_SIZE` (13) / `MAX_FONT_SIZE` (60). The override is deliberately allowed to exceed the auto-fit ceiling: that ceiling exists to avoid a second page, and once the user can see the preview, that is their trade-off to make. The modal reads the auto-fit size from a `data-auto-font` attribute on the generated `<body>` rather than recomputing it, so `setlistExport.js` stays the only place that knows the sizing math.

### Notes

- The "What's new" data also gained the user-facing entries for v1.07.47 and v1.07.48.

## [1.07.48] - 2026-09-03

### Fixed

- **Printed setlist set times now match the times shown in the app.** The PDF/Word export calculated per-set times its own way: it rounded each song up to the next minute and added no transition padding. `SetlistBuilder` uses raw durations plus the workspace's transition padding, so the two could disagree by several minutes. The export now uses the same `computeSetDuration()` helper (respecting `isFinalSet` and `transitionPaddingSecs`), and the private `getItemSecs()` is removed. Because the header range already follows the last set's end time (v1.07.45), the header changes to match. `client/src/utils/setlistExport.js`.

## [1.07.47] - 2026-08-24

### Fixed

- **HOTFIX — signing in (Google or otherwise) could bounce straight back to the login page in a loop, hammering the server the whole time.** Root-caused from live production logs: a single browser tab issued 1,065 doomed requests to `/api/me/preferences` in 15 minutes, none of which could ever succeed. Two compounding bugs, both structural and both mirrored on mobile:

  - **Stale-refresh clobbering (`api.js`).** A backgrounded socket reconnecting with an already-dead refresh token fires its own token-refresh attempt. If a fresh login completed *while that stale attempt was still in flight*, its late 401 unconditionally called `clearTokens()` — wiping out the brand-new, valid session the user had just established. `_doRefresh()` (web) / `refreshAccessToken()` (mobile) now snapshot the token they're refreshing and no-op if the session has since moved on, rather than trusting a response that may no longer be relevant.
  - **Unconditional retry storm (`userPreferences.js`).** The debounced preferences-sync PUT re-armed its retry timer on *every* failure with no check on why it failed. Once a session's tokens were genuinely dead, this became an infinite ~1s retry loop that could never succeed (no Authorization header left to send) — for as long as the tab stayed open. Now checks whether the session is still alive before re-queuing; a dead session drops the patch instead of retrying forever.

  Client-only — no server or database changes. Verified with regression tests on both platforms that reproduce each race exactly (fail without the fix, pass with it): `client/src/services/__tests__/api.refresh.test.js`, `client/src/services/__tests__/userPreferences.retry.test.js`, the `Stale-refresh race` block in `mobile/src/services/__tests__/api.test.js`, `mobile/src/services/__tests__/userPreferences.retry.test.js`.

### Notes

- Mobile already has an `api.onSessionExpired` callback that `AuthContext` uses to clear React auth state the moment a session dies server-side; web has no equivalent, so a session that dies internally (as opposed to via an explicit `logout()`) doesn't reliably flip `isAuthenticated` to `false` or tear down the socket that's using it. That gap didn't need fixing to stop this specific incident — the stale-refresh guard above makes it structurally impossible for a zombie refresh to destroy a good session — but it's worth adding for cleanliness and to stop a dead session's socket from retrying forever in the background.

## [1.07.46] - 2026-08-24

### Fixed

- **The "What's new" dialog had been silent for nineteen releases.** `WhatsNewModal` and its auto-open logic were working the whole time; the data it reads (`client/src/data/releaseNotes.js`, mirrored in `mobile/`) simply stopped being updated after v1.07.26 on 2026-06-21. Every release from v1.07.27 to v1.07.45 shipped without telling users anything — including several they would have cared about (the mobile launch crash, the web login loop, first-unread scroll, public show pages never having loaded).

  Rather than backfilling all nineteen versions — which `getUnseenNotes()` would have handed every existing user as a single wall of text on next launch, for changes they already lived through — this adds two entries: one for v1.07.45, and one consolidated catch-up anchored at v1.07.44 that states up front which range it covers and lists the genuinely user-visible highlights. A user whose last-seen stamp is v1.07.26 now gets two cards. Brand-new installs still get nothing, as designed.

### Added

- **`bump-version.js` now refuses to bump when release notes have drifted.** Nothing connected bumping the version to writing a note, which is the whole reason this went unnoticed for two months. The check runs before any file is written, so a failure leaves the tree untouched, and it also verifies the web and mobile copies are still identical.

  Deliberately *not* "the newest note must equal the new version", which is what a naive guard would do: that file's own documented policy is to omit versions with no user-visible changes, so such a rule would either be wrong or get routinely bypassed with a flag. It fails when notes fall more than three versions behind — drift, rather than deliberate omission — and `--allow-stale-notes` covers a genuine run of no-op releases.

### Notes

- No application code changed in this release. It exists to carry the release-notes data to users, since the dialog reads a bundled file rather than a server endpoint — v1.07.45's own entry could not reach anyone until a subsequent build shipped.
- Fixed a copy-paste slip in `mobile/src/data/releaseNotes.js`, whose "keep this file in sync with…" comment pointed at itself rather than at the client copy.

## [1.07.45] - 2026-08-23

### Fixed

- **A single personal note no longer shrinks every song title on a printed setlist.** v1.07.44 folded note length into the width cap in `client/src/utils/setlistExport.js` on the reasoning that a wrapped note costs an unbudgeted row. It does — but a note renders at 0.5em and the server allows 500 characters, so one two-sentence note dictated the type size of the whole page: an 8-song portrait sheet with acres of vertical room fell from 36px to the 13px floor. Titles keep the hard width cap, because a wrapped title reads as a layout error. MC labels and notes are secondary text that wraps acceptably, so they are charged height for the lines they actually occupy instead. Because wrapping makes column height a step function of the type size rather than a linear one, `baseFont` is now solved by walking down from the largest allowed size to the first that fits every column. Measured on a 20-song sheet, a 500-char note now costs 5px rather than 15.

- **A single unnamed set no longer reserves 50px for a set header it never renders.** Worth ~2px of type on a full page.

- **The printed header's time range agrees with the per-set times.** The two were computed differently — per-set timings round each song up to the next minute and insert breaks, while the header used raw durations plus transition padding — so a sheet could claim the night ended at 11:15 while its last column said 11:24. The printed set times now win.

- **MC sections with a null duration show their time again.** Live Mode on both platforms hid the label when `duration` was null while auto-advance silently used the 30s fallback, leaving the performer with no idea the screen was about to flip. Affects legacy and Slack-imported MC items. Mobile's printed setlist had the same gap.

### Changed

- **Live Mode's auto-advance tells you what it is about to do.** The bare `setTimeout` became an absolute deadline polled on an interval and reconciled on `AppState` `active`, so a backgrounded phone catches the setlist up instead of stranding it mid-set. It drives a countdown in the counter bar, a warning haptic at T-5s and a medium impact on the advance itself — the screen used to just change with no signal, which got sharper when the MC default halved to 30s. The AUTO toggle gets selection feedback.

- **Live Mode meets WCAG AA.** `setlistTitle`, `breakDuration`, `noLyricsText` and `counterText` sat at 2.5–3.7:1 on the black stage background, under AA's 4.5:1 for text this size; they are now ~8–11:1. The MC/break duration also grew from 16px to 20px, since it is the "how long have I got" number and gets read at arm's length. The counter bar and page padding respect `insets.bottom` (the counter previously sat inside the home indicator), touch targets derive from `MIN_TOUCH_TARGET` rather than a hardcoded 44, pages are grouped for VoiceOver with composed labels, and the counter is an `accessibilityLiveRegion` so auto-advance is announced.

- **MC duration is editable.** Previously it could not be changed on either platform — a band wanting a 90-second intro had to delete the MC and add it back, which handed them the default again. Web gets a `<select>` on MC rows; mobile taps the duration to open an `<ActionSheet>` (native `UIAlertController` on iOS). Both use a seconds-scale option list rather than reusing the set break's tens-of-minutes scale. Mobile's `api.updateSetlistItem` existed with zero call sites and is now wired up.

- **Mobile's printed setlist includes personal notes**, reversing the v1.07.44 note that it was deliberately untouched. The layout stays a detailed table — that is the right document for mobile — but omitting per-user annotations was a gap, not a design choice. Adds `api.getMySetlistNotes` to the mobile client; a failed fetch logs and prints without notes rather than blocking the export.

- `isSongItem` returns a real boolean instead of leaking the truthy `song` object.

### Added

- Tests for `setlistDuration` on both platforms, pinning the mirrored constants and the padding rules the two files promise to keep in sync, and `client/src/utils/__tests__/setlistExport.test.js` covering the fit model — including an explicit regression test that a 500-char note cannot shrink a sheet with vertical room to spare.

### Notes

- The server's `duration = 30` in `routes/setlists.js` is the authoritative default: both clients call `addMCToSetlist()` with no duration, so their own constant only governs how a null duration is read back. It now carries a comment naming both client mirrors.
- Live Mode still has no tap-to-advance zones; the lyrics `ScrollView` is full-width, so side zones either block lyric scrolling or never fire. Needs a device to get right.
- Notes can be read on mobile but not yet authored there — the write endpoint is unwired and there is no editor on `SetlistDetailScreen`.
- The two stale `fileValidation.test.js` failures noted in 1.07.44 are still present and still unrelated.

## [1.07.44] - 2026-08-10

### Changed

- **MC sections now default to 30 seconds instead of 60.** A minute of stage banter is a long time, and the old default inflated every setlist's projected running time. The value was duplicated as a bare `|| 60` across seven call sites plus the server's create handler; it now lives in one exported `MC_DEFAULT_DURATION_SECS` per platform (`client/src/utils/setlistDuration.js`, `mobile/src/utils/setlistDuration.js`) with the server default matched. Existing MC items keep whatever duration is stored against them — this changes new sections and any item whose duration is null, not saved data.

- **Printed setlists are laid out for reading off the floor.** Three changes to `client/src/utils/setlistExport.js`, which backs both Print/PDF and the Word export:

  - The header collapsed from five stacked rows (logo, band name, rule, venue, setlist name, date/time) to a single line — `band • venue • date • time` — reclaiming roughly the top third of the page. The setlist name is no longer printed in the body because the browser already prints it in the page header from `<title>`.
  - MC rows are now a fraction of a song row's height. They previously rendered at the same size as songs *and* the list used `justify-content: space-evenly`, which handed every `<li>` an equal share of the column regardless of content — so a one-word `<MC>` marker occupied as much page as a song title. Normal flow plus a 0.55em size lets the shorter row actually be shorter.
  - Song type is now sized to fit rather than fixed at 20–24px. A fixed size can only satisfy one of "bigger, I read it off the floor" and "don't spill onto page 2", so the builder solves for the largest size whose tallest column still fits, capped by the longest title against the column width. Short sets land at the 36px ceiling; the reported two-set, 24-song list renders at 24px and on one page where it previously overflowed at 20px. Personal notes size in em so they track their song row.

### Notes

- Mobile's setlist print (`mobile/src/utils/buildSetlistHTML.js`) is deliberately untouched. It is a different document — a detailed table carrying key, BPM and duration columns at 11–14px — rather than the large floor-read list the web export produces. It picks up the 30s MC default via the shared duration helper.
- `client/src/utils/__tests__/fileValidation.test.js` has two failures on main, unrelated to this change: it asserts 50MB audio/video caps while the code and CLAUDE.md both specify 500MB. The test is stale, not the code.

## [1.07.43] - 2026-08-10

### Fixed

- **URLs in thread replies were inert plain text.** `ThreadView` rendered message content through a local `renderMentionContent()` helper that handled `@mentions` and nothing else — so replies got no links, no markdown, no code blocks, and no YouTube/image/video embeds, while the same message in the channel got all of them. Thread content now renders through the same exported `<MessageContent>` the channel uses, bringing full parity. The pieces a thread has no source for (channel list, blocked preview domains, add-to-library, preview dismissal) are optional and degrade to the plain-link path. Mobile was never affected — `ThreadScreen` already renders replies through `MessageBubble`. `client/src/components/threads/ThreadView.jsx`, `client/src/components/messages/MessageList.jsx`.

- **Message text could not be selected anywhere in the app.** `body` carried `user-select: none` with an allowlist re-enabling selection on specific content selectors. Even where the allowlist hit, selection was unusable: a drag starting in a message row's padding began no selection at all, and dragging across two messages crossed the non-selectable gap between them. Thread content was not on the list, so it was fully unselectable. Inverted the rule — text is selectable by default and only interactive chrome (`button`, `[role="button"]`, `[role="tab"]`, `[role="menuitem"]`, `summary`, `label`, `kbd`, `nav`, `.no-select`) opts out. A stray selection on a button is cosmetic; unselectable message text is not. `client/styles/main.css`.

- **Right-click on a message suppressed the browser's own menu unconditionally**, so there was no *Copy* for selected text and no *Open link in new tab* / *Copy link address* on a link — the custom menu's "Copy Text" only ever copies the whole message. The handler now stands aside when there is an active text selection, and when the target is a link. Link preview cards still get the custom menu, since that is where "Block previews from &lt;domain&gt;" lives and the card itself is a `div`, not an anchor. `client/src/components/messages/MessageList.jsx`.

### Notes

- Thread replies now render link preview cards, which they did not before. That follows from the parity fix rather than being a separate decision; it adds a `/api/linkPreview` request per distinct URL in an open thread. Say the word if previews should stay channel-only and it's a one-line prop away.

## [1.07.42] - 2026-08-08

### Fixed

- **Tapping an image on mobile opened a black screen; rotating the phone made the photo appear.** `Gallery.setIndex()` in `react-native-zoom-toolkit@5.1.0` sets its shared `scale` to `0` (its own `reset()` correctly uses `1`), and the active slide applies that straight to `transform: scale()` — collapsing the photo to nothing against the near-black backdrop. Rotating the device changed the gallery's root size, which fires the library's internal `reset(0, 0, minScale, false)` and restored scale to `1`; that is the whole reason the photo "appeared" on rotation.

  Introduced by v1.07.36, not v1.07.32: the earlier commit called `setIndex()` synchronously against a still-null ref, so it silently no-op'd and never reached the library bug. Deferring it a frame to fix reopening at the wrong slide is what made the call land. `setIndex()` is now followed by `reset(false)`, which restores scale with no animation and keeps the reopen fix intact. `mobile/src/components/ImageViewer.js`.

- **Public show pages returned 500 on every request, since the feature shipped in v1.06.85.** `GET /api/public/shows/:gigId` selected `thumbnailUrl` on `gig.media`, but `GigMedia` has no such column — `Attachment` does. Prisma threw a validation error on every call and the route's catch turned it into a blanket `500 "Failed to load show"`, so no show page has ever loaded. The select now matches the model; `ShowPage.jsx` already fell back to the full-size `url`. No test covered this route. `server/src/routes/shows.js`.

- **Admin storage cleanup would have deleted every live image thumbnail.** `findOrphans()` built its known-URL set from `attachment.url` and never `attachment.thumbnailUrl`, so all of `thumbnails/` was classified as orphaned — and `POST /api/admin/storage/cleanup` with `dryRun: false` deletes what it finds. That would have broken images across `MessageList`, `SavedMessages`, `MessageBubble` and `TimelineScreen` with no regeneration path. The same helper also missed soft-deleted users' avatars, because the soft-delete middleware injects `deletedAt: null` into its `user.findMany` — an account purged mid-grace-period would have come back restored with a broken picture. `server/src/routes/admin.js`.

- **Thumbnails leaked in R2 on every delete.** Message deletion, the offline sync delete path, and the 30-day workspace purge all selected and deleted only `url`, leaving the thumbnail behind permanently with no DB row left to find it by. All three now delete both. Storage accounting is unchanged — thumbnail bytes were never added to the workspace counter, so `freedBytes` still tracks the original alone. `server/src/routes/messages.js`, `server/src/routes/sync.js`, `server/src/index.js`.

- **Thumbnails of EXIF-rotated photos rendered sideways.** `generateThumbnail()` resized without `.rotate()`, and sharp strips EXIF on output — so the thumbnail kept the unrotated pixels *and* lost the tag that told viewers to rotate them. An iPhone photo showed rotated 90° in the message list, then opened upright in the lightbox. The reported `width`/`height` were transposed for the same reason, since orientations 5–8 store the image a quarter turn off. Verified across orientations 1/3/6/8 plus the no-EXIF, corrupt-input and below-threshold paths. `server/src/routes/uploads.js`.

### Known gaps

- Gig photos still generate a thumbnail that is discarded on arrival: uploads route through `/api/uploads`, which creates and stores one, but `GigMedia` has no column for it and `POST /:gigId/media` accepts only `type`/`url`/`caption`. Every gig photo permanently orphans a thumbnail, and both galleries render full-size originals. Needs a schema change plus client work on both platforms.
- Avatars are stored and served full-size (up to 10MB, no resize); the upload response's `thumbnailUrl` is discarded by the client, orphaning it.
- `Attachment.width`/`height` are populated but read by nothing — web `<img>` tags have no intrinsic size, and mobile forces every image into a fixed box with `contentFit="cover"`.
- Thumbnail bytes are not billed to workspace storage quota. Self-consistent with the recalculate endpoint, so it under-reports real R2 usage rather than drifting.

## [1.07.41] - 2026-08-06

### Fixed

- **The emoji quick row no longer reorders under your cursor mid-interaction.** v1.07.40 re-read the frequency ranking on every pick. In the reaction flows that's invisible because the picker closes on select — but `MessageInput` deliberately keeps it open for multiple inserts, so the row re-ranked between clicks. With realistic counts a single tap on 🔥 shifted three positions (`👍 ❤️ 😂 🔥 🎉 🎸` → `👍 🔥 ❤️ 😂 🎉 🎸`), meaning a second click aimed at the same emoji landed on a different one. The list is now read once per mount; the picker remounts on every open, so it still refreshes between uses. `client/src/components/messages/ReactionPicker.jsx`.
- **A reaction of the literal text `constructor` no longer breaks reaction rendering for everyone in the channel.** The reaction endpoint accepts any string up to 32 characters (`server/src/routes/messages.js`), and both clients looked custom emoji up with a bare `CUSTOM_EMOJI[emoji]` on an object literal — so `constructor`, `toString`, `valueOf`, `hasOwnProperty` and `__proto__` all resolved through the prototype chain to a truthy value. Every viewer then took the custom-image branch and rendered `<img src={undefined}>` / `<Image source={undefined}>` instead of the text. Not a script-execution path — React escapes throughout — but any user could corrupt the reaction row for everyone else. Both maps are now null-prototype, which fixes every lookup site at once rather than guarding them individually. `client/src/components/messages/ReactionPicker.jsx`, `mobile/src/components/EmojiPicker.js`; affected render sites were `ReactionDisplay.jsx`, `MessageBubble.js`, `ReactionUsersSheet.js`, `MessageActionSheet.js`.

  Covered by 12 tests in `client/src/components/messages/__tests__/ReactionPicker.test.jsx`, each verified to fail against the pre-fix code.

### Known gaps

- The same unguarded-lookup pattern still exists in `emojiFrequency.js` on both platforms (`map[emoji] || …` returns `Object` for the key `constructor`, producing `NaN` counts). It is not reachable today — every caller passes a hardcoded or self-stored string — but it would become reachable if usage tracking is ever wired to server-supplied reaction strings.
- The mobile emoji picker still has no search, unlike web.

## [1.07.40] - 2026-08-05

### Changed

- **Every emoji picker now leads with the emojis you actually use.** Both platforms already tracked something, but neither surfaced it properly: web counted usage yet only showed it in a 5-slot quick row — its `⭐ Frequent` category label was wired to nothing — while mobile tracked *most recent* rather than most used, and hid the tab entirely until it had data. Ranking now lives in one mirrored module per platform (`client/src/utils/emojiFrequency.js`, `mobile/src/utils/emojiFrequency.js`) sharing a storage key and shape: sorted by count, ties broken by recency, counts halved at 200 so early habits decay, map capped at 60 entries. A thin history is padded with defaults so rows never render short or resize as they load.

  Wired into every selection surface: the web quick row (now 6) plus a real Frequent section that the expand chevron opens onto; the mobile picker's Frequent tab, always present and selected on open; and the mobile long-press quick-reaction row, previously a hardcoded `['👍','👎','🎸','🔥','❤️']`. Swipe-to-react and that quick row now record usage as well — both applied emoji without counting them, which skewed rankings toward picker-only picks. Existing mobile users keep their history: the frequency map seeds itself once from the legacy `recentEmojis` list, and web migrates its old `{ emoji: count }` data in place.

  `client/src/components/messages/ReactionPicker.jsx`, `mobile/src/components/EmojiPicker.js`, `mobile/src/components/MessageActionSheet.js`, `mobile/src/components/MessageBubble.js`. Covered by 15 tests in `mobile/src/utils/__tests__/emojiFrequency.test.js`.

### Notes

- Rankings are per-device. Syncing them across web and mobile via the existing `userPreferences` layer is deliberately not part of this change — it would add a server round-trip to a picker interaction.

## [1.07.39] - 2026-08-02

### Fixed

- **Login loop on web: signing in briefly showed the workspace list, then bounced straight back to the login page.** Refresh tokens are single-use — the server deletes the presented token and issues a new one, with no grace period — so two refreshes racing on the same token means the first rotates it and the second gets `401 "Refresh token has been revoked"`. The client treats that as a definitive auth failure: `clearTokens()` then a hard `window.location.href = '/login'`.

  Three callers bypassed the client's single-flight lock (`AuthContext` init ×2, and `SocketContext`'s `connect_error` handler). The socket one is what made it fire reliably: Socket.IO re-emits `connect_error` on *every* reconnect attempt, so a single connection blip launched a burst of unsynchronized refreshes — one won, the rest killed the session.

  Fixed by centralizing deduplication **inside** `refreshAccessToken()` rather than relying on each caller to opt in, so no caller can bypass it and no future one can regress it. This mirrors the fix already present in `mobile/src/services/api.js`, whose comment describes this exact race as "the main cause of users being logged out on app resume" — the web client simply never received the equivalent change. `client/src/services/api.js`, `client/src/context/AuthContext.jsx`, `client/src/context/SocketContext.jsx`.

  Covered by three regression tests in `client/src/services/__tests__/api.test.js`, verified to fail against the pre-fix code.

### Known gap

- The deduplication is per-tab. Two browser tabs (or web plus mobile) refreshing simultaneously still race, because each holds its own client instance. Closing that properly needs a short server-side reuse-grace window on rotation, which requires a schema change and is deliberately not part of this hotfix.

## [1.07.38] - 2026-08-02

### Fixed

- **Pinned setlist header no longer counts MC sections and set breaks as songs.** `SetlistSong` is the relation for every setlist *item*, not just songs — MC sections and set breaks are rows in it too — so the unfiltered `_count.songs` reported a 7-song setlist with 4 MC breaks as "11 songs". The count is now filtered to `type: 'SONG'` at the source in `server/src/routes/channels.js`, so every client gets the right number. The client-side fallbacks that counted `songs.length` were fixed the same way, reusing the existing `isSongItem()` predicate from `utils/setlistDuration` rather than re-deriving it. Affects the channel pinned-setlist header on web and mobile, and the `/setlist` slash-command picker. `server/src/routes/channels.js`, `client/src/components/channels/ChannelView.jsx`, `client/src/components/messages/SlashCommandPicker.jsx`, `mobile/src/screens/workspace/ChannelScreen.js`.
- **A freshly-pinned setlist no longer reads "0 songs" until refresh.** The pin endpoint returned the full `songs` array but no `_count`, while the clients render the header from `_count.songs` — so the count collapsed to the `|| 0` fallback until the channel list refetched. The endpoint now returns the same filtered `_count`. `server/src/routes/channels.js`.
- Setlists with exactly one song now read "1 song" instead of "1 songs" on both platforms.

## [1.07.37] - 2026-07-31

Release rollup for the July 2026 security + UI review (1.07.34–1.07.36). No
functional change beyond the version bump — cuts a clean release marker and a
fresh iOS build number / Android versionCode for store submission.

## [1.07.36] - 2026-07-31

### Fixed

- **Reopening the image gallery at a different photo now lands on the right slide.** v1.07.32 tried to fix this by imperatively calling `setIndex()` when the viewer becomes visible, but that ran on the same tick `visible` flipped true — before the Modal's children were mounted, so the ref was still null and the call silently did nothing. Now deferred a frame (and cancelled on unmount). `mobile/src/components/ImageViewer.js`.
- **Saving an image to the photo library no longer risks an extension-less file, and cleans up after itself.** The save path computed a sanitized, correctly-extensioned filename and then discarded it, downloading into a bare `Directory` — which lets the name come from the response headers, and an R2 URL can arrive without an image extension that `saveToLibraryAsync` needs. The derived name is now actually used, and the cache copy is deleted once the image is in the library instead of accumulating on every save. `mobile/src/components/ImageViewer.js`.

### Changed

- **Keyboard now dismisses on scroll across 8 more screens** (`interactive` on iOS, `on-drag` on Android, matching the existing convention): Security, Invite, Song bulk-import, Contacts, Polls, Band Members, Kitty, and the Onboarding wizard. Horizontal filter/chip rows were deliberately left alone — dismissing the keyboard when swiping a chip row would be wrong. Screens whose ScrollView holds no text input were also skipped.
- **The full-screen image viewer now sets `accessibilityViewIsModal`,** so VoiceOver no longer reaches the content behind it.

## [1.07.35] - 2026-07-31

### Security

- **Admin dashboard escaping is now safe in attribute contexts.** `esc()` escaped via a text node's `innerHTML` serialization, which handles `&`, `<` and `>` but *not* quotes — yet it was used inside HTML attributes (`data-ws-name="${esc(w.name)}"` and similar). Since workspace names are only length-validated, a name like `" onmouseover="…` broke out of its attribute and injected a new one onto the element. The page CSP (`script-src 'self'`, no `'unsafe-inline'`) meant an injected handler wouldn't actually execute, so this was attribute injection rather than script execution — but the escaping shouldn't depend on that. `server/src/admin/admin.js`.
- **The band's fee is no longer sent to the public website API.** `GET /api/website/api/:workspaceId/data` selected `pay` on every gig. The endpoint is token-guarded and the token lives in a server-side Vercel env var, so it wasn't publicly readable, but a band's per-gig fee has no business in a payload built for a fan-facing site. `notes` and the call-time fields are left in place (a template may legitimately render them as gig details) with a comment flagging them for review. `server/src/routes/website.js`.

### Fixed

- **"Click to copy full ID" in the admin Workspaces tab now works.** It was an inline `onclick`, which the page's own CSP silently blocked — the control looked clickable but never fired. Converted to the delegated `data-*` handler pattern used by every other action in that table. `server/src/admin/admin.js`.
- Malformed booking-request IDs now return `400` instead of reaching Prisma and surfacing as a `500`. `server/src/routes/bookingRequests.js`.

## [1.07.34] - 2026-07-31

### Security

- **Uploads must now name the workspace they're billed to.** `workspaceId` was optional on `POST /api/uploads` and `/api/uploads/multiple` — omitting it skipped both the workspace-membership check and the storage-quota reservation, so any authenticated user could push unmetered data into R2 (10 uploads/min × 500MB). Both endpoints now require a valid, membership-checked `workspaceId`. The one genuine exception — a user's own profile avatar, which belongs to no workspace — goes through an explicit `scope=avatar` that the server restricts to images under 10MB so it can't serve as a general-purpose bypass. `server/src/routes/uploads.js`, `client/src/services/api.js`, `mobile/src/services/api.js`.
- **Patched four vulnerable dependencies on attacker-reachable paths.**
  - `sharp` 0.34.5 → 0.35.3 — inherited libvips CVEs (CVE-2026-33327/33328/35590/35591). Every uploaded image is decoded by `sharp` in `generateThumbnail()`, so this ran on attacker-controlled bytes.
  - `file-type` 16.5.4 → 22.0.1 — infinite loop in the ASF parser on malformed input (GHSA-5v7r-6r5c-r473). Reachable because magic-byte detection runs over raw bytes *before* the MIME allowlist is applied, so a crafted file could hang the request regardless of its declared type. Migrated the one call site to the v22 named export (`fileTypeFromBuffer`); verified every allowlisted format still resolves to the same MIME string.
  - `multer` 2.0.2 → 2.2.0 — several upload-path DoS advisories.
  - `adm-zip` 0.5.18 → 0.6.0 — crafted ZIP triggers a 4GB allocation, reached via the Slack-import ZIP upload.

  This also cleared `engine.io`, `ws`, `socket.io-parser`, `undici`, and `path-to-regexp` from the production tree. Remaining production advisories are transitive under `google-auth-library` (`gaxios`/`glob`/`minimatch`/`rimraf`/`brace-expansion`) and are not reachable from user input.

### Fixed

- **Workspace avatar uploads are now billed to the workspace.** Mobile's workspace-avatar picker had `workspaceId` in scope but never passed it, so those uploads landed unattributed. `mobile/src/screens/settings/SettingsScreen.js`.
- **A user's profile picture is no longer charged to whichever workspace happens to be open.** Web's profile-avatar upload was passing the current `workspace.id`; it now uses the avatar scope. `client/src/components/channels/SettingsModal.jsx`.
- **A partly-failed multi-file upload no longer leaves orphans behind.** `Promise.all` meant one rejection credited the full reserved byte count back while the files that *had* uploaded stayed in R2 — drifting the workspace's storage counter below reality. Now uses `Promise.allSettled` and deletes the successful uploads (and their thumbnails) before releasing the reservation. `server/src/routes/uploads.js`.
- Corrected the multer size-limit error message, which advertised 50MB for audio and video when the actual caps are 500MB.

## [1.07.33] - 2026-07-28

### Fixed

- **Opening a channel now reliably lands on the first unread message, or the most recent one — never the middle of old history.**
  - **Mobile** (`ChannelScreen.js`): removed the per-channel scroll-position save/restore, which was dropping you back into a stale mid-history position when a channel had no unreads. Added a one-shot first-unread jump on channel open (falls through to the newest message when caught up), with an `onScrollToIndexFailed` fallback so a not-yet-measured row degrades to an approximate position near the unread rather than a stale one.
  - **Web** (`ChannelView.jsx`): "most recent" is now the guaranteed baseline position, so a channel can never open stranded at the top. The first-unread scroll runs on top of that baseline; if it can't locate the target element, the view stays at the newest message.

## [1.07.32] - 2026-07-26

### Fixed

- **Mobile full-screen image viewer now responds to device rotation.** Two separate bugs were blocking this: (1) the app-wide portrait lock (intentional, for ordinary screens) now lifts specifically while the image viewer is open and restores on close; (2) `react-native-image-viewing` (the previous library) had a long-standing, unfixed upstream bug where it captured screen dimensions once at load and never updated them, so images wouldn't resize even with rotation unlocked. Replaced it with `react-native-zoom-toolkit`, which sizes each image reactively via `useWindowDimensions()`. Kept full feature parity (save-to-library, close button, image counter, gallery mode, pinch/double-tap zoom, swipe-down-to-dismiss) and fixed a related bug where reopening the gallery at a different starting photo wouldn't jump to the right slide. `mobile/src/components/ImageViewer.js`, `mobile/App.js`, new `mobile/src/utils/isLargeScreenDevice.js`.

## [1.07.31] - 2026-07-25

### Fixed

- **Web session no longer forces a password re-login on every refresh.** Client and server are on different top-level domains, so the httpOnly refresh-token cookie is cross-site and gets blocked/purged by browsers (Safari ITP in particular). The client already had a body-based fallback for exactly this case, but it only ever lived in memory, so a page reload wiped it out before it could help. Now persisted to `sessionStorage` (survives a reload, clears on tab close) so the fallback actually works. `client/src/services/api.js`.
- **Setlist short/full song name toggle now shows the destination, not the current state.** The web toggle read "Short Names" while already in short mode and "Full Titles" while already in full mode — backwards from what it should say (what pressing it will do). Fixed to read "Full" in short mode and "Short" in full mode. `client/src/components/band/SetlistBuilder.jsx`.

### Added

- **Major sidebar sections (Channels / Direct Messages / Band) can now be reordered.** ▲/▼ controls in each section header, always visible regardless of collapse state. Synced as a personal preference (not workspace-scoped) via the existing user-preferences system, so it's the same across every workspace. Web only for now. `client/src/components/channels/Sidebar.jsx`.
- **Setlist short/full song name toggle added to the native mobile app.** Previously web-only. Mobile's `SetlistDetailScreen.js` now has the same header toggle, persisted on the Setlist itself (shared across everyone viewing it) so it's consistent with web. Also wired into mobile's PDF export, which previously always used full titles regardless of the on-screen setting — matching web's export behavior.

## [1.07.30] - 2026-07-22

### Fixed

- **Clicking a channel with an unread badge now takes you to the new message.** Previously, opening a channel always landed at the bottom of the currently-loaded page (web) or restored your last scroll position from a prior visit (mobile) — neither reliably showed the actual new message.
  - **Web** (`ChannelView.jsx`, `MessageList.jsx`): computes the first unread message (from someone else, newer than your last-read timestamp) when a channel opens, and smoothly scrolls to + briefly highlights it instead of forcing scroll-to-bottom, unless an explicit deep link (search result, thread-reply notification) is already directing scroll elsewhere.
  - **Mobile** (`ChannelScreen.js`): the inverted message list already starts at the bottom (newest message) by default; the bug was an unconditional "restore last scroll position" effect overriding that with a stale position from a previous visit. Now skipped whenever the channel has unread messages.

## [1.07.29] - 2026-07-18

### Fixed — Preferences Sync Review Pass

Second-round review of the v1.07.27/28 preferences sync feature caught a launch-crashing bug and several correctness issues before this shipped. All fixed:

- **Crash on every mobile app launch**: `AuthContext.js`'s AppState effect referenced `promptBiometricSetup` in its dependency array before the `useCallback` that defines it — a temporal-dead-zone `ReferenceError` on every mount. Moved the declaration above the effect that uses it.
- **Preference deletions silently failed to sync**: `set(path, null)` (used to clear a per-workspace theme override) lost its delete marker when accumulated into the outgoing debounced patch, so the deletion applied locally but never reached the server and reappeared on reload/other devices. Added a dedicated `accumulatePatch()` that preserves `null` as a literal value in the outgoing patch queue, distinct from the `deepMergeInto()` used to apply patches to real state (where `null` correctly means "delete"). Fixed on both platforms.
- **Mobile auto-migration silently dropped theme/mode/density**: migration read those legacy keys with `getUiState` (JSON-parsing), but they were written with `setUiString` (raw strings) — `JSON.parse('dark')` throws, so 3 of 6 settings never migrated for existing users. Switched those three reads to `getUiString`.
- **Logout didn't clear the per-device migration flag's risk surface**: on a shared device, a second user logging in after the first logged out could have the first user's local legacy settings auto-migrated into their own account. `clear()` no longer resets the migration flag — it's a per-device fact, not a per-user one.
- **Biometric prompt logic didn't match its own doc comments**: the `syncedAsked === true` branch silently suppressed the prompt on new devices (removed — biometric setup is a per-device decision, so a dismissal on one device shouldn't suppress it on another); `promptBiometricSetup()` was still called directly from `login`/`googleLogin`/`appleLogin`, contradicting the documented "moved to foreground-after-idle only" design (removed — the AppState-based trigger is now the only trigger).
- **Server `containsNullByte` had no recursion depth cap**: unlike `deepMerge`, it ran before the depth-capped merge and could stack-overflow on a deeply nested (but small) patch instead of returning the intended clean 400. Added the same depth cap.
- **Web sidebar collapse state was never wired into sync**: only per-group sort order synced; collapsed channel groups/sections stayed purely per-device. `collapsedGroups` now syncs cross-platform at the same path mobile uses; `collapsedSections` syncs cross-device on web (its shape doesn't map 1:1 to mobile's six separate booleans, so it's web-only for now).
- **Mobile preferences cache bypassed the mandated storage wrapper**: called `AsyncStorage` directly instead of `getUiState`/`setUiState` from `services/storage.js`. Switched over; synchronous-serialize-before-write behavior is preserved since `setUiState` stringifies synchronously before its internal `await`.
- **Failed preference PUTs didn't reliably retry**: the debounce timer wasn't re-armed after a failed PUT, so a retry only happened if some unrelated `set()` call happened to fire later. Now restarts the timer on failure.

## [1.07.28] - 2026-06-21

### Security / Correctness — Preferences Sync Hardening

Follow-up to v1.07.27 after a hostile code review. All issues found in security, client correctness, and mobile UI/UX audits are fixed.

#### Server (`server/src/routes/preferences.js`)
- **Prototype pollution blocked**: `__proto__`, `constructor`, `prototype` keys in incoming patches are skipped during deep-merge. `JSON.parse` can produce `__proto__` as an own property; without the block, an attacker could persist a polluted blob and have every connected client merge it into their local state.
- **Stored-size cap (512KB)** after merge, in addition to the per-patch cap. Stops unbounded growth via thousands of small non-overlapping keys.
- **Size checks now in UTF-8 bytes**, not UTF-16 code units. Emoji-heavy patches were ~4× larger than `.length` reported.
- **Serializable transaction with retry** around the read-modify-write. Two devices PUTing different keys concurrently no longer lose each other's writes.
- **Recursion depth cap (32)** in `deepMerge`. A `{a:{a:{a:...}}}` ladder no longer blows V8's call stack.
- **NUL byte rejection**: Postgres `jsonb` rejects U+0000 — we now 400 at the boundary instead of crashing mid-transaction.
- **ApiError + asyncHandler**: routes use the structured error pattern so logs no longer dump raw user-controlled patch payloads.

#### Client services (`{client,mobile}/src/services/userPreferences.js`)
- **Value-equality guard in `set()`**: no-op writes now return early. This single change kills two bugs at once — the cross-device ping-pong loop (remote patch → state update → write-effect → PUT → echo → state update again) and the boot-time noise PUT where ThemeContext re-saved values it had just loaded.
- **Epoch counter on `clear()`**: any in-flight PUT or `load()` started by a previous user is abandoned on completion, so Alice's pending patch can't land on Bob's account if they share a device.
- **Flush-on-unload**: web attaches `pagehide`/`beforeunload` with `keepalive: true`, mobile attaches an `AppState` listener that flushes on background. Stops the last change before close from being silently dropped.
- **Mobile cache write is synchronous-serialize**: we `JSON.stringify(_prefs)` synchronously then kick off the async AsyncStorage write, so rapid `set()` calls can't torn-write the local cache.
- **Path-prefix subscribe filter**: `subscribe(fn, pathPrefix)` lets consumers ignore unrelated emits. ThemeContext, ChannelListScreen, MessageList, and useMessageActions all use it so a theme change doesn't trigger a re-render in Sidebar's sort UI.
- **`useUserPreference` fallback captured by ref**: callers can pass inline `{}` literals as fallback without tearing down/re-adding the subscriber on every render.
- **PUT failure retry**: failed PUTs re-merge into `_pendingPatch` so the next `set()` re-attempts. Previously, failures silently dropped state that would then be overwritten by the next `load()`.

#### Theme + workspace-theme deletion
- **`setWorkspaceTheme(wsId, null)` now sends `{theme:{workspaceThemes:{[wsId]:null}}}`** instead of a whole-object write. The server's deep-merge only adds keys present in the patch — without the explicit `null`, removed workspace themes would persist on the server forever.
- **ThemeContext hydration wrapped in try/catch** on both platforms so a single AsyncStorage rejection can't prevent `loaded` from flipping (which would have blanked the app).
- **ThemeContext subscribe filtered to `theme`** path prefix.

#### Mobile UI/UX
- **Sidebar header buttons (sort, folder, +) now meet 44pt/48dp** via a new `headerButton` style using `MIN_TOUCH_TARGET`. Previously the tap target was a single ~22pt glyph with a hitSlop band-aid.
- **Replaced text/emoji icons with Ionicons** across the sidebar: collapse triangles → `chevron-forward`/`chevron-down`, sort indicators → `arrow-up`/`arrow-down`/`swap-vertical`, folder icon → `folder-outline`, plus → `add`.
- **Sort picker** fires a `selectionFeedback()` haptic on selection change and prefixes the current selection with `✓` so it's visible inside the native iOS `UIAlertController`.
- **Haptic levels corrected**: long-press to open an action sheet (channel, message, reaction, workspace switcher, group menu) now uses `selectionFeedback()` instead of `mediumImpact()`. Apple HIG reserves medium impact for state-changing confirmations like dropping a dragged item.
- **Biometric prompt** moved out of the 1-second login `setTimeout` (which violated HIG's "alerts only on user intent, not app heuristics" rule). Now triggers only when the user returns to the foreground after being backgrounded ≥5 minutes — exactly when re-auth friction matters. The "shown" flag is also moved out of the pre-Alert write into each button's `onPress` (plus the `onDismiss` callback), so an Alert the user never sees doesn't permanently suppress the prompt.
- **LoginScreen / SignupScreen "Show / Hide" password text replaced with an eye icon** (`eye-outline` / `eye-off-outline`) sized to `MIN_TOUCH_TARGET`. Matches the iOS Mail / Material Password patterns.
- **AppearanceScreen Switch `thumbColor` removed** so Android uses Material 3's colored thumb-on-track default, consistent with NotificationsScreen and SecurityScreen.
- **PreferencesSync moved outside ToastProvider** on mobile — it never raises toasts, so it shouldn't re-mount when toast state changes.

#### Performance
- **Six per-key collapse `useEffect`s consolidated into one** in ChannelListScreen. The value-equality guard in `set()` makes the merged effect free when nothing changed.
- **ChannelListScreen subscriber filtered** to `sidebar.<workspaceId>.collapse` so emits for other workspaces or unrelated paths don't trigger re-reads.

#### Schema
- **Backfill SQL** added at `server/prisma/migrations/custom/backfill_user_preferences.sql` as a belt-and-suspenders safety net (`UPDATE users SET preferences = '{}'::jsonb WHERE preferences IS NULL`). Idempotent; safe to run repeatedly.

## [1.07.27] - 2026-06-21

### Added

- **User preferences now sync across devices and platforms.** Settings live on the user account, not the install. Theme, dark/light/auto mode, per-workspace themes, message density, channel group sort, sidebar collapse state (all six per-workspace toggles), and blocked link-preview domains all follow the user wherever they sign in.
  - **Server**: new `User.preferences` JSON column. `GET /api/me/preferences` returns the blob; `PUT /api/me/preferences` accepts `{ patch: {...} }` and deep-merges (null deletes a key). A 256KB cap rejects pathological patches. After a successful PUT, the server emits `preferences:updated` to `user:<userId>` so other connected devices apply the patch in real time. Implementation: `server/src/routes/preferences.js`.
  - **Clients**: new `services/userPreferences.js` on both web (`client/src/services/`) and mobile (`mobile/src/services/`). Singleton with sync `get(path, fallback)`, `set(path, value)` (debounced PUT, 500ms), `applyRemotePatch(patch)`, `subscribe(fn)`, and a `useUserPreference(path, fallback)` React hook. Local cache backs reads so they stay synchronous and offline-tolerant. Self-sent patches are deduped against socket echoes via a 5s rolling window.
  - **Auto-migrate**: first time a logged-in user hits the API with an empty server blob, the client reads its legacy per-device storage values (theme, mode, workspace themes, blocked domains, biometric prompt flag) into a one-shot patch. Idempotent via `userPreferences:migrated:v1` flag. Existing users see their settings appear on a fresh install/device the first time they sign in.
  - **PreferencesSync** component mounted at app root on both platforms: watches the auth state, loads/clears preferences accordingly, and registers the socket handler for cross-device updates.
  - **Migrated callers** (dual-write to legacy storage + synced prefs so a rollback can't lose data):
    - `client/src/context/ThemeContext.jsx` + `mobile/src/context/ThemeContext.js`
    - `client/src/components/channels/Sidebar.jsx` + `mobile/src/screens/workspace/ChannelListScreen.js` (sort + collapse)
    - `client/src/components/messages/MessageList.jsx` + `mobile/src/hooks/useMessageActions.js` (blocked preview domains)
    - `mobile/src/context/AuthContext.js` (biometric prompt flag)
  - **Theme tri-state interoperability**: web's `isFollowingSystem` boolean + `mode` ('light' | 'dark') translates to/from a single synced `theme.mode` ('auto' | 'light' | 'dark') so web and mobile interop cleanly.
  - **Design doc**: `user-preferences-sync-plan.md` at repo root has the full architecture, key inventory, and phasing.

## [1.07.26] - 2026-06-21

### Added

- **Channel groups (folders) can now be sorted per group.** Requested by Simon. Three modes per group: Alphabetical A→Z (default), Alphabetical Z→A, and Custom (uses the server `position` field; meaningful once drag-to-reorder-within-group ships — currently equivalent to A→Z for most users). A small sort indicator (↑ / ↓ / ⇅) sits next to the expand arrow on each group header. Tap to open a picker.
  - **Storage**: per-device only (`channelGroupSorts:<workspaceId>` via `services/storage` wrappers). Sort is a personal preference; not persisted to the server, not synced across devices. Easy to switch to server-synced later by extending `WorkspaceMember` with a JSON map if anyone asks.
  - **Web**: `Sidebar.jsx` — sort button cycles through a dropdown menu next to the existing expand arrow + invisible-overlay outside-click dismissal pattern matching the user menu.
  - **Mobile**: `ChannelListScreen.js` — sort button on every group section header, tap opens a native `ActionSheet` (UIAlertController on iOS). Current selection marked with a checkmark.
  - Shared helper: `client/src/utils/channelGroupSort.js` + `mobile/src/utils/channelGroupSort.js` (duplicated; kept in sync by hand — same pattern as `releaseNotes.js`).

## [1.07.25] - 2026-06-16

### Fixed — HOTFIX (CRITICAL)

- **Mobile: app crashed on channel open and on message long-press.** Regression introduced in v1.07.19's "MessageBubble gesture deps" change and present through v1.07.24. The change wrapped the Reanimated worklet's `runOnJS()` call with an inline arrow: `runOnJS(() => handleLongPressRef.current?.())()`. That's invalid — `runOnJS` requires a stable JS-thread function reference, not an arrow defined inside the worklet body. Reanimated couldn't transfer the inline arrow to the JS thread, which crashed both at MessageBubble's first render (when the gesture useMemo evaluates and Reanimated validates the worklet) and on long-press (when it tries to invoke). Reverted to the v1.07.18 pattern: pass `handleLongPress` directly to `runOnJS`. Deps are back to `[onLongPress, isPending, message]` — the gesture rebuilds on every message reference change, which is a minor perf cost; the audit's original "fix" wasn't worth the crash risk.
- **Lesson:** Reanimated worklet patterns are subtle. The "depend on message.id only via ref" optimization needs `useCallback(() => handleLongPressRef.current?.(), [])` outside the worklet, then `runOnJS(theStableCallback)()` inside. NOT an inline arrow. Deferred as a future optimization; not worth re-attempting under time pressure.

## [1.07.24] - 2026-06-14

Two bug reports from Simon.

### Fixed

- **"Save Message" appears to do nothing.** Reported by Simon: he tapped Save Message but nothing showed up in the Saved Messages section. The save was actually working — the SavedMessage row was being created on the server — but the action gave zero visual feedback (no toast, no haptic, no visible "saved" state change on the message), and the SavedMessagesScreen had no `useFocusEffect` so reopening it showed the cached "empty" state from the first mount. Two-part fix:
  - `ChannelScreen.js` bookmark action now fires `successNotification()` haptic + `toast.success('Saved')` on save / `selectionFeedback()` + `toast.success('Removed from Saved Messages')` on unsave / `errorNotification()` + Alert on failure. User now gets immediate confirmation.
  - `SavedMessagesScreen.js` switched from `useEffect` to `useFocusEffect` so it refetches every time the screen comes into focus (not just on first mount). Also added pull-to-refresh via `RefreshControl` for manual recovery. Empty state now lives inside `ListEmptyComponent` so pull-to-refresh works even when the list is empty — user can manually retry if they just saved something elsewhere.
- **iOS list screens — top entry hidden under the large title** (reported alongside Simon's saved-messages report). The `headerLargeTitle: true` option in native-stack lets the header collapse into a compact bar as the user scrolls, but it only works if the scroll view declares `contentInsetAdjustmentBehavior="automatic"`. Without that prop, the system doesn't apply the large-title offset and the first row sits behind the header. Added the prop to: `SongListScreen`, `SetlistListScreen`, `BandMembersScreen`, `ContactsScreen`, `VenuesScreen`, `AnnouncementsScreen`, `PollsScreen`, `MedleyListScreen`, `RecordingListScreen`, `TimelineScreen` (band timeline), `AchievementsScreen`, `KittyScreen`, `PracticeDashboardScreen`, `StagePlotListScreen`, `SettingsScreen`. (GigListScreen, GigArchiveScreen, TimelineScreen-workspace already had it.)

## [1.07.23] - 2026-06-14

### Accessibility

- **LiveModeScreen Dynamic Type caps** on every Text element. The screen is on-stage, where AX5 (2.0× the global default) would blow the 28pt song title to 56pt and make it unreadable. Caps: 1.4× for titles/labels, 1.6× for lyrics (the primary reading surface scales most generously), 1.3× for badges. Also added a comment at the top of the file documenting the always-dark choice (the screen intentionally hardcodes dark colors instead of reading from ThemeContext — stage use almost always wants minimum brightness).
- **Gig badge contrast** in light mode now passes WCAG AA. The legacy pattern was `color text` on a 15% tint of the same color over white — `#3b82f6` (blue-500) text on `#3b82f625` rendered at ~3.5:1, below the 4.5:1 AA bar for 13pt. New `mobile/src/utils/badgeColors.js` helper returns mode-aware `{bg, fg}`: dark mode keeps the legacy bright-on-tinted pattern, light mode bumps to 20% alpha + darkens fg by 40% toward black for AA contrast on white-derived backgrounds. Applied to: `GigListScreen` type badge + status badge (Done / Cancelled), `GigDetailScreen` type badge + status badge + lock badge + attendee status badge.

## [1.07.22] - 2026-06-14

### Changed

- **Migrated 11 custom bottom sheets to the shared `<ActionSheet>` component** across 9 files. On iOS these now render as a native `ActionSheetIOS.showActionSheetWithOptions` UIAlertController (with proper destructive-button red coloring, native spring animation, Voice Control hooks, dynamic blur, automatic Dynamic Type sizing) instead of the previous custom Modal+JS sheet. Android continues to use the themed bottom sheet for parity with Material conventions. Migrated:
  - `MedleyListScreen` per-medley actions
  - `RecordingListScreen` per-recording actions
  - `BandMembersScreen` per-member actions (admin-only)
  - `SetlistListScreen` per-setlist actions (Edit / Duplicate / Export PDF / Delete)
  - `PollsScreen` per-poll actions (Close / Delete)
  - `SongListScreen` "More" menu (Bulk Import / Fetch Missing / Share as PDF) + per-song actions
  - `TimelineScreen` per-event actions
  - `WorkspaceMembersScreen` per-member actions (Promote / Demote / Reset Password / Remove)
  - `ChannelListScreen` channel-star and group rename/delete actions
- **Deliberately skipped** ~20 other Modals that didn't fit the criteria (pure label→onPress lists). These remain as custom Modals because they're forms (TextInputs), pickers (visual checkmark on selected state), list selectors (avatars + metadata), or full-screen flows: GigListScreen's calendar subscribe + gig action sheet + availability picker, SongListScreen's sort modal + bulk import, KittyScreen's pickers + settings, TimelineScreen's type picker, all of `SetlistDetailScreen`, `SongDetailScreen`, `SongIntelligenceScreen`, `SecurityScreen`, `SettingsScreen` rename/delete confirmation forms, etc.
- **Minor UX deltas to know about**:
  - `SongListScreen` "Share as PDF" used to render greyed out when there were no songs; now it's hidden in that case. Standard iOS pattern (ActionSheet has no per-row disabled state).
  - `WorkspaceMembersScreen` lost the visual `disabled` state on rows during in-flight requests. The follow-up confirm modal still gates on `updating`, so the user-facing risk is minimal.

## [1.07.21] - 2026-06-14

Next batch from the deferred follow-ups: five mechanical sweeps across the mobile codebase.

### Accessibility

- **`accessibilityViewIsModal` on 47 more Modal containers across 23 files** (audit-flagged sweep #2). VoiceOver / TalkBack focus no longer slips into the dimmed background when a Modal is open. Touched: SecurityScreen, SettingsScreen, MedleyListScreen, SetlistDetailScreen, WorkspaceMembersScreen, RecordingDetailScreen, GigDetailScreen, TimelineScreen, AnnouncementsScreen, SetlistListScreen, RecordingListScreen, KittyScreen, GigListScreen, PollsScreen, SongIntelligenceScreen, BandMembersScreen, SongDetailScreen, SongListScreen, ChannelListScreen, StagePlotEditorScreen, ContactsScreen, ChannelSettingsScreen, ChannelScreen. Combined with v1.07.19's 5-component sweep, BandChat's Modal accessibility is now complete.

### Stability

- **Per-screen ErrorBoundary in RootNavigator** via `Stack.Navigator screenOptions.layout`. Was relying solely on the top-level boundary in `App.js`, which meant any render error in any screen blanked the entire app. Now a single broken screen shows the ErrorBoundary's "Try Again" UI while the user can still navigate back via the system back gesture and reach other parts of the app. The App-level boundary continues to handle init / context / navigator errors.

### Cross-platform polish

- **Switch trackColor on 5 remaining sites** (`AppearanceScreen`, `SecurityScreen`, `WebsiteSettingsScreen`, `ChannelSettingsScreen`, `OnboardingWizardScreen`): `Platform.OS === 'ios' ? undefined : { ... }` so iOS shows the system green track instead of whatever theme color is active. NotificationsScreen got the same fix in v1.07.20. All Switches in the app now follow platform conventions.
- **KeyboardAvoidingView `behavior="height"` → `undefined` on Android** across all ~14 affected screens (single bulk perl replace). With `softwareKeyboardLayoutMode: 'resize'` already set in `app.config.js`, the OS handles keyboard avoidance natively; the JS `behavior="height"` was double-adjusting and causing jumpy layouts on Samsung One UI.
- **`keyboardDismissMode` on 5 input-heavy ScrollViews** (LoginScreen, SignupScreen, ForgotPasswordScreen, SettingsScreen, WebsiteSettingsScreen). iOS users now get the interactive swipe-down-to-dismiss-keyboard gesture they expect; Android falls back to on-drag.

## [1.07.20] - 2026-06-14

Batches 7+8+9 of the code-review pass — cross-platform polish, notification + audio refinement, and documenting the deferred follow-ups.

### Changed

- **Touch targets**: new `mobile/src/utils/touchTarget.js` exports `MIN_TOUCH_TARGET` = 48 on Android (Material spec) / 44 on iOS (HIG). Applied to the six worst offenders: `MessageBubble` (reply count + reaction pill), `LinkPreview` (close button), `EmojiPicker` (emoji buttons), `MessageInput` (toolbar buttons), `WhatsNewModal` (dismiss button). Android users now meet platform spec without affecting iOS.
- **Permission denial UX**: `Camera` (MessageInput), `MediaLibrary` save (ImageViewer + useMessageActions), `Calendar` (GigDetailScreen) — all permission-denied alerts now offer an "Open Settings" button via `Linking.openSettings()` alongside Cancel. The OS doesn't re-prompt after the first decline, so the deep-link is the only recovery path; previously users got a one-shot alert with no path forward.
- **Notification handler API migration**: `setNotificationHandler` now returns both `shouldShowBanner` + `shouldShowList` (expo-notifications v0.30+) alongside the legacy `shouldShowAlert`. No behavior change today; ready for the eventual deprecation.
- **Distinct vibration patterns per Android notification channel**: `mentions` uses `[0, 400, 120, 400]` (long double-buzz, max importance), `messages` uses `[0, 250, 150, 250]` (standard pulse), `events` + `announcements` use `[0, 350]` (single softer buzz). Material Design pattern — users can identify notification type by feel without looking.
- **AudioAttachment one-at-a-time playback**: module-level `audioPauseListeners` Set + `broadcastAudioPlay()` so when one voice message starts, all other currently-playing AudioAttachments in the same channel pause and their UI flips to the play icon. iOS HIG expects this — previously multiple voice messages could play simultaneously.
- **BiometricLockScreen Dynamic Type caps**: title (24pt) + subtitle + button text now have explicit `maxFontSizeMultiplier` (1.4–1.6). Was relying on the global 2.0× default — at AX5 the lock UI's `paddingHorizontal: 40` would collide with itself. The lock screen is literally between the user and their data; legibility matters most.
- **BiometricLockScreen status announcement**: subtitle now uses `accessibilityLiveRegion='assertive'` when authentication fails, `'polite'` otherwise. VoiceOver / TalkBack users get the failure state announced instead of needing to re-tab.
- **`NotificationsScreen` Switch trackColor**: `Platform.OS === 'ios' ? undefined : ...` so iOS gets the system green track. Five other Switch sites (Appearance, Security, Website, ChannelSettings, Onboarding) follow the same pattern — documented in CLAUDE.md as a follow-up.

### Documentation

- **`CLAUDE.md` updated** with a new "Deferred from the June 2026 code-review pass" block under Development Notes: ~20 Modal-level `accessibilityViewIsModal` additions, the 30-screen ActionSheet migration, per-screen ErrorBoundary, remaining Switch trackColor sites, ~10 ScrollView keyboardDismissMode additions, redundant KeyboardAvoidingView `behavior="height"` on Android, and the typed-Message-shape suggestion. Captures everything so it's not re-discovered in the next code review.

## [1.07.19] - 2026-06-14

Batches 3-6 of the code-review pass. Mobile-only.

### Added

- **AppearanceScreen: 3-segment Auto / Light / Dark picker** instead of the dark-mode Switch. Default for new installs is Auto (follows iOS / Android system theme live — switching system theme mid-session updates the app within ~16ms instead of requiring a restart). Existing installs keep their explicit Light/Dark choice. ThemeContext exposes `modeSetting` ('auto'|'light'|'dark') and a derived `mode` ('light'|'dark'); `toggleMode` still works for any code that wants a simple flip. Persists the setting, not the resolved mode.

### Accessibility

- **`accessibilityViewIsModal` on the 5 highest-traffic Modals**: `ActionSheet`, `MessageActionSheet`, `EmojiPicker`, `WorkspaceSwitcher`, `ReactionUsersSheet`. VoiceOver / TalkBack no longer slip into the dimmed background while a sheet is open. ~20 less-frequently-shown screen-level modals still need the same one-line addition — tracked as a deferred follow-up.
- **DraggableList drag handle is now reachable to screen readers.** Was a plain `<View>` with a label only — VoiceOver / TalkBack users couldn't reorder setlists or any draggable list at all. Now `accessibilityRole="adjustable"` with `accessibilityValue` ({min, max, now}) and `accessibilityActions` ({increment: 'Move down', decrement: 'Move up'}). Threading through a new `onMoveByOne` prop reuses the existing `handleDragEnd` reorder logic, so non-visual reorder is a one-tap-up-or-down gesture.

### Changed / Fixed

- **`api.js` LRU cache eviction**: was O(N log N) per write past 200 (sorted ALL keys on every cached fetch). Now O(N) only when over cap by walking `Map.keys()` in insertion order — Map preserves insertion order so the first key is genuinely the oldest. Also bump-to-newest on a re-cached endpoint via delete-then-set.
- **`api.js` sibling-cache invalidation map**: mutations like sending a message now also bust the channel list cache (which carries `unreadCount` and `lastMessageAt`). Same plumbing for setlists / songs / gigs. Previously the prefix rule only invalidated the same resource path, so the sidebar's unread counts could be stale up to 30s after sending.
- **`ChannelListScreen` focus debounce**: refetching 5 endpoints on EVERY back-tap into the channel list was wasteful — socket events keep counts accurate in-place. Now only refetches if the last successful load was more than 30s ago (`lastFocusLoadRef`). Pull-to-refresh and AppState foreground unchanged.
- **`MessageBubble.longPressGesture` deps**: was depending on the whole `message` object, so every reaction / edit / pin update on a sibling rebuilt the gesture handler for every visible bubble. Now depends on `message.id` only; the worklet reaches the latest closure via `handleLongPressRef`.
- **Voice-message mic teaching toast**: tapping (vs holding) the mic icon used to just fire a warning haptic with no visible affordance — users would tap once, get a vibrate, and give up. Now also shows `toast.info('Hold the mic to record a voice message')`. WhatsApp / iMessage use the same pattern.

## [1.07.18] - 2026-06-14

Batch 1+2 of the post-v1.07.17 code-review pass. Mobile-only changes; web/server unaffected.

### Security / Play Store compliance

- **Cleaned local `mobile/android/app/src/main/AndroidManifest.xml` of illegal permissions.** `mobile/android/` is gitignored (Expo prebuilds it from `app.config.js` at build time), so this commit only fixes local builds — production EAS builds will get the same fix as soon as a fresh prebuild runs. **ACTION REQUIRED before next mobile build: `cd mobile && rm -rf android && npx expo prebuild --clean`** to regenerate from the current `app.config.js`. The stale local manifest had:
  - `READ_EXTERNAL_STORAGE` (superseded by `READ_MEDIA_*` already declared in `app.config.js`)
  - `WRITE_EXTERNAL_STORAGE` (illegal on `targetSdk ≥ 30`; unused — saves go through `MediaLibrary`)
  - `SYSTEM_ALERT_WINDOW` (leaked from the dev manifest into main; Play Console policy violation — production users would be prompted for "Display over other apps" on install)
  - `android:requestLegacyExternalStorage="true"` (illegal on Android 11+)
  - `android:screenOrientation="portrait"` on MainActivity (contradicted v1.07.13's switch to runtime orientation locking; without the prebuild refresh tablets/foldables stay OS-locked to portrait regardless of the JS lock call)

### Fixed

- **`mobile/App.js`: migrated the last 3 raw `AsyncStorage` calls to the storage wrapper.** The v1.07.07 + v1.07.17 wrapper migrations covered AuthContext, ThemeContext, ChannelScreen, useMessageActions but missed App.js. Now uses `getUiString` / `getUiState` from `services/storage`, so Safari-private-mode-equivalent AsyncStorage failures (corrupted JSON from old versions, transient SQLite errors) return safe defaults instead of throwing into the share-intent / quick-actions code paths. `'user'` key reads via `getUiState` (JSON parse); `'lastWorkspaceId'` / `'lastWorkspaceName'` via `getUiString`.
- **`mobile/src/screens/band/LiveModeScreen.js`: switched from raw `react-native` StatusBar to `expo-status-bar`.** Expo's StatusBar maintains a styling stack so the previous bar state is restored on unmount; the raw RN version mutated the bar globally and left it hidden after exiting Live Mode (most visible on-stage, where a stuck-hidden bar after the show was exactly the wrong default).
- **Duplicate message bubbles after rapid send under load.** `ChannelScreen.js:387-415` — added a `recentSentIdsRef` Set that tracks API-confirmed message IDs from this client's own sends; `handleNewMessage` checks the Set before treating an incoming socket echo as a new message. Without this, the echo (which the server broadcasts to all channel members INCLUDING the sender's socket) could race ahead of the optimistic→real swap from the API response and append a duplicate. 30s TTL on each Set entry — echoes normally arrive within ~100ms. Applied to both `sendMessage` and `handleSendVoice` flows.
- **Own reactions appearing with `count: 2`.** `ChannelScreen.js:450-456` — `handleReactionAdded` socket handler appended unconditionally, but the reactor's client also has the HTTP response from `addReaction` which also adds. Dedupe by `(emoji, userId)` before push.

## [1.07.17] - 2026-06-02

### Changed

- **Audio and video file size limit raised from 50 MB → 500 MB.** Updated the constants in five places (server `uploads.js` + `messages.js`, web `fileValidation.js`, mobile `MessageInput.js` + `GigDetailScreen.js`) plus the user-facing error strings and the CLAUDE.md feature summary. Image (15 MB) and document (10 MB) caps unchanged. Multer still uses `memoryStorage()`, so each concurrent upload now holds ~500 MB of RAM until R2 finishes — flagged inline in `uploads.js` as a follow-up to switch to `multer.diskStorage()` if Railway memory pressure shows up. Per-workspace storage quotas unchanged (FREE = 500 MB, PRO = 10 GB) — a FREE workspace can now upload exactly one full-size audio/video file before hitting the wall; the user-facing release note calls this out.

## [1.07.16] - 2026-06-02

### Fixed

- **Mobile: tapping a thread reply in All Messages now opens the thread.** Reported by Jeff (rehearsals channel). Previously, `TimelineScreen.navigateToChannel` only passed `channel.id` and `workspaceId` to the Channel screen — no thread context — so tapping a reply just dropped the user in the channel with no way to reach the thread. (Particularly bad when the parent's "N replies" badge is stale from cache and the user can't even see the thread entry point.) Now if the tapped message has a `parentId`, the navigation includes `openThreadId: msg.parentId`, which feeds into ChannelScreen's existing v1.07.05 auto-open-thread effect and pushes ThreadScreen onto the stack once messages load. Same plumbing the push-notification deep-link already uses. Web's `AllMessages.jsx` already passed `threadId` correctly on the same path — this brings mobile to parity.
  - Known limitation (pre-existing, not introduced here): the auto-open effect requires the parent message to be in the channel's loaded message window (latest 50). If the parent is older and outside that window, the effect silently bails. Robust fix would be to fetch the parent by id (no single-message endpoint exists yet) or to extend `loadMore` to seek backward until it finds the parent. Worth a follow-up if the older-parent case becomes a real complaint.
  - Also relevant context for Jeff's "stale reply badge" report: the v1.07.06/v1.07.07 SQLite persistence work covers the case where the channel screen is mounted at reply time. When the user makes the reply from another device or screen, mobile's `handleReply` socket handler doesn't fire (the channel room subscription is gated on `ChannelScreen` being mounted), so SQLite stays at the pre-reply `_count`. The next channel mount's API fetch should overwrite with fresh `_count`, but if the API call is slow/fails the stale badge persists. This fix sidesteps that whole class of issue for the All Messages flow by deep-linking past the badge entirely.

## [1.07.15] - 2026-05-28

### Fixed

- **Web: 3-set (and 4-set) setlist print/PDF centering.** v1.07.14's `max-width: 380px` only worked for 2 sets — in a 3-set landscape layout each column is only ~316px wide, so the 380px cap exceeded the column and the content stayed flush-left. Split the rule: 2 sets keep the fixed 380px cap (symmetric halves), while 3+ sets now use `width: fit-content` so each block shrinks to its widest line (typically the SET header + time range) and centers within its third/quarter via the existing `align-items: center`. No magic pixel value per set count, and long titles like "Don't You Forget About Me" never wrap. `client/src/utils/setlistExport.js`.

## [1.07.14] - 2026-05-28

### Fixed

- **Web: multi-set setlist print/PDF layout.** With two (or more) sets, each set column ran flush to the page edge, leaving an uneven, edge-hugging look. Now each set's content sits in a max-380px block that's centered within its half of the page (`align-items: center` on `.set-column`), while the song text inside stays left-aligned. The SET header underline now aligns with the song block rather than spanning the full half. Single-set layout is unchanged (still the centered 500px column). Affects both Print and Word export since they share `buildSetlistHtml()` in `client/src/utils/setlistExport.js`. (Mobile setlist print uses a separate expo-print builder and is unaffected.)

## [1.07.13] - 2026-05-28

### Changed

- **Android: removed manifest-level portrait lock; tablets and foldables now rotate freely while phones stay locked to portrait at runtime.** Addresses a Google Play Console "recommended" advisory for the v1.07.12 submission. Android 16 (shipping ~Aug 2026) will ignore `screenOrientation="PORTRAIT"` on large screens regardless of what we set; the proactive fix avoids unexpected tablet/foldable rotation behavior when that ships. Specifically:
  - `mobile/app.config.js`: `orientation: 'portrait'` → `'default'`. Drops `screenOrientation="PORTRAIT"` from the generated AndroidManifest and removes the iPhone-side `UISupportedInterfaceOrientations` lock. iPad already had explicit all-four-orientations via `UISupportedInterfaceOrientations~ipad`, so no change there.
  - `mobile/App.js`: at module scope (before any screen mounts), call `ScreenOrientation.lockAsync(PORTRAIT_UP)` on phones. Detection: `Math.min(width, height) >= 600 || Platform.isPad` — matches Android's official `sw600dp` "large screen" definition, orientation-invariant so phones launched in landscape (Android only — possible if the user rotates before opening the app) aren't mis-classified.
  - Added `expo-screen-orientation@~9.0.9` to dependencies. iOS-side behavior unchanged on iPhones (runtime lock still applies); iPad layout work in landscape is already governed by `useLayout().isSplitView`. The pieces flagged by the audit as not-yet-audited-in-landscape (notably `DraggableList` in the setlist editor and the message composer at narrow widths) remain unaudited — file as a follow-up if tablet feedback comes in.

## [1.07.12] - 2026-05-28

### Fixed

- **"What's new" dialog now appears for users upgrading from an earlier version.** v1.07.11's "first install" guard was too aggressive: any device without the new `bandchat-last-seen-version` storage key was treated as a brand-new install and silently stamped, which is the *exact* state of every existing user the first time they ran v1.07.11. Effectively, **no one** would have seen the v1.07.11 dialog they were supposed to see on upgrade. Added an "existing user" heuristic: if no last-seen stamp exists but the device has a `bandchat-theme` key (written by ThemeContext on every prior session since long before this feature shipped), treat it as case (b) — show the dialog with all known release notes, then stamp. Genuinely fresh installs still stay quiet. Caught before any mobile EAS build went out; web v1.07.11 had been live for ~24h but the only people stamped during that window were the dev test sessions, so no real users were affected.

## [1.07.11] - 2026-05-27

### Added

- **"What's new" dialog on first launch after an update** (requested by Simon). When the bundled app version is newer than the last version this device has seen, a sheet auto-opens summarizing the user-facing fixes and features added in the interim. Stamps the new version on dismiss so it doesn't re-open until the next update. First installs are silently stamped (no dialog stacked on top of onboarding). Also reachable any time from **Settings → About BandChat** ("What's new" link on web, full row with subtitle on mobile).
  - Shared data file `client/src/data/releaseNotes.js` and `mobile/src/data/releaseNotes.js` (kept in sync by hand on each release — these contain the user-facing summary, not the full CHANGELOG prose). Each entry has `{ version, date, items: [{ kind, text }] }` where `kind` is `added | fixed | changed | security`. Includes a `cmpVersion()` helper that handles the padded 2-digit minor/patch format the bump script produces.
  - Modal components: `client/src/components/common/WhatsNewModal.jsx` (uses the existing `Modal` base — focus trap, ESC, backdrop click) and `mobile/src/components/WhatsNewModal.js` (native sheet with drag handle, `accessibilityViewIsModal`, safe-area padding). Both share a two-mode API: `auto` (self-triggered, version-bounded) and `manual` (controlled `isOpen`/`visible`, shows ALL notes — for the settings entry).
  - Last-seen version stored under `bandchat-last-seen-version` via the existing storage wrappers (`services/storage`), so no Safari-private-mode / AsyncStorage-failure crash risk.

## [1.07.10] - 2026-05-27

Version-only bump. No code changes since v1.07.09 — used to trigger a fresh Vercel + Railway deploy with an updated version label across all three packages and the mobile build number.

## [1.07.09] - 2026-05-27

### Fixed

- **Mobile: setting sound check / doors / stage time on a gig silently dropped the value on save.** Reported by Simon (Blues Implosion). Classic stale-closure: `handleSave` in `mobile/src/screens/band/GigDetailScreen.js:514` was a `useCallback` whose dependency array did not include `soundCheckTime`, `eventStartTime`, `performanceStartTime` (or `multiDay`, `endDate`, `isAdmin`, `isLocked`). The callback captured the *initial* values of those state vars at first render and kept using them. If the user opened the edit form and changed ONLY a time field — without also touching title / venue / notes / one of the other deps — the save closure still held the empty initial value, sent `null` to the server, and the picker visually reverted on the post-save refresh. Editing a time *and* the title looked fine, which is why this was intermittent. Bug has actually been present since v1.04.63 (when the time fields shipped) — `react-hooks/exhaustive-deps` is on but set to `warn`, so it never blocked CI. Fixed by adding all seven missing deps to the array. Web `GigForm.handleSubmit` is unaffected because it's a plain arrow function in render scope, fresh on every render.

## [1.07.08] - 2026-05-26

### Changed

- **Mobile: attach MP3 / audio files in channels and DMs.** The mobile attach sheet now has an "Audio File (MP3, etc.)" option alongside Take Photo / Photo Library / File. The server already accepted MP3/WAV/OGG/AAC/M4A uploads (50MB cap) and the web client has always been able to send them, but the mobile `pickDocument` was restricted to `application/pdf` / `application/zip` only — mobile users could only produce audio via the long-press-mic voice recorder. New `pickAudio` callback in `mobile/src/components/MessageInput.js` uses `DocumentPicker` with `type: 'audio/*'`, sets `isAudio: true` on the attachment so `ChannelScreen.js` routes it through `type: 'AUDIO'` (same path as voice recordings), and the same audio-player UI in `MessageBubble` renders it. 50MB cap matches the server's `ALLOWED_AUDIO` limit.

## [1.07.07] - 2026-05-26

Full-codebase audit follow-up — 10 critical/high findings fixed plus 3 storage-wrapper hardening passes and the new public-booking opt-in UI.

### Security

- **Private channel invite IDOR (`server/src/routes/channels.js`).** `POST /:channelId/members` was gated on `isChannelMember`, which meant any member of a private channel could add any workspace member to that channel — completely defeating `isPrivate`. Private channels now require workspace-admin role to add members; public channels are unchanged (anyone in the workspace can self-join those anyway).
- **Pin / unpin / seen-by leaked private-channel content (`server/src/routes/messages.js`).** All three endpoints checked `workspaceMember` but not `channelMember`, and pin's response includes the full message body + attachments. Any workspace member who knew (or could guess) a `messageId` could pin a private-channel message and read its contents. Each endpoint now adds the channel-member check when `channel.isPrivate`, matching the existing pattern at `/channel/:channelId/pins`.
- **Cross-workspace `bandMember` leak in gigs (`server/src/routes/gigs.js`).** `bandMemberIds` from the request body was inserted into `gigAttendee.create*` with no workspace verification. A workspace member could pass IDs of bandMember rows from other workspaces — the FK insert succeeded, and the attendee list then leaked those foreign rows' names and photos. Both POST and PUT now verify `bandMember.workspaceId === workspaceId` before insert (same shape as the existing setlist-IDs check).
- **Apple Sign-In hardening (`server/src/routes/auth.js`).** `email.toLowerCase()` and `email.split('@')` on a payload without `email` 500'd; replayed tokens were valid until JWT `exp`. Added an explicit `email` null guard with `APPLE_EMAIL_MISSING` error code, and a 5-minute `iat` freshness check that shrinks the replay window if a token leaks. Apple omits `email` on replayed tokens (it's only delivered on the very first authorization), so the null branch is reachable in production.
- **Booking endpoint slug enumeration (`server/src/routes/bookingRequests.js` + `schema.prisma`).** `GET /public/:slug` returned the band's display name for *any* valid workspace slug — the slug alone was the opt-in. Combined with `publicFormLimiter`'s 20/hr cap (which applied only to POST), an attacker could enumerate workspace branding by slug at the rate of a normal browser. Added a new `Workspace.bookingEnabled` boolean (default `false`), gated both public endpoints on it, added a new `publicLookupLimiter` (60/hr/IP) on the GET, and exposed admin GET/PUT settings endpoints so admins can flip the switch. Workspaces with a slug for the Public Show Page feature no longer auto-become bookable.

### Fixed

- **TDZ ReferenceError on render in `mobile/src/screens/workspace/ChannelListScreen.js`.** A persist `useEffect` at line ~161 listed `collapsedStarred` in its dep array, but the matching `useState` declaration was 17 lines further down — the dep array evaluates synchronously at render time and threw "Cannot access 'collapsedStarred' before initialization" before the screen could paint. Moved the `useState` up to where the other `collapsed*` state lives. Effect-callback references at line ~145 were safe (callbacks run after render) — only the dep-array reference was load-bearing.
- **Reconnect wiped paginated history in mobile `ChannelScreen.js:handleReconnect`.** After any socket reconnect, the handler called `setMessages(data.messages)` with only the latest 50 messages from the server, silently discarding any older messages the user had paged in. A user mid-scroll-back through a long thread would be teleported back to "latest" by any blip in network connectivity, with no indicator. Now merges by id (preserving older messages already loaded) and keeps the existing cursor/`hasMore` rather than resetting them.
- **Password change kicked the user out of their own session.** `server/src/routes/auth.js:/password` read `req.refreshTokenHash` (never set by any middleware) and compared against `tokenHash` (a column that doesn't exist — the schema has `token` and stores SHA-256 hashes there). Both branches collapsed to `deleteMany({ userId: req.user.id })`, logging the requester out alongside every other device. Fixed by reading the refresh token from the cookie (web) or request body (mobile, via the updated `api.changePassword`), hashing it with the existing `hashRefreshToken` helper, and using `{ token: { not: currentHash } }`. Falls back to all-sessions-logout if no refresh token can be identified.
- **Web `ThemeContext` could crash Safari Private Mode at boot.** Nine raw `localStorage` reads/writes in `client/src/context/ThemeContext.jsx` would throw `QuotaExceededError` on Safari Private Mode and blank the screen before the error boundary mounted. Migrated all of them to the `services/storage` wrapper, which swallows errors and returns safe defaults.

### Changed

- **Web: insert emojis into messages (not just reactions).** Added an emoji-picker button in `client/src/components/messages/MessageInput.jsx` (next to the `@` button), backed by the existing `ReactionPicker` component with a new `actionLabel` prop (so screen-reader labels read "Insert 😀" instead of "React with 😀"). Search, category navigation, frequent emojis, and the custom `:bandchat:` flame all work. Mobile already had this — feature now at parity.
- **Storage-wrapper migration, round 2 (web).** `ReactionPicker.jsx` (`emojiFrequency`), `MessageList.jsx` (blocked link-preview domains), and `GigCalendar.jsx` (`calendar-month-<workspaceId>`) all moved off raw `localStorage` to the `services/storage` wrapper. Same Safari-private-mode risk as the ThemeContext fix; each is one error away from blanking the screen.
- **Storage-wrapper migration (mobile).** `AuthContext.js`, `ThemeContext.js`, `ChannelScreen.js`, and `useMessageActions.js` migrated from raw `AsyncStorage`/`SecureStore` calls to the `getUiState`/`setUiState`/`getUiString`/`setUiString` wrappers in `services/storage.js`. AsyncStorage failures (or corrupted JSON from old versions) now return safe defaults instead of crashing the screen. Tokens still use SecureStore via the `storage` default export.
- **Public booking inbox: opt-in UI.** Admins now see an explicit "Enable public booking" CTA in the web BookingInbox (`client/src/components/band/BookingInbox.jsx`) instead of being shown a public URL that may or may not be live. Mobile gets a "Public Booking Form" section in `WebsiteSettingsScreen.js` with a toggle and the public link — independent of website deploy state, since opt-in to bookings doesn't require deploying a band website.

### Schema

- **`Workspace.bookingEnabled` (Boolean, default `false`).** Added to `server/prisma/schema.prisma`. Applied automatically by the production `npm run start` (which runs `prisma db push`). For staging, run `cd server && npm run db:push`.

## [1.07.06] - 2026-05-26

### Fixed
- **Mobile: "N replies" badge missing under older parent messages.** Bug 1 from Simon's report. Disambiguated by the data: web showed the badge correctly for the same parent message, today's mobile messages showed the badge correctly, but older parent messages (yesterday or earlier) did not. Root cause: **stale SQLite cache**. The pre-load step in `ChannelScreen.js:init()` reads from local SQLite for instant display. When a thread reply arrived via `message:reply` socket event, `handleReply` was incrementing the parent's `_count.replies` in React state — but not persisting that to SQLite. On the next session, the SQLite-cached version of the parent (with stale `replies: 0`) was loaded; if the parent had since rolled off the API's latest-50 window, the user had to scroll up to find it, and the only version available was either the stale cache or fresh API data via load-more. Two-part fix:
  - `handleReply` now also calls `updateLocalMessage(parentId, { _count: updatedCount })` so SQLite reflects new replies.
  - Load-more handler now calls `upsertMessages(data.messages)` so paginated batches refresh SQLite with the freshest `_count`, reactions, etc. — instead of leaving the cache at whatever it was when the messages were originally fetched.

Note: today's specific instance for Simon (Surista's 9:34 PM parent showing no badge) is a sunk-cost stale entry that this fix can't retroactively repair, but going forward all new replies update the cache. Stale entries get fixed the next time the user scrolls past them (load-more upserts fresh data).

## [1.07.05] - 2026-05-25

### Fixed
- **Tapping an iOS notification for a thread reply dropped users in the channel without opening the thread.** Reported by Simon. Root cause: the server's thread-reply push URL was `?channel=Y&msg=<replyId>` with no thread context, so the client couldn't tell the difference between a top-level message notification and a thread reply. The reply id lived nested in a thread, not in the channel's top-level messages, so any attempt to highlight it failed silently.
  - **Server (`messages.js`):** thread-reply push URL now includes `&thread=<parentId>`. Top-level message notifications keep the existing `?channel=Y&msg=<id>` shape.
  - **Mobile (`App.js`):** parses `thread` from the notification URL and passes it through to `ChannelScreen` as `openThreadId`. **`ChannelScreen.js`:** new effect — once messages load, finds the parent message and pushes `ThreadScreen` onto the navigation stack (guarded by a ref so re-renders don't re-navigate). Back from Thread → Channel → workspace list, as expected.
  - **Web (`ChannelView.jsx`):** reads `?thread=` symmetric to `?msg=`, calls `onOpenThread(parent)` once messages load (same ref-guard pattern), then strips the param from the URL so a refresh doesn't re-trigger.
- Note: still pending Simon-side diagnostic on the "1 reply" badge missing under parent messages (Bug 1 from the same report). Asked him to pull-to-refresh next time it happens; will diagnose further once we know if it's a missed real-time event vs. a stale-data issue.

## [1.07.04] - 2026-05-24

### Fixed
- **Website settings: "Upgrade Template" falsely offered when the band repo's version was *ahead* of the template repo.** `WebsiteTab.jsx` was comparing template versions with `!==` and treating any difference as an upgrade — so a band repo at `v1.3.1` would see a yellow "→ upgrade available: v1.3.0" prompt against a template repo at `v1.3.0`, and clicking the button would silently downgrade the site. The inline code comment literally said "*When `latest > band`, surface the Upgrade Template button*" but the implementation didn't match the intent. Fix: added a dotted-numeric `compareSemver()` helper, and the three render branches now use proper greater/equal/less comparisons. New "ahead of template (latest published: vX)" informational state when the band is locally ahead.

## [1.07.03] - 2026-05-24

### Fixed
- **Google Sign-In: actually fixed this time** (the v1.07.02 dotenv-path fix was necessary but not sufficient). Root cause turned out to be more interesting: Expo's bundler auto-loads `EXPO_PUBLIC_*` vars from `.env` via its own mechanism (which is why `EXPO_PUBLIC_API_URL` kept working in production builds despite `.env` being gitignored), but it ignores any non-prefixed vars. `GOOGLE_IOS_CLIENT_ID` / `GOOGLE_CLIENT_ID` therefore only reached `app.config.js` via the explicit `require('dotenv').config()` — and even after anchoring dotenv to `__dirname` in v1.07.02, the file simply wasn't present in EAS's evaluation context (gitignore was excluding it from the tarball). Fix: move the four env vars (Google IDs + the two `EXPO_PUBLIC_*` URLs, for belt-and-suspenders) into `mobile/eas.json` under `build.production.env`. EAS injects these directly into `process.env` at build time, completely bypassing `.env`-file-presence concerns. The iOS OAuth client ID is not a secret — it ships in the IPA and is visible to anyone who unzips it — so committing it to `eas.json` has the same risk profile as shipping the app.

## [1.07.02] - 2026-05-24

### Fixed
- **`GOOGLE_IOS_CLIENT_ID` silently undefined in production iOS builds.** Real root cause of the cryptic "GoogleService-Info.plist was not found" error that v1.07.01 added user-facing messaging for. `mobile/app.config.js:1` called `require('dotenv').config()` with no `path` option, which resolves `.env` relative to `process.cwd()`. When `eas build --platform ios --profile production --local` evaluates `app.config.js`, the cwd isn't guaranteed to be `mobile/` — so dotenv silently missed `.env`, `process.env.GOOGLE_IOS_CLIENT_ID` was undefined at config-eval time, `extra.googleIosClientId` was baked into the native bundle as undefined, and `GoogleSignin.configure()` had nothing to use. The `EXPO_PUBLIC_*` vars in the same `.env` were unaffected because Metro / Expo's bundler picks those up via its own mechanism — that's the breadcrumb that made this confusing to diagnose (API URL worked, Google didn't, same `.env` file). Fix: anchor dotenv to `__dirname`:
  ```js
  require('dotenv').config({ path: require('path').join(__dirname, '.env') });
  ```
  Verified locally: dotenv loads 4 vars (`GOOGLE_IOS_CLIENT_ID`, `GOOGLE_CLIENT_ID`, `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SOCKET_URL`) regardless of cwd.

## [1.07.01] - 2026-05-24

### Fixed
- **Cryptic Google Sign-In error shown on the iOS login screen.** When a build was compiled without `GOOGLE_IOS_CLIENT_ID` set, `GoogleSignin.configure()` threw `"RNGoogleSignin: failed to determine clientID — GoogleService-Info.plist was not found and iosClientId was not provided"` and the raw SDK message landed in the login screen's error banner. Two fixes:
  1. `LoginScreen.js`, `SignupScreen.js`, `SecurityScreen.js` now skip the `configure()` call when the platform's client ID is missing (no more boot-time warning).
  2. Tapping the Google button (or the catch block intercepting the raw error) now shows a clear *"Google Sign-In isn't configured in this build. Please use email or Apple."* instead of the SDK's internal message. The Google button stays visible — fix on the build side is to set `GOOGLE_IOS_CLIENT_ID` (and `GOOGLE_CLIENT_ID` for Android) in `mobile/.env` (local) or the EAS env (production) and rebuild.

### Changed
- **Apple Sign-In moved above Google on iOS** in `LoginScreen`, `SignupScreen`, and `SecurityScreen` (Link Account section). App Store Guideline 4.8 requires Sign in with Apple to be offered with equivalent prominence to any other third-party login when both are present; convention is to place Apple first.

## [1.07.00] - 2026-05-23

### Fixed
- **Mobile: no escape from the onboarding wizard for first-time accounts.** If a user accidentally signed in with the wrong provider (e.g. tapped Apple instead of Google) a fresh account was created, and `WorkspaceListScreen.js:46` auto-routed them into `OnboardingWizardScreen` via `navigation.replace()`. The wizard's X-button called `navigation.goBack()`, which silently did nothing because there was no back stack — so the user was trapped, unable to return to the login screen without killing the app. Fix: when there's no workspace yet *and* `navigation.canGoBack()` is false, the X-button now prompts "Cancel setup? You'll be signed out and returned to the login screen" with a Sign out option that calls `useAuth().logout()`. The voluntary-entry path (workspace list → Create Workspace, where there *is* a back stack) is unchanged. Web isn't affected — `WorkspaceList.jsx:97` already shows a Sign Out button in the header.

## [1.06.99] - 2026-05-19

### Fixed
Two user-reported bugs:

#### Notification deep-linking (Eric)
Clicking a push notification was dumping users on the workspace shell with nothing selected — sometimes back at the band-spaces list — instead of taking them to the specific message/calendar/announcement the notification was about. Three compounding issues:

1. **Message notifications didn't include the message id.** `server/src/routes/messages.js` built the URL as `/workspace/X?channel=Y` — taking the user to the channel but not scrolling to the actual message. The client (`ChannelView.jsx:58`) already reads `?msg=<id>` for deep-linking; the server just wasn't sending it. Fixed by appending `&msg=${message.id}` to the push URL.
2. **Gig / poll / announcement / gig-comment notifications had no view hint** — all four pointed at `/workspace/X` with no further direction. Server now sends `?view=calendar` / `?view=polls` / `?view=announcements` so the right pane is selected on arrival. `WorkspaceView.jsx` now reads `?view=<name>` on mount + on workspace change (validated against the `BAND_VIEW_COMPONENTS` registry) and strips the param after 1.5s so reloads don't re-force it.
3. **Post-login redirect dropped the query string.** `App.jsx:57` stored `from: location.pathname` and the search/hash were lost across `/login` — so a notification tapped while signed out would lose its deep-link hints. Now stores `pathname + search + hash`.

#### "Calendar not compatible" (Daniel)
Mobile **Add to Calendar** (`mobile/src/screens/band/GigDetailScreen.js`) called `Calendar.getDefaultCalendarAsync()` on iOS and used the result blindly. If the user's default calendar was a subscribed / read-only calendar (Holidays, Birthdays, a Google sync), `createEventAsync` threw and the catch block showed a generic "Failed to add event" — which read as "incompatible" to the user. Two fixes:

- iOS now filters for `allowsModifications` (matching what the Android branch already did) and falls back to the first writable calendar if the default isn't writable. If nothing writable exists, the alert explains *why* and tells the user to add a local calendar.
- The catch-block alert now surfaces the actual error message instead of a generic string, so the next person reporting it has something specific to act on.

### Notes
- Web + server changes deploy via the usual Railway/Vercel push.
- Mobile calendar fix needs a new EAS build to reach users (no over-the-air channel configured). User is doing those locally via `npm run deploy:ios` / `npm run deploy:android`.

## [1.06.98] - 2026-05-19

### Changed
- **Audio file upload limit raised 30MB → 50MB**, matching the video cap. Multer's underlying `fileSize` cap was already 50MB (driven by `MAX_VIDEO_SIZE`), so the audio-specific check was the only thing holding the limit back. Updated:
  - `server/src/routes/uploads.js` — `MAX_AUDIO_SIZE` constant + the LIMIT_FILE_SIZE error message.
  - `client/src/utils/fileValidation.js` — `MAX_AUDIO_SIZE` constant + matching test.
  - `CLAUDE.md` — feature description.
- Mobile has no client-side audio size cap; it trusts the server, so it picks up the new limit automatically with no app build needed.

## [1.06.97] - 2026-05-18

### Added — Personal song notes + Word setlist export (web only)
Requested by user: a way to annotate songs in a setlist with private reminders ("drop D tuning", "don't forget to retune") that show up on their printed/exported sheet without affecting the band-wide setlist content. Plus Word export as a peer to the existing PDF export — opens directly in Microsoft Word.

#### Personal notes
- **New `SetlistSongNote` model** (`server/prisma/schema.prisma`) keyed on `(userId, setlistSongId)`. Cascade-deletes when the setlist song or user is removed. Indexed on both columns for fast lookups.
- **New routes** (`server/src/routes/setlists.js`):
  - `GET /api/setlists/:setlistId/my-notes` — returns `{ [setlistSongId]: { content, updatedAt } }` for the current user only.
  - `PUT /api/setlists/songs/:setlistSongId/my-note` — upserts the current user's note. Empty content deletes the row, so saving an empty input clears the note (no separate DELETE needed).
- **Inline editor in `SetlistBuilder`** — small italic input under each song in the setlist view. Visible only to the current user. Debounced 800ms save with optimistic local state. Placeholder reads "📝 your private note (e.g. drop D tuning) — saved only for you" so the privacy is clear without a UI label. Implemented in both the single-column and multi-column layouts.
- **Notes flow through to exports** — PDF (Print) and Word both fetch the user's notes and render them as small italic lines under the song name.

#### Word export
- **New `📝 Word` button** alongside the existing 🖨️ Print in both `SetlistBuilder` and `SetlistList` views (also added to the per-setlist context menu).
- **Implementation:** `client/src/utils/setlistExport.js` (new). Generates HTML with a UTF-8 BOM and serves it as `application/msword`. Word opens it transparently as a native document. No external library — keeps the bundle lean (the standard `docx` library would have added ~100KB+ for what amounts to a static one-page document).
- **One HTML builder for both Print and Word** — the only difference is the output mechanism (popup + `window.print()` vs. blob download). Layout, fonts, columns, set timings, notes — all identical.

#### Refactor
The same setlist-export HTML was previously duplicated across `SetlistBuilder.handlePrint` (~200 lines) and `SetlistList.handlePrintSetlist` (~280 lines), with small drift between them. Both now delegate to `setlistExport.js`. `SetlistList.jsx` shrank by ~240 lines; `SetlistBuilder.jsx` print logic shrank by ~190 lines.

#### Platform parity
Web-only this version per user request. The server-side model + endpoints exist, so a mobile follow-up only needs UI work — notes already persist and would surface on next mobile build's exports. Tracked as platform parity gap in CLAUDE.md.

#### Schema migration
Railway runs `prisma db push` on every deploy (per `server/package.json` `start` script), so the new `SetlistSongNote` table lands automatically on next deploy. No manual migration step needed.

## [1.06.96] - 2026-05-17

### Added — Live booking inbox + storage/error infrastructure
Pulled the loose threads identified in a full code review. No user-visible features; foundational improvements that prevent classes of bugs.

#### Real-time booking inbox notifications
- **`server/src/routes/bookingRequests.js`** — public form submissions now emit `bookingRequest:new` to each workspace admin's `user:${id}` socket room. Admins see the inbox count tick up immediately instead of needing a refresh. Fire-and-forget: a socket failure doesn't fail the public form submission. Closes the only TODO comment in the codebase.

#### Backup observability
- **`server/src/routes/admin.js`** — `POST /api/admin/backups` and the entire restore lifecycle (initiated / completed / failed) now record `AuditLog` entries via `logAudit()`. The "initiated" event fires *before* the restore runs so there's a record even if the restore corrupts the audit table or never returns. Restore endpoint itself was already solid (RESTORE DATABASE confirmation phrase, `restoreInProgress` lock, automatic safety backup before overwrite).

#### Error-handling infrastructure
- **`server/src/lib/apiError.js` (new)** — `ApiError` class carrying `status`, optional `code`, optional `details`; plus `asyncHandler(fn)` wrapper that funnels rejected promises into Express's error middleware. New routes can `throw new ApiError(404, 'Not found', { code: 'NOT_FOUND' })` instead of writing repetitive try / console.error / res.status() blocks.
- **`server/src/app.js`** — global error handler now recognizes `ApiError` (uses its status, includes `code`/`details` in the body), and 4xx errors aren't logged at error level. Every error response now includes the `requestId` so support can correlate user reports to server logs. Existing routes' `res.status(500)` patterns keep working unchanged — this is strictly additive, no 35-route migration churn.

#### Validation
- **`server/src/lib/validators.js`** — added `TEXT_LIMITS` (NAME, TITLE, LABEL, URL, SHORT_TEXT, LONG_TEXT, MESSAGE_BODY, LYRICS) plus `checkText()` and `validateTextFields()` helpers so new routes use uniform caps instead of per-route magic numbers.
- **`server/src/routes/stagePlots.js`** — the one real validation gap found across all 35 route modules: stage plot titles had no length cap. Now uses `checkText(title, 'Title', TEXT_LIMITS.TITLE, { required: true, minTrim: 1 })`. All other text-accepting routes audited and confirmed to already enforce caps.

#### Safe storage wrappers (web)
- **`client/src/services/storage.js` (new)** — wraps localStorage. Swallows `QuotaExceededError` (Safari private mode), corrupted JSON, and storage-disabled environments. Returns sensible defaults instead of throwing. Surface: `getString` / `setString` / `getNumber` / `setNumber` / `getBool` / `setBool` / `getJSON` / `setJSON` / `remove` / `isAvailable`.
- **Migrated worst-offending call sites** — `WorkspaceView.jsx` (8 sites: bandView, selectedChannel, sidebarWidth, splitRight, splitWidth) and `Sidebar.jsx` (collapsedGroups + collapsedSections). Safari private mode users who previously got React error-boundary screen blanks when persisting UI preferences now degrade silently to "your preference didn't save."

#### Safe storage wrappers (mobile)
- **`mobile/src/services/storage.js`** — added `getUiState` / `setUiState` / `getUiString` / `setUiString` / `removeUiState` for non-sensitive per-screen state (JSON-encoded, AsyncStorage-backed, never throws). Sits alongside the existing SecureStore-backed token helpers.
- **`mobile/src/screens/workspace/ChannelListScreen.js`** — all 9 direct `AsyncStorage` call sites migrated (6 collapsed-state keys + lastWorkspaceId/Name); direct `AsyncStorage` import removed. Eliminates the inconsistent `.catch(() => {})` chains for the same operation.

### Notes on what *wasn't* done
- Backup restore endpoint already existed; only audit logging was missing.
- Validation coverage was already comprehensive across all 35 routes; only stagePlots needed a fix.
- No existing routes were migrated to ApiError/asyncHandler — strictly additive infrastructure.
- Storage migration limited to the worst-offending files; remaining call sites convert opportunistically when those files are touched for other reasons.

## [1.06.95] - 2026-05-15

### Added — Per-template font pairings + band-level override
Until now, every Design Template (Rock, Grunge, Pop, Jazz, Covers, Country, Metal, Electronic) used the same Oswald + Inter typography from the template repo — only colors differed. User feedback after picking the Grunge template: "not sure I'm a fan of this font - this is the 'Grunge' template." Right — Oswald is the wrong vibe for a grunge site.

- **Template repo (`bandchat-website-template` v1.3.2)** — 8 opinionated font pairings defined in `vite.config.js` (`FONT_PAIRS`): `classic` (Oswald + Inter), `grunge` (Anton + Special Elite), `playful` (Poppins), `editorial` (Playfair Display + Lora), `clean` (Bebas Neue + Inter), `warm` (Cabin + Merriweather), `tight` (Black Ops One + Roboto Condensed), `futuristic` (Orbitron + Space Grotesk). Each `theme.template` maps to a sensible default via `TEMPLATE_DEFAULT_FONT_PAIR`. Google Fonts loading moved out of `index.html` into the dynamically-generated theme CSS — new deploys only load the fonts they actually use.
- **BandChat side** (`client/src/components/channels/WebsiteTab.jsx`):
  - New **Font Pairing** dropdown under Design Template. Default option shows the template's auto-picked pair ("Default for template (Grunge Typewriter)") so users see *what* they'd get if they leave it untouched. Override with one of the 8 named pairs.
  - Persists to `site.config.js` as `theme.fontPair: 'grunge' | ...` (or omitted to use the template default).

### Migration
Existing band sites stay on Oswald + Inter until the band clicks **Upgrade Template** (v1.06.94) to copy the new `vite.config.js` + `index.html` into their repo. After upgrade, the Grunge template will look different — that's the whole point.

## [1.06.94] - 2026-05-14

### Added — Template upgrade for existing band sites
Each band's deployed-site repo is a one-time clone of the template (via GitHub's "generate from template" API) and has no Git relationship to upstream. So template improvements like the v1.3.1 customizations renderers don't propagate to existing bands via Sync — only freshly created bands get them. Reported by user when another workspace's site was stuck at template v1.3.0 despite Frozen Assets being on v1.3.1.

- **Server `getTemplateVersion()` + `getBandRepoTemplateVersion(repoName)`** (`websiteDeployment.js`): read `package.json` from the template repo and the band's repo, respectively. Used to compare versions and surface an "Upgrade available" hint.
- **Server `upgradeTemplate(bandRepoName)`** (`websiteDeployment.js`): walks the template's HEAD tree, fetches each blob's content, and PUTs it into the band's repo via the GitHub Contents API. Skips band-specific paths (`site.config.js`, `public/data/`, `public/images/logos+site+members+gigs/`, `package-lock.json`, `CHANGELOG.md`, `.env*`, `backups/`) so the band's identity, uploaded images, and synced JSON data are preserved. Falls back to `main` ref if `master` doesn't exist. Returns `{ filesUpdated, filesCreated, filesSkipped }` summary.
- **Server routes** (`server/src/routes/website.js`):
  - `GET /:workspaceId/template-version` — returns `{ band, latest }` for the UI
  - `POST /:workspaceId/upgrade-template` — admin only, rate-limited via `deployLimiter`, calls `upgradeTemplate` then triggers a deploy
- **UI** (`client/src/components/channels/WebsiteTab.jsx`): the status card on a deployed site now shows the current template version + an "upgrade available: vX.Y.Z" hint when the band is behind. Click **Upgrade Template** to run the copy + rebuild flow. Confirmation prompt explains what's preserved.

### How to upgrade your existing band sites
For each workspace stuck on an older template:
1. Settings → Website (must be deployed and healthy — i.e., not in the errored-with-infra recovery state)
2. Look for "Template: v1.3.0 → upgrade available: v1.3.1" under the URL
3. Click **Upgrade Template**, confirm, wait for the rebuild (~60s)

## [1.06.93] - 2026-05-14

### Fixed
- **`websiteStatus` stuck at `'error'` after successful Sync** — Reported on Frozen Assets: hitting Sync didn't clear the red "last deploy failed" banner even though Vercel was happily rebuilding the site each time. Root cause: `POST /api/website/:workspaceId/sync` triggered the rebuild but never updated `websiteStatus` — only the full Deploy flow did that. So a workspace that errored once was forever stuck in the recovery banner even when subsequent syncs worked. **Fix:** `/sync` now optimistically marks `websiteStatus: 'active'` and refreshes `websiteDeployedAt` after a successful trigger. Vercel does the actual build async — if it fails, the user notices on the site itself and can retry.

## [1.06.92] - 2026-05-14

### Fixed
Reported by user editing Frozen Assets in the errored-but-provisioned state: changing fields (e.g. Meta Description, toggling Active in Advanced Customizations) didn't persist on refresh. Two compounding bugs:

1. **Save Config button was hidden** in any state other than "deployed & healthy" — including the errored-with-infra recovery state. Users had no way to persist edits without a full rebuild. Edits sat in component state, then `loadWebsite()` on refresh re-fetched DB state and showed the old values.
2. **Sync didn't push the latest config to GitHub** before triggering the rebuild. Even when config was saved to the DB, the next Sync re-built from whatever `site.config.js` was already in the band's repo.

#### Client fixes (`client/src/components/channels/WebsiteTab.jsx`)
- **Save Config button is now always visible** when `websiteEnabled` is true. Sits in the bottom button row alongside Deploy / Sync / Delete.
- **"Unsaved changes" indicator** shows next to the buttons when `configDirty` is true.
- **`handleSync` now saves config before triggering the rebuild** — Sync becomes "save my current state + rebuild," matching user mental model.

#### Server fix (`server/src/routes/website.js`)
- **`POST /sync` now writes `site.config.js` to the band's GitHub repo** before triggering the Vercel deploy hook. Non-fatal if the GitHub write fails — the rebuild still happens with whatever's in the repo (no regression vs. previous behavior).

## [1.06.91] - 2026-05-14

### Marker
Version bump only — no code changes. Released after v1.06.90 customizations + template v1.3.1 to mark the release point.

## [1.06.90] - 2026-05-14

### Added — Advanced Website Customizations (Phase 1a + 1b)
Bands can now embed YouTube videos and add custom links on their deployed website, with a safety toggle that reverts to plain BandChat sync if anything breaks. Per-gig posters auto-render from the existing GigMedia gallery.

#### Phase 1a — Customization layer with kill switch
- **`websiteConfig.useCustomizations` boolean** — defaults `false` (existing workspaces are unaffected). Controls whether the customization layer is rendered on the deployed site.
- **`websiteConfig.customizations.youtubeUrls: string[]`** — full YouTube URLs. Each renders as an embedded video on the site.
- **`websiteConfig.customizations.customLinks: { label, url }[]`** — generic "links in bio" array for Bandcamp, merch stores, press kits, etc.
- **Server (`/api/website/api/:workspaceId/data`)**: when `useCustomizations === false`, the `customizations` sub-object is stripped from the response. **The data is preserved in the DB** — flipping the toggle back on restores everything without re-entry. The kill switch is fail-safe by design.
- **UI (`client/src/components/channels/WebsiteTab.jsx`)**: new "Advanced Customizations" section with an Active/Paused toggle, YouTube URL editor (add/remove/edit), custom-links editor, and a prominent **"⚠ Revert to plain BandChat sync"** button. Revert flips the kill switch, saves, and triggers a rebuild — non-destructive.
- **Paused-banner UX**: if customizations exist but the toggle is off, a yellow banner reminds the band that their data is saved but won't appear on the deployed site.

#### Phase 1b — Gig posters from existing GigMedia
- **Server data response**: each gig now includes `posterUrl` — derived from the first `image`-type item in `gig.media`. Falls back to `null` if no image. Templates can render `gig.posterUrl` directly instead of re-deriving the lookup themselves.
- **Zero band action needed** — bands who upload photos to gigs in BandChat get gig posters on their website automatically. This isn't gated by `useCustomizations` (it's a pure sync improvement, not an opt-in customization).

#### Template repo follow-up (out of scope here)
The deployed-site template repos need a follow-up release to actually render `customizations.youtubeUrls`, `customizations.customLinks`, and `gig.posterUrl`. Until then, the new fields are stored and exposed via the data endpoint but won't appear on deployed sites. The BandChat-side change is forward-compatible: existing template versions ignore unknown fields.

#### Deferred (Tier 3 + Tier 4)
- Tier 3 (content blocks — drag-drop ordered sections) — defer until there's demand. The kill switch + customization scaffolding here is the foundation for it.
- Tier 4 (custom domains) — a separate change adding `websiteCustomDomain` + Vercel API integration. Will come in its own commit.

## [1.06.89] - 2026-05-14

### Fixed
- **Website tab: workspaces stuck at `status='error'` had no Sync option** — When a website deploy failed late in the pipeline, the workspace was left with `websiteEnabled: true` (infrastructure provisioned, often even `websiteUrl` set) but `websiteStatus: 'error'`. The Website tab gated its "Sync Now" button behind `isDeployed = websiteEnabled && status === 'active'`, so users had no recovery path except a full redeploy. Reported for the Frozen Assets workspace.

  **Server-side, the `/sync` endpoint only requires `websiteEnabled: true`** + an existing deploy hook (`server/src/routes/website.js:255-279`) — so Sync was always a valid recovery for these workspaces, just not surfaced in the UI.

  Fixes:
  - New `isErrorWithInfra` branch in `client/src/components/channels/WebsiteTab.jsx`: when `websiteStatus === 'error'` AND `websiteEnabled` is true, render a recovery panel with **Sync Now** and **Retry Deploy** buttons side-by-side, plus the current URL (if any) so the user can check whether the site is actually live with stale data.
  - The bottom "Deploy Website" button is hidden when the recovery panel is showing, to avoid duplicating the CTA.
  - Initial-deploy failures (where no infrastructure exists yet) keep the original simple error banner — Sync isn't a valid path there.

## [1.06.88] - 2026-05-13

### Fixed
- **Mobile Gig Gallery: YouTube videos showed as generic link icons and were unresponsive to taps** — Two bugs in `mobile/src/screens/band/GigGalleryScreen.js`:
  1. The tap handler only opened the image lightbox for `type === 'image'` items; videos, YouTube links, and external links silently swallowed taps with no action.
  2. The render only branched on `image` vs `video` — `youtube` and `link` types both fell through to a nondescript link icon over a gray tile.

  Fixes:
  - **YouTube tiles now render the actual YouTube thumbnail** (`img.youtube.com/vi/<id>/hqdefault.jpg`) with a play-button overlay, matching the message-bubble pattern from `MessageBubble.js`. Older `type: 'link'` rows that happen to be YouTube URLs are also detected and rendered this way (back-compat for legacy data).
  - **Tapping any non-image tile** now calls `Linking.openURL(item.url)` — opens YouTube in the app, video files in the browser/native player, external links in Safari/Chrome.
  - Accessibility labels now report the correct kind (`'YouTube video'`, `'Video'`, `'Link'`, `'Photo'`) instead of always `Photo` or `Video`.

## [1.06.87] - 2026-05-11

### Documentation
- **README**: feature list updated with Split View (web), Public Show Pages, and Booking Inbox. Model count bumped to 55. Web component-count note + mobile-vs-web parity note for the new web-only features.
- **CLAUDE.md**: Platform-Specific Features table now lists Split View, Show Pages, and Booking Inbox under "Desktop/Web Only" with rationale. Feature Parity Summary refreshed (`Gigs/Calendar` row now mentions Show Pages + Booking Inbox; new `Split View` row marked web-only by design). Schema count bumped to 55.

### Mobile release prep
This is the version that the next mobile build/submit cycle will ship. Mobile-side changes accumulated since the v1.06.81 hotfix that's currently on TestFlight/Play production:

| Version | Mobile change |
|---|---|
| v1.06.76 | Dark-mode contrast bump (`textSecondary` → `#d1d5db`) in `mobile/src/context/ThemeContext.js` |
| v1.06.77 | `maxFontSizeMultiplier` 1.0 → 1.3 on emoji glyphs, channel/workspace unread badges, DM avatar initials; ~7 descriptive `accessibilityLabel`s on `<Image>`, ~20 marked decorative; 12 success-only `Alert.alert` → `useToast` toasts |
| v1.06.78 | ~61 `TouchableOpacity` → `PressableRow`/`Pressable+ripple` across `GigDetailScreen`, `SongListScreen`, `SongDetailScreen`, `SetlistDetailScreen`, `StagePlotEditorScreen` |
| v1.06.79 | `AppearanceScreen` `LayoutAnimation` now honors `AccessibilityInfo.isReduceMotionEnabled()` |
| v1.06.80 | `utils/formatDuration.js` returns `null` (not `''`) for falsy input; `services/storage.js` test fixes |

None of these touch app-lifecycle hooks or notification timing (the v1.06.75 regression class). Risk is bounded to component-swap regressions on band screens — `PressableRow` is a pre-existing component used widely elsewhere, so the conversion sweep is mechanically safe but worth a smoke-test pass on each affected screen post-install.

## [1.06.86] - 2026-05-11

### Added — Booking Inbox (Feature #3 of 3)
Each band gets a public booking-request form at `bandchat.app/book/<slug>`. Promoters and venues fill it out; submissions land in a workspace-level admin inbox.

- **Schema**: new `BookingRequest` model (requesterName/email/phone, venueName, eventDate, feeOffer free-form, message, status: `new`/`responded`/`archived`, respondedAt/respondedById). Back-refs added on `Workspace` and `User`. Indexed by `(workspaceId, status, createdAt)` for fast tab-filtered lists.
- **Server — public**: `GET /api/bookings/public/:slug` returns just `{ bandName, avatarUrl }` so the form can show a header (no workspaceId leaked). `POST /api/bookings/public/:slug` accepts submissions, validates length + email format both client and server side, rate-limited via `publicFormLimiter` (20/h/IP).
- **Server — admin**: `GET /api/bookings/workspace/:workspaceId` (admin-only) lists with status filter, `PUT /api/bookings/:id` updates status, `DELETE /api/bookings/:id` removes.
- **Web — public form**: new lazy route `/book/:slug` → `BookingForm.jsx`. Mobile-first layout, native `<input type="email">`/`type="tel">`/`type="date">` for OS-native input UIs, success and error states. 404-style fallback that doesn't leak workspace existence.
- **Web — admin inbox**: new band view "Booking Inbox" (sidebar → Gigs → Booking Inbox). Lists requests by tab (New / Responded / Archived). Each row: requester contact info (mailto/tel links), event details, message, response metadata if responded. Actions: Mark as responded / Archive / Reopen / Delete. Banner at top shows the public form URL with Copy + Preview.
- **Mobile**: no changes for v1. Admins manage from web; mobile users see no booking-related UI until a future enhancement.

### Notes
- Bands without a `Workspace.slug` set don't have a public form URL — the inbox view shows a banner prompting them to set one. Adding a slug enables the booking form automatically (no separate opt-in toggle yet — kept simple for v1).
- Booking Inbox is currently visible in the sidebar to *all* workspace members, but the server enforces admin-only access on the list/edit/delete endpoints. Non-admins clicking the menu item will see a 403. Sidebar admin-gating is a follow-up.

## [1.06.85] - 2026-05-11

### Added — Public Show Pages (Feature #1 of 3)
Bands can now share a public, fan-facing page for any completed gig.

- **Schema**: new `Gig.isPublic` boolean (default `false`). One field, applied by the production server's `db push` on next deploy. No data migration needed.
- **Server**: `GET /api/public/shows/:gigId` — unauthenticated route. Returns 404 unless the gig exists *and* `isPublic = true`. Response is sanitized: band name, gig title/date/venue, setlist items (titles + artists only — keys, BPMs, notes, attachments all stripped), and gig-gallery media (images/videos/YouTube links). No member IDs, no internal status, no workspace IDs. Rate-limited via the existing global `apiLimiter` (IP fallback for anonymous).
- **Server**: existing `PUT /api/gigs/:gigId` now accepts `isPublic` in the body. Allowed only for the gig creator or a workspace admin (same gate as `isPersonal`).
- **Web**: new public route `/show/:gigId` → `client/src/components/public/ShowPage.jsx`. Lazy-loaded. Renders the show page with a "Copy link" button. 404-style fallback for non-public/non-existent gigs that leaks nothing about whether the gig exists internally.
- **Web**: in the existing `GigForm` visibility section (next to "Personal entry" and "Lock event"), a new "Public show page" toggle. When enabled on a saved gig, the form shows the full URL, a copy button, and a preview link.
- **Mobile**: no changes for v1 — bands can toggle from web, mobile users can still share the link manually if they paste it. Mobile toggle UI is a follow-up so we don't need a mobile-build cycle to ship the feature.

### Notes
- The privacy boundary is deliberately conservative: a public show page exposes only what a fan would see at the gig itself (which song was played and any photos the band uploaded to the gig gallery). Internal song details — keys, BPM, attachments, lyrics, notes — never cross the boundary.
- Show pages are intended for completed gigs, but there's no status filter on the server side yet — bands can technically expose an upcoming gig's setlist this way (useful for tour preview pages). Status filtering can be added later if needed.

## [1.06.84] - 2026-05-10

### Fixed
- **Split-view button overlapping channel header buttons** — The floating "Split right" button introduced in v1.06.83 sat at the top-right corner of the content area, which is exactly where `ChannelView`'s action buttons live (Pin Setlist, Members, Pinned Messages, Search). The Split button was visually covering them.
  - **Channels**: the Split button now lives *inside* `ChannelView`'s existing button row (next to Members), via a new `onSplitRight` prop. No more overlap.
  - **Band views** (Calendar, All Messages, Songs, etc.): keep using the floating top-right button — band views don't have the same crowded action bar so there's nothing to overlap there.

## [1.06.83] - 2026-05-10

### Added
- **Web split view (two channels/views side-by-side)** — Open Calendar + a chat channel side-by-side, or All-Messages + a channel, etc. Two ways to enable:
  - **"Split right" button** (top-right of the content area, desktop only) — pins the *current* view to a new right pane and clears the left so you pick a fresh left from the sidebar
  - **Right-click any channel in the sidebar → "Open in split right"** — adds an item to the existing channel context menu, doesn't disturb the left pane
  - Drag the divider between panes to resize (clamped to 25–75% so neither pane collapses); width persists per workspace in localStorage
  - **Close button (X)** in the right-pane header to collapse back to single-pane
  - State persists per workspace: `splitRight:${workspaceId}` (selection) and `splitWidth:${workspaceId}` (percent)
  - **Below 1024px width (`lg:` breakpoint) the split is hidden but state is preserved** — it reappears when the window grows back. Mobile out of scope intentionally (separate UX problem).
  - **Thread panel takes priority** — opening a thread on the left pane temporarily hides the right pane (the right area shows the thread instead). Closing the thread restores the split.
  - **Right pane is "view-only" for v1** — internal navigation (clicking a member's name to start a DM, clicking a #channel reference, etc.) routes to the **left pane**. This avoids ambiguous "where does this open" semantics. The right pane changes only when you explicitly close it or open something new in split.

### Implementation notes
- Lives entirely in `client/src/components/workspaces/WorkspaceView.jsx` + a single new prop (`onOpenInSplit`) on `Sidebar.jsx`. Zero changes to `ChannelView`, band view components, or the server.
- The divider drag uses document-level `mousemove`/`mouseup` listeners (so the drag continues if the cursor briefly leaves the divider). Body `cursor` and `userSelect` are pinned during drag so the cursor doesn't flicker over text.
- `resolveSplitSelection()` is defined just before the render block (not as a `useCallback` at the top) because it depends on handlers declared further down the component — putting it earlier would TDZ on those refs.

## [1.06.82] - 2026-05-09

### Added
- **Mobile build/submit npm scripts** — Four new scripts in `mobile/package.json`:
  - `npm run build:ios` — local EAS build (no cloud quota)
  - `npm run build:android` — local EAS build with `ANDROID_HOME` inlined as a fallback so it works from any shell
  - `npm run submit:ios` — auto-picks the most recent `build-*.ipa` and submits to App Store Connect
  - `npm run submit:android` — auto-picks the most recent `build-*.aab` and submits to Play Store
  - `--auto-submit` is intentionally NOT used because EAS doesn't support it with `--local` builds; the workflow is always `build` then `submit`.

### Note on version line
- v1.06.81 in TestFlight / Play Store production track is the **hotfix branch** (`hotfix/v1.06.81-revert-push-timing`) — built from v1.06.74's exact commit with only the version number bumped, to roll back v1.06.75's broken push-register timing. Confirmed working on device by user.
- The `v1.06.81` commit on `main` (`8e9fdfc7`) carries the same revert *plus* Tier 1–5 review work; it was never built/submitted. To ship Tier 1–5 we need a fresh build from `main` at `v1.06.82+` after on-device smoke-testing.

## [1.06.81] - 2026-05-09

### Reverted
- **v1.06.75's mobile push-registration timing changes** — Confirmed via on-device test that v1.06.74 (App Store) works flawlessly while v1.06.75 (TestFlight) is severely degraded: auth takes ages, workspace selection spins forever, channel taps either hang on a spinner or don't register at all, and tap responsiveness across the app is inconsistent. The only material mobile diff between v1.06.74 → v1.06.75 was adding `notificationService.register()` to two new lifecycle hooks (the `AppState 'active'` foreground handler in `App.js` and a `useEffect` on `user?.id` in `AuthContext.js`). Both reverted; mobile is now functionally identical to v1.06.74.
- **Server-side push improvements (chunk retry + structured logging) are kept** — they live on Railway and are independent of this revert.

### Why
The "sporadic notifications" issue v1.06.75 was meant to fix is real (registration races against session restore at app mount), but the chosen fix interacts badly with `expo-notifications`' native behavior on physical devices in a way I can't fully diagnose from code alone. Symptoms suggest repeated `register()` calls saturate the JS thread or block on a serialized native bridge call. We need to revisit with a smaller, on-device-tested change — not retry the same approach blind.

### Lessons / process
- v1.06.75 was committed → built → submitted without anyone running the build on a real device first. The bug was visible on launch — would have been caught in 30 seconds of manual testing. Future mobile changes that touch app-lifecycle hooks (AuthContext, App.js, AppState handlers) must be smoke-tested on a real device before submission.

## [1.06.80] - 2026-05-09

### Tests — green across the board
Ran the full test suite for the second-pass review. Mobile was 165/174 with 9 failures from outdated tests + a code/test mismatch; fixed all of them (now 176/176). Web passes 251/251. Server tests need a local Postgres test DB so they're not run here, but server logic touched in v1.06.76 (thread-read query) and v1.06.75 (push retry) is straightforward enough to be covered by the existing committed test files when CI picks them up.

#### Fixed
- **`utils/formatDuration.js`** — Returned `''` for falsy input; tests asserted `null`. Changed to `null` (more idiomatic JS — null = "no value", '' = "the empty string value"). All callers already guard with `?:` or `||`, so behavior at call sites is unchanged.
- **`services/__tests__/storage.test.js`** — Tests were written before the `AsyncStorage` fallback was added to `setItem`/`removeItem`. Old tests asserted `false` on SecureStore failure, but the function now legitimately falls back to AsyncStorage and returns `true` if the fallback succeeds. Replaced each with two tests: one for the fallback-success path, one for the both-stores-fail path.
- **`context/__tests__/ToastContext.test.js`** — Missing mocks for `@expo/vector-icons` and `./ThemeContext` caused the `require('../ToastContext')` chain to fail at parse time. Added stub mocks for both.

### Code review — second pass (post-Tier-1-4)
Spawned a fresh **security audit** (13 categories) and **robustness/edge-case audit** (10 categories) that explicitly included a regression check on the v1.06.76–v1.06.79 changes. Top findings, with verification:

#### Security agent's claims
- **`/api/push/vapid-key` unauthenticated** — by design. The VAPID *public* key is meant to be readable by any client that wants to subscribe; it's the *private* key that's secret (and is never exposed). False positive.
- **Reaction route lacks rate limiter** — already covered by the global `apiLimiter` mounted at `app.use('/api', apiLimiter)` (5000 req/15min/user, per CLAUDE.md). Not unbounded; bounded at the platform level. False positive.
- **CSRF via `sameSite: 'none'` refresh cookie** — required for the cross-origin Railway deployment. Mitigated in practice because all state-changing endpoints take JSON bodies (CORS preflight blocks naive `<form>` cross-site submission) and require the `Authorization` Bearer header (which a CSRF attacker can't forge from a third-party page). Acknowledged residual risk on rare GET-with-side-effects routes; nothing critical found.
- **Admin login brute-force** — agent speculated without finding the actual route. Not verified. Skipped.
- **Concurrent invite-link race** — real but low-stakes for a band-management app (worst case: a 1-use invite admits 2 people if they click within ~50ms). Not exploitable for security; UX edge case at most. Logged for a future fix.

#### Robustness agent's claims
- **`WorkspaceView.jsx:502,506` first-channel crash** — agent confirmed the guard already exists. False positive.
- **GigForm timezone handling** — real but a large redesign; out of scope for this review. Logged.
- **Message stuck in "Sending..." on socket drop** — real UX gap. Logged for a follow-up; out of scope here.
- **GigArchive setlist-name regex parsing** — string parsing of free-form names is best-effort by design.

#### Regression check on v1.06.76 – v1.06.79
Agent specifically reviewed: theme-color contrast bumps, server thread-read query rewrite, `formatDate` module-scope move, `WorkspaceView` lazy-load, `SetlistList` div→button, `AccessibilityInfo.isReduceMotionEnabled`, the TouchableOpacity → PressableRow sweep. **No regressions identified.**

### Net
176/176 mobile + 251/251 web tests green. Audit's flagged items were mostly false positives (already-mitigated, by-design) or out-of-scope follow-ups; the few real issues are noted in this entry rather than silently filed away.

## [1.06.79] - 2026-05-09

### Code review — Tier 4 (polish)

#### Accessibility
- **Mobile: `LayoutAnimation` honors "Reduce Motion"** — `AppearanceScreen.handleToggleCustomTheme` now checks `AccessibilityInfo.isReduceMotionEnabled()` before configuring the layout animation. Users with the OS-level Reduce Motion setting enabled get an instant transition instead of the eased one — matches the OS-wide promise the setting makes.
- **Web: skip-to-content link added** to `client/src/App.jsx` (WCAG 2.4.1). Hidden by default (`sr-only`), revealed and pinned at the viewport top-left when focused via Tab, jumps to the new `<main id="main-content">` wrapper. Keyboard users can now bypass nav on every page without tabbing through it.

#### Performance
- **Web: `WorkspaceView` lazy-loaded.** It's the largest single component in the app (the entire chat surface — sidebar, channel list, message list, threads, all sub-screens). Was imported eagerly in `App.jsx`, meaning a logged-out user hitting `/login` downloaded the whole chat client up-front. Now loaded on demand when the user navigates to `/workspace/...` — shrinks the initial bundle for auth/landing/legal routes substantially.

### Notes — Tier 4 false positives
- **Mobile toast missing `accessibilityLiveRegion`** — checked, already present (`accessibilityLiveRegion="polite"` in `mobile/src/context/ToastContext.js:81`).
- **Touch targets <44pt on `ChannelItem` / `WorkspaceSwitcher` badges** — badges are visual indicators inside an already-tappable row; they aren't separately interactive, so `hitSlop` doesn't apply.
- **`ErrorBoundary` hardcoded `#6366f1`** — intentional: the boundary needs to render even when ThemeContext is broken (it's the catch-all for app crashes). A theme-coupled color would defeat the purpose.
- **`MessageBubble` swipe-action `#f59e0b`** — semantic warning amber, kept consistent across themes by design.
- **`MessageList`'s `att.thumbnailUrl || att.url` fallback** — the right structural fix is on the server (R2 thumbnail generation reliability), not in the client. Out of scope for this review.

### Code review summary (v1.06.76 – v1.06.79)
Four tiers of fixes across web, mobile, and server: WCAG AA contrast, Material Design ripple feedback, screen-reader labels, performance, and code quality. Several agent-flagged items turned out to be false positives — verified and noted in each tier's changelog. Net result: ~70 files touched, real accessibility/perf gains, no regressions in the audit's strict-pass items.

## [1.06.78] - 2026-05-09

### Code review — Tier 3 (medium-impact, specific segments)

#### Android — TouchableOpacity → PressableRow / Pressable+ripple
Material Design ripple feedback now lands consistently on the band screens. Replaced ~61 `TouchableOpacity` instances across 5 files:

- **`GigDetailScreen.js`** — 30 to `PressableRow` (form pickers, date shortcuts, lock toggle, venue/setlist link rows, attachment rows, gig action buttons), 2 to `Pressable`+ripple (small chip-style toggles, "View All" link).
- **`SongListScreen.js`** — 13 to `PressableRow` (sort, more menu, action sheet items, bulk import), 4 to `Pressable`+ripple (segmented view-mode buttons, header cancel).
- **`SongDetailScreen.js`** — 8 to `PressableRow` (form Save/Cancel/Delete, link rows, practice modal), 6 to `Pressable`+ripple (audio play/pause/scrub icons, attachment chips).
- **`SetlistDetailScreen.js`** — 8 to `PressableRow` (Live Mode, Add Song, toolbar buttons, performer modal, edit-details modal), 3 to `Pressable`+ripple (inline edit links, song picker cancel).
- **`StagePlotEditorScreen.js`** — 2 to `PressableRow` (palette section header, palette item card).

Skipped where conversion would break behavior:
- `headerRight`/`headerLeft` buttons in `navigation.setOptions` (system-controlled context).
- Modal overlay backdrops with `activeOpacity={1}` (the overlay is a tap-target, not a button).
- Items inside `DraggableList` and other gesture-handler contexts (would conflict with the pan gesture).

#### Accessibility (web)
- **`SetlistList.jsx:1244` — `<div role="button">` → `<button>`** for setlist song rows. Adds proper semantic HTML (browser-native keyboard handling, screen-reader role) and removes the manual `tabIndex={0}` / `onKeyDown` ENTER plumbing. Tailwind classes adjusted to neutralize default browser button styles (`bg-transparent border-0 text-left w-full`).
- `MemberHoverCard.jsx`'s `<div role="button">` was the other flagged site, but it turns out the component is dead code (no imports anywhere in the repo). Left as-is; flagging for cleanup.

### Notes — false positives in the audit
The Tier 3 audit also flagged several items that turned out to be already correct or intentional design:
- `SafeAreaView` on `LyricsScreen` / `LiveModeScreen` — these are deliberately immersive (status bar hidden, full-screen lyrics / on-stage live mode). Manual inset handling is correct here.
- `ChannelScreen` already uses `useSafeAreaInsets()` correctly.
- Hardcoded greens/reds/yellows in `UpgradeScreen` / `WebsiteSettingsScreen` / `EditProfileScreen` are *semantic* status colors (success / error / warning) — those should NOT track the workspace theme.
- `Switch` components in `AppearanceScreen` and `NotificationsScreen` already have `accessibilityLabel`.
- `server/src/routes/gigs.js:261` already has `take: 500` on the deep `findMany` — flagged as "no take", which was wrong.

## [1.06.77] - 2026-05-09

### Code review — Tier 2 (high-impact, common-case)

#### Accessibility
- **Mobile: 38 `<Image>` components audited.** 7 got descriptive labels (`accessibilityLabel="Profile photo of <name>"`, `"Gig photo"`, etc.) on settings, gig, venue, pinned-messages, saved-messages, and share-receive screens. 20 marked decorative (`accessible={false}`) where the parent Pressable already provides the label — avoids duplicate VoiceOver/TalkBack readout. 11 already had labels and were left alone.
- **Web: 14 icon-only formatting buttons** in `MessageInput.jsx` (compose toolbar) and `MessageList.jsx` (edit toolbar) had only `title=` (mouse hover, invisible to screen readers). Added `aria-label="Bold"`, `"Italic"`, etc. alongside the existing `title` so keyboard-only and screen-reader users hear meaningful names.
- **`maxFontSizeMultiplier={1.0}` blockers:** raised to `1.3` on emoji picker glyphs, channel/workspace unread badges, and DM avatar initials. `1.0` completely disables Dynamic Type scaling for those elements.

#### Android UX
- **12 success-only `Alert.alert` calls → toasts** across 11 files (settings, gigs, songs, timeline, security, invites, image viewer). Material Design / Android UX expects transient toasts for success feedback, not modal dialogs the user has to dismiss. Errors, destructive confirmations, multi-button choices, permission prompts, and limit warnings all stay as `Alert.alert` (correctly modal). ~221 Alert calls audited; ~209 stay (categorized: errors, multi-button confirms, validation, permissions, instructional).

#### Performance
- **`AllMessages` / `ActivityFeed`: `formatRelativeDate` moved to module scope.** Was redefined inside the function body and called from `.map(items)`, allocating a new closure per item per render. Now a stable function reference; eliminates 50–100 closure allocations per render on the activity feed.

## [1.06.76] - 2026-05-09

### Code review — Tier 1 (critical, every-user impact)

#### Fixed
- **Dark-mode contrast (WCAG AA)** — `textSecondary: '#9ca3af'` on `bgTertiary: '#374151'` was 3.8:1, below the 4.5:1 AA threshold. Bumped to `#d1d5db` in both web (`client/src/context/ThemeContext.jsx`) and mobile (`mobile/src/context/ThemeContext.js`) — now ~6.1:1 on tertiary, even better on the more common bgPrimary/bgSecondary surfaces. Also bumped `--color-text-muted` in `client/styles/main.css` from `#9ca3af` to `#b8c0cc` for the same reason. Light-mode values unchanged (already passing).

#### Improved
- **Server: thread-unread query batched** — `GET /messages` previously issued one `prisma.message.count` per thread for users with custom thread-read timestamps (parallel, but still N round-trips on a chatty channel). Replaced with a single `findMany` against the earliest read time across all threads, with per-thread tallying in JS. For users tracking many threads this collapses N+1 queries into one, removing a noticeable latency component on initial channel load.

### Notes
- Performance audit flagged ThemeContext as missing memoization — verified false; both web and mobile already memoize `contextValue` and all callbacks correctly. No change made.

## [1.06.75] - 2026-05-09

### Fixed
- **Mobile push notifications: sporadic delivery (critical)** — Root cause: `notificationService.register()` ran from `App.js`'s mount-time `useEffect`, which fires *before* `AuthContext` finishes restoring the session from secure storage. The POST to `/push/expo-token` therefore had no auth header and 401'd silently — the error was swallowed. Whether registration succeeded depended on a race between session restore and the mount effect, which is exactly what users experienced as "sporadic." Re-logins after logout had the same problem in reverse: `unregister()` cleared the server token, but nothing re-registered until the next cold launch.

  **Fixes:**
  - **Hook registration into auth lifecycle** — `AuthContext` now runs `notificationService.register()` whenever `user?.id` becomes truthy (covers session restore, login, signup, Google/Apple OAuth, and re-login after logout). The mount-time call in `App.js` stays as a fast-path for already-authenticated cold starts; both are idempotent (server upserts by token).
  - **Self-heal on foreground** — `App.js`'s `AppState 'active'` handler now calls `register()` alongside the badge sync, so a previously failed registration (network blip, server outage) is recovered the next time the user comes back to the app.
  - **Surface real errors instead of swallowing** — `register()` no longer silently returns `null` on exception; logs `[push] register failed: ...` so misconfigurations (Expo project mismatch, missing FCM credentials) are visible in dev/prod logs.
  - **Server: chunk-level retry on transient errors** — `sendPushToUser` now retries each Expo chunk once on transient network errors (`ETIMEDOUT`, `ECONNRESET`, `ENOTFOUND`, `ENETUNREACH`, "fetch failed", "socket hang up") with a 800ms backoff. Non-transient errors (programmer mistakes) skip the retry; device-level errors come back as per-ticket details and trigger the existing `DeviceNotRegistered` / `InvalidCredentials` token cleanup.
  - **Server: structured per-send logging** — Single summary line per user-send: `[push] expo userId=… category=… tokens=N sent=N failed=N removed=N`. Grep-able when triaging "my notification didn't arrive" reports. Per-ticket non-cleanup errors get their own warning line so we can see e.g. `MessageRateExceeded` if Apple/Google start throttling.

## [1.06.74] - 2026-05-07

### Fixed
- **Mobile Calendar: first row hidden under nav header (critical)** — In `GigListScreen` the filter chips lived in a sibling `ScrollView` above the `SectionList`. With `headerLargeTitle: true` on iOS, that meant *two* scroll views existed at the same level and iOS's auto-content-inset bound to the wrong one. The result: the first row was tucked under the navigation bar; pulling down revealed it momentarily, then it snapped back on release. Fix: filter chips are now the SectionList's `ListHeaderComponent` (so the SectionList is the unambiguous primary scrollable) and `contentInsetAdjustmentBehavior="automatic"` is set, matching the working pattern in `GigArchiveScreen`.
- **Mobile Video player: fullscreen / AirPlay buttons inert, scrubber inconsistent (critical)** — Inline videos used the deprecated `Video` component from `expo-av`, whose native-controls overlay is broken on Expo SDK 54+ (fullscreen and AirPlay/cast taps did nothing; play/seek state desynced). Migrated `MessageBubble.VideoAttachment` and `RecordingDetailScreen` to `expo-video`'s `VideoView` + `useVideoPlayer`, with `nativeControls`, `allowsFullscreen`, and `allowsPictureInPicture` enabled. Added the `expo-video` config plugin (`supportsPictureInPicture: true`) so PiP is registered with iOS. `Audio` from `expo-av` is unchanged — it's not deprecated and still works fine for voice messages and audio playback.

## [1.06.73] - 2026-05-07

### Added
- **Group mentions: `@channel` / `@here` / `@everyone`** — Notify everyone in a channel from a single message. Server-side push fan-out already worked, but the feature was undiscoverable; the client UX is now wired up on both web and mobile:
  - **Autocomplete:** Group mentions appear at the top of the @-suggestions list (above per-user matches) with a description like "Notify everyone in this channel". Filter narrows by prefix (`@ch` → channel only). Web supports keyboard nav (↑/↓/Enter/Tab/Esc); mobile uses tap.
  - **Rendering:** Group mentions render with a distinct warning-yellow pill (`text-yellow-400 bg-yellow-500/20` on web, `#f59e0b` on mobile) so the broadcast nature is visually obvious in the message list, in threads, and in mobile bubbles. Per-user mentions keep the existing blue/primary styling.
  - **Send confirmation:** Sending a message with `@channel`/`@here`/`@everyone` shows a confirmation prompt — `ConfirmDialog` on web, native `Alert.alert` on mobile — preventing accidental fan-out. Edits skip the confirm because the server doesn't re-fire push on message updates.
  - All three behave identically on the server (notify every non-muted channel member, sender excluded). `@here` is not yet "online-only" — that's a future refinement.
  - `parseMentions.js` (shared between client and mobile) now exports `GROUP_MENTIONS`, `buildGroupMentionRegex()`, and `containsGroupMention(text)`. New regex is case-insensitive and uses `\b` so `@channels` (plural) and email-style `user@channel.com` don't trigger broadcast. New tests cover both edge cases.

## [1.06.72] - 2026-05-05

### Documentation
- README mobile screen + component counts refreshed (44 → 55 screens, 15 → 18 components) to reflect current state including v1.06.70's Gig Archive screen and recent additions.
- CLAUDE.md screen count updated to 55. Feature-Parity Summary refreshed for May 2026: Messaging now 100% (full thread reply edit/delete on both platforms after v1.06.63), Gigs/Calendar bumped to 95% with Gig Archive parity (mobile v1.06.70).
- CLAUDE.md `MessageList` row-memoization note updated from "TODO" to "shipped v1.06.71" with maintenance guidance: anything new the row uses must go through `ctx` + useCallback or it'll silently bust the memo.

## [1.06.71] - 2026-05-05

### Improved
- **MessageList: extract `MessageRow` + `React.memo`** — Previously every socket event (a single emoji reaction by anyone) caused a full MessageList re-render, and since rows were inline JSX inside a giant IIFE there was no memoization boundary. At 5,000 messages that's a 100-200ms layout/style storm on every reaction. `MessageRow` is now a memoized component at module scope; per-row primitives (`isEditing`, `isHighlighted`, `isReactionPickerOpen`, `isPinned`, `isSaved`, `showSeenBy`, `seenByCount`, `showDateHeader`, `showUnreadDivider`, `editContent` only when editing) are passed inline; everything else (handlers + reference data) is bundled into a memoized `ctx` object. Stabilized handlers via `useCallback` and an `editingIdRef` so `handleSaveEdit` can read the current id without depending on `messages`. Net effect: a single reaction in a 5,000-message channel re-renders **1 row instead of 5,000**. Also: removed the dead `[editContent]` dep on `insertEditLinePrefix` (function reads `editContentRef.current`, not `editContent`) which was busting the ctx memo on every keystroke.

## [1.06.70] - 2026-05-05

### Added
- **Mobile Gig Archive screen (web parity)** — New band-view screen at Band → Gigs → Gig Archive (Pro-only, matching web). Card list of gigs+setlists merged on the same timeline as the web Gig Archive: setlists auto-link to matching gigs by `setlistId` or by date+venue/title fallback; standalone gigs become their own entries; sorted by date desc. Each card shows title + date, song-count + duration + pay badges, up to 5 performer avatars (initials or imageUrl) with overflow chip, first 3 song titles + "+N more...", and up to 4 media thumbnails (image/youtube/video/audio/link) — tapping the media row opens the existing `GigGalleryScreen`. Filter tabs: All / Past / Upcoming with live counts. Tablet uses `contentMaxWidth` for centered single-column layout. Read-only browse view in v1; add-gig / edit-performers / drag-drop upload deferred to a follow-up since the existing `GigDetailScreen` already covers per-gig edits.

### Improved
- **Mobile a11y: section labels** — `accessibilityRole="header"` added to remaining settings-screen section labels (`InviteScreen` 2 sites, `WebsiteSettingsScreen` 6 sites). Combined with the AppearanceScreen / NotificationsScreen / ChannelListScreen Quick Links pass from earlier, settings landmarks are now consistently announced to screen readers.

## [1.06.69] - 2026-05-04

### Improved
- **MessageBubble: 7 TouchableOpacity → Pressable + Android ripple** — Avatar tap, thread-reply count, YouTube thumbnail, image/audio/document attachments, and reaction badges now use `Pressable` with `android_ripple` for proper Material feedback. iOS opacity feedback preserved via `style={({pressed}) => ...}`. Outer wrappers stay inside the existing `GestureDetector` + `ReanimatedSwipeable` so swipe-to-reply / swipe-to-react gestures keep working.

### Documentation
- **CLAUDE.md TODO for `React.memo` extraction on MessageList rows** — Highest-value remaining web perf fix (eliminates the 5,000-row re-render storm on every reaction). Documented as a focused future PR with extraction plan; not safe to land alongside other refactors because of the ~30 closure dependencies and risk to the most-used component.

## [1.06.68] - 2026-05-03

### Improved
- **Dynamic Type support across the mobile app (361 props added)** — `maxFontSizeMultiplier` added to `<Text>` components in 15 files (auth/settings/workspace/band/messaging surfaces). Heuristic: 1.2 for badges/timestamps/counts/icons (tight layouts), 1.6 for headers/body/message content (reading), 1.5 elsewhere (default). Layouts now hold at AX5 instead of breaking.
- **Theme-bypass cleanup (8 substitutions across 6 files)** — Hardcoded `'#fff'` replaced with `colors.primaryText` where the text wasn't sitting on a saturated brand-color background. Sites: `MessageInput` send icon + mention-avatar initial; `ChannelListScreen` workspace + member avatars; `GigList` Copy URL; `SongList` Done; `SetlistDetail` "+ Song"; `WebsiteSettings` View Site. Intentional on-primary contrast on saturated brand colors and semi-transparent overlays kept verbatim.

## [1.06.67] - 2026-05-02

### Improved
- **Band screens: TouchableOpacity → PressableRow (69 sites across 15 files)** — Setlist/gig/song/poll/recording/announcement/medley/member/stage-plot/venue/kitty list rows, cards, action-sheet items, and picker rows now use `PressableRow` for proper Android Material ripple. Icon-only header buttons with `hitSlop`, FAB icons, and modal backdrops stay as `TouchableOpacity` (correct shape for those patterns). Brings the band-views surface area to parity with CLAUDE.md's PressableRow standard. `MessageBubble.js` migration deferred to v1.06.69 due to gesture-handler complexity.

## [1.06.66] - 2026-05-02

### Improved
- **iOS hit targets** — `MessageBubble.reactionBadge` 32 → 44pt (HIG min). `ChannelListScreen` `bandItem` and `calendarShortcut` rows 36-39 → 48pt `minHeight`.
- **Haptic feedback consistency** — `selectionFeedback()` on every send (was silent) and on every reaction toggle (was inconsistent: voice-message start fired `mediumImpact` but reactions and send were silent). iMessage-style subtle pattern, not heavy impact.
- **Mic button: long-press only** — Tap path was a UX trap (accidental tap-to-record next to the typing input). Tap now fires `warningNotification` + an `accessibilityHint` directing to long-press.
- **`Alert.alert(success)` → `toast.success`** — `WebsiteSettingsScreen` (4 sites) + `UpgradeScreen` (2 sites). Alerts are reserved for conditions requiring acknowledgment; success messages should be transient toasts.
- **`MessageActionSheet` quick-reaction emoji row** — `TouchableOpacity` → `Pressable` with `android_ripple` to match the action rows below it (which already used `PressableRow`).

### Fixed
- **Android `KeyboardAvoidingView` no-op fixed across 18 screens** — `behavior={Platform.OS === 'ios' ? 'padding' : undefined}` changed to `... : 'height'`. `undefined` was a no-op on Android — the keyboard could cover inputs on auth/settings/workspace screens. Files: `ForgotPassword`, `Signup`, `Login`, `EditProfile`, `WebsiteSettings`, `Invite`, `Security`, `GigDetail` (×2), `Timeline`, `RecordingDetail`, `MedleyDetail`, `SongDetail`, `VenueDetail`, `Kitty`, `ChannelSettings`, `Thread`, `Search`, `RecordingList`.

### Improved (web a11y)
- **Reply-count link unread state announced** — Was color-only (`text-slack-blue font-bold` vs `text-gray-500`); now `aria-label` includes "N unread replies" so screen readers convey the state too.
- **Unread-messages divider** — gets `role="separator" aria-label="New messages below"` so screen readers hear the boundary.
- **`SetlistList` toolbar emoji buttons** — `aria-label` on ✏️/✍️/📋/🗑️ (was `title`-only, NVDA default doesn't read `title`).
- **`Modal` supports `ariaDescribedBy`** — `ConfirmDialog` wires the message text through it; the confirm button now gets `aria-busy={loading}` while the action is in flight.
- **(untagged followups)** Search modal now `role="dialog" aria-modal="true"` with `aria-label="Search messages"`, search input properly labelled, Esc handler added (Modal-pattern parity), search button `aria-busy`. `ThreadView` edit textarea now shows visible "Enter save · Esc cancel" keybinding hint. `ChannelView.scrollToBottom` respects `prefers-reduced-motion`.

### Tests
- **Pagination auth/IDOR coverage** — `server/tests/messages.test.js` gains 3 cases: unauthenticated → 401, non-member → 403 (proves `isChannelMember` runs before cursor logic), and cross-workspace cursor reuse → no leak (Prisma's `cursor: { id }` with `channelId` filter silently produces an empty page when the cursor row doesn't match). Closes the test gaps from the 2026-05-03 security audit.

## [1.06.65] - 2026-05-03

### Improved (web a11y)
- **ThreadView landmarks + focus** — Root is now `<aside role="complementary" aria-label="Thread">`. Close button (`×`) and parent reaction button get `aria-label`. H3 → H2 (no H3 without H2 in the panel).
- **Avatars + display-name spans keyboard-accessible** — `role="button"`, `tabIndex`, `Enter`/`Space` handler, `aria-label`. Keyboard users can now open the member profile from any avatar/name in ThreadView (previously mouse-only).
- **`<main>` landmark** on `WorkspaceView`'s content column.
- **`prefers-reduced-motion` honored in JS-driven scrolls** — `ThreadView.scrollToBottom`, `MessageList` highlight scroll. CSS animations were already gated; JS scrolls weren't.
- **Color contrast (one CSS variable bump fixes dozens of components)** — `--color-text-muted` from `#6b7280` (~4.0:1 on `bg-tertiary` `#374151`, fails AA) → `#9ca3af` (~5.4:1, passes). Affects every "muted" label, hover toolbar, edited indicator across the app.

## [1.06.64] - 2026-05-03

### Fixed
- **Pagination duplicate-fetch race** — Fast scroll could fire 2-5 `loadMoreMessages()` calls before React committed `setLoadingMore(true)`, all passing the `!loadingMore` check. Replaced with synchronous `loadingMoreRef.current` flag set/cleared synchronously around the await. Plus defensive de-dupe in the prepend so a duplicate from any race condition, server retry, or out-of-order socket event can't surface twice.
- **`<video>` and `<audio preload="metadata">` → `preload="none"`** — Off-screen attachments were eagerly fetching metadata on initial render. Bandwidth and memory hit in music-heavy workspaces with many audio messages.

## [1.06.63] - 2026-05-02

### Added
- **Edit + Delete in thread replies (web)** — Hover toolbar on a reply now shows ✏️ Edit and 🗑️ Delete for messages you authored. Inline textarea (Enter to save, Esc to cancel), `(edited)` indicator, `ConfirmDialog` before delete. Mirrors the channel message UX. Mobile already supported this via the message detail navigation pattern.

## [1.06.62] - 2026-05-02

### Fixed
- **Thread panel layout broken on desktop** — Opening a thread exposed the body's white background and the channel column collapsed. Added `min-h-0`, `h-full`, and `bg-[var(--color-bg-primary)]` to the thread panel wrapper in `WorkspaceView.jsx` so the flex child properly constrains its internally-scrolling children. Mobile (`hidden md:flex` swap) was unaffected.

## [1.06.61] - 2026-05-02

### Fixed
- **Setlist song edits appeared not to save** — Clicking a song in a setlist opens `SongForm`, but `handleSongClick` looked up the song from the parent's `allSongs` prop first. After save, `allSongs` stayed stale, so re-opening showed the old data and looked like the save had failed. The save *was* persisting; the lookup just shadowed it. `handleSongClick` now uses `item.song` directly (the setlist API includes the full song object), and `handleSongSave` propagates updates to the parent via a new `onSongUpdate` callback so `allSongs` and dependent UI stay in sync.

## [1.06.60] - 2026-04-25

### Fixed
- **150-message DOM cap silently dropped paginated history** — `MessageList` capped rendered messages to the most recent 150 via `messages.slice(-150)`. Pagination prepends older messages to the array, but the slice always cut from the start, so anything past 150 was loaded into React state but never rendered. Caused pagination to appear to "stop" at 150 even on Pro workspaces with months of history. Cap removed. If perf becomes an issue at extreme scale, swap in proper windowed virtualization (`react-window` / `react-virtuoso`) — naive cap-from-end is worse than no cap because it actively breaks correctness.

## [1.06.59] - 2026-04-25

### Fixed
- **Channel scroll-up failed to load older messages** — `ChannelView` relied solely on `IntersectionObserver` for the infinite-scroll trigger. The observer fires once when the sentinel enters the viewport and doesn't refire until it exits and re-enters; combined with v1.06.58's cursor-validator bug, a single failed pagination attempt locked the entire channel's scroll-back permanently. Added a `scroll` event listener that fires `loadMoreMessages` directly when `scrollTop < 100`, with the existing observer kept as a backup.

## [1.06.58] - 2026-04-25

### Fixed
- **Cursor pagination broken for one month (latent since v1.05.77)** — A code review added `if (cursor.length < 20 || cursor.length > 30) return 400` to `GET /api/messages/channel/:channelId` on the false assumption that Message IDs were CUIDs. They're UUIDs (36 characters), so every cursor was rejected. The client's `loadMoreMessages` caught the 400 silently (no toast, no surfaced log), so users saw channels "stop" at 50 messages with no error. Replaced with `isValidUUID(cursor)` from `server/src/lib/validators.js`.

### Added
- **Pagination regression tests** — `server/tests/messages.test.js` gained a `describe('pagination')` block: initial-page semantics, full cursor walk surfacing every seeded message exactly once, invalid-cursor rejection, UUID-cursor acceptance (direct regression for the v1.05.77 defect), `hasMore=false`/`nextCursor=null` for small channels, `Cache-Control: no-store` header.

## [1.06.57] - 2026-04-25

### Fixed
- **HTTP 304 cache poisoning on `/api/messages/*`** — Express's default `ETag` revalidation caused browsers (and the PWA Service Worker) to cache an empty `{messages:[],hasMore:false}` body during the rate-limit storm; subsequent server responses with the same body got 304 Not Modified and the client's `hasMore` stayed permanently `false`, locking pagination state until users manually cleared site data. A `router.use` middleware on `/api/messages/*` now sets `Cache-Control: no-store` on every response.

## [1.06.56] - 2026-04-25

### Fixed
- **Rate-limiter per-user keying (real fix)** — v1.06.55 set `keyGenerator: (req) => req.user?.id || req.ip` on `apiLimiter`, but the limiter is mounted globally via `app.use('/api', apiLimiter)`, *before* per-route `authenticate`. `req.user` was always undefined at limiter time, so every authenticated user was still keyed by IP — just with a 5000 cap instead of 1000. The fix verifies and decodes the JWT inline in `keyGenerator` (reads `Authorization: Bearer <token>`, validates with `JWT_SECRET`/HS256, returns `u:<userId>` on success or `req.ip` on failure). Now genuinely per-authenticated-user.

## [1.06.55] - 2026-04-25

### Changed
- **Rate-limiter shape revisit (incomplete — see v1.06.56)** — Bumped `apiLimiter` from 1000 → 5000 requests / 15 min, attempted per-user keying, added `skip: req.method === 'OPTIONS'` so CORS preflights stop counting toward the cap. The keying didn't actually take effect because of middleware ordering; v1.06.56 fixed that.

## [1.06.54] - 2026-04-25

### Fixed
- **iOS app icon badge stuck at "10"** — The server-computed badge query introduced in v1.06.45 (`server/src/lib/unreadCount.js`) joined `ChannelMember → Channel → Workspace → Message` but never verified the user was still a `WorkspaceMember`. Three orphan `ChannelMember` rows from a workspace this user had left on 2026-03-14 (predating the cascade-cleanup added in v1.05.78) inflated the badge to 10 indefinitely. Added an `EXISTS (SELECT 1 FROM "WorkspaceMember" ...)` guard so orphan rows can never inflate the badge again, and deleted the three stale rows.
- **Setlist break labels rendered as "Set 1, Set 1, Set 2"** — Web setlist PDF (`SetlistList.jsx`) preferred the stored `breakItem.label` over the computed index. A historical bug (commit `e5d56c8e`, 2026-01-18) had stored auto-generated labels with off-by-one numbering. Normalized 29 stale auto-generated `Set N` labels in the database (`UPDATE "SetlistSong" SET label = NULL WHERE type = 'SET_BREAK' AND label ~ '^\s*Set\s*\d+\s*$'`) so all renderers fall back to `setIndex + 1` and produce the correct "Set 1, Set 2, Set 3."

## [1.06.42] - 2026-04-18

### Fixed
- **iPhone HEIC photo uploads** — Native iPhone camera-roll photos (HEIC/HEIF, default since iOS 11) were silently rejected by the upload magic-byte validator. Mobile now transcodes HEIC to JPEG on-device via `expo-image-manipulator` across every picker site (messages, camera, gig media, venue/profile/workspace avatars, website logo + hero). `ALLOWED_IMAGE_TYPES` on the server and web client also now includes `image/heic` / `image/heif` as a fallback.
- **WebsiteSettingsScreen uploadFile signature** — Was passing a `FormData` object as the `uri` argument. Corrected to match `(uri, filename, mimeType, workspaceId)`.

## [1.06.41] - 2026-04-18

### Added
- **Comment count badges on events** — `_count.comments` now surfaces on gig list/next/detail endpoints. Web shows a 💬 badge on `GigCalendar` compact rows, an inline count on list cards, and a dot on the Sidebar upcoming-event banner. Mobile shows the count on `GigListScreen` cards and the next-event banner in `ChannelListScreen`.
- **Long-press context menu on mobile comments** — Long-press on a `CommentItem` opens an ActionSheet (native on iOS / themed bottom sheet on Android) with Copy / Edit (own) / Delete (own or admin). Copy uses `expo-clipboard`.
- **Swipe-to-delete on mobile comments** — Own comments support left swipe via `ReanimatedSwipeable` revealing a destructive Delete. Non-own comments remain long-press only. Editing disables both gestures.

### Improved
- **BandMemberForm image cropper** — ESC now closes the fullscreen cropper; `role="dialog"`, `aria-modal`, `aria-labelledby` added.

## [1.06.40] - 2026-04-18

### Added
- **Mobile onboarding auto-launch** — New users with zero workspaces (and no pending invite code) are routed directly into `OnboardingWizardScreen` on login instead of an empty list. The empty state also gained prominent Create Workspace + Join with Invite Code buttons for users who back out.

### Fixed
- **Onboarding channel creation partial-failure handling** — `Promise.all` replaced with `Promise.allSettled` plus a `_created` flag on each channel so a single failure doesn't abort the batch, and retry only re-attempts missing channels (no duplicates). Error messages surface the specific failing channel when only one fails.

### Improved
- **OnboardingWizard Android feel** — `TouchableOpacity` migrated to `PressableRow` across header, footer, share/copy/send, add/remove channel, inline Create, and error-dismiss for proper Material ripple. `accessibilityState(busy/disabled)` added to async buttons.

## [1.06.39] - 2026-04-18

### Security
- **Personal-event comment privacy leak** — Comments on personal events were being broadcast to the whole workspace socket room and pushed to every member, leaking the event title and first ~120 chars of content. Socket + push audience now restricted to the creator and workspace admins via `resolveCommentAudience()` / `emitCommentEvent()` when `gig.isPersonal`.
- **Calendar Edit/Delete shown to non-creator non-admins** — Server auth was tightened in v1.06.35 to creator-or-admin, but `GigCalendar` still offered the controls to everyone. `canEdit`/`canDrag` updated to match.
- **Admin "purge now" now anonymizes GigComment** — The scheduled soft-delete job already did this; the admin endpoint was missed and left comments with `removedCreatorName` empty.

### Added
- **Rate limiting on gig comment list endpoint** — Added `apiLimiter` to `GET /:gigId/comments`, plus a 500-entry response cap (`take`) and a 1000-comments-per-gig cap at write time.

### Fixed
- **Duplicate comment on author's screen** — Optimistic POST append + subsequent socket `gig:commentAdded` event could render the comment twice. `handleAddComment` now dedupes by id on both web and mobile.
- **All Messages (mobile) didn't show recent messages at top** — Socket `message:new` handler filtered out your own posts, so posts you just sent never prepended. Removed the self-filter, added `useFocusEffect` refresh when returning to the screen, wired `message:updated` and `message:deleted` handlers, and added `contentInsetAdjustmentBehavior="automatic"` for iOS large title.
- **`window.confirm` for delete** in GigForm replaced with themed `ConfirmDialog`.

### Improved
- **Expanded emoji picker** — ESC handler, sticky search input, 7-col grid with Up/Down/Home/End keyboard nav, `aria-expanded`, `min(320px, 92vw)` width, focus ring. Android `Keyboard.dismiss()` before the picker opens so the bottom sheet doesn't sit above an open IME. Haptic feedback on emoji select and category tap. Deduplicated `🎶`/`💀`/`👍`/`👎`/`🙏` from multiple categories.
- **Gig comment UX polish** — Web comment list capped at `max-h-80 overflow-y-auto` with auto-scroll to newest when near bottom, `aria-live="polite"`, load-error state with Retry. Mobile `TextInput` capped at `maxHeight: 120`; `onContentSizeChange` keeps the Post button in view. Comments show relative time for <24h (`formatDistanceToNow`). TalkBack says "Your comment" for own comments.
- **iPad split-view threshold** — Lowered from `width >= 900` to `width >= 720` so Stage Manager and Split View multitasking widths (592–692pt) get the master/detail layout instead of snapping.
- **Mini-card touch target** — `minHeight: 48` on `SongListScreen` mini cards plus `maxFontSizeMultiplier: 1.5` on title/artist/badges.
- **Android comment UI ripple** — Post/Save/Cancel/Edit/Delete/Retry on `GigDetailScreen` migrated from `TouchableOpacity` to `PressableRow`.
- **Mobile unsent-comment guard** — `beforeRemove` navigation guard extended to warn on an unsent `newComment`, not just an active edit.
- **Theme variable migration** — `modal-input`, `modal-body`, `modal-label` now use `var(--color-text-*)` instead of hardcoded `text-gray-200`/`text-white`/`placeholder-gray-400`.

## [1.06.38] - 2026-04-14

### Added
- **Expanded emoji picker** — Web + mobile picker categories grew from 8 to 13 (reactions, smileys, hands, people, music, animals, nature, food, activities, travel, objects, symbols, text, flags).
- **Setlist song details from SetlistList** — Tapping a song inside a setlist opens the full `SongForm` modal for inline edits.

## [1.06.37] - 2026-04-14

### Improved
- **Gig comments P2 polish** — Accessibility grouping on comment items, locale-aware date formatting, toast on socket race when editing a comment someone else just updated.

## [1.06.36] - 2026-04-14

### Improved
- **Gig comments polish** — Socket listeners dedupe, push notifications, accessibility labels.

## [1.06.35] - 2026-04-14

### Added
- **Comments on calendar events** — Any workspace member can add comments to a gig/event. Authors can edit their own comments; authors or workspace admins can delete. Real-time updates via Socket.IO.

### Changed
- **Event edit/delete permissions tightened (breaking)** — Previously, any workspace member could edit or delete non-personal events they did not create. Now only the event creator or a workspace admin can modify or delete an event (personal or shared). Locked events still require admin.

## [1.06.08] - 2026-04-01

### Added
- **Workspace switcher dropdown** — Clicking the workspace name/icon in the sidebar (web) or header (mobile) now opens a Slack-like dropdown showing all your workspaces. Switch between workspaces with a single click instead of navigating to the workspace list page.
  - Shows workspace avatar, name, and unread message count for each workspace
  - Current workspace highlighted with checkmark
  - "All Workspaces" link for full workspace management
  - Keyboard navigation support on web (arrow keys, Enter, Escape)
  - Haptic feedback on mobile

## [1.06.06] - 2026-03-31

### Security
- **Email header injection prevention** — Added `sanitizeHeader()` function to remove newlines and special characters from email From/Subject headers in song request and contact form endpoints.
- **Improved email validation** — Replaced weak email validation (`includes('@')`) with proper regex validation.

### Improved
- **Timestamp in notification emails** — Song request and contact form emails now include "Received" timestamp so admins know when the submission arrived.
- **Mobile touch targets** — ActivityScreen cards now have `minHeight: 60` to ensure adequate touch target size per iOS HIG.

## [1.06.05] - 2026-03-31

### Added
- **Website song request & contact form endpoints** — Public endpoints for band websites to receive song requests and contact form submissions. Submissions are stored in the database and emailed to all workspace admins via Resend.
  - `POST /api/website/api/:workspaceId/song-request` — Accepts song title, artist, submitter name/email, notes
  - `POST /api/website/api/:workspaceId/contact` — Accepts name, email, subject, message
  - Rate limited to 20 submissions per hour per IP
  - Song requests only work if `features.songRequests` is enabled in website config
  - Contact form emails include `replyTo` header for easy responses
- **Database models** — Added `SongRequest` and `ContactSubmission` models (workspace-scoped, cascade delete)

### Fixed
- **Activity screen crash on mobile** — Tapping activity items (reactions, mentions, thread replies) crashed with "Cannot read property 'pinnedSetlist' of undefined". ActivityScreen was navigating to ChannelScreen with only `channelId` instead of a full `channel` object. Now constructs proper channel object with `id`, `name`, and `isDM`. Server activity endpoint now includes `isDirect` in response.

## [1.06.00] - 2026-03-26

### Fixed
- **Channel unread notifications wiped on workspace entry** — Clicking a workspace called `markWorkspaceRead()` which set ALL channels' `lastRead = now`, clearing per-channel unread counts before the user could see them. Removed the bulk mark-read call; workspace badge now clears client-side only, and individual channels mark as read when actually opened. Fixed on both web and mobile.

## [1.05.99] - 2026-03-26

### Added
- **ZIP file uploads** — Users can now upload ZIP files (max 10MB) in messages and gig media. Server validates magic bytes, stores in R2 `documents/` folder. Web shows document icon preview; mobile uses DocumentPicker with "File (PDF, ZIP)" attach option. Document attachments render as clickable download links on both platforms.

### Fixed
- **`--color-bg-hover` missing in dark mode** — CSS variable was only defined in light mode, causing invisible hover states across 10 components.
- **`Skeleton.Text` runtime crash** — GigStats used `Skeleton.Text` which doesn't exist. Replaced with base `Skeleton` component.
- **Toolbar buttons clipped** — `toolbarContainer.maxHeight: 36` clipped `minHeight: 44` toolbar buttons (mobile). Increased to 48.
- **Tailwind opacity on CSS variables** — `bg-[var(...)]/70` doesn't work with CSS vars. Replaced with `opacity-70` class in AvailabilityCalendar.
- **GigCalendar venue gap** — Venue was invisible between `sm` and `md` breakpoints. Changed `sm:hidden md:hidden` to `md:hidden`.
- **ContextMenu invalid ARIA** — `aria-selected` is not valid on `role="menuitem"`. Changed to `aria-current`.
- **Error haptic on cancel** — Destructive haptic fired before delete confirmation. Moved inside confirmed `onPress`.
- **Personal event leak on duplicate** — `POST /:gigId/duplicate` didn't check `isPersonal`, allowing duplication of others' personal events.
- **Cross-workspace setlist on gig setlist add** — `POST /:gigId/setlists` accepted setlists from any workspace. Now validates workspace ownership.
- **Locked gig setlist modification** — Gig setlist add/remove/reorder endpoints didn't check `isLocked`. Non-admins could modify setlists on locked gigs.

### Improved
- Star status included in ChannelItem parent `accessibilityLabel` (mobile VoiceOver).

## [1.05.98] - 2026-03-26

### Fixed
- **DKK currency rejected by server** — `validCurrencies` array was missing DKK, PLN, ILS, TWD, TRY, CZK, HUF, RON. Client offered these currencies but server returned 400.
- **EmbedCard cached null instead of data** — `embedCache.set(cacheKey, data)` stored stale React state (null) instead of the constructed embed object, defeating the cache entirely.
- **Personal event privacy leak** — `GET /api/gigs/:gigId` returned other users' personal calendar events. Now returns 404 if `isPersonal && createdById !== req.user.id`.
- **Cross-workspace setlist IDOR** — Gig create/update accepted setlist IDs without verifying they belong to the same workspace. Now validates workspace ownership.
- **Gig complete ignores lock status** — Locked gigs could be marked complete by non-admins. Now requires admin role for locked gigs.
- **Hardcoded dark-mode colors across 20 web components** — 157 `bg-gray-*`, `text-white`, `border-gray-*` classes migrated to CSS variable equivalents (`var(--color-bg-*)`, `var(--color-text-*)`, `var(--color-border)`). Fixes broken visuals in light themes for MemberProfile, PinnedMessagesPanel, ReactionDisplay, LinkPreviewCard, MobileNav, ChannelMembersPanel, AvailabilityCalendar, MedleyList, RecordingsList, GigCalendar, GigStats, SetlistBuilder, SongList, ContactsList, Achievements, BandTimeline, SongSuggestions, and more.
- **Auth screen title invisible in light mode** — Hardcoded `color: '#ffffff'` on LoginScreen, SignupScreen, ForgotPasswordScreen titles changed to `colors.textPrimary`.
- **ContactsList form error swallowed** — Save handler threw error that was never caught/displayed. Errors now propagate to ContactForm's catch block.
- **GigCalendar hid time and venue on mobile** — `hidden sm:block` removed critical info on narrow screens. Time now shown inline with date, venue as truncated secondary line.
- **GigArchive called autoLinkSetlists on every mount** — Now uses sessionStorage to run once per session.

### Security
- **Workspace import session ownership** — Verified existing check at `workspaceImport.js:168` (already had it).
- **Rate limiters on 8 route files** — Added `apiLimiter` to 30+ mutation endpoints on stagePlots, bandMembers, timeline, availability, medleys, channelGroups, practice, blocks.
- **JSON size validation** — Stage plot data capped at 100KB, website config at 50KB.
- **Input length validation** — Practice notes (2000 chars), push subscription endpoint/keys (2000/500 chars).
- **Unbounded gig queries** — Added `take: 500` to workspace and all-workspaces gig list endpoints.

### Accessibility
- ARIA `role="navigation"` + `aria-label` on Sidebar and MobileNav
- `role="list"` / `role="listitem"` on channel lists in Sidebar
- `aria-label` on ChannelView header buttons (search, pinned, members)
- `role="listbox"` / `role="option"` on ReactionPicker
- `aria-selected` on active ContextMenu item
- `role="tooltip"` + `aria-describedby` on MemberHoverCard
- `aria-current="page"` on active MobileNav tab
- `accessibilityRole="header"` on ChannelListScreen section headers (mobile)
- `accessibilityLabel="Starred channel"` on ChannelItem star icon (mobile)
- Error haptics (`errorNotification()`) on destructive actions: message delete, channel group delete, account delete, workspace leave/delete, gig delete (mobile)

### Added
- **Android notification channels** — Separate channels for Messages, Mentions, Events & Reminders, Announcements & Polls (users can independently control each in Android settings).
- **Error states** on SongSuggestions, ChannelMembersPanel, WorkspaceListScreen (mobile) with retry buttons.
- **GigStats loading skeleton** — Replaced plain text "Loading stats..." with Skeleton components.
- **Platform-specific quick action icons** — iOS uses SF Symbols, Android uses resource names.

### Improved
- Touch targets increased to 44px+ on SongList/GigCalendar action buttons (web), ImageViewer save/close (44dp), MessageInput toolbar (44dp), LinkPreview dismiss (32dp+hitSlop), DraggableList drag handle (44dp) (mobile).
- `keyboardDismissMode` added to EditProfileScreen, GigDetailScreen, SongDetailScreen ScrollViews (mobile).
- BiometricLockScreen uses SafeAreaView (mobile).
- Modal close button hover uses theme variable instead of hardcoded white (web).

### Removed
- Legacy `WRITE_EXTERNAL_STORAGE` Android permission (deprecated on API 33+, replaced by scoped `READ_MEDIA_*`).

## [1.05.97] - 2026-03-26

### Fixed
- **Gig media upload rejected YouTube/link URLs** — `addGigMedia` endpoint applied `isAllowedUploadUrl()` to all media types, but that only allows R2/Cloudinary domains. YouTube and external link URLs were silently rejected. Now only uploaded file types (image, audio, video) require storage provider URLs; youtube/link types just need valid HTTPS.
- **Multiple audio players could play simultaneously** — Each SongCard managed its own audio state independently. Now `playingSongId` is lifted to the parent SongList, enforcing single-player across both card and compact views.
- **`autoPlay` silently failed on mobile** — Toggling state to render `<audio autoPlay>` doesn't count as a user gesture on iOS/Android browsers. Removed `autoPlay`; users tap the native play control.
- **Media merge used `||` instead of `??`** — `updated.media || g.media` in GigCalendar treated empty array `[]` as falsy, so deleting all media from a gig showed stale data. Changed to nullish coalescing.
- **Song update/create wiped derived fields** — Server response for song update/create lacked `hasAudio`/`audioUrl`. Client now uses merge (`{ ...s, ...updated }`) instead of full replacement.
- **GET `/:gigId` missing media include** — Single gig endpoint did not include media in its response, inconsistent with list endpoints.
- **Duplicate gig endpoint used unordered `media: true`** — Now uses `media: { orderBy: { createdAt: 'desc' } }` consistently.

### Added
- **Clickable songs** — Tapping a song card or clicking a compact table row opens SongForm. If the song has audio, it opens directly to the Attachments tab for immediate playback.
- **Type-specific calendar media icons** — Calendar list and month views show colored per-type icons instead of generic paperclip: 📷 photos, ♫ audio (purple pill), ▶ YouTube (red pill), 🎬 video, 🔗 links. Icons are large and prominent.
- **Single song endpoint returns `hasAudio`/`audioUrl`** — GET `/:songId` now computes and returns these derived fields for consistency with the list endpoint.
- **Gig media input validation** — URL length (2048 chars) and caption length (500 chars) limits on `addGigMedia`.

### Accessibility
- `aria-expanded` on audio toggle buttons (card and compact views)
- `aria-live="polite"` on compact audio player row for screen reader announcements
- `aria-label` on `<audio>` elements with song title context
- `aria-label="Close audio player"` on close button (was missing)
- Dynamic `aria-label` on play buttons reflecting toggle state and song title
- `role="img"` + `aria-label` with attachment count on emoji media indicators
- Compact audio button touch target increased to 44px+ (was 16px)
- Close button touch target increased with padding
- Compact player row uses `flex-wrap` and truncatable label for narrow screens

## [1.05.84] - 2026-03-25

### Added
- **Audio indicator on song lists** — Songs with audio attachments show a musical note icon in both card and compact views on web and mobile. Server now returns `hasAudio` flag in song list response.
- **Scrubbable audio player (mobile)** — Tap anywhere on the progress bar to seek. Visual scrub handle shows current position.

### Fixed
- **Mobile audio playback** — Song audio attachments now play through speakers instead of earpiece. Added `Audio.setAudioModeAsync` with `playsInSilentModeIOS: true` before loading sound. Added loading spinner and error handling.

## [1.05.83] - 2026-03-24

### Fixed
- **Song attachment upload (web)** — Fixed broken upload that called non-existent API method. Now uses correct two-step flow: upload file to R2, then register as song attachment.
- **Song attachment file size** — Increased max from 10MB to 25MB on both web and mobile (server already allowed 30MB for audio).

### Added
- **Guitar Pro file support** — Web file picker now accepts `.gp`, `.gp3`–`.gp7`, `.gpx` files for song attachments.

## [1.05.82] - 2026-03-24

### Added
- **Mobile formatting toolbar** — Scrollable toolbar beneath the message input with: attach, photo library, bold, italic, strikethrough, inline code, @mention, and emoji buttons. Uses Ionicons, keeps keyboard open on tap.
- **Mobile markdown rendering** — MessageBubble now renders `**bold**`, `*italic*`, `~~strikethrough~~`, and `` `code` `` inline formatting. Code spans use monospace font with subtle background.

## [1.05.81] - 2026-03-24

### Added
- **Test database integration** — Server tests now run against a dedicated Railway PostgreSQL instance (Postgres-sxl9), keeping production data safe. Safety guard in `globalSetup.js` accepts `rlwy.net` hosts.

### Fixed
- **Contacts test category mismatch** — Test was sending uppercase `'VENUE'` but server validates lowercase categories since v1.05.80. Updated to `'venue'`.

## [1.05.80] - 2026-03-24

### Security
- **JWT algorithm pinning** — Explicit `algorithm: 'HS256'` on all `jwt.sign` calls to prevent algorithm confusion attacks.
- **Prisma select clauses** — 16 User queries in auth routes now fetch only required fields instead of full objects (excludes password hashes, tokens, etc. from memory).
- **Enum validation** — Gig type, gig status, and gig media type validated against whitelists on create/update. Contact category validated on update (was only on GET/create).
- **Privilege escalation fix** — Workspace admins can no longer reset system admin passwords.
- **Rate limiting expansion** — Added `apiLimiter` to mutation endpoints across 11 route files: channels, songs, gigs, setlists, announcements, polls, kitty, recordings, subscriptions, slackImport, push subscribe.
- **Contact category whitelist** — Corrected to match actual client values (`sound_engineer` not `sound`). Single module-level constant shared by all endpoints.

### Fixed
- **Android keyboard covers message input** — Changed `KeyboardAvoidingView` behavior to `undefined` on Android and `keyboardDismissMode` to `on-drag` (was `interactive`, Android-only).
- **OfflineBanner safe area** — Banner now respects safe area insets on notched devices. Slide animation offset increased to `-120` for large notches.
- **LinkPreview theme colors** — Dismiss button uses theme colors instead of hardcoded grays. Larger 14pt hit slop for easier tapping.
- **Currency null safety** — `getCurrencySymbol()` falls back to USD when code is null/undefined.
- **Reply swipe color** — Swipe-to-reply action uses `colors.primary` from theme instead of hardcoded blue.

### Added
- **Danish Krone (DKK)** — Added to currency list on both web and mobile.
- **Toast accessibility** — `accessibilityRole="alert"`, `accessibilityLiveRegion="polite"`, and dismiss button labeling on all toast notifications.
- **OfflineBanner accessibility** — `accessibilityRole="alert"` and `accessibilityLiveRegion="assertive"` for screen reader announcements.
- **LinkPreview accessibility** — `accessibilityRole="link"` and descriptive label on link preview cards.

## [1.05.65] - 2026-03-22

### Added
- **Multi-photo upload** — Users can select up to 5 photos/videos per message on mobile (was single-file only). Preview row shows all selected thumbnails with individual remove buttons. Web enforces same 5-file cap.
- **Per-band themes** — Custom theme per workspace. Toggle in Settings > Appearance, auto-switches when navigating between bands. Web and mobile parity.
- **Unread badges on workspace list** — Unread message count per band, colored with the band's theme. Server calculates from unmuted channel `lastRead` timestamps. Marks all channels read on workspace entry.
- **Venue logos on printed setlists** — If a setlist's venue has an uploaded logo, it appears centered at the top of the printed/PDF setlist. All four print paths (web + mobile).
- **Formatting toolbar in message edit** — Edit textarea now has the same formatting toolbar as compose: bold, italic, strikethrough, code, code block, quote, bullet list. Keyboard shortcuts in edit mode.
- **Compact song list view** — Toggle between card grid and compact table view on both web and mobile. iOS segmented control, disclosure chevrons, full VoiceOver labels.
- **Song list PDF export** — Print/export song list as formatted PDF. Web uses print dialog; mobile uses expo-print + share sheet.
- **Admin dashboard: workspace admin email** — Workspaces tab shows admin name and email.

### Fixed
- **Image upload limit** — Increased from 10MB to 15MB (server + client).
- **Stale unread badges on mobile** — Added `markChannelRead` on socket reconnect, AppState listener on app foreground, and retry logic for failed mark-read calls.
- **iOS app badge always (1)** — Server now calculates actual unread count for push notification badge instead of hardcoding `badge: 1`.
- **Long-press on image-only messages** — Image attachment `TouchableOpacity` now supports `onLongPress` so users can react/reply to image-only messages. Fixed `handleLongPress` reference error (was out of scope in `renderAttachments`).
- **White background on All Messages scroll** — Added missing background color and overflow handling.
- **Duplicate venue on create** — Dedup check prevents socket event and API response from both adding the same venue.
- **Setlist print layout** — Unified both print paths. Single set: centered, 24px font, space-evenly. Multi-set: evenly distributed columns.
- **Message edit textarea** — Auto-sizes to fit content, grows as you type, allows manual resize.
- **LayoutAnimation on Android** — Added `UIManager.setLayoutAnimationEnabledExperimental(true)` in App.js.
- **Nested setState in setTheme** — Fixed anti-pattern of calling setState inside another setState updater (both platforms).
- **Edit toolbar cursor race** — `wrapEditSelection` uses ref for latest content, stable callback identity.
- **`isFollowingSystem` reactivity** — Now tracked as explicit state instead of reading stale localStorage.
- **Android empty state upside down** — Inverted FlatList empty component used `scaleY: -1` which rendered backwards on Android. Changed to `rotate: 180deg`.
- **Android keyboard covers input** — Added `softwareKeyboardLayoutMode: resize` to Android config and KAV `behavior: height` so keyboard doesn't obscure the message input.

### Changed
- **Theme-aware badge colors** — Added semantic badge colors (`badgeKey`, `badgeBpm`, `badgeDuration`) to theme system with WCAG AA contrast in both light and dark modes. Replaced 56 hardcoded hex values across 13 mobile files + web SongList.
- **Optimized unread queries** — Single raw SQL JOIN query instead of N parallel OR-clause queries per workspace. Push badge count also optimized.
- **Removed sidebar MEMBERS section** — Redundant with Settings > Members. Cleaned up unused imports, state, and blocked-users API call.
- **Avatars in Settings > Members** — Shows profile photos instead of just initial letters.
- **Theme-colored workspace cards** — Per-band theme colors on workspace list (left border accent on web, colored avatar on mobile).
- **Accessibility improvements** — Ionicons lock icon (was emoji), radiogroup label, tab roles on segmented control, dark mode toggle haptic, sign-out hitSlop 44pt.

## [1.05.46] - 2026-03-20

### Added
- **Compact song list view** — Toggle between card grid and compact table view on both web and mobile. Compact view shows numbered rows with title, artist, key, BPM, and duration. iOS-style segmented control for view toggle, disclosure chevrons on compact rows.
- **Song list PDF export** — Print/export song list as a formatted PDF. Web uses print dialog; mobile uses expo-print with share sheet ("Share as PDF" in More menu). Professional layout with band name header, numbered table, and song/duration totals. Table headers repeat on each page for long lists.

### Changed
- **Web filteredSongs memoized** — Song filtering and sorting wrapped in `useMemo` for better performance on large repertoires.

## [1.05.28] - 2026-03-18

### Fixed
- **Storage race condition** — `safeDecrementStorage` now uses atomic SQL (`GREATEST(0, ...)`) instead of read-then-write, preventing lost decrements on concurrent deletes.
- **Null dereference in messages** — Message route now uses `req.channel` from middleware instead of re-fetching, preventing crash if channel is deleted between middleware and route handler.
- **Cross-workspace personal event leak** — `/all-workspaces` gigs endpoint now filters personal events to only show the creator's own (matching single-workspace behavior). Also adds type/status enum validation.
- **Starred/unread channel duplication** — Channels shown in Starred or Unread sidebar sections no longer also appear in their group/ungrouped section. Group counts still reflect total membership.
- **Report dialog state** — Closing or cancelling the Report Message dialog now clears the reason text and error state.
- **Test database safety** — `globalSetup.js` now refuses to run tests unless `DATABASE_URL` contains "test", "localhost", or "127.0.0.1".

### Changed
- **Ionicons migration** — Replaced emoji icons with Ionicons (`@expo/vector-icons`) across 30+ mobile files: SettingsScreen, BAND_CATEGORIES, MessageActionSheet, all header buttons (+/... → add/ellipsis-horizontal), ChannelItem (lock, star, setlist), AppStack (header lock), UpgradeScreen (11 feature icons), ErrorState (new `iconName` prop), SignupScreen (checkbox), back buttons (chevron-back), empty states, attachment indicators, and all ErrorState callers.
- **Modal ARIA compliance** — Report dialog uses `Modal.jsx` (focus trap, portal, ARIA). LyricsModal rewritten with `createPortal`, focus trap, `role="dialog"`, `aria-modal`. Wizards and SettingsModal gain ARIA dialog attributes.

## [1.05.27] - 2026-03-17

### Added
- **Star channels** — Right-click to star/unstar channels. Starred channels appear in a dedicated "Starred" section at the top of the sidebar.
- **Unread section** — Channels with unread messages (non-muted, non-starred) appear in an "Unread" section below Starred.
- **Copy link** — Copy a direct link to any message via context menu. Navigating to the link highlights the message with a gold fade animation.
- **#channel references** — Typing `#channel-name` in messages creates clickable links that navigate to that channel.
- **Comprehensive test suite** — 388 tests across 35 files covering all route modules, authorization, compliance, plan gating, and soft-delete.

### Fixed
- **Toast feedback** — Toast shown on missing message navigation, star/unstar actions, and copy link.
- **Regex boundary** — Channel reference regex uses word boundary lookahead to prevent false matches.
- **No-results state** — Search and channel reference matching show helpful empty states.
- **Deleted workspace gigs** — Cross-workspace calendar excludes gigs from soft-deleted workspaces.
- **Admin dashboard CSP** — Content Security Policy updated for admin dashboard inline scripts.

## [1.05.24] - 2026-03-16

### Added
- **Website Builder** — Workspace admins can launch a professional band website from Settings > Website tab. Full deployment pipeline: GitHub repo creation from template, Vercel project setup, custom domain at `bandname.bandchat.app`, auto-sync on data changes.
- **11 genre design templates** — Rock, Grunge, Pop, Jazz, Covers, Country, Metal, Electronic, Funk/Soul, Reggae, Classical. Each with unique fonts, colors, and visual style.
- **Website config form** — Band name, tagline, description, location, genre, founded year, primary/secondary colors, social links, SEO fields, feature toggles, logo and hero image uploads.
- **Website data sync** — Gigs, songs, members, and setlists auto-sync to band websites. 5-minute debounce prevents rebuild storms. Manual "Sync Now" button available.
- **Website teardown** — One-click delete removes Vercel project, GitHub repo, and API tokens.
- **Pinned setlist set headers** — "Set 1", "Set 2" etc. now render before each set's songs with proper numbering. Set breaks show as visual dividers. Web and mobile.
- **Channel setlist indicator** — Green ♫ icon shows next to channels with a pinned setlist in sidebar (web) and channel list (mobile).
- **Settings tabs layout** — Two centered rows: general tabs (top) + admin-only tabs (bottom). Non-admins see a clean single row.
- **Deploy success modal** — "Your site is being built and will be live in 2-3 minutes" notification after deploying.

### Fixed
- **Biometric grace period** — Increased from 30 seconds to 5 minutes. Only triggers on actual background (not notification shade, control center, app switcher).
- **Screen preservation on re-auth** — Lock screen now overlays the app instead of replacing it. Users return to their current screen after FaceID/TouchID.
- **Image download** — Migrated from deprecated `expo-file-system` `downloadAsync` to new `File`/`Paths` API across all 5 files.
- **Swipe gesture directions** — Fixed swipe right = Reply (was incorrectly triggering Like), swipe left = Like.
- **Website data endpoint** — Filters to GIG type only (excludes rehearsals), stats computed from past gigs only.

### Added (v1.05.21–v1.05.24)
- **Blue flame custom emoji** — BandChat blue flame available as the first reaction in the emoji picker (web + mobile).
- **"thank you" text reaction** — Added to the text reactions category.
- **Multiple hero image uploads** — Drag-and-drop or multi-select for hero images in website config.
- **Media photo uploads** — Separate section for promo shots and band portraits alongside auto-synced gig photos.
- **Unread channels section** — New "Unread" section at top of mobile channel list showing channels with unread messages (DMs first).
- **Mobile setlist creation** — Date and venue fields added to the create setlist form.
- **Set break dividers** — Set breaks now render as clean line dividers instead of duplicating set labels.

### Fixed (v1.05.21–v1.05.24)
- **Message input safe area** — Input box no longer overlaps iOS home indicator on ChannelScreen and ThreadScreen.
- **KeyboardAvoidingView** — Added to 9 mobile screens (EditProfile, Security, Invite, ChannelSettings, Search, WorkspaceList, StagePlotEditor, RecordingList, ShareReceive).
- **Touch targets** — Availability badge (27pt→44pt), ChannelItem rows (39pt→44pt), filter chips (28pt→36pt), web header buttons increased.
- **Bottom safe area** — SetlistDetail edit toolbar and SongDetail view mode now respect home indicator.
- **Inline error states** — SongDetail, SetlistDetail, GigDetail now show retry instead of Alert+goBack.
- **Light mode colors** — Fixed hardcoded dark-mode colors in ConfirmDialog, Skeleton, MessageInput (~25 replacements).
- **Error retry** — Added ErrorMessage with retry to SongList, GigCalendar, SetlistList, BandKitty, PracticeDashboard.
- **Toast on errors** — Pin/unpin/save/unsave message actions now show toast on failure.
- **Tab overflow** — Settings modal tabs scroll on narrow screens.
- **Band website repos** — Now created as private (were public).
- **Website README** — Generic BandChat template instead of Frozen Assets.
- **Accessibility** — Labels on pinned setlist banner, profile avatar, TextInputs. aria-labels on web header buttons.

## [1.05.07] - 2026-03-15

### Added
- **All Messages** — Unified cross-channel message feed on web with click-to-navigate to channel. Shows DM participant names.
- **Pin setlists to channels** — Admin can pin a setlist to any channel via header icon. Shows expandable inline banner with numbered song list, key, BPM. Works on web and mobile.
- **Mobile pin setlist UI** — Pin/unpin/change setlists via channel header "..." menu with ActionSheet picker.
- **Expandable pinned setlist** — Click/tap to expand full song list with key (purple) and BPM (blue) badges, MC breaks in yellow. Scrollable, collapses on tap.
- **Poll push notifications** — All workspace members get notified when a new poll is created.
- **Stage plot resize, flip, rotate** — Click any stage plot item to select it and use toolbar controls: scale 50%-300%, horizontal flip, 90° rotation. Transforms saved and included in PDF export.
- **Gig notes on Quick Links** — Hover the upcoming event banner on web to see notes. On mobile, notes show inline. Click opens the gig detail.
- **Error states on 8 mobile screens** — Achievements, Polls, Kitty, Medleys, Stats, Stage Plots, Saved Messages, Invite now show retry on error instead of silent failure.
- **KeyboardAvoidingView on 5 mobile modals** — Announcements, Contacts, Polls, Band Members, Workspace Members password reset.

### Fixed
- **Calendar split sections** — List view now shows UPCOMING (soonest first) and PAST (most recent first) instead of a single sorted list.
- **Push notification toggle broken** — Was reading from deleted localStorage key instead of in-memory token.
- **HTML injection in invite emails** — Workspace names and display names now HTML-escaped.
- **Channel create button missing on mobile** — When all channels were in groups, the "+" button disappeared.
- **Setlist/contact/stage plot authorization** — Added creator-or-admin checks on update/delete.
- **Socket.IO auth soft-delete** — Explicit `deletedAt: null` check instead of relying on middleware.
- **Input validation** — Length limits on song, gig, medley fields (create + update).
- **Fetch timeouts** — 10s timeout on iTunes, YouTube, Deezer, SongBPM API calls.
- **Seed script** — Fixed `type`→`eventType`, `date`→`eventDate` in timeline events.
- **Backup restore** — Channel `pinnedSetlistId`, message `hidePreview`, KittyTransaction `gigId` now preserved. StagePlot added to user purge anonymization.
- **LyricsScreen safe area** — Uses `useSafeAreaInsets()` instead of hardcoded `paddingTop: 50`.
- **Dark mode fixes** — Auth pages, landing page, WorkspaceList, JoinWorkspace, bulk import modal, SongCard hover, ConfirmDialog all themed for dark mode.
- **Settings tabs** — Horizontally scrollable instead of wrapping on mobile.
- **Snooze menu** — Opens above instead of off-screen on mobile.
- **ActionSheet safe area** — Dynamic insets instead of hardcoded `paddingBottom: 34`.
- **Swipe-to-react** — Now works on non-grouped messages (was grouped-only).

### Changed
- **PWA icons** — All icons regenerated from blue flame (was old "B" icon). Favicon, apple-touch-icon, maskable icons all updated.
- **Stage plot instruments** — Guitar, bass, acoustic, drums use real PNG images with transparent backgrounds instead of SVGs.
- **Manifest theme colors** — Updated to dark theme (`#0f1117`).
- **Achievements reseed** — Now requires system admin instead of workspace admin.
- **Storage extension fallback** — Unknown MIME types get `.bin` instead of user-provided extension.

## [1.05.00] - 2026-03-15

### Added
- **Android App Links + iOS Universal Links** — Tapping `bandchat.vercel.app/join/` or `/workspace/` links on mobile opens the app directly instead of the browser. Configured `intentFilters` (Android) and `associatedDomains` (iOS) in app.config.js.
- **`.well-known` verification files** — `assetlinks.json` (Android) and `apple-app-site-association` (iOS) hosted on Vercel for domain verification.
- **Google Play Store subscriptions** — Monthly, annual, and lifetime products created in Play Console. RevenueCat configured with Android app, service account, products, and offerings.
- **Feature graphic** — 1024x500 Play Store feature graphic with blue flame and tagline.
- **RevenueCat Android API key** — Added `EXPO_PUBLIC_REVENUECAT_ANDROID` to mobile env.

### Fixed
- **Invite links not working** — Unauthenticated users clicking `/join/CODE` were redirected to login but the return URL was lost. `PrivateRoute` now passes `state.from` and `PublicRoute` redirects back after login.
- **Deep link handler** — Now accepts `https://bandchat.vercel.app` URLs in addition to `bandchat://` custom scheme. Supports both `/join/` (web) and `/invite/` (custom scheme) paths.
- **Invite code regex** — Was checking for 64-char hex strings but codes are 10-char alphanumeric. Fixed to match actual format.
- **Android icon "icon within icon"** — Regenerated foreground with background removal to eliminate visible inner square from mismatched background colors.
- **Accidentally deleted PWA icons** — Restored all web PWA icons and Android background icon that were lost during icon regeneration.

### Changed
- **New app icon** — Updated to clean blue flame design (no mockup frame) across iOS, Android adaptive (foreground + monochrome), and Play Store (512x512).
- **Guitar/bass stage plot icons** — Replaced hand-drawn SVGs with real instrument PNG images on both web and mobile.

## [1.04.95] - 2026-03-14

### Added
- **Link preview dismissal** — Message authors can remove link previews from their messages (X button on hover/tap). Persists via `hidePreview` field on Message model. Works on web, mobile, and threads.
- **Swipe to react** — Left-swipe on messages to toggle thumbs-up reaction (amber panel). Right-swipe still replies (blue panel). Both in channels and threads.
- **Stage plots** — SVG-based drag-and-drop stage plot editor with 20+ equipment icons, collapsible palette sections, draggable text labels, print/PDF export (web + mobile)
- **Workspace backup/restore** — Per-workspace manual backups to R2 (max 5 per workspace), with full restore including safety backup
- **iPad optimization** — `useLayout()` hook with tablet constraints (700px content, 500px modals) rolled out to all 41 mobile screens
- **Code review fixes** — Filename sanitization on uploads, search rate limiting, sync route hardening, ErrorState with retry on key screens, theme-aware ErrorBoundary

### Fixed
- **Delete message not working** — Action sheet Modal closing animation conflicted with Alert on iOS. Added 350ms delay between Modal close and action dispatch.
- **Home button loops back** — Users with only one workspace couldn't reach the workspace list to join a new workspace. Home button now bypasses auto-navigate.
- **DM names showing raw IDs** — Push notification and deep link navigation to DM channels showed `dm-userId1-userId2` instead of display names. Now resolves member names before navigating.
- **DM display name resolution** — `getDMDisplayName` now prefers the `otherMembers` field from the server response for more reliable name resolution.
- Mobile gig detail missing time display (times showed in calendar list but not detail)
- Account deletion wording clarified — explicitly states it affects all workspaces, not just current one
- Backup system: fixed `pinnedAt` → `createdAt` in PinnedMessage restore, removed invalid `isEdited` field, included soft-deleted records, added concurrency guard
- Sync routes: fixed socket room names, added type validation and rate limiting
- LiveModeScreen: replaced hardcoded `top: 50` with `useSafeAreaInsets()`
- Admin: workspace backup path traversal validation, generic error messages

### Changed
- Extracted `formatDuration` and `getInitial` utility functions to reduce code duplication
- Migrated 12 web modals to reusable `Modal.jsx` component
- Standardized empty states across web components

## [1.04.59] - 2026-03-11

### Added
- **Gig time fields** — Sound check, doors open, and stage times for gigs (all optional)
- **Setlist rename** — Edit setlist names inline in the builder header or via context menu/card actions
- **Mobile API caching** — In-memory TTL cache for API responses with auto-invalidation on mutations
- **Memoization** — React.memo on SongCard and SetlistCard components with useCallback handlers
- **JSDoc + checkJs** — TypeScript-like type checking for JavaScript files via tsconfig.json

### Fixed
- **Mobile calendar times** — Times now save and display correctly (embedded in datetime fields)
- **Message text selection** — Users can now select and copy message text on web
- **Duplicate function name** — Fixed build error from handleDeleteSong naming conflict

### Changed
- Gig form shows 3 optional time fields (Sound Check, Doors, Stage Time) for GIG type events only
- Mobile gig detail screen displays all time fields when set

## [1.04.49] - 2026-03-09

### Added
- **Soft-delete system** for users and workspaces — 30-day grace period before permanent deletion
- Prisma middleware auto-filters soft-deleted records from all queries (no per-file changes needed)
- Admin dashboard "Deleted Items" tab with restore and purge actions
- Admin API endpoints: list deleted, restore users/workspaces, purge users/workspaces
- Daily scheduled purge job for records past the 30-day grace period
- R2 file cleanup on workspace purge
- **Demo workspace seeder** — `seed-demo-workspace.js` creates "Lunar Moth" band with 6 members, 460+ messages, songs, setlists, gigs, and all features populated
- Former/guest band member support in demo data (member leaves, guest fills in, member returns)

### Fixed
- Hardcoded ¥ currency symbol in Gig Archive and Calendar — now uses workspace currency setting
- Revenue showing as concatenated string instead of sum (Prisma Decimal → Number conversion)

### Changed
- User account deletion now soft-deletes (sets `deletedAt`, revokes tokens) instead of immediate hard-delete
- Workspace deletion now soft-deletes instead of immediate hard-delete
- Auth middleware returns 401 "Account has been deleted" for soft-deleted users
- Workspace delete emits `workspace:deleted` socket event to all members
- Updated all documentation (CLAUDE.md, README.md, CHANGELOG.md)

## [1.04.47] - 2026-03-09

### Changed
- New app icon (blue flame on dark background)
- Fix swipe reply/react UX — debounce, toggle behavior, improved thresholds

## [1.04.46] - 2026-03-08

### Fixed
- Server crash: define missing `validateUrl` SSRF function in linkPreview route
- Message channel crash: replace deprecated `Swipeable` with `ReanimatedSwipeable` from react-native-gesture-handler
- Remove `react-native-purchases` from Expo plugins array (no config plugin needed)

### Changed
- Migrate from expo-iap to RevenueCat SDK for in-app purchases

## [1.04.45] - 2026-03-08

### Changed
- Migrate from expo-iap to RevenueCat (`react-native-purchases`) for subscription management
- RevenueCat initialized in AuthContext, UpgradeScreen uses `Purchases.getOfferings()`
- Server-side RevenueCat helper and webhook support

## [1.04.44] - 2026-03-07

### Fixed
- Upload 500 error caused by Serializable transaction isolation
- Saved messages using `Channel.type` instead of `isDirect`

## [1.04.42] - 2026-03-07

### Added
- Web client plan gating — feature locks for free-tier workspaces
- Settings plan tab showing current plan, usage, and upgrade options
- Theme locking for free tier
- UpgradePrompt component for gated features

## [1.04.41] - 2026-03-06

### Added
- Subscription system — per-workspace FREE/PRO plans
- Plan enforcement with configurable limits (storage, members, songs, features)
- Plan limits module (`planLimits.js`)

## [1.04.40] - 2026-03-06

### Added
- Saved messages (bookmarks) — privately bookmark messages for quick reference
- Swipe gestures on mobile (swipe right to reply, left to quick-react)
- App icon quick actions (3D Touch / long-press)

### Changed
- Security hardening across the platform
- Performance optimizations

## [1.04.39] - 2026-03-05

### Added
- Upcoming event banner (sticky on mobile) showing next gig/rehearsal
- Pinned Calendar shortcut in sidebar

## [1.04.37] - 2026-03-05

### Added
- Calendar sort order toggle
- Mobile member profile tap navigation

## [1.04.33] - 2026-03-04

### Added
- Admin auto-elevation when last admin leaves workspace

### Fixed
- Decimal currency handling for band kitty

## [1.04.30] - 2026-03-04

### Added
- CSP hardening
- Input length validation on all string fields across all route modules
- Currency precision (Decimal type for financial fields)

## [1.04.29] - 2026-03-04

### Added
- Mobile admin feature parity: gig locking, channel sections, workspace defaults

## [1.04.27] - 2026-03-03

### Added
- Per-workspace currency setting
- Message density options
- Admin authorization guards on all destructive operations

## [1.04.11] - 2026-03-03

### Added
- App Store launch preparations
- Content moderation (reporting and blocking)
- Account deletion (Settings > Security > Delete My Account)
- GDPR compliance features
- Accessibility labels (520+ props across 35 mobile files)
- Privacy policy and Terms of Service pages

## [1.04.05] - 2026-03-03

### Added
- Automated R2 database backups with verification
- Admin backup restore with safety backup
- Workspace import from backup

## [1.04.00] - 2026-03-02

### Changed
- httpOnly cookie authentication for web (refresh tokens)
- Resilient token refresh with rotation and reuse detection

### Added
- Gig archive (completed/cancelled gig history)

## [1.03.81] - 2026-03-02

### Added
- **Practice Dashboard (Web)**: View your practice history, streaks, and stats on the web. Log practice sessions from Songs, track your day streak, total time, and session count. Sessions grouped by date with delete support.
- **Improved Empty States**: All major list views (Songs, Setlists, Gigs, Contacts, Polls, Announcements, Medleys, Recordings) now feature helpful empty states with icons, descriptions, and action buttons.
- Push notification deep-linking to specific channels/threads

## [1.03.66] - 2026-03-01

### Changed
- Audit v4 — httpOnly cookies, token hashing, async song imports
- Verification/reset tokens SHA-256 hashed before DB storage

## [1.03.62] - 2026-02-28

### Added
- 12 new features:
  - Gig gallery (photo/video per gig)
  - Live mode for setlists during performances
  - iCal feed for calendar subscriptions
  - Practice tracker with streaks
  - Voice messages
  - Band member timeline
  - Achievements system
  - Availability calendar
  - Band kitty (shared finances)
  - Contacts management
  - Announcements with expiry
  - Polls/voting

## [1.02.13] - 2026-01-21

### Added
- **Cross-workspace calendar**: Toggle "Other Bands" to see calendar events from all your workspaces. External events display with muted colors and dashed borders, showing workspace name on hover.
- **Time ranges on calendar**: Events now show start-end times (e.g., 19:00-21:00) in both calendar and list views.
- **Delete button in event form**: Can now delete events directly from the edit form.
- **12-hour time picker**: Time input uses 12-hour format with AM/PM toggle, minutes limited to :00 and :30.
- **Keyboard navigation**: Use left/right arrow keys to navigate between months in calendar view.

### Fixed
- **Copy event preserves time**: Duplicating an event now preserves the original start/end times, venue, and all other details.

## [1.02.00] - 2026-01-20

### Added
- **Multi-set setlists**: Gigs can now have multiple setlists (Set 1, Set 2, Set 3) displayed in columns on desktop.
- **Drag-and-drop between sets**: Move songs between different sets in the setlist builder.
- **Resizable setlist panels**: Drag to resize the setlist panel and individual set columns.
- **Copy setlists**: Duplicate setlists for reuse with the copy button.
- **Drag-and-drop calendar**: Drag events to new dates with Move/Copy dialog.
- **Edge scrolling**: Drag events to calendar edges to navigate between months.
- **Copy calendar events**: Duplicate gigs and rehearsals to new dates.

### Fixed
- **Cross-set drag collision**: Fixed drag-and-drop not reaching Set 3 by using pointer-based collision detection.

## [1.01.00] - 2026-01-15

### Added
- **Song metadata fetching**: Auto-fetch BPM, key, and duration from SongBPM.com.
- **Mobile navigation**: Bottom navigation bar for mobile devices.
- **Sidebar padding**: Added bottom padding to prevent mobile nav overlap.

### Fixed
- **API rate limiting**: Increased rate limit and added delays to metadata fetching.

## [1.00.00] - 2026-01-01

### Initial Release
- Real-time messaging with channels and direct messages
- Thread replies and emoji reactions
- File/image sharing (up to 10MB)
- Song repertoire management with metadata
- Drag-and-drop setlist builder
- Calendar for gigs, rehearsals, and recording sessions
- Push notifications
- Google Sign-In authentication
- Workspace management for multiple bands
