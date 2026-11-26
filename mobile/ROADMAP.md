# BandChat Mobile — Project Roadmap

> Last audited: November 2026 (v1.07.79). Phases 1–19 are from the original March 2026 roadmap; Phases 20–23 record what has shipped since (and a few earlier features that were never listed). Open items are under **Next Up**.

## Completed Phases

### Phase 1 — Auth & Workspaces
- Login (email/password)
- Google Sign-In
- Workspace list, join via invite code

### Phase 2 — Channels & Messaging
- Channel list with collapsible groups
- Channel creation
- Direct messages (1:1 and group)
- Real-time messaging via Socket.IO
- Typing indicators
- Unread badges

### Phase 3 — Threads, Reactions & Media
- Thread replies with unread tracking
- Emoji reactions with picker (5 categories)
- Message editing and deletion
- Message pinning
- Media attachments (images, video, audio)
- Image viewer
- Message action sheet (reply, react, copy, edit, delete, pin)

### Phase 4 — Songs, Setlists & Calendar
- Song list with search/filter/sort
- Song detail with attachments
- Song create/edit/delete
- Setlist list and builder
- Drag-and-drop song reordering
- MC sections and set breaks
- Gig/calendar list with type/status filters
- Gig detail with setlist association and media

### Phase 5 — Stats, Members & Coordination
- Band statistics dashboard
- Band members (current/former/guests, instruments, stints)
- Availability calendar (set status, bulk, summary)
- Contacts (list, create, edit, delete, categories)
- Announcements (list, create, acknowledge, pin)
- Polls (list, create, vote, close)

### Phase 6 — Settings & Profile
- Settings hub with grouped menu items
- Edit profile (avatar, display name, bio)
- Security (change password, change email, auth provider)
- Appearance (dark/light toggle, 12 theme swatches — now auto/light/dark and 20+ themes)
- Notifications (snooze options, status display)
- Workspace members (admin: toggle roles, remove)
- Invite people (copy code, share, regenerate, email invite)

### Phase 7 — Search & Channel Management
- Message search screen (full-text, filter by channel/author)
- Channel settings screen (edit name, manage members, delete)
- Channel mute toggle from channel header
- Link preview cards in message bubbles

### Phase 8 — Medleys & Recordings
- Medley list with expandable song lists
- Medley create/edit with song ordering (up/down/remove)
- Recording list with type/song filter chips
- Recording create with file upload (expo-document-picker)
- Inline audio/video playback (expo-av; video migrated to expo-video in v1.06.74)

### Phase 9 — Timeline & Achievements
- Timeline screen with events grouped by year
- Create/edit/delete timeline events with type picker and date picker
- Auto-generate and regenerate timeline (admin)
- Achievements screen with 3 tabs (Band / My Badges / Leaderboard)
- Achievement check with celebration banner
- Stats summary cards

### Phase 10 — Band Kitty (Finances)
- Balance header with income/expense summary
- Transaction list with filtering (all/income/expenses)
- Transactions grouped by month
- Create/edit/delete transactions with type/category pickers
- Admin settings modal (currency, starting balance)

### Phase 11 — Song Intelligence
- 4-tab layout: Recommendations, Mashups, Transitions, Optimizer
- Repertoire analysis with song suggestions
- Mashup compatibility scoring with song picker
- Pairwise transition compatibility display
- Setlist optimizer with song selection and flow scoring

### Phase 12 — Advanced Gig Features
- Gig attendees display with status badges (Going/Maybe/Not Going)
- Gig completion flow (mark complete from detail and list screens)
- Haptic feedback on key actions

### Phase 13 — Auth & Onboarding
- Signup screen with validation
- Forgot password / reset password flow
- Login screen links to signup and forgot password
- Member profile viewer (stats, achievements, dates, role)
- Tap workspace member to view profile

### Phase 14 — Polish & Platform
- Skeleton loader components (line, circle, card, list)
- Error boundary wrapping entire app
- Offline banner with NetInfo connectivity detection
- Haptic feedback utility module
- Haptics on long-press action sheets and success actions

### Phase 15 — Feature Completions
- Bulk song import (paste list, parse, import with metadata fetch)
- Song metadata enrichment (fetch missing BPM, key, duration)
- Setlist performers (view/edit who played each setlist)
- Cross-workspace calendar view ("All Bands" toggle in gig list)
- Add gig to device calendar (expo-calendar integration)
- Desktop-only feature hints (Audio Analyzer, Slack Import)

