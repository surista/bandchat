/**
 * Release notes shown in the "What's new" dialog (auto-opens once per
 * post-update launch) and the Settings → About BandChat entry.
 *
 * Keep entries short and user-facing — this is a summary, not the full
 * CHANGELOG.md prose. Omit versions with no user-visible changes (e.g.
 * security-only patches, no-op redeploys). Order: newest first.
 *
 * Keep this file in sync with client/src/data/releaseNotes.js — they must
 * have identical content. (Duplication is intentional; see ADR in the
 * v1.07.11 commit message for the trade-off discussion.)
 *
 * Each entry: { version, date, items: [{ kind, text }] }
 *   kind: 'added' | 'fixed' | 'changed' | 'security'
 */

export const RELEASE_NOTES = [
  {
    version: '1.08.18',
    date: '2026-12-15',
    items: [
      { kind: 'added', text: 'A "Waiting for you" list at the top of the channel list shows announcements to acknowledge, polls to vote in and Scheduler dates to answer. Tap one to go straight to it.' },
      { kind: 'added', text: 'Announcements, Polls and Scheduler in the Band menu show a red count while something there still needs you.' },
    ],
  },
  {
    version: '1.08.17',
    date: '2026-12-13',
    items: [
      { kind: 'fixed', text: 'Web: availability no longer shows one day early in timezones behind UTC, such as the Americas.' },
    ],
  },
  {
    version: '1.08.16',
    date: '2026-12-13',
    items: [
      { kind: 'added', text: 'Mobile: mark your availability for any date. Open Calendar and tap "My availability" to see a month view, set your answer, and see what the rest of the band has said.' },
      { kind: 'added', text: 'Setlists can be attached to rehearsals, recordings and other calendar entries, not only gigs.' },
      { kind: 'added', text: 'Mobile: choose an event\'s setlists when creating or editing it.' },
      { kind: 'changed', text: 'Changing a gig to another event type no longer deletes its setlist.' },
    ],
  },
  {
    version: '1.08.15',
    date: '2026-12-11',
    items: [
      { kind: 'fixed', text: 'Web: the setlist on a calendar entry now opens the setlist. Use "Open" next to it in the event, or click its name on the calendar list.' },
    ],
  },
  {
    version: '1.08.14',
    date: '2026-12-11',
    items: [
      { kind: 'added', text: 'Admins can make an existing channel private (or public again). On web, open the channel\'s members panel; on mobile, open channel settings. Messages and current members are kept.' },
      { kind: 'changed', text: '"Remove member" now appears only in private channels. Public channels are open to everyone in the workspace, so removing someone there never lasted.' },
    ],
  },
  {
    version: '1.08.13',
    date: '2026-12-07',
    items: [
      { kind: 'fixed', text: 'Web: opening a channel shows the latest message again instead of jumping back to older messages.' },
    ],
  },
  {
    version: '1.08.12',
    date: '2026-12-07',
    items: [
      { kind: 'fixed', text: 'Mobile: Back from a workspace now always returns to the list of workspaces, including after opening the app from a notification.' },
    ],
  },
  {
    version: '1.08.11',
    date: '2026-12-07',
    items: [
      { kind: 'security', text: 'Workspace exports no longer include other members\' direct messages or private channels you are not in.' },
      { kind: 'security', text: 'Admins can no longer set a member\'s password. "Reset Password" now emails the member a reset link.' },
      { kind: 'security', text: 'Band website: a new contact email must be confirmed from a link we send to it before website messages are delivered there.' },
      { kind: 'fixed', text: 'Band website: redeploying no longer reverses a changed site address.' },
    ],
  },
  {
    version: '1.08.10',
    date: '2026-12-07',
    items: [
      { kind: 'added', text: 'Scheduler: after you pick a date, you can add it straight to the calendar. The new-event form opens with the title and date already filled in.' },
    ],
  },
  {
    version: '1.08.09',
    date: '2026-12-07',
    items: [
      { kind: 'changed', text: 'Scheduler (mobile): the proposer and admins now have a "Pick this date" button under each date, so you no longer have to scroll back up to the ⋯ menu to choose one.' },
    ],
  },
  {
    version: '1.08.08',
    date: '2026-12-05',
    items: [
      { kind: 'added', text: 'Band website: admins can now change the site\'s address (Website settings → Change address). The old address keeps working and redirects to the new one.' },
    ],
  },
  {
    version: '1.08.07',
    date: '2026-12-05',
    items: [
      { kind: 'added', text: 'Settings → Support now has two contacts: "Questions about your band" goes to your workspace admins (by email, or a direct message if no email is set), and "Questions about BandChat" goes to BandChat support.' },
      { kind: 'added', text: 'Admins can set a workspace contact email under Workspace defaults.' },
    ],
  },
  {
    version: '1.08.06',
    date: '2026-12-04',
    items: [
      { kind: 'fixed', text: 'Band website: song requests now reach the contact email in your website settings. Press Upgrade Template to update your site.' },
      { kind: 'changed', text: 'Band website: the "Request a Song!" button only shows when Song Requests is switched on in your website settings.' },
    ],
  },
  {
    version: '1.08.05',
    date: '2026-12-04',
    items: [
      { kind: 'fixed', text: 'Band website: contact form messages now reach the contact email in your website settings, and line breaks in the band description are kept. Press Upgrade Template to update your site.' },
    ],
  },
  {
    version: '1.08.04',
    date: '2026-12-04',
    items: [
      { kind: 'added', text: 'Mobile: touch and hold a photo or other attachment on a calendar event to remove it (your own uploads, or any if you are an admin).' },
    ],
  },
  {
    version: '1.08.03',
    date: '2026-12-02',
    items: [
      { kind: 'added', text: 'Band website: the Stats page now shows your top five most-played songs. Press Upgrade Template to update your site.' },
    ],
  },
  {
    version: '1.08.02',
    date: '2026-12-01',
    items: [
      { kind: 'fixed', text: 'Band website: gig stats now show the right longest set and running times (they were all showing 0 minutes). Press Sync to update your site.' },
    ],
  },
  {
    version: '1.08.01',
    date: '2026-12-01',
    items: [
      { kind: 'fixed', text: 'Calendar and Gig Archive now stay in step: changing a gig\'s venue, date or name in one updates the other.' },
    ],
  },
  {
    version: '1.08.00',
    date: '2026-12-01',
    items: [
      { kind: 'fixed', text: 'Band website: the "Upgrade Template" button no longer fails with an error, and upgrades are much quicker.' },
    ],
  },
  {
    version: '1.07.99',
    date: '2026-12-01',
    items: [
      { kind: 'fixed', text: 'Band website: a gig page now shows the lineup you set under "Who Played" in the Gig Archive (including guests), and the venue from the Gig Archive. Press Sync to update your site.' },
    ],
  },
  {
    version: '1.07.98',
    date: '2026-12-01',
    items: [
      { kind: 'fixed', text: 'Scheduler (web): adding lots of dates no longer pushes the Save button off the screen — the dates scroll and the buttons stay put.' },
    ],
  },
  {
    version: '1.07.97',
    date: '2026-12-01',
    items: [
      { kind: 'added', text: 'Scheduler: whoever proposed an item can now edit it — change the title, details or dates. Answers on dates you leave alone are kept.' },
    ],
  },
  {
    version: '1.07.96',
    date: '2026-12-01',
    items: [
      { kind: 'added', text: 'Scheduler: if someone has proposed dates and you have not answered yet, a reminder now shows at the top of the channel list when you open the app.' },
    ],
  },
  {
    version: '1.07.95',
    date: '2026-12-01',
    items: [
      { kind: 'added', text: 'Scheduler (Band → Music): propose an event with a few possible dates, and everyone answers yes, maybe or no on each one. Whoever proposed it can then pick the date.' },
    ],
  },
  {
    version: '1.07.94',
    date: '2026-12-01',
    items: [
      { kind: 'changed', text: 'Web: private notes in the setlist editor are hidden by default. Use "Show notes" at the top of the setlist to bring them back.' },
    ],
  },
  {
    version: '1.07.93',
    date: '2026-12-01',
    items: [
      { kind: 'added', text: 'Setlists: play a song twice in a night — use the copy button on a song in the setlist editor to add it again.' },
    ],
  },
  {
    version: '1.07.90',
    date: '2026-12-01',
    items: [
      { kind: 'added', text: 'Setlists: add a "~ Encore ~" line to mark where the encore starts.' },
      { kind: 'fixed', text: 'Web: a set break can be removed with the ✕ beside the set heading.' },
    ],
  },
  {
    version: '1.07.87',
    date: '2026-11-30',
    items: [
      { kind: 'fixed', text: 'Web: the react / reply / pin buttons that appear when you hover a message stay next to it on wide screens.' },
    ],
  },
  {
    version: '1.07.85',
    date: '2026-11-30',
    items: [
      { kind: 'changed', text: 'Printed setlists centre each set\'s songs under its SET heading.' },
    ],
  },
  {
    version: '1.07.84',
    date: '2026-11-30',
    items: [
      { kind: 'fixed', text: 'Band Kitty: changing the fee on a completed gig updates its kitty entry, and a negative fee is recorded as an expense.' },
      { kind: 'fixed', text: 'Band Kitty: entries linked to a gig can be deleted.' },
    ],
  },
  {
    version: '1.07.83',
    date: '2026-11-28',
    items: [
      { kind: 'added', text: 'Paste images into a message: on the web paste straight into a channel or thread, on mobile tap the attach button and choose Paste Image.' },
      { kind: 'fixed', text: 'Mobile: if Face ID or fingerprint unlock fails, you can unlock with your phone passcode instead of having to sign out.' },
    ],
  },
  {
    version: '1.07.82',
    date: '2026-11-28',
    items: [
      { kind: 'added', text: 'Mobile: admins can link a band member to their BandChat account, and set when they joined and left the band.' },
      { kind: 'fixed', text: 'Mobile: instruments are saved when adding or editing a band member.' },
    ],
  },
  {
    version: '1.07.81',
    date: '2026-11-28',
    items: [
      { kind: 'fixed', text: 'A band website shows "Building…" until it is actually live, instead of saying Active too early.' },
    ],
  },
  {
    version: '1.07.80',
    date: '2026-11-26',
    items: [
      { kind: 'fixed', text: 'Messages written while offline are no longer sent twice.' },
      { kind: 'fixed', text: 'Unread badges keep updating for channels you have already opened, and the app reconnects by itself after losing its connection.' },
      { kind: 'fixed', text: 'Tapping a notification opens the right place, including when the app was closed.' },
      { kind: 'fixed', text: 'Events that finish after midnight are saved and shown correctly.' },
      { kind: 'fixed', text: 'Amounts typed with a comma (12,50 or 1,500) are saved correctly in the band kitty and event pay.' },
      { kind: 'fixed', text: 'Opening the app with no connection no longer shows the login screen.' },
      { kind: 'fixed', text: 'Invite links opened before signing in are remembered after you log in or sign up.' },
      { kind: 'fixed', text: 'Android: going back while filling in a contact, band member, announcement or poll asks before discarding it.' },
      { kind: 'fixed', text: 'iPhone: the event time picker stays open while you set the hour and the minutes.' },
      { kind: 'fixed', text: 'Recordings and voice messages play even when the iPhone ring switch is off.' },
      { kind: 'fixed', text: 'Admins can remove members and reset passwords again.' },
      { kind: 'fixed', text: 'The stage plot editor tells you when a change could not be saved.' },
      { kind: 'fixed', text: 'Login and sign-up screens are readable in light mode.' },
    ],
  },
  {
    version: '1.07.79',
    date: '2026-11-20',
    items: [
      { kind: 'fixed', text: 'Android: push notifications now work.' },
      { kind: 'fixed', text: 'Android: the keyboard no longer covers text fields and buttons in forms and pop-ups, including sign-up, settings and band forms.' },
      { kind: 'fixed', text: 'Android: buttons and list items are no longer hidden behind the navigation bar.' },
      { kind: 'fixed', text: 'Android: monthly and annual Pro subscriptions can be purchased, and Pro members can manage their subscription from the app.' },
      { kind: 'added', text: 'Android: share photos from other apps straight into a BandChat channel.' },
      { kind: 'added', text: 'Going back while editing an event, song, medley, recording or venue now asks before discarding your changes.' },
      { kind: 'added', text: 'Voice messages have clear Discard and Send buttons while recording.' },
      { kind: 'fixed', text: 'Admins can long-press members again to promote, reset passwords or remove them.' },
      { kind: 'fixed', text: 'Android: "Open in Calendar" subscribes through Google Calendar, and adding gig or venue photos no longer needs photo-library permission.' },
      { kind: 'changed', text: 'Notification settings now tell you when notifications are switched off in your phone’s settings.' },
    ],
  },
  {
    version: '1.07.78',
    date: '2026-11-20',
    items: [
      { kind: 'added', text: 'After jumping to an older message, newer messages load as you scroll down, and a "Jump to latest" button takes you back to the present.' },
      { kind: 'fixed', text: 'Setlist dates linked to a gig now show on the correct day in every time zone.' },
      { kind: 'fixed', text: 'Signup: a failed attempt now gives you a fresh security check instead of getting stuck. On mobile, a failed check shows an error with Try Again.' },
      { kind: 'fixed', text: 'Web: video and recording previews, video downloads and the Audio Analyzer work again.' },
      { kind: 'fixed', text: 'Editing a tentative event now updates its card in the channels it was posted to.' },
      { kind: 'fixed', text: 'Mobile: the new setlist sheet no longer sits under the status bar on Android, and can be swiped down to close on iOS.' },
      { kind: 'changed', text: 'Mobile: replies from blocked users are hidden in inline thread replies.' },
    ],
  },
  {
    version: '1.07.77',
    date: '2026-11-16',
    items: [
      { kind: 'fixed', text: 'iOS: pinned messages now show in the Pinned Messages list (they were hidden behind the header). Same fix for Saved Messages, Activity and Workspace Members.' },
      { kind: 'added', text: 'Mobile: a pin icon with a count appears in the channel header when a channel has pinned messages — tap it to open them.' },
      { kind: 'changed', text: 'Mobile: pinning or unpinning a message now confirms with a toast and haptic, and Pinned Messages supports pull-to-refresh.' },
    ],
  },
  {
    version: '1.07.76',
    date: '2026-11-13',
    items: [
      { kind: 'changed', text: 'Building a setlist on mobile is much faster: the song picker stays open so you can add songs one after another, and a new setlist opens straight into it.' },
      { kind: 'changed', text: 'New setlists on mobile use a proper date picker, and you can now change a setlist’s date later from Edit Details.' },
      { kind: 'added', text: 'The venue field suggests your band’s saved venues as you type.' },
      { kind: 'fixed', text: 'Setlist dates no longer show a day early in some time zones, on web and mobile.' },
      { kind: 'fixed', text: 'Exported setlist PDFs on mobile now show the setlist’s date instead of today’s.' },
    ],
  },
  {
    version: '1.07.75',
    date: '2026-11-13',
    items: [
      { kind: 'changed', text: 'If you’re in more than one band, notifications now say which band they’re from (on iPhone, as a subtitle under the sender).' },
      { kind: 'fixed', text: 'You no longer get notifications from a band you’ve left.' },
    ],
  },
  {
    version: '1.07.63',
    date: '2026-10-11',
    items: [
      { kind: 'added', text: 'New "Expand replies inline" setting shows thread replies indented right under the message in the channel, in addition to the thread view — off by default.' },
    ],
  },
  {
    version: '1.07.62',
    date: '2026-10-11',
    items: [
      { kind: 'fixed', text: 'Clicking a thread-reply notification in Activity or All Messages now actually opens the thread and jumps to the reply, instead of just switching to the channel.' },
      { kind: 'fixed', text: 'Opening an older thread from a notification no longer silently fails to open if the original message had scrolled out of the channel’s loaded history.' },
    ],
  },
  {
    version: '1.07.61',
    date: '2026-10-08',
    items: [
      { kind: 'added', text: 'Tentative gigs: when creating a new gig, mark it as "Tentative" and pick which channels should hear about it — it posts an announcement card into just those channels instead of the whole calendar. An admin can then Confirm (the card updates to show it’s locked in) or Reject (the card is removed from those channels) right from the gig.' },
    ],
  },
  {
    version: '1.07.60',
    date: '2026-10-07',
    items: [
      { kind: 'fixed', text: 'Fixed the browser/device back button no longer returning to the workspace list after opening a push notification or a shared channel link — it could silently stop working for the rest of your session.' },
    ],
  },
  {
    version: '1.07.59',
    date: '2026-10-07',
    items: [
      { kind: 'fixed', text: 'Fixed the "Subscribe to Calendar" link not working the first time a band set it up — it was generated with an invalid token, so calendar apps couldn’t sync to it.' },
    ],
  },
  {
    version: '1.07.58',
    date: '2026-10-05',
    items: [
      { kind: 'fixed', text: 'Band website: a gig’s lineup now shows who actually played that show (including a fill-in musician), instead of always showing the band’s current full roster.' },
    ],
  },
  {
    version: '1.07.57',
    date: '2026-10-05',
    items: [
      { kind: 'fixed', text: 'Mobile: fixed a crash when opening Songs.' },
      { kind: 'added', text: 'Mobile: added a "Search this channel" button next to a channel’s menu.' },
      { kind: 'fixed', text: 'Tapping a search result now jumps straight to the actual message and briefly highlights it, instead of just opening the channel.' },
      { kind: 'fixed', text: 'Fixed song attachments sometimes being rejected on upload even though the app said they were an acceptable size.' },
    ],
  },
  {
    version: '1.07.56',
    date: '2026-09-14',
    items: [
      { kind: 'added', text: 'Exporting a stage plot to PDF is now available directly from the stage plot list, not just from inside the editor.' },
      { kind: 'fixed', text: 'Fixed the floating split-view button covering header controls in Band view.' },
    ],
  },
  {
    version: '1.07.55',
    date: '2026-09-09',
    items: [
      { kind: 'fixed', text: 'Mobile: video attachment controls in chat now work reliably every time. The earlier fix helped but didn’t fully close the gap — videos no longer share a touch area with swipe-to-reply/long-press-to-react at all, which is what was causing the inconsistency.' },
      { kind: 'added', text: 'You can now download a video attached directly to a chat message — long-press it (mobile) or hover it (web) for a Download option, the same way images already worked.' },
    ],
  },
  {
    version: '1.07.54',
    date: '2026-09-06',
    items: [
      { kind: 'fixed', text: 'Mobile: fixed a crash when tapping a "replied to a thread" notification in Activity.' },
      { kind: 'fixed', text: 'Mobile: Band Kitty balances now show a minus sign when overdrawn instead of looking positive.' },
      { kind: 'fixed', text: 'Mobile: tapping a video, audio, or link attachment on a gig now opens it — previously only photos responded.' },
      { kind: 'fixed', text: 'Mobile: exported stage plot PDFs now match the layout you actually arranged, instead of clustering everything in one corner.' },
      { kind: 'fixed', text: 'Mobile: Band Members, Announcements, Contacts, Venues, and Timeline no longer show a full error screen after a brief connection hiccup if they already had data loaded.' },
      { kind: 'fixed', text: 'Mobile: playing a song or recording’s audio now pauses any other audio playing elsewhere in the app, matching voice messages.' },
      { kind: 'fixed', text: 'Mobile: uploads (photos, videos, audio) no longer fail outright if your session needed a routine refresh mid-upload.' },
      { kind: 'fixed', text: 'Mobile: closing a poll now asks for confirmation, since it’s permanent and affects everyone in the workspace.' },
      { kind: 'fixed', text: 'Mobile: a handful of touch targets and missing VoiceOver labels across chat, settings, and band screens.' },
    ],
  },
  {
    version: '1.07.53',
    date: '2026-09-06',
    items: [
      { kind: 'fixed', text: 'Mobile: fixed video attachments in chat — the play/pause and scrubber controls appeared but didn’t respond to taps. The swipe-to-reply and long-press-to-react gestures on the message were swallowing the touch before the video’s own controls could see it.' },
    ],
  },
  {
    version: '1.07.52',
    date: '2026-09-05',
    items: [
      { kind: 'fixed', text: 'Web: fixed being forced to log in again after a refresh when BandChat was open in more than one browser tab — refreshing your session in one tab was silently invalidating the others.' },
    ],
  },
  {
    version: '1.07.51',
    date: '2026-09-05',
    items: [
      { kind: 'fixed', text: 'Setlists for a gig that hasn’t happened yet no longer show up on your band website or on a public show page shared ahead of the gig — the songs now appear once the show is marked completed.' },
    ],
  },
  {
    version: '1.07.50',
    date: '2026-09-04',
    items: [
      { kind: 'fixed', text: 'Web: the new Setlist print/export preview (added in the last update) wasn’t actually visible — the page thumbnail could collapse to almost nothing. It now shows properly.' },
    ],
  },
  {
    version: '1.07.49',
    date: '2026-09-04',
    items: [
      { kind: 'added', text: 'Web: Setlist Print / Export now opens a preview first, with a −/+ button to size the text up or down a point at a time before you print or download — no more squinting at a fixed size.' },
    ],
  },
  {
    version: '1.07.48',
    date: '2026-09-02',
    items: [
      { kind: 'fixed', text: 'Web: setlist PDF/Word export — the printed set start and end times now match what’s shown in the app. They were computed two different ways and could disagree by several minutes.' },
    ],
  },
  {
    version: '1.07.47',
    date: '2026-08-24',
    items: [
      { kind: 'fixed', text: 'Login reliability: a stale background token refresh could occasionally sign you right back out immediately after logging in.' },
    ],
  },
  {
    version: '1.07.45',
    date: '2026-08-23',
    items: [
      { kind: 'fixed', text: 'Printed setlists: one long personal note no longer shrinks every song title on the page. A note now costs a little height instead of the whole sheet\u2019s type size, so a short set still prints big.' },
      { kind: 'fixed', text: 'Printed setlists: the time range in the header now agrees with the per-set times printed in the columns.' },
      { kind: 'fixed', text: 'Live Mode: MC sections with no set length show their time again instead of a blank \u2014 auto-advance was already using 30 seconds for them.' },
      { kind: 'changed', text: 'Live Mode: auto-advance now shows a countdown and buzzes 5 seconds before it flips the page, so it no longer changes under you with no warning. It also catches up correctly if your phone locks mid-set.' },
      { kind: 'changed', text: 'Live Mode: easier to read on a dark stage \u2014 stronger contrast throughout, a bigger MC/break countdown, and the counter no longer sits under the home indicator. Auto-advance is announced to VoiceOver and TalkBack.' },
      { kind: 'added', text: 'MC section length is now editable. Tap the duration on mobile, or pick it from the dropdown on web \u2014 previously the only way to change it was to delete the section and add it back.' },
      { kind: 'added', text: 'Mobile: your personal setlist notes now appear on printed and shared setlists, matching the web export.' },
    ],
  },
  {
    version: '1.07.44',
    date: '2026-08-10',
    items: [
      { kind: 'changed', text: 'Catching up: this entry covers v1.07.27 through v1.07.44, which shipped without release notes. Highlights below.' },
      { kind: 'added', text: 'Every emoji picker now leads with the emojis you actually use most, on both web and mobile.' },
      { kind: 'added', text: 'Printed setlists are laid out for reading off the floor: a single-line header instead of five stacked rows, and song type sized to fill the page rather than fixed \u2014 short sets print large, long ones still fit on one page.' },
      { kind: 'changed', text: 'MC sections now default to 30 seconds instead of 60. Existing sections keep whatever length they were saved with.' },
      { kind: 'added', text: 'Mobile: setlists gained the short/full song name toggle web already had, and it now applies to the PDF export too.' },
      { kind: 'added', text: 'Web: the main sidebar sections (Channels / Direct Messages / Band) can be reordered, and the order follows you across workspaces.' },
      { kind: 'fixed', text: 'Opening a channel with unread messages now takes you to the first unread one, instead of the bottom of the loaded page or a stale position from a previous visit.' },
      { kind: 'fixed', text: 'Web: signing in no longer bounced you straight back to the login page, and your session survives a page refresh without asking for your password again.' },
      { kind: 'fixed', text: 'Mobile: fixed a crash on every app launch, and a bug where tapping an image opened a black screen until you rotated the phone.' },
      { kind: 'fixed', text: 'Mobile: the full-screen image viewer now rotates with your device, and saving a photo to your library works reliably instead of occasionally producing a file your gallery would not open.' },
      { kind: 'fixed', text: 'Web: message text can be selected again, and right-clicking a link or a selection now gives you the browser\u2019s own menu (Copy, Open in new tab) rather than suppressing it.' },
      { kind: 'fixed', text: 'Web: links, embeds, formatting and code blocks now render inside thread replies \u2014 they previously showed as plain text while the same message looked right in the channel.' },
      { kind: 'fixed', text: 'Public show pages now load. They had been failing on every request since the feature launched in v1.06.85.' },
      { kind: 'fixed', text: 'Setlist song counts no longer include MC sections and set breaks \u2014 a 7-song setlist with 4 MC breaks was reporting 11 songs.' },
      { kind: 'fixed', text: 'Photos taken in landscape no longer show sideways thumbnails in the message list.' },
      { kind: 'fixed', text: 'Your settings \u2014 themes, collapsed groups, sidebar preferences \u2014 now sync reliably across your devices, including clearing one.' },
      { kind: 'security', text: 'Your band\u2019s per-gig fee is no longer included in the data feed sent to public band websites.' },
      { kind: 'security', text: 'File uploads are now always attributed to a workspace and checked against its storage quota, and several vulnerable dependencies were patched.' },
    ],
  },
  {
    version: '1.07.26',
    date: '2026-06-21',
    items: [
      { kind: 'added', text: 'Channel groups (folders) can now be sorted three ways: A→Z, Z→A, or Custom. Tap the small sort indicator next to the group expand arrow to switch. Per-device — set your own preference on each device.' },
    ],
  },
  {
    version: '1.07.25',
    date: '2026-06-16',
    items: [
      { kind: 'fixed', text: 'Mobile: HOTFIX — app crashed when opening a channel or long-pressing a message. Sorry. Fixed.' },
    ],
  },
  {
    version: '1.07.24',
    date: '2026-06-14',
    items: [
      { kind: 'fixed', text: 'Mobile: Save Message now shows immediate confirmation (toast + haptic). Saved Messages screen now refreshes every time you open it, plus pull-to-refresh.' },
      { kind: 'fixed', text: 'iOS: top entry in Songs / Setlists / Members / Contacts / Calendar / etc no longer hides behind the large title header.' },
    ],
  },
  {
    version: '1.07.23',
    date: '2026-06-14',
    items: [
      { kind: 'fixed', text: 'Mobile: Live Mode (on-stage setlist viewer) now respects large accessibility text sizes properly — song titles and lyrics scale up without blowing out the layout.' },
      { kind: 'fixed', text: 'Mobile: gig type and status badges (REHEARSAL / GIG / Done / Cancelled / Locked) are now properly readable in light mode (text was washed out before).' },
    ],
  },
  {
    version: '1.07.22',
    date: '2026-06-14',
    items: [
      { kind: 'changed', text: 'iOS: many bottom action menus (per-song, per-setlist, per-gig, per-member, per-poll, channel + group actions) now use the native iOS action sheet — same one you see in Photos, Mail, Messages — instead of a custom drawer. Cleaner, more familiar, with proper destructive-button red styling.' },
    ],
  },
  {
    version: '1.07.21',
    date: '2026-06-14',
    items: [
      { kind: 'fixed', text: 'Mobile: VoiceOver / TalkBack focus no longer slips behind a modal dialog while it\'s open — finishes the accessibility sweep started in v1.07.19 across all 47 modals in the app.' },
      { kind: 'fixed', text: 'Mobile: a render error in one screen no longer blanks the whole app. You can hit Try Again, or navigate back to other parts of the app.' },
      { kind: 'changed', text: 'Mobile: keyboard handling and toggle switches now feel more like the platform you\'re on — iOS green switches, Android-native keyboard avoidance.' },
    ],
  },
  {
    version: '1.07.20',
    date: '2026-06-14',
    items: [
      { kind: 'changed', text: 'Mobile: only one voice / audio message plays at a time now — starting a second one pauses the first. iMessage-style.' },
      { kind: 'changed', text: 'Android: notification vibration now feels different per type — mentions pulse longer than regular messages, events feel softer.' },
      { kind: 'changed', text: 'Mobile: when the OS asks you to allow camera / photo / calendar access and you decline, the error now offers an Open Settings button instead of a dead-end alert.' },
      { kind: 'changed', text: 'Android: tap targets in chat (reactions, reply badges, link preview close) are now properly sized for the platform — Apple\'s 44pt minimum on iOS, Material\'s 48dp on Android.' },
    ],
  },
  {
    version: '1.07.19',
    date: '2026-06-14',
    items: [
      { kind: 'added', text: 'Mobile: appearance now has an Auto option that follows your phone\'s system theme live — toggling iOS / Android dark mode mid-session updates the app immediately. Auto / Light / Dark in Settings → Appearance.' },
      { kind: 'changed', text: 'Mobile: tapping (not holding) the voice-message mic now also shows a hint so it\'s clearer that the gesture is hold-to-record.' },
      { kind: 'fixed', text: 'Mobile: drag-to-reorder lists (setlist editor etc.) are now usable with VoiceOver / TalkBack — swipe up or down on the drag handle to move an item by one.' },
      { kind: 'fixed', text: 'Mobile: tapping back into the channel list no longer triggers unnecessary network requests.' },
    ],
  },
  {
    version: '1.07.18',
    date: '2026-06-14',
    items: [
      { kind: 'fixed', text: 'Mobile: rapid back-to-back messages no longer occasionally appear as duplicates.' },
      { kind: 'fixed', text: 'Mobile: your own reactions no longer briefly show with count 2.' },
      { kind: 'fixed', text: 'Mobile: status bar now restores correctly after exiting Live Mode (was staying hidden).' },
      { kind: 'changed', text: 'Android: cleaned up unused legacy permissions ahead of upcoming Play Store policy enforcement. No user-visible change.' },
    ],
  },
  {
    version: '1.07.17',
    date: '2026-06-02',
    items: [
      { kind: 'changed', text: 'Audio and video attachments can now be up to 500 MB (was 50 MB). Heads-up: FREE workspaces still cap total storage at 500 MB, so a single big file will fill it. PRO workspaces have 10 GB to play with.' },
    ],
  },
  {
    version: '1.07.16',
    date: '2026-06-02',
    items: [
      { kind: 'fixed', text: 'Mobile: tapping a thread reply in All Messages now opens the thread directly, instead of dropping you in the channel with no way to find your reply.' },
    ],
  },
  {
    version: '1.07.14',
    date: '2026-05-28',
    items: [
      { kind: 'fixed', text: 'Web: printed/PDF setlists with multiple sets now center each set in its half of the page (songs stay left-aligned) instead of running flush to the page edges.' },
    ],
  },
  {
    version: '1.07.13',
    date: '2026-05-28',
    items: [
      { kind: 'changed', text: 'Tablets and foldables can now rotate freely; phones still stay locked to portrait. Prepares the Android build for Android 16, which forces large screens to ignore portrait locks. iPad has always rotated freely so no change there.' },
    ],
  },
  {
    version: '1.07.12',
    date: '2026-05-28',
    items: [
      { kind: 'fixed', text: "This dialog now appears for users upgrading from an earlier version (in v1.07.11 it was silently skipping the first run on devices that had never seen the feature before)." },
    ],
  },
  {
    version: '1.07.11',
    date: '2026-05-27',
    items: [
      { kind: 'added', text: "What's new: this dialog! Auto-opens once after each update. Find it again any time under Settings → About BandChat." },
    ],
  },
  {
    version: '1.07.09',
    date: '2026-05-27',
    items: [
      { kind: 'fixed', text: 'Mobile: sound check, doors, and stage times now save correctly on gigs (they were silently reverting if you only edited a time without also changing another field).' },
    ],
  },
  {
    version: '1.07.08',
    date: '2026-05-26',
    items: [
      { kind: 'added', text: 'Mobile: attach MP3 / audio files in any channel or DM (previously the attach sheet only offered PDF and ZIP).' },
    ],
  },
  {
    version: '1.07.07',
    date: '2026-05-26',
    items: [
      { kind: 'added', text: 'Web: insert emojis into your messages (not just as reactions). Tap the smile icon next to the @ button.' },
      { kind: 'changed', text: 'Public booking inbox is now opt-in. Enable it explicitly from the Booking Inbox (web) or Website settings (mobile) before the public link goes live.' },
      { kind: 'fixed', text: 'Changing your password no longer logs you out of the device you used to change it.' },
      { kind: 'fixed', text: 'Reconnecting after a network blip no longer drops the older messages you had paged in.' },
      { kind: 'security', text: 'Tightened authorization on private channel invites, pinned messages, and gig attendee assignments.' },
    ],
  },
  {
    version: '1.07.06',
    date: '2026-05-26',
    items: [
      { kind: 'fixed', text: 'Mobile: the "N replies" badge under thread parents now survives an app restart.' },
    ],
  },
  {
    version: '1.07.05',
    date: '2026-05-25',
    items: [
      { kind: 'fixed', text: 'Tapping a thread-reply notification now opens the thread instead of dropping you in the channel.' },
    ],
  },
  {
    version: '1.07.04',
    date: '2026-05-24',
    items: [
      { kind: 'fixed', text: 'Website settings: the "Upgrade Template" prompt no longer appears (and silently downgrades) when your repo is ahead of the template.' },
    ],
  },
];

/**
 * Compare two semver-ish version strings like "1.07.09". Returns negative if
 * `a < b`, positive if `a > b`, 0 if equal. Defensively handles missing
 * segments by treating them as zero, so "1.07" === "1.07.0".
 */
export function cmpVersion(a, b) {
  const pa = String(a).split('.').map(n => parseInt(n, 10) || 0);
  const pb = String(b).split('.').map(n => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da !== db) return da - db;
  }
  return 0;
}

/**
 * Notes with `version > lastSeen && version <= current`. Used by the
 * auto-open dialog. Returns [] on first install (lastSeen falsy) so brand-new
 * users don't get a "what's new" dialog on top of their onboarding.
 */
export function getUnseenNotes(lastSeen, current) {
  if (!lastSeen || !current) return [];
  return RELEASE_NOTES.filter(
    n => cmpVersion(n.version, lastSeen) > 0 && cmpVersion(n.version, current) <= 0
  );
}
