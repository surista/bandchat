# BandChat

A real-time communication and management app for bands. Think Slack, but built specifically for musicians.

## Features

### Communication
- **Channels** — Organized chat rooms with channel groups and drag-and-drop reordering
- **Direct Messages** — Private 1-on-1 and group conversations
- **Threads** — Reply to specific messages in a side thread, or turn on "Expand replies inline" to read and reply under the parent message
- **Reactions** — Emoji reactions on messages
- **Mentions** — `@user` for individuals, `@channel`/`@here`/`@everyone` to notify everyone in a channel (with send-confirm to prevent accidental fan-out)
- **File Sharing** — Upload images (15MB, iPhone HEIC photos transcoded to JPEG on-device), audio (500MB), video (500MB), PDFs, Guitar Pro, and ZIPs (10MB) via Cloudflare R2 with auto-generated thumbnails. Up to 5 attachments per message. Videos can be downloaded/saved from chat.
- **Voice Messages** — Record and send audio messages
- **Link Previews** — Automatic rich previews for shared URLs (dismissible by author, with SSRF protection)
- **Search** — Full-text search across all channels, DMs, and messages (trigram index), plus "Search this channel" from the mobile channel header. Clicking a result jumps to the message, loading the surrounding history and paging forward to the present
- **Push Notifications** — Web push and native (Expo) push for mentions, DMs, and replies; thread-reply pushes deep-link into the thread, and pushes are labelled with the workspace name when you're in more than one
- **Quick Reactions** — Fast emoji reactions on messages; every emoji picker leads with your most-used emojis
- **Saved Messages** — Bookmark messages privately for quick reference later
- **Seen By** — See who has read your messages
- **Announcements** — Pin important messages with optional expiry and acknowledgment tracking
- **Polls** — Create polls for band decisions
- **Photo Gallery** — Browse all shared images in a channel
- **Split View (web)** — Open two views side-by-side (e.g. Calendar + a chat channel). Right-click a channel for "Open in split right", or use the in-channel split button. Drag the divider to resize.

### Band Management
- **Songs** — Track your repertoire with title, artist, key, BPM, duration, lyrics, YouTube/Spotify links, notes, and bulk import with async metadata enrichment (iTunes, Spotify, Deezer, YouTube, SongBPM)
- **Setlists** — Drag-and-drop song ordering with automatic duration calculation, MC sections, set breaks, personal per-song notes, and PDF/Word export with a print preview (adjustable font size). Mobile prints/shares via the native print sheet
- **Stage Plots** — Drag-and-drop stage layout editor with 20+ equipment icons, text labels, and print/PDF export
- **Medleys** — Group songs into medleys within setlists
- **Calendar** — Schedule gigs, rehearsals, and recording sessions with venue, address, pay tracking, device calendar sync, iCal feed, and optional time fields (sound check, doors, stage time)
- **Tentative Gigs** — Create a not-yet-booked gig as tentative and announce it to chosen channels; an admin then confirms it (the posted card updates) or rejects it (the card is removed). Tentative gigs are excluded from the website API, public iCal feed, achievements, and timeline
- **Event Comments** — Discuss a specific event inline. Authors can edit their own comments; authors and workspace admins can delete. Comment count surfaces on calendar rows, list cards, and the upcoming-event banner. Real-time via Socket.IO with push notifications. Personal events restrict comment visibility to creator + admins.
- **Upcoming Event Banner** — Next gig/rehearsal always visible at the top of the sidebar with pinned Calendar shortcut
- **Gig Management** — Track attendance, mark gigs complete, view gig history, live mode during performances
- **Gig Gallery** — Photo/video collection per gig
- **Practice Dashboard** — Log practice sessions, track streaks and total time, view history grouped by date
- **Stats** — Gigs played, total revenue, most played songs, songs never performed, band achievements
- **Band Members** — Timeline of current, former, and guest musicians with instrument tracking
- **Availability** — Members can mark their availability for upcoming dates
- **Contacts** — Shared contact list for venues, promoters, engineers, etc.
- **Band Kitty** — Shared band finances tracking (gig pay, expenses, fees)
- **Recordings** — Track recordings linked to songs
- **Timeline** — Band history timeline with milestones and achievements
- **Public Show Pages** — Mark a gig as public to get a shareable URL at `/show/<gigId>`. Fans see the gig date/venue, photos from the gig gallery, and — once the gig is marked complete — the setlist (titles + artists only — keys/BPM/notes stripped). Setlists stay hidden before the show so they aren't spoiled.
- **Band Website** — Generate and deploy a band website (GitHub template repo + Vercel) that syncs gigs, setlists, lineup, and song requests from BandChat via a token-guarded website API. Supports YouTube embeds, custom links, font pairings, and template upgrades. See `docs/BANDCHAT_INTEGRATION.md`
- **Booking Inbox** — Each band gets a public booking-request form at `/book/<slug>`. Promoters and venues fill it out; submissions land in a workspace-level admin inbox with New/Responded/Archived tabs. Rate-limited to 20/h/IP.