### Phase 16 — Navigation & Admin Parity
- Upcoming event banner (sticky, color-coded by event type, tap to view detail)
- Pinned Calendar shortcut at top of channel list
- Calendar sort order toggle (newest first by default)
- Tap band member to view profile, badges, and stats
- Admin feature parity: gig locking, channel sections, workspace defaults, password reset
- Security hardening: CSP, input validation, Decimal currency precision

### Phase 17 — Performance & New Features
- Message bookmarks (save/unsave, Saved Messages screen, shortcut in channel list)
- Swipe gestures on messages (swipe right to reply, left to quick-react with thumbs up)
- App icon quick actions via expo-quick-actions (Next Gig, New Message, Calendar)
- Image thumbnails generated server-side with sharp for faster loading
- Web: API response caching with TTL, lazy-loaded auth/legal routes, message virtualization (150-message DOM cap — removed in v1.06.60 because it broke scroll-back; `MessageList` now renders all loaded messages with memoized rows)

### Phase 19 — Performance & Gig Enhancements
- API caching with in-memory TTL cache (30-60s depending on resource) with auto-invalidation on mutations
- Component memoization (React.memo on SongCard, SetlistCard with useCallback handlers)
- JSDoc + checkJs for TypeScript-like type checking in JavaScript files
- Gig time fields: sound check, doors open, and stage time (all optional)
- Setlist rename from builder header and context menu
- Mobile calendar time fix (times now save/display correctly)

### Phase 18 — Security Hardening
- Authorization checks on song/setlist/contact/medley delete (creator or admin only)
- Gig media delete authorization (uploader or admin only)
- Gig completion idempotency (prevent duplicate kitty transactions)
- URL injection prevention on gig media, band member images, timeline images
- Socket.IO: room eviction on member removal, payload type validation, maxHttpBufferSize, connection limiting
- Refresh token rotation with reuse detection
- Password complexity requirements (uppercase, lowercase, number)
- JWT secret strength validation at startup
- Input length limits across all route modules
- Zip bomb protection in Slack import
- Sharp decompression bomb limits on image processing
- MIME-based file extensions on upload (ignore user-provided extension)
- Attachment type/size validation, thumbnailUrl validation
- Storage quota underflow protection, required workspaceId on uploads
- Push notification URL validation (prevent open redirect)
- Client-side URL safety checks (prevent javascript: protocol in hrefs)
- Admin rate limiting, error message sanitization, path traversal prevention
- Source maps disabled in production builds
- npm audit fixes (react-router-dom, rollup)

### Phase 20 — Previously Unlisted (shipped before the March 2026 audit)
- Live Mode, practice tracker, voice messages, lyrics, gig gallery, seen-by, iCal feed (v1.03.62)
- Subscriptions via RevenueCat with Upgrade screen (v1.04.41–v1.04.78)
- iPad support and tablet layout constraints (v1.04.58, v1.04.92)
- iOS share extension → Share Receive screen (v1.04.71)
- Biometric lock with 5-minute background grace period (v1.05.19)
- Stage plots: editor, equipment icons, text labels, PDF export (v1.04.83–v1.04.89)
- Band website settings (v1.05.07+), Venues (v1.05.32)

### Phase 21 — Calendar, Messaging & Platform (v1.06.x)
- Multi-day events, multi-select event-type filter, workspace avatars, workspace switcher (v1.06.01–v1.06.08)
- iOS home-screen widgets (v1.06.16), cross-workspace calendar conflict detection (v1.06.18)
- iPad landscape split view (master/detail) (v1.06.32)
- Event comments with count badges and push (v1.06.35–v1.06.41)
- HEIC photo transcode on-device (v1.06.42), reaction users sheet (v1.06.44)
- Per-song transition padding and padded setlist totals (v1.06.50–v1.06.52)
- Gig Archive screen (v1.06.70), `@channel`/`@here`/`@everyone` mentions (v1.06.73)
- Code-review tiers 1–4: contrast, a11y labels, Android ripple, Pressable migration (v1.06.76–v1.06.79)
- Notification deep-link fixes, onboarding escape hatch (v1.06.99–v1.07.00)

### Phase 22 — Polish, Sync & What's New (v1.07.00–v1.07.47)
- Apple-first sign-in on iOS with clear Google Sign-In errors (v1.07.01)
- Thread-reply pushes deep-link into the thread; reply counts persisted to SQLite (v1.07.05–v1.07.06)
- MP3/audio attachments in channels and DMs (v1.07.08); audio/video cap raised to 500MB (v1.07.17)
- "What's new" dialog + Settings → About BandChat (v1.07.11)
- Android phones portrait-locked, tablets/foldables rotate (v1.07.13)
- Storage-wrapper migration, a11y sweeps, touch targets, per-screen ErrorBoundary (v1.07.18–v1.07.21)
- 11 custom bottom sheets migrated to native `ActionSheet` (v1.07.22)
- Per-group channel sort (v1.07.26); user preferences sync across devices (v1.07.29)
- Channel open lands on first unread (v1.07.33)
- Most-used emojis lead every picker, incl. swipe-to-react and the quick row (v1.07.40)
- Live Mode auto-advance rework (v1.07.45)

