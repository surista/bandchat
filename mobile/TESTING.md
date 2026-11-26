# Mobile Testing Checklist

Run before every App Store / Play Store submission.

## Automated Checks

```bash
cd mobile
npm run lint:critical   # ESLint no-undef check (catches broken references)
npm run lint            # Full ESLint (warnings + errors)
npm test                # Jest unit tests in src/ (utils, services, contexts)
npm run test:smoke      # Import-smoke tests in __tests__/ (catches import/module errors)
```

Release builds run locally (only when explicitly releasing):

```bash
npm run bump:patch      # also checks client + mobile src/data/releaseNotes.js are identical and current
npm run deploy:ios      # local EAS production build + submit to App Store Connect
npm run deploy:android  # local EAS production build + submit to Google Play
```

See `TESTING-PROTOCOL.md` (repo root) for the full manual test matrix, including §7.11 (Android keyboard, insets, back guard).

## Manual Device Checklist

### Critical Path (must verify every release)

- [ ] **Open a channel** — MessageInput renders, can type
- [ ] **Open an empty channel** — "No messages yet" displays right-side-up
- [ ] **Send a text message** — appears in chat
- [ ] **Send a photo** — pick from library, preview shows, uploads and sends
- [ ] **Send multiple photos** — pick 2-3, all preview, all upload
- [ ] **Send in a thread** — reply with text and photo works
- [ ] **Long-press a text message** — action sheet appears
- [ ] **Long-press an image-only message** — action sheet appears
- [ ] **Edit a message** — edit banner shows, save works
- [ ] **Keyboard doesn't cover input** — type in channel and thread, text field and formatting toolbar stay visible
- [ ] **Jump to message** — tap an old search result, it opens highlighted; scroll down pages forward; "Jump to latest" works
- [ ] **Video in chat** — controls respond every tap; long-press → Save Video saves to Photos/Gallery
- [ ] **Inline thread replies** — with Settings → Appearance → "Expand replies inline" on, replies show under the parent
- [ ] **Switch workspaces** — theme changes if per-band theme is set
- [ ] **Unread badges** — show on workspace list, clear on entry

### Song/Setlist

- [ ] **Song list** — compact/card toggle works
- [ ] **Add song to setlist** — picker opens, keyboard doesn't cover songs
- [ ] **Export PDF** — share sheet appears with formatted PDF
- [ ] **Create setlist** — new setlist flow works; setlist date shows the correct day (not a day early)

### Gigs

- [ ] **Tentative gig** — create as Tentative with channels → card posts in each; admin Confirm updates the card, Reject removes it
- [ ] **Edit with unsaved changes** — back / swipe-back on gig, song, medley, recording, or venue edit asks before discarding

### Auth

- [ ] **Signup with Turnstile** — when `EXPO_PUBLIC_TURNSTILE_SITE_KEY` is set, Sign Up opens the challenge modal and the account is created after it passes

### Settings

- [ ] **Appearance** — auto/light/dark mode, theme selection, per-band toggle, density picker (ActionSheet, Cancel works)
- [ ] **What's New** — appears once after updating; Settings → About BandChat reopens it
- [ ] **Settings > Members** — avatars display

### Platform-Specific

#### iOS
- [ ] App icon badge shows correct unread count
- [ ] Badge clears when opening app
- [ ] Push notification navigates to correct channel

#### Android
- [ ] Keyboard doesn't cover input on Android 15+ (edge-to-edge; `react-native-keyboard-controller` `KeyboardAvoidingView`, `behavior="padding"`) — including inside Modals and sheets
- [ ] FABs, bottom sheets, and last list rows clear the navigation bar (gesture + 3-button nav)
- [ ] LayoutAnimation works (view toggle, theme toggle)
- [ ] Back button dismisses modals; Kitty/Timeline forms close on back; Live Mode needs a double back
- [ ] Push notifications arrive (FCM via `google-services.json`) with per-type vibration patterns
- [ ] Google Play subscription purchase / Manage Subscription works
- [ ] Empty state text is right-side-up

### Edge Cases

- [ ] Offline → reconnect → messages load, unread clears
- [ ] Background → foreground → channel marked as read
- [ ] Very long message displays without crash
- [ ] 5-photo limit enforced (can't select 6th)