### User & Workspace Features
- **Google & Apple Sign-In** — Quick authentication with Google OAuth (web + mobile) and Sign in with Apple (iOS)
- **Email/Password Auth** — Traditional signup with email verification, password complexity enforcement, and an optional Cloudflare Turnstile CAPTCHA to block scripted signups
- **Password Reset** — Forgot password flow via email
- **Profile Customization** — Display name, avatar, bio
- **Multiple Workspaces** — Create and join multiple band workspaces
- **Workspace Onboarding** — Guided wizard for new workspaces (name, channels, invites, Slack import)
- **Role-Based Access** — Admin and member roles with auto-elevation
- **Workspace Settings** — Theme customization (20+ themes, dark/light mode, system theme sync), leave/delete workspace
- **Notification Controls** — Per-workspace preferences, snooze notifications
- **Preferences Sync** — Theme, mode, density, sidebar state, channel group sort, inline-thread-replies, and other UI preferences sync across devices and platforms
- **What's New** — Release-notes dialog after updating, also under Settings → About BandChat
- **Slack Import** — Import channels, messages, threads, reactions, and gigs from a Slack export
- **Data Export** — Export user data or full workspace data as JSON
- **Account Deletion** — Soft-delete with 30-day grace period, then GDPR-compliant data anonymization
- **Content Reporting** — Report objectionable messages (sent to admin via email)
- **User Blocking** — Block users to hide their messages from your view
- **Privacy Policy & Terms** — Accessible at /privacy and /terms

### Subscriptions
- **Per-workspace plans** — FREE and PRO tiers with configurable limits
- **RevenueCat** — In-app purchases on iOS/Android (monthly, annual, lifetime)
- **Plan enforcement** — Storage, member, song, and feature limits per plan

### Admin Dashboard (`/admin`)
- **Overview** — Platform stats with 7d/30d trends
- **Users** — Search, paginated list, detail view, toggle system admin
- **Workspaces** — Search, paginated list with member/channel/message/storage counts and last login, bulk select + bulk soft-delete
- **Storage** — R2 stats, orphan scan and cleanup, per-workspace usage, recalculate
- **Backups** — Daily automated backups to R2 with verification, manual trigger, download, restore with safety backup
- **Deleted Items** — Soft-deleted users/workspaces with restore and permanent purge

## Platforms

### Web Client
React single-page app deployed as a static site on Vercel. ~90 components across 11 directories (including `public/` for the `/show/` and `/book/` pages and `landing/` for the landing page).

### Mobile App (iOS & Android)
Native mobile app built with Expo/React Native. 55 screens and 22 shared components covering all features including offline support, haptic feedback, push notifications, swipe gestures (reply/react), Gig Archive, and app icon quick actions. Show Pages + Booking Inbox are web-only for now; mobile users can still share the URLs externally.

## Tech Stack

### Client (Web)
- React 18 with React Router 6
- Vite 6
- Tailwind CSS 3
- Socket.IO Client 4
- Google OAuth (`@react-oauth/google`)
- Cloudflare Turnstile (signup CAPTCHA, optional)
- Vitest for unit tests

### Mobile
- Expo SDK ~54 / React Native 0.81 / React 19.1
- React Navigation 7 (native-stack)
- `react-native-keyboard-controller` (keyboard avoidance, incl. Android 15+ edge-to-edge), Reanimated 4, Gesture Handler
- `expo-video` for in-chat video, `expo-sqlite` for the offline message cache
- Expo modules: Calendar, Contacts, Haptics, Notifications, Image Picker
- RevenueCat (`react-native-purchases`) for in-app subscriptions
- EAS Build for iOS/Android

### Server
- Node.js 20+ / Express 4
- Prisma 5 ORM with PostgreSQL (57 models, 8 enums)
- Socket.IO (real-time messaging)
- JWT Authentication (access tokens + httpOnly cookie refresh tokens with rotation and reuse detection)
- Cloudflare R2 (file uploads with magic byte validation, MIME-based extensions, server-side thumbnails via Sharp)
- Web Push (VAPID)
- Resend (transactional email)
- RevenueCat (subscription management)
- Helmet + CSP, per-route rate limiting, SSRF protection on link previews, Cloudflare Turnstile verification on signup
- JWT secret strength validation at startup
- Socket.IO hardening (payload validation, connection limits, room eviction)
- Prisma middleware for soft-delete auto-filtering
- Background jobs: token cleanup (hourly), database backup (daily), soft-delete purge (daily)