### Phase 23 — Review Rollups & Android (v1.07.48–v1.07.79)
- Reliable in-chat video controls + Save Video (v1.07.53–v1.07.55)
- Full-app mobile review: crash, data-loss, HIG/touch-target fixes; shared audio playback coordinator (v1.07.54)
- "Search this channel" and search results that jump to the exact message (v1.07.57)
- Back button works after deep links (v1.07.60)
- Tentative gigs announced to chosen channels, with confirm/reject (v1.07.61)
- "Expand replies inline" option (v1.07.63)
- Cloudflare Turnstile on signup (v1.07.68)
- Multi-workspace push labels (v1.07.75); reworked setlist creation, setlist date fix (v1.07.76)
- Pinned messages visible under the iOS large-title header + header pin indicator (v1.07.77)
- Jump-to-message forward paging with held live messages and "Jump to latest" (v1.07.78)
- Android review: `react-native-keyboard-controller` everywhere (Android 15+ edge-to-edge), safe-area insets, FCM wiring + notification channels, `useDiscardChangesGuard` on edit screens, Live Mode double-back, Google Play subscription fixes (v1.07.79)

---

## Next Up

Carried from the deferred-items list in `CLAUDE.md` (re-check against the tree before starting):

- [ ] Finish the `ActionSheet` migration: `SettingsScreen` (workspace avatar menu), `SongIntelligenceScreen`, `GigListScreen`, `WorkspaceListScreen`, `ChannelSettingsScreen`, `KittyScreen` pickers
- [ ] Dynamic Type sweep: add `maxFontSizeMultiplier` to the ~20 screens still missing it
- [ ] Stage plot coordinates: normalize mobile editor coordinates to the 900×500 canvas web uses
- [ ] First-unread scroll position: pin the "New messages" divider near the top instead of centered
- [ ] Typed `Message` shape (first candidate if adopting TypeScript)
- [ ] Server-side refresh-token reuse grace window (fixes remaining web ↔ mobile token races)

---

## Platform-Specific Features

Some features are intentionally available on only one platform:

### Desktop/Web Only
| Feature | Reason | Mobile Hint |
|---------|--------|-------------|
| Audio Analyzer | CPU-intensive WASM (Essentia.js), file system access | SongDetailScreen shows hint |
| Slack Import Wizard | One-time admin task, large file uploads | SettingsScreen shows hint |
| Split View | Needs ≥1024px width, mouse-first | Hidden below `lg:` (iPad has its own master/detail split) |
| Public Show Pages toggle | Fans view in a browser at `/show/<gigId>` | Share the link manually |
| Booking Inbox | Public form at `/book/<slug>` + admin inbox table | Manage from web |
| Setlist print preview / Word export | Font-size stepper and `.doc` download | Mobile prints/shares PDF via expo-print |

### Mobile Only
| Feature | Reason |
|---------|--------|
| Live Mode (optimized) | On-stage use with phone |
| Device calendar sync | Native calendar integration |
| Camera for gig photos | Direct capture |
| Haptic feedback | Touch-specific |
| Offline detection banner | Mobile connectivity |
| Gig gallery | Browse gig photos |
| Message reporting | Report objectionable content |
| Print & Share setlists | expo-print integration |
| Swipe gestures | Swipe right to reply, left to quick-react |
| Quick actions | 3D Touch / long-press app icon shortcuts |

### Both Platforms
All core features (messaging, songs, setlists, gigs, practice, polls, bulk import, data export, etc.) are available on both web and mobile.

---

## Feature Parity Summary

| Area | Parity | Notes |
|------|--------|-------|
| Messaging | 100% | Pinned, saved, link previews, reactions, group mentions, inline thread replies, jump-to-message, video download; swipe gestures mobile-only |
| Songs | 90% | Web has Song Suggestions + Audio Analyzer; both have bulk import |
| Setlists | 85% | Web has advanced drag-drop, print preview, Word export; mobile has print/share |
| Gigs/Calendar | 95% | Both have tentative gigs + Gig Archive; web has month view, Show Pages, Booking Inbox; mobile has iCal subscribe + device calendar |
| Members | 95% | Excellent parity |
| Settings | 85% | Mobile has more granular security options |

Last audit: November 2026 (v1.07.79)