## Environment Variables

### Server (`server/.env`)
```
DATABASE_URL=postgresql://...
JWT_SECRET=your-secret-key
JWT_REFRESH_SECRET=your-refresh-secret
CLIENT_URL=http://localhost:5173
R2_ACCOUNT_ID=your-r2-account-id
R2_ACCESS_KEY_ID=your-r2-access-key
R2_SECRET_ACCESS_KEY=your-r2-secret-key
R2_BUCKET_NAME=your-r2-bucket
R2_PUBLIC_URL=https://your-r2-public-url
VAPID_PUBLIC_KEY=your-vapid-public
VAPID_PRIVATE_KEY=your-vapid-private
VAPID_EMAIL=mailto:your@email.com
GOOGLE_CLIENT_ID=your-google-client-id
RESEND_API_KEY=your-resend-key
REVENUECAT_SECRET_KEY=your-revenuecat-key
REVENUECAT_WEBHOOK_SECRET=your-webhook-secret
```

Optional (features degrade gracefully when unset):
```
PORT=3001                           # defaults to 3001
NODE_ENV=production
TURNSTILE_SECRET_KEY=your-turnstile-secret   # signup CAPTCHA; skipped when unset
RESEND_DOMAIN=your-verified-domain  # sender domain for noreply@ (defaults to resend.dev)
EMAIL_FROM=BandChat <noreply@your-domain>    # sender for invite emails
ADMIN_EMAIL=you@example.com         # receives content reports + backup alerts
APPLE_BUNDLE_ID=com.bandchat.mobile # audience for Sign in with Apple tokens
YOUTUBE_API_KEY=your-youtube-key    # song metadata enrichment

# Band website deployment
GITHUB_TOKEN=your-github-token
VERCEL_TOKEN=your-vercel-token
VERCEL_TEAM_ID=your-vercel-team-id
WEBSITE_GITHUB_ORG=bandchat-sites
WEBSITE_TEMPLATE_REPO=bandchat-website-template
API_URL=https://your-server/api     # public API URL baked into band sites (falls back to RAILWAY_PUBLIC_DOMAIN)
RESEND_FROM_EMAIL=...               # passed through to band sites' contact forms
```

`CLIENT_URL` accepts a comma-separated list of allowed CORS origins.

Legacy (still accepted for existing URLs): `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_UPLOAD_PRESET`

### Client (`client/.env`)
```
VITE_API_URL=http://localhost:3001/api
VITE_SOCKET_URL=http://localhost:3001
VITE_GOOGLE_CLIENT_ID=your-google-client-id
VITE_TURNSTILE_SITE_KEY=your-turnstile-site-key   # optional; widget hidden when unset
```

The web push VAPID public key is fetched from the server (`GET /api/push/vapid-key`), so the client no longer needs it in `.env`.

### Mobile (`mobile/.env`)
```
EXPO_PUBLIC_API_URL=https://your-server.railway.app/api
EXPO_PUBLIC_SOCKET_URL=https://your-server.railway.app
GOOGLE_CLIENT_ID=your-google-web-client-id
GOOGLE_IOS_CLIENT_ID=your-google-ios-client-id
EXPO_PUBLIC_REVENUECAT_IOS=your-revenuecat-ios-key
EXPO_PUBLIC_REVENUECAT_ANDROID=your-revenuecat-android-key
EXPO_PUBLIC_TURNSTILE_SITE_KEY=your-turnstile-site-key   # optional
```

The Google client IDs are read by `app.config.js` at build time (not `EXPO_PUBLIC_`). For EAS builds, production values live in the `env` block of `mobile/eas.json`.

## Development

### Prerequisites
- Node.js 20+ (server requires `>=20`)
- PostgreSQL database
- (Mobile) Expo CLI, EAS CLI

### Setup

1. Clone the repository
2. Install dependencies:
   ```bash
   cd server && npm install
   cd ../client && npm install
   cd ../mobile && npm install   # Optional, for mobile dev
   ```
3. Set up environment variables (see above)
4. Run database migrations:
   ```bash
   cd server && npx prisma db push
   ```
5. Start the development servers:
   ```bash
   # Terminal 1 - Server
   cd server && npm run dev

   # Terminal 2 - Client
   cd client && npm run dev

   # Terminal 3 - Mobile (optional)
   cd mobile && npx expo start
   ```

### Tests & Lint

```bash
cd client && npm test        # Vitest
cd server && npm test        # Jest (integration; needs a test DB) — npm run test:unit for unit only
cd mobile && npm test        # Jest
cd mobile && npm run lint    # ESLint (a husky + lint-staged pre-commit hook also lints staged files)
```

### Releasing

```bash
cd client && npm run bump:patch   # or bump:minor / bump:major (also runnable from server/ or mobile/)
```

`bump-version.js` updates `client/`, `server/`, and `mobile/package.json` plus `version`/`buildNumber`/`versionCode` in `mobile/app.config.js`. Before writing anything it checks the "What's new" release notes: `client/src/data/releaseNotes.js` and `mobile/src/data/releaseNotes.js` must be identical, and the newest note may be at most 3 versions behind the new version. Add a note to both files, or pass `--allow-stale-notes` for a run of releases with nothing user-visible.

Mobile store builds run locally via EAS:

```bash
cd mobile
npm run deploy:ios       # build:ios (local EAS production build) + submit:ios
npm run deploy:android   # build:android + submit:android
```

## Project Structure

```
bandchat/
├── client/                     # React web frontend
│   ├── src/
│   │   ├── components/         # ~90 components across 11 subdirectories
│   │   │   ├── auth/           # 7 components: Login, Signup, OAuth, Password Reset, Turnstile
│   │   │   ├── band/           # 27 components: Songs, Setlists, Calendar, Stats, Booking Inbox, etc.
│   │   │   ├── channels/       # 7 components: Sidebar, ChannelView, Settings, Website, etc.
│   │   │   ├── common/         # 14 shared components
│   │   │   ├── landing/        # LandingPage
│   │   │   ├── legal/          # 3 components: Privacy, Terms, Support
│   │   │   ├── messages/       # 10 components: MessageList, Input, Reactions, Activity, etc.
│   │   │   ├── navigation/     # MobileNav
│   │   │   ├── public/         # ShowPage, BookingForm
│   │   │   ├── threads/        # ThreadView
│   │   │   └── workspaces/     # 7 components: List, View, Switcher, Import, Onboarding
│   │   ├── context/            # 4 contexts: Auth, Socket, Theme, Toast
│   │   ├── data/               # releaseNotes.js (What's New)
│   │   ├── hooks/              # 4 hooks: useIsAdmin, useLongPress, useOnlineStatus, useSwipeGesture
│   │   ├── services/           # 8 services: api, badge, haptic, push, platform, storage, userPreferences, nativeApp
│   │   └── utils/              # setlistExport, emojiFrequency, download, formatters, etc.
│   ├── styles/                 # Tailwind + global CSS (main.css, markdown.css, stagePlot.css)
│   ├── scripts/                # bump-version.js (shared by all three packages)
│   └── package.json
├── mobile/                     # Expo/React Native mobile app
│   ├── src/
│   │   ├── screens/            # 55 screens
│   │   ├── components/         # 22 shared components
│   │   ├── context/            # 4 contexts: Auth, Socket, Theme, Toast
│   │   ├── data/               # releaseNotes.js (mirrors client)
│   │   ├── hooks/              # useDiscardChangesGuard, useLayout, useMessageActions, useDebounce
│   │   ├── services/           # ApiService (~2000 lines), storage
│   │   └── utils/              # ~20 utilities
│   ├── app.config.js           # Expo configuration
│   ├── eas.json                # EAS Build profiles
│   └── package.json
├── server/                     # Express backend
│   ├── src/
│   │   ├── routes/             # 36 route modules
│   │   ├── middleware/         # 3 modules: auth, rateLimit, requestId
│   │   ├── admin/              # Standalone admin dashboard (HTML/CSS/JS)
│   │   ├── services/           # 10 services: backup, metadata enrichment, Slack conversion, calendar conflicts, website deployment
│   │   ├── socket/             # Real-time event handlers
│   │   ├── scripts/            # CLI utilities (Slack import, seeding, migrations)
│   │   └── lib/                # 11 modules: prisma, storage, validators, planLimits, turnstile, apiError, etc.
│   ├── prisma/
│   │   └── schema.prisma       # 57 models, 8 enums
│   └── package.json
├── CLAUDE.md                   # AI assistant instructions
├── CHANGELOG.md                # Version history
└── README.md                   # This file
```

## Deployment

- **Server**: Railway (Node.js service, auto-deploys from `main`)
- **Client**: Vercel (static site, auto-deploys from `main`)
- **Database**: Railway PostgreSQL
- **Mobile**: EAS Build (Expo Application Services, local builds via `npm run deploy:ios` / `deploy:android`) for iOS TestFlight / App Store and Google Play

## License

Private - All rights reserved.
