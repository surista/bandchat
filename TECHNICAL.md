# BandChat Technical Documentation

Comprehensive technical reference for the BandChat platform — a real-time communication and management app for bands.

**Version:** v1.07.79
**Last updated:** November 2026

---

## Table of Contents

1. [Architecture Overview](#architecture-overview)
2. [Tech Stack](#tech-stack)
3. [Deployment](#deployment)
4. [Environment Variables](#environment-variables)
5. [Database Schema](#database-schema)
6. [API Endpoints](#api-endpoints)
7. [WebSocket Events](#websocket-events)
8. [Authentication & Security](#authentication--security)
9. [Third-Party Services](#third-party-services)
10. [Client Architecture](#client-architecture)
11. [Mobile App Architecture](#mobile-app-architecture)

---

## Architecture Overview

```
┌──────────────┐    ┌──────────────┐    ┌──────────────┐
│  Web Client  │    │  Mobile App  │    │   Browser    │
│   (React)    │    │   (Expo)     │    │  Push API    │
└──────┬───────┘    └──────┬───────┘    └──────┬───────┘
       │                   │                   │
       │  HTTPS / WSS      │  HTTPS / WSS      │  Web Push
       │                   │                   │
┌──────▼───────────────────▼───────────────────▼───────┐
│                   Express Server                      │
│  ┌─────────┐  ┌───────────┐  ┌────────────────────┐ │
│  │ REST API │  │ Socket.IO │  │ Push Notifications │ │
│  │ 36 route │  │  Real-time│  │ (VAPID + Expo)     │ │
│  │ modules  │  │  events   │  │                    │ │
│  └────┬─────┘  └─────┬─────┘  └────────────────────┘ │
│       │              │                                │
│  ┌────▼──────────────▼──────┐                        │
│  │    Prisma ORM            │                        │
│  │    57 models, 8 enums    │                        │
│  └────┬─────────────────────┘                        │
└───────┼──────────────────────────────────────────────┘
        │
┌───────▼──────┐   ┌───────────────┐   ┌──────────┐
│  PostgreSQL  │   │ Cloudflare R2 │   │  Resend  │
│  (Railway)   │   │   (uploads)   │   │ (email)  │
└──────────────┘   └───────────────┘   └──────────┘
```

The web client is a static Vite build on Vercel; the server and database are on Railway. Band websites (optional, per workspace) are separate Vercel projects provisioned by the server — see `SYNC-SPEC.md`.

---

## Tech Stack

### Server
| Technology | Version | Purpose |
|---|---|---|
| Node.js | >= 20 | Runtime |
| Express | 4.21.1 | HTTP framework |
| Prisma | 5.22.0 | ORM / database client |
| Socket.IO | 4.8.1 | Real-time messaging |
| jsonwebtoken | 9.0.2 | JWT auth tokens |
| bcryptjs | 2.4.3 | Password hashing |
| helmet | 8.1.0 | HTTP security headers |
| cookie-parser | 1.4.7 | httpOnly refresh-token cookie |
| express-rate-limit | 7.4.1 | Request throttling |
| web-push | 3.6.7 | Web push notifications (VAPID) |
| expo-server-sdk | 6.0.0 | Mobile push notifications (Expo) |
| Resend | 4.0.0 | Transactional email |
| @aws-sdk/client-s3 | 3.x | Cloudflare R2 file storage (S3-compatible) |
| sharp | 0.35.x | Server-side image thumbnails |
| file-type | 22.x | Upload magic-byte validation |
| google-auth-library | 10.5.0 | Google OAuth verification |
| multer | 2.2.0 | File upload handling |
| adm-zip | 0.6.0 | Slack / workspace import archives |

### Web Client
| Technology | Version | Purpose |
|---|---|---|
| React | 18.3.1 | UI framework |
| React Router | 6.28.0 | Client-side routing |
| Vite | 6.0.1 | Build tool / dev server |
| Tailwind CSS | 3.4.15 | Utility-first CSS |
| Socket.IO Client | 4.8.1 | Real-time connection |
| date-fns | 4.1.0 | Date formatting |
| @dnd-kit | 6.x | Drag and drop (setlists, channel groups) |
| @react-oauth/google | 0.13.4 | Google Sign-In button |

### Mobile App
| Technology | Version | Purpose |
|---|---|---|
| React Native | 0.81.5 | Mobile framework |
| Expo SDK | ~54 | Build toolchain / native APIs |
| React Navigation | 7.1.6 | Screen navigation (native-stack) |
| Socket.IO Client | 4.8.3 | Real-time connection |
| react-native-reanimated / gesture-handler | 4.1 / 2.28 | Swipe gestures, animations |
| react-native-keyboard-controller | 1.18.5 | Keyboard avoidance (both platforms) |
| react-native-purchases | 9.x | RevenueCat in-app subscriptions |
| Expo SQLite | 16.x | Local message cache + offline send queue |
| Expo Video | 3.x | Inline video playback |
| Expo Notifications | - | Push notifications |
| Expo Calendar | - | Device calendar sync |
| Expo Image Picker | - | Camera / photo library |
| Expo Haptics | - | Haptic feedback |
| Expo Secure Store | - | Encrypted token storage |

### Database
| Technology | Purpose |
|---|---|
| PostgreSQL | Primary database (hosted on Railway) |
| 57 Prisma models, 8 enums | Full schema with relations, indexes, enums |

---

## Deployment

**Platforms:** Railway (server + database) and Vercel (web client), both auto-deploy from `main`

| Service | Host | Details |
|---|---|---|
| PostgreSQL | Railway | Railway-managed, connection pooling via `?connection_limit=5` |
| Server | Railway | Express API + Socket.IO on single port; also serves the standalone `/admin` dashboard |
| Client | Vercel | Vite production build; CSP and `.well-known` headers in `client/vercel.json` |
| Band websites | Vercel | One project per workspace that enables a website, provisioned by the server (`services/websiteDeployment.js`) |

Every Railway deploy restarts the server and drops all sockets at once; the resulting reconnect storm is when token-refresh races historically surfaced (see Authentication & Security).

**Background jobs** (started in `server/src/index.js`): hourly expired-refresh-token cleanup; daily verified database backup to R2 (7 daily + 4 weekly retained); daily soft-delete purge of users/workspaces deleted more than 30 days ago.

**Server start command:**
```
prisma generate && prisma db push && node src/index.js
```

**Domain:** `bandchat.app` (registered via Namecheap)

**Mobile builds:** EAS Build (Expo Application Services)
- `eas.json` profiles: development, preview, production
- Bundle ID: `com.bandchat.mobile` (iOS & Android)

---

## Environment Variables

### Server (`server/.env`)

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `JWT_SECRET` | Yes | Access token signing key |
| `JWT_REFRESH_SECRET` | Yes | Refresh token signing key |
| `PORT` | No | Server port (default: 3001) |
| `NODE_ENV` | No | `development` or `production` |
| `CLIENT_URL` | Yes | Frontend URL(s), comma-separated |
| `GOOGLE_CLIENT_ID` | Yes | Google OAuth client ID |
| `APPLE_BUNDLE_ID` | No | Expected audience for Sign in with Apple tokens (default: `com.bandchat.mobile`) |
| `R2_ACCOUNT_ID` / `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` / `R2_BUCKET_NAME` | Yes | Cloudflare R2 credentials and bucket |
| `R2_PUBLIC_URL` | Yes | Public base URL for R2 objects (also added to CSP) |
| `VAPID_PUBLIC_KEY` | Yes | Web push public key (served to the web client via `/api/push/vapid-key`) |
| `VAPID_PRIVATE_KEY` | Yes | Web push private key |
| `VAPID_EMAIL` | No | VAPID contact email (default: `admin@bandchat.app`) |
| `RESEND_API_KEY` | No | Resend email API key (emails logged to console if missing) |
| `RESEND_DOMAIN` | No | Resend verified domain (default: `resend.dev`) |
| `RESEND_FROM_EMAIL` | No | From address passed to deployed band websites |
| `EMAIL_FROM` | No | From address for emails (default: `BandChat <noreply@bandchat.app>`) |
| `ADMIN_EMAIL` | No | Recipient for content reports (default: `admin@bandchat.app`) |
| `REVENUECAT_SECRET_KEY` | Yes | RevenueCat REST API key (subscription activation) |
| `REVENUECAT_WEBHOOK_SECRET` | Yes | Shared secret for the RevenueCat webhook |
| `TURNSTILE_SECRET_KEY` | No | Cloudflare Turnstile secret; signup bot check is skipped when unset |
| `YOUTUBE_API_KEY` | No | YouTube Data API for song metadata enrichment |
| `GITHUB_TOKEN` / `VERCEL_TOKEN` / `VERCEL_TEAM_ID` | No | Band website provisioning (repo from template + Vercel project) |
| `WEBSITE_TEMPLATE_REPO` / `WEBSITE_GITHUB_ORG` | No | Website template repo and org (defaults: `bandchat-website-template`, `bandchat-sites`) |
| `API_URL` | No | Public API URL handed to band websites (falls back to `RAILWAY_PUBLIC_DOMAIN`) |

The legacy `CLOUDINARY_*` variables are no longer read; existing Cloudinary URLs are still accepted by URL validation and CSP.

### Client (`client/.env`)

| Variable | Required | Description |
|---|---|---|
| `VITE_API_URL` | Yes | Server API base URL |
| `VITE_SOCKET_URL` | Yes | Server Socket.IO URL |
| `VITE_GOOGLE_CLIENT_ID` | Yes | Google OAuth client ID |
| `VITE_TURNSTILE_SITE_KEY` | No | Cloudflare Turnstile site key for the signup widget |

### Mobile (`mobile/.env` / EAS env)

| Variable | Required | Description |
|---|---|---|
| `EXPO_PUBLIC_API_URL` | Yes | Server API base URL |
| `EXPO_PUBLIC_SOCKET_URL` | Yes | Server Socket.IO URL |
| `GOOGLE_CLIENT_ID` / `GOOGLE_IOS_CLIENT_ID` | Yes | Google OAuth web + iOS client IDs (read at build time in `app.config.js`) |
| `EXPO_PUBLIC_REVENUECAT_IOS` / `EXPO_PUBLIC_REVENUECAT_ANDROID` | Yes | RevenueCat public SDK keys |
| `EXPO_PUBLIC_TURNSTILE_SITE_KEY` | No | Cloudflare Turnstile site key for signup |
| `GOOGLE_SERVICES_JSON` | Android | Path to `google-services.json` (FCM) for EAS builds |

---

## Database Schema

### Enums

| Enum | Values |
|---|---|
| `Role` | `ADMIN`, `MEMBER` |
| `AttachmentType` | `IMAGE`, `VIDEO`, `AUDIO`, `DOCUMENT`, `LINK` |
| `SetlistItemType` | `SONG`, `MC`, `SET_BREAK` |
| `GigType` | `GIG`, `REHEARSAL`, `RECORDING`, `OTHER` |
| `GigStatus` | `PENDING` (tentative), `SCHEDULED`, `COMPLETED`, `CANCELLED` |
| `AttendeeStatus` | `ATTENDING`, `NOT_ATTENDING`, `MAYBE` |
| `AvailabilityStatus` | `AVAILABLE`, `UNAVAILABLE`, `MAYBE` |
| `KittyTransactionType` | `GIG_PAY`, `FEE`, `EXPENSE`, `OTHER_INCOME` |

### Models (57 total)

User and Workspace carry `deletedAt` for soft-delete; the Prisma middleware in `server/src/lib/prisma.js` auto-filters them (see `CLAUDE.md`).

#### Core

| Model | Key Fields | Relations |
|---|---|---|
| **User** | id, email, password?, displayName, avatarUrl?, bio?, googleId?, appleId?, authProvider, emailVerified, isSystemAdmin, calendarVisibility, notificationsSnoozedUntil?, preferences (Json, synced UI prefs), deletedAt? | workspaces, messages, reactions, songs, setlists, gigs, reportsMade, blocksInitiated, blocksReceived, savedMessages, mentions, expoPushTokens |
| **RefreshToken** | id, token (unique, hashed), userId, expiresAt | user |
| **Workspace** | id, name, slug?, inviteCode (unique), inviteCodeExpiresAt?, inviteMaxUses?, inviteUsedCount, storageUsedBytes, calendarToken?, currency, event defaults, plan/planSource/planExpiresAt (FREE/PRO), website* fields, bookingEnabled, deletedAt? | members, channels, channelGroups, songs, setlists, gigs, venues, bandKitty, websiteApiTokens, bookingRequests, auditLogs |
| **WorkspaceMember** | userId+workspaceId (composite PK), role (ADMIN/MEMBER), joinedAt, notifyDMs/Mentions/GigChanges/Announcements/ChannelMessages | user, workspace |

#### Messaging

| Model | Key Fields | Relations |
|---|---|---|
| **Channel** | id, name, description?, isPrivate, isDirect, workspaceId, groupId?, position, pinnedSetlistId? | workspace, group, pinnedSetlist, members, messages, polls, pinnedMessages, gigChannelPosts |
| **ChannelGroup** | id, name, position, isCollapsed, workspaceId | workspace, channels |
| **ChannelMember** | userId+channelId (composite PK), muted, starred, lastRead, joinedAt | user, channel |
| **Message** | id, content, authorId?, channelId, parentId?, isHidden, hidePreview, removedUserName? | author, channel, parent, replies, attachments, reactions, threadReads, pinnedMessages, savedMessages, mentions, reports |
| **Attachment** | id, messageId, type (IMAGE/VIDEO/AUDIO/DOCUMENT/LINK), url, filename, size?, thumbnailUrl?, width?, height? | message |
| **Reaction** | id, emoji, userId, messageId | user, message. Unique(userId, messageId, emoji) |
| **ThreadRead** | userId+messageId (composite PK), lastRead | user, message |
| **PinnedMessage** | id, messageId, channelId, pinnedById? | message, channel, pinnedBy |
| **PushSubscription** | id, userId, endpoint (unique), p256dh, auth | user (web push) |
| **ExpoPushToken** | id, userId, token, platform | user (mobile push) |
| **SavedMessage** | id, userId, messageId | user, message. Unique(userId, messageId) |
| **Mention** | id, userId, messageId | user, message. Unique(userId, messageId) |

#### Band Management

| Model | Key Fields | Relations |
|---|---|---|
| **Song** | id, title, shortName?, artist?, duration?, key?, bpm?, notes?, lyrics?, arrangement?, youtubeUrl?, spotifyUrl?, workspaceId | workspace, setlistSongs, gigSongs, attachments, medleySongs, recordings. Unique(workspaceId, title, artist) |
| **SongAttachment** | id, songId, filename, url, type, size? | song |
| **Setlist** | id, name, description?, useShortNames, performedAt?, venue?, startTime?, isAutoCreated, workspaceId | workspace, songs, gigSetlists, performers. Unique(workspaceId, name) |
| **SetlistSong** | id, setlistId, songId?, position, type (SONG/MC/SET_BREAK), duration?, label? | setlist, song, notes |
| **SetlistSongNote** | id, setlistSongId, userId, content | setlistSong, user. Unique(userId, setlistSongId). Per-user personal annotation |
| **SetlistPerformer** | id, setlistId, bandMemberId | setlist, bandMember. Unique(setlistId, bandMemberId) |
| **Gig** | id, title, type (GIG/REHEARSAL/RECORDING/OTHER), date, endDate?, soundCheckTime?, eventStartTime?, performanceStartTime?, venue?, address?, venueId?, notes?, pay?, status (PENDING = tentative), isLocked, isPersonal, isPublic, workspaceId | workspace, venueRecord, setlists, songsPlayed, media, attendees, comments, channelPosts, stagePlots, kittyTransactions |
| **GigComment** | id, gigId, content, createdById? | gig, createdBy |
| **GigChannelPost** | id, gigId, channelId, messageId | gig, channel, message. Unique(gigId, channelId). Tracks the card a tentative gig posts into each channel so confirm/reject can edit or delete it |
| **Venue** | id, name, address?, city?, imageUrl?, phone?, email?, website?, capacity?, notes?, workspaceId | workspace, gigs. Unique(workspaceId, name) |
| **GigSetlist** | id, gigId, setlistId, setNumber | gig, setlist. Unique(gigId, setNumber) |
| **GigSong** | id, gigId, songId | gig, song. Unique(gigId, songId) |
| **GigMedia** | id, gigId, type, url, size?, caption?, uploadedById? | gig, uploadedBy |
| **GigAttendee** | id, gigId, bandMemberId, status (ATTENDING/NOT_ATTENDING/MAYBE), paddingBefore?, paddingAfter? | gig, bandMember. Unique(gigId, bandMemberId). Padding feeds cross-workspace conflict detection |
| **BandMember** | id, name, imageUrl?, notes?, isGuest, linkedUserId?, workspaceId | workspace, linkedUser, stints, performances, gigAttendances |
| **InstrumentStint** | id, bandMemberId, instruments (string[]), startDate, endDate? | bandMember |
| **MemberAvailability** | id, userId, workspaceId, date, status (AVAILABLE/UNAVAILABLE/MAYBE), note? | user, workspace. Unique(userId, workspaceId, date) |
| **Medley** | id, name, description?, workspaceId | workspace, songs. Unique(workspaceId, name) |
| **MedleySong** | id, medleyId, songId, position | medley, song. Unique(medleyId, songId) |
| **Contact** | id, name, category, email?, phone?, website?, address?, notes?, workspaceId | workspace |
| **Recording** | id, title, description?, url, type (audio/video), duration?, size?, songId?, workspaceId | song, workspace |
| **PracticeSession** | id, songId, userId, workspaceId, duration, notes?, practicedAt | song, user, workspace |
| **StagePlot** | id, title, data (Json), workspaceId, gigId? | workspace, gig |

#### Social

| Model | Key Fields | Relations |
|---|---|---|
| **Announcement** | id, title, content, priority, isPinned, workspaceId, expiresAt? | workspace, acknowledgments |
| **AnnouncementAcknowledgment** | id, announcementId, userId, acknowledgedAt | announcement, user. Unique(announcementId, userId) |
| **Poll** | id, question, description?, allowMultiple, isAnonymous, isClosed, expiresAt?, workspaceId, channelId? | workspace, channel, options |
| **PollOption** | id, pollId, text, position | poll, votes |
| **PollVote** | id, optionId, userId | option, user. Unique(optionId, userId) |
| **TimelineEvent** | id, title, description?, eventType, eventDate, imageUrl?, workspaceId | workspace |

#### Achievements

| Model | Key Fields | Relations |
|---|---|---|
| **Achievement** | id, code (unique), name, description, icon, category, threshold?, isBandWide | memberAchievements, bandAchievements |
| **MemberAchievement** | id, achievementId, userId, workspaceId, earnedAt, metadata? | achievement, user, workspace. Unique(achievementId, userId, workspaceId) |
| **BandAchievement** | id, achievementId, workspaceId, earnedAt, metadata? | achievement, workspace. Unique(achievementId, workspaceId) |

#### Financial

| Model | Key Fields | Relations |
|---|---|---|
| **BandKitty** | id, workspaceId (unique), startingBalance, balanceAsOfDate, currency | workspace, transactions |
| **KittyTransaction** | id, kittyId, type (GIG_PAY/FEE/EXPENSE/OTHER_INCOME), category?, amount, description, date, gigId? | kitty, gig |

#### Moderation & Audit

| Model | Key Fields | Relations |
|---|---|---|
| **Report** | id, reporterId, messageId, reason | reporter (User), message. Unique(reporterId, messageId) |
| **BlockedUser** | id, blockerId, blockedUserId | blocker (User), blockedUser (User). Unique(blockerId, blockedUserId) |
| **AuditLog** | id, action, actorId?, targetId?, workspaceId?, metadata? | actor, workspace. Written via `logAudit()` in `lib/audit.js` |

#### Website & Bookings

| Model | Key Fields | Relations |
|---|---|---|
| **WebsiteApiToken** | id, token (SHA-256 hashed), workspaceId | workspace. Bearer token a deployed band website uses to read `/api/website/api/:id/data` |
| **SongRequest** | id, workspaceId, songTitle, artist?, submitterName, submitterEmail?, notes? | workspace. Public website form |
| **ContactSubmission** | id, workspaceId, name, email, subject?, message | workspace. Public website form |
| **BookingRequest** | id, workspaceId, requesterName, requesterEmail, requesterPhone?, venueName?, eventDate?, feeOffer?, message, status, respondedAt?, respondedById? | workspace, respondedBy. Public `/book/<slug>` form |

---

## API Endpoints

### Authentication (`/api/auth`)

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/signup` | No | Register with email/password (Cloudflare Turnstile token verified when `TURNSTILE_SECRET_KEY` is set) |
| POST | `/login` | No | Login, returns JWT tokens |
| POST | `/google` | No | Google OAuth sign-in/sign-up |
| POST | `/link-google` | Yes | Link Google account to existing user |
| POST | `/apple` | No | Sign in with Apple sign-in/sign-up |
| POST | `/link-apple` | Yes | Link Apple account to existing user |
| POST | `/refresh` | No | Rotate refresh token (cookie or body), return new access token |
| POST | `/verify-email` | No | Verify email with token |
| POST | `/resend-verification` | Yes | Resend verification email |
| POST | `/change-email` | Yes | Request email change |
| POST | `/verify-email-change` | No | Confirm new email |
| POST | `/forgot-password` | No | Request password reset email |
| POST | `/reset-password` | No | Reset password with token |
| GET | `/verify-reset-token` | No | Validate reset token |
| GET | `/me` | Yes | Get current user profile |
| PUT | `/me` | Yes | Update profile (displayName, avatarUrl, bio) |
| PUT | `/me/calendar-visibility` | Yes | Set who can see your cross-workspace calendar |
| PUT | `/password` | Yes | Change password |
| POST | `/logout` | No | Logout, revoke presented refresh token, clear cookie |
| POST | `/logout-all` | Yes | Revoke all refresh tokens |
| DELETE | `/account` | Yes | Soft-delete account (30-day grace, then messages anonymized and user purged) |
| GET | `/export` | Yes | Export all user data as JSON |

### User Preferences (`/api/me`)

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/preferences` | Yes | Get synced UI preferences (`User.preferences`) |
| PUT | `/preferences` | Yes | Deep-merge a partial patch (`null` deletes a key); emits `preferences:updated` to the user's other devices |

### Workspaces (`/api/workspaces`)

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/` | Yes | List user's workspaces |
| POST | `/` | Yes | Create workspace |
| GET | `/:id` | Member | Get workspace details |
| PUT | `/:id` | Admin | Update workspace |
| DELETE | `/:id` | Admin | Soft-delete workspace (30-day grace) |
| POST | `/:id/read` | Member | Mark every channel in the workspace read |
| POST | `/:id/leave` | Member | Leave workspace |
| GET | `/:id/members` | Member | List members |
| PUT | `/:id/members/:userId` | Admin | Update member role/displayName |
| DELETE | `/:id/members/:userId` | Admin | Remove member |
| POST | `/:id/members/:userId/reset-password` | Admin | Reset member's password |
| GET | `/:id/members/:userId/profile` | Member | Get member profile with stats |
| GET | `/:id/members/:userId/events` | Member | Get member's gig/rehearsal history |
| GET | `/:id/invite-code` | Admin | Get current invite code |
| POST | `/:id/invite-code` | Admin | Regenerate invite code |
| POST | `/:id/invite-email` | Admin | Send email invitation |
| POST | `/join/:inviteCode` | Yes | Join workspace via invite code |
| GET | `/:id/export` | Admin | Export workspace data as JSON |
| POST | `/:id/relink-messages` | Admin | Relink orphaned imported messages and sync band member avatars |
| GET | `/:id/orphaned-authors` | Admin | List imported author names with no linked user |
| POST | `/:id/apply-message-mappings` | Admin | Apply author-name to user mappings |

### Channels (`/api/channels`)

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/workspace/:id` | Member | List channels |
| POST | `/workspace/:id` | Member | Create channel |
| GET | `/:channelId` | ChannelMember | Get channel details |
| PUT | `/:channelId` | ChannelMember | Update channel |
| DELETE | `/:channelId` | ChannelMember | Delete channel |
| POST | `/:channelId/members` | ChannelMember | Add member |
| DELETE | `/:channelId/members/:userId` | ChannelMember | Remove member |
| PUT | `/:channelId/mute` | ChannelMember | Mute/unmute |
| PUT | `/:channelId/star` | ChannelMember | Star/unstar |
| POST | `/:channelId/read` | ChannelMember | Mark as read |
| GET | `/workspace/:id/dms` | Member | List DMs |
| POST | `/workspace/:id/dm` | Member | Create or get DM |
| POST | `/:channelId/pin-setlist` | Yes | Pin a setlist to the channel header |
| DELETE | `/:channelId/pin-setlist` | Yes | Unpin the channel's setlist |

### Channel Groups (`/api/channel-groups`)

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/workspace/:id` | Member | List groups |
| POST | `/workspace/:id` | Member | Create group |
| PUT | `/workspace/:id/reorder` | Member | Reorder groups |
| PUT | `/:groupId` | Member | Update group |
| DELETE | `/:groupId` | Member | Delete group |
| PUT | `/:groupId/channels/:channelId` | Member | Move channel to group |
| DELETE | `/channels/:channelId` | Member | Remove channel from its group |

### Messages (`/api/messages`)

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/channel/:channelId` | ChannelMember | Get messages (cursor = oldest message UUID; returns `hasMore`, `nextCursor`) |
| GET | `/channel/:channelId/around/:messageId` | ChannelMember | Anchored window for jump-to-message (`hasMoreBefore`/`hasMoreAfter`; `?side=after` pages forward) |
| POST | `/channel/:channelId` | ChannelMember | Create message (rate limited: 30/min) |
| PUT | `/:messageId` | Author | Edit message |
| PATCH | `/:messageId/preview` | Author | Dismiss/restore link preview (`hidePreview`) |
| DELETE | `/:messageId` | Author | Delete message |
| GET | `/:messageId/replies` | Yes | Get thread replies |
| POST | `/:messageId/reactions` | Yes | Add emoji reaction |
| DELETE | `/:messageId/reactions/:emoji` | Yes | Remove reaction |
| POST | `/:messageId/pin` | ChannelMember | Pin message |
| DELETE | `/:messageId/pin` | ChannelMember | Unpin message |
| GET | `/channel/:channelId/pins` | ChannelMember | Get pinned messages |
| POST | `/:messageId/thread-read` | Yes | Mark thread as read |
| GET | `/:messageId/seen-by` | Yes | Channel members who have read the message |
| POST | `/:messageId/save` | Yes | Save (bookmark) message |
| DELETE | `/:messageId/save` | Yes | Unsave message |
| GET | `/workspace/:workspaceId/saved` | Yes | List saved messages |
| GET | `/search/:workspaceId` | Member | Full-text search |
| GET | `/timeline/:workspaceId` | Member | All messages across accessible channels ("All Messages" view) |
| GET | `/activity/:workspaceId` | Member | Mentions/replies/reactions activity feed |

All `/api/messages/*` responses carry `Cache-Control: no-store` (prevents the 304 cache-poisoning seen in the April 2026 rate-limit incident).

### Songs (`/api/songs`)

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/workspace/:id` | Member | List songs |
| POST | `/workspace/:id` | Member | Create song |
| GET | `/:songId` | Yes | Get song details |
| PUT | `/:songId` | Yes | Update song |
| DELETE | `/:songId` | Yes | Delete song |
| POST | `/workspace/:id/bulk` | Member | Bulk import songs |
| POST | `/workspace/:id/enrich` | Member | Enrich with BPM/key metadata |
| GET | `/metadata-status` | Yes | Check metadata service status |
| GET | `/:songId/attachments` | Yes | Get song attachments |
| POST | `/:songId/attachments` | Yes | Add attachment |
| DELETE | `/:songId/attachments/:id` | Yes | Delete attachment |

### Setlists (`/api/setlists`)

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/workspace/:id` | Member | List setlists |
| POST | `/workspace/:id` | Member | Create setlist |
| GET | `/:setlistId` | Yes | Get setlist with songs |
| PUT | `/:setlistId` | Yes | Update setlist |
| DELETE | `/:setlistId` | Yes | Delete setlist |
| POST | `/:setlistId/songs` | Yes | Add song |
| DELETE | `/:setlistId/songs/:songId` | Yes | Remove song |
| PUT | `/:setlistId/reorder` | Yes | Reorder songs |
| POST | `/:setlistId/duplicate` | Yes | Duplicate setlist |
| POST | `/:setlistId/mc` | Yes | Add MC section |
| POST | `/:setlistId/set-break` | Yes | Add set break |
| GET | `/:setlistId/performers` | Yes | Get performers |
| PUT | `/:setlistId/performers` | Yes | Set performers |
| DELETE | `/:setlistId/items/:itemId` | Yes | Remove item |
| PUT | `/:setlistId/items/:itemId` | Yes | Update item |
| POST | `/workspace/:id/import` | Member | Import a setlist from text |
| POST | `/workspace/:id/import-multiset` | Member | Import a multi-set setlist |
| GET | `/:setlistId/my-notes` | Yes | Current user's personal notes for the setlist |
| PUT | `/songs/:setlistSongId/my-note` | Yes | Upsert/delete a personal note on a setlist song |

### Gigs (`/api/gigs`)

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/workspace/:id` | Member | List gigs (filterable by type, status, date range) |
| GET | `/workspace/:id/next` | Member | Next upcoming event (banner) |
| GET | `/all-workspaces` | Yes | Cross-workspace calendar |
| GET | `/workspace/:id/stats` | Member | Gig statistics |
| POST | `/workspace/:id` | Member | Create gig (optionally as tentative `PENDING`, posting a card into chosen channels) |
| POST | `/:gigId/confirm` | Admin | Confirm tentative gig (PENDING -> SCHEDULED, edits channel cards) |
| POST | `/:gigId/reject` | Admin | Reject tentative gig (PENDING -> CANCELLED, removes channel cards) |
| GET | `/my-conflicts` | Yes | Overlapping ATTENDING gigs across workspaces (`services/calendarConflicts.js`) |
| GET | `/:gigId` | Yes | Get gig details |
| PUT | `/:gigId` | Yes | Update gig |
| DELETE | `/:gigId` | Yes | Delete gig |
| PUT | `/:gigId/complete` | Yes | Mark gig as completed |
| POST | `/:gigId/duplicate` | Yes | Duplicate gig |
| POST | `/:gigId/setlists` | Yes | Add setlist to gig |
| PUT | `/:gigId/setlists/reorder` | Yes | Reorder setlists |
| DELETE | `/:gigId/setlists/:gigSetlistId` | Yes | Remove setlist from gig |
| GET | `/:gigId/media` | Yes | List media |
| POST | `/:gigId/media` | Yes | Add media |
| DELETE | `/:gigId/media/:mediaId` | Yes | Delete media |
| PUT | `/:gigId/my-attendance` | Yes | Set own attendance status + padding |
| GET/POST | `/:gigId/comments` | Yes | List / add event comments |
| PUT/DELETE | `/:gigId/comments/:commentId` | Yes | Edit (author) / delete (author or admin) comment |
| POST | `/workspace/:id/auto-link-setlists` | Member | Link setlists to gigs by date |
| GET/POST | `/workspace/:id/calendar-token` | Member / Admin | Get / regenerate iCal feed token |
| GET | `/workspace/:id/calendar.ics` | Token | iCal feed (query-string token) |
| POST | `/workspace/:id/preview-ics`, `/workspace/:id/import-ics` | Admin | Preview / import `.ics` events |

### Other Band Features

| Route Prefix | Endpoints | Description |
|---|---|---|
| `/api/band-members` | GET, POST, GET/:id, PUT/:id, DELETE/:id | Band member roster with instrument stints |
| `/api/availability` | GET /workspace/:id, GET .../me, PUT .../date/:date, PUT .../bulk, DELETE .../date/:date, GET .../summary/:date | Member availability calendar |
| `/api/contacts` | GET, POST, GET/:id, PUT/:id, DELETE/:id | Shared contacts (venues, engineers, etc.) |
| `/api/announcements` | GET, POST, GET/:id, PUT/:id, DELETE/:id, POST/:id/acknowledge | Workspace announcements |
| `/api/polls` | GET, POST, GET/:id, PUT/:id, DELETE/:id, POST/:id/vote, POST/:id/close | Polls for band decisions |
| `/api/medleys` | GET, POST, GET/:id, PUT/:id, DELETE/:id, PUT/:id/reorder | Song medleys/groupings |
| `/api/timeline` | GET, POST, PUT/:id, DELETE/:id, POST .../generate, POST .../regenerate (admin) | Band history timeline |
| `/api/achievements` | GET/definitions, GET .../band, .../members, .../me, .../leaderboard, POST .../check, POST .../award (admin) | Badges and achievements |
| `/api/recordings` | GET, POST, GET/:id, PUT/:id, DELETE/:id | Band recordings |
| `/api/kitty` | GET, PUT (admin), POST/transactions, PUT/transactions/:id, DELETE/transactions/:id | Band finances (plan-gated) |
| `/api/venues` | GET, POST, GET/:id, PUT/:id, DELETE/:id | Shared venue records linked from gigs |
| `/api/stage-plots` | GET, POST, GET/:id, PUT/:id, DELETE/:id, POST/:id/duplicate | Stage plot editor data |
| `/api/practice` | POST, GET .../me, GET .../summary, DELETE/:sessionId | Practice tracker (plan-gated) |
| `/api/suggestions` | GET .../mashups/:songId, .../transitions, .../recommendations, POST .../optimize-setlist | Song intelligence (plan-gated) |

### Utility

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/api/link-preview` | Yes | Fetch URL metadata for rich previews |
| GET | `/api/push/vapid-key` | No | Get VAPID public key |
| POST | `/api/push/subscribe` | Yes | Subscribe to push notifications |
| POST | `/api/push/unsubscribe` | Yes | Unsubscribe |
| POST/DELETE | `/api/push/expo-token` | Yes | Register / remove Expo push token (mobile) |
| GET | `/api/push/snooze-status` | Yes | Get snooze status |
| POST | `/api/push/snooze` | Yes | Snooze notifications |
| GET | `/api/push/unread-count` | Yes | Total unread count for app icon badge (`lib/unreadCount.js`) |
| GET/PUT | `/api/push/preferences/:workspaceId` | Yes | Per-workspace notification toggles |
| POST | `/api/uploads` | Yes | Upload single file (images 15MB, audio/video 500MB, documents 10MB; workspace quota enforced) |
| POST | `/api/uploads/multiple` | Yes | Upload multiple files (max 5) |
| POST | `/api/slack-import/workspace/:id/parse`, `/import`, `/update-files` | Admin | Import from Slack export |
| POST | `/api/workspace-import/parse`, `/execute` | Yes | Import a BandChat workspace export |
| GET | `/api/subscriptions/:workspaceId/plan` | Member | Effective plan + limits |
| POST | `/api/subscriptions/:workspaceId/activate` | Admin | Activate a RevenueCat purchase |
| POST | `/api/subscriptions/webhooks/revenuecat` | Secret | RevenueCat webhook |
| GET/POST | `/api/sync/:workspaceId/pull`, `/push` | Member | Delta pull / offline mutation push (see `SYNC-SPEC.md`) |
| POST | `/api/reports` | Yes | Report a message |
| GET | `/api/blocks` | Yes | List blocked users |
| POST | `/api/blocks` | Yes | Block a user |
| DELETE | `/api/blocks/:userId` | Yes | Unblock a user |
| GET | `/api/health` | No | Health check |

### Website, Public Pages & Bookings

| Route Prefix | Endpoints | Description |
|---|---|---|
| `/api/website` | GET/:id, PUT/:id/config, POST/:id/deploy, POST/:id/sync, GET/:id/status, GET/:id/template-version, POST/:id/upgrade-template, DELETE/:id | Managed band website (admin, except reads). See `SYNC-SPEC.md` |
| `/api/website/api/:id` | GET /data (WebsiteApiToken), POST /song-request, POST /contact | Endpoints called by the deployed band website |
| `/api/public/shows` | GET/:gigId | Public show page for gigs with `isPublic` (no auth; setlist withheld until COMPLETED) |
| `/api/bookings` | GET/POST /public/:slug, GET/PUT .../workspace/:id/settings, GET .../workspace/:id, PUT/:id, DELETE/:id | Public booking form + admin inbox |

### System Admin (`/api/admin`, `isSystemAdmin`)

Stats, users (list/detail/toggle-admin), workspaces (list/plan override/bulk delete), storage (stats/orphans/cleanup/recalculate), database and per-workspace backups (create/list/download/restore), deleted items (restore/purge), and audit log (`/audit`, `/audit/stats`).

---

## WebSocket Events

### Server → Client (Broadcast)

| Event | Payload | Description |
|---|---|---|
| `message:new` | message object | New message in channel |
| `message:reply` | message object | New thread reply |
| `message:updated` | message object | Message edited (or link preview dismissed) |
| `message:deleted` | { messageId, channelId, parentId } | Message deleted |
| `reaction:added` | { messageId, emoji, user } | Reaction added |
| `reaction:removed` | { messageId, emoji, userId } | Reaction removed |
| `message:pinned` | { messageId, channelId } | Message pinned |
| `message:unpinned` | { messageId, channelId } | Message unpinned |
| `typing:start` | { channelId, userId, displayName } | User typing |
| `typing:stop` | { channelId, userId } | User stopped typing |
| `presence:updated` | { userId, status } | Online status changed |
| `channel:created` | channel object | New channel created |
| `channel:updated` | channel object | Channel info changed |
| `channel:deleted` | { channelId } | Channel deleted |
| `channel:member:added` | { channelId, userId } | Member added to channel |
| `channel:member:removed` | { channelId, userId } | Member removed from channel |
| `dm:created` | channel object | New DM created |
| `song:created` | song object | New song added |
| `member:removed` | { workspaceId, userId } | Member removed from workspace |
| `force:logout` | - | Force logout (account deleted) |
| `slack-import:progress` | { stage, current, total, detail } | Slack import progress |
| `mention` | { messageId, channelId, ... } | Current user was @mentioned (to `user:{id}` room) |
| `channel:read` / `workspace:read` | { channelId } / { workspaceId } | Read state changed on another of the user's devices |
| `badge:update` | { count } | New app-icon unread count (from `lib/unreadCount.js`) |
| `preferences:updated` | preferences patch | Synced UI preferences changed on another device (to `user:{id}` room) |
| `gig:created` / `gig:updated` / `gig:deleted` | gig object / { gigId } | Gig changes. Created/updated for personal gigs go only to the creator + workspace admins (`user:` rooms); everything else to the workspace room |
| `gig:commentAdded` / `gig:commentUpdated` / `gig:commentDeleted` | { gigId, comment \| commentId } | Event comments; audience from `resolveCommentAudience()` |
| `calendar:conflictsChanged` | - | Cross-workspace attendance conflicts need re-fetching |
| `bookingRequest:new` | booking | New public booking request (admins) |
| `plan:updated` | { workspaceId, plan } | Workspace subscription changed |
| `workspace:deleted` / `workspace:removed` | { workspaceId } | Workspace soft-deleted / user removed from it |

Every band-data entity also broadcasts CRUD events to the workspace room, named `<entity>:created|updated|deleted` (plus a few specific ones): `song:*`, `songs:bulkCreated`, `songs:enriched`, `setlist:*` (incl. `songAdded`, `reordered`, `performersUpdated`), `medley:*`, `bandMember:*`, `contact:*`, `venue:*`, `recording:*`, `stagePlot:*`, `timeline:*`, `announcement:*`, `poll:*` (incl. `voted`, `closed`), `availability:*`, `kitty:*`, `channelGroup:*`, `achievement:earned`, `member:joined`, `member:elevated`. Import progress uses `slack-import:file-progress`, `songs:import-progress` and `workspace-import:progress`.

### Client → Server

| Event | Payload | Description |
|---|---|---|
| `channel:join` | channelId | Join channel room |
| `channel:leave` | channelId | Leave channel room |
| `typing:start` | { channelId } | Start typing indicator |
| `typing:stop` | { channelId } | Stop typing indicator |
| `presence:update` | { status } | Update presence status |
| `workspace:join` | workspaceId | Join workspace room |

### Socket Authentication
- JWT token passed via `socket.handshake.auth.token`
- On connect: user auto-joins `user:{userId}` room + all workspace/channel rooms
- Rate limits applied per-event per user (e.g., typing: 60/min, channel join/leave: 30/min, workspace join: 10/min)
- Hardening: `maxHttpBufferSize` 1MB, payload validation, max 5 concurrent sockets per user (oldest evicted), eviction from rooms on membership removal

---

## Authentication & Security

### JWT Token Flow
1. Login/signup returns access token (1 hour, HS256) + refresh token (14 days)
2. Access token sent in `Authorization: Bearer <token>` header
3. Web: refresh token is set as an httpOnly `SameSite=None; Secure` cookie, with a `sessionStorage` copy sent in the body as a fallback for browsers that block the cross-site cookie (Vercel client vs. Railway API). Mobile: tokens live in Expo SecureStore and the refresh token is sent in the body
4. When expired, client calls `POST /auth/refresh`; the server deletes the presented token and issues a new one — **single-use, no grace period**
5. Refresh tokens are SHA-256 hashed before database storage
6. `JWT_SECRET` / `JWT_REFRESH_SECRET` are checked at startup; production refuses to boot with a missing, short (<32 chars) or common secret

Because rotation is single-use, two concurrent refreshes with the same token make the loser get `401 "Refresh token has been revoked"` and log out. Both clients therefore deduplicate **inside** `refreshAccessToken()` (`client/src/services/api.js`, `mobile/src/services/api.js`) with a shared in-flight `_refreshPromise` — callers must never invoke the underlying refresh directly or add their own locks. On web, `ApiService` also broadcasts every `setTokens()`/`clearTokens()` over `BroadcastChannel('bandchat-auth')` so same-origin tabs pick up the rotated token (`_applyAuthBroadcast()`). Still unresolved: web vs. mobile races, and a tab reopened after other tabs rotated the token; the full fix is a server-side reuse-grace window.

### Middleware Chain
| Middleware | Description |
|---|---|
| `authenticate` | Verifies JWT, attaches `req.user` |
| `isWorkspaceMember` | Checks workspace membership via `req.params.workspaceId` |
| `isWorkspaceAdmin` | Checks admin role |
| `isChannelMember` | Checks channel membership (public channels allow all workspace members) |
| `isSystemAdmin` | Platform-wide admin (`User.isSystemAdmin`), guards `/api/admin/*` |

New routes should throw `ApiError` inside `asyncHandler` (`server/src/lib/apiError.js`); the global error handler in `app.js` returns `{ error, code?, requestId }` and only logs 5xx at error level. Free-form text should be validated with `checkText()` / `TEXT_LIMITS` from `lib/validators.js`, and IDs with `isValidUUID()`.

### Rate Limits
| Scope | Limit | Window | Keyed by |
|---|---|---|---|
| General API (`/api/*`) | 5000 requests | 15 minutes | authenticated user (JWT) → fallback IP |
| Auth endpoints (login, signup, etc.) | 10 attempts | 15 minutes | user / IP |
| Token verification (email, password reset) | 10 attempts | 15 minutes | IP |
| Refresh token | 10 attempts | 1 minute | IP |
| Message creation | 30 messages | 1 minute | user |
| Message search / timeline / activity | 30 requests | 1 minute | user |
| Data export | 5 requests | 1 hour | user |
| Sync pull | 60 requests | 1 minute | IP |
| Uploads | 10 uploads | 1 minute | user |
| Link previews | 20 requests | 1 minute | user |
| Invite join | 5 attempts | 15 minutes | IP |
| Workspace import | 5 attempts | 15 minutes | user |
| Website deploy / template upgrade | 5 requests | 1 hour | IP |
| System admin API | 30 requests | 1 minute | user |
| iCal feed | 10 requests | 1 minute | IP |
| Public website / booking forms | 20 submissions | 1 hour | IP |
| Public booking page lookup | 60 requests | 1 hour | IP |
| Socket events | Varies per event | 1–10 seconds | socket |

`apiLimiter` decodes the JWT inline (it runs before per-route `authenticate`, so `req.user` isn't yet populated). `OPTIONS` preflights are skipped from the count to avoid CORS doubling every user's effective budget. See `server/src/middleware/rateLimit.js` (`userKey` helper) for the keying logic.

### Security Features
- Passwords hashed with bcrypt (12 rounds)
- Helmet HTTP security headers (CSP, X-Frame-Options, etc.) on the API; the web client's CSP lives in `client/vercel.json` (allows Google Sign-In and Cloudflare Turnstile)
- Cloudflare Turnstile bot check on signup (web widget + mobile `TurnstileModal`), enforced only when `TURNSTILE_SECRET_KEY` is set
- CORS restricted to configured origins
- Frame ancestors set to `'none'`
- Input validation on display names (XSS prevention)
- Avatar URL validation (HTTP/HTTPS only)
- Admins cannot change other users' emails
- Password reset revokes all sessions
- Account deletion is a soft-delete with a 30-day grace period; messages are anonymized on purge
- Uploads validated by magic bytes, stored under MIME-derived extensions, with per-workspace storage quotas
- Website API tokens and refresh tokens stored only as SHA-256 hashes
- Synced preferences: prototype-pollution key blocklist, depth cap 32, 256KB patch / 512KB stored caps, Serializable transaction with retry
- Security-relevant actions written to `AuditLog` via `logAudit()`
- Content reporting with email notification
- User blocking with server-side message filtering

---

## Third-Party Services

### Cloudflare R2
- **Purpose:** File and image hosting (S3-compatible API via `server/src/lib/storage.js`)
- **Usage:** Profile avatars, message attachments, gig media, song attachments, recordings, database backups
- **Config:** `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_URL`
- **Limits:** Images 15MB (iPhone HEIC transcoded to JPEG on-device), audio/video 500MB, documents 10MB, 5 files per batch; per-workspace quota tracked in `Workspace.storageUsedBytes` (plan-dependent)
- **Thumbnails:** `sharp` writes 400px-wide JPEGs to the `thumbnails/` prefix
- **Legacy:** Cloudinary URLs from before the migration are still accepted and rendered

### RevenueCat
- **Purpose:** Per-workspace FREE/PRO subscriptions via mobile in-app purchases
- **Config:** `REVENUECAT_SECRET_KEY`, `REVENUECAT_WEBHOOK_SECRET` (server); public SDK keys on mobile
- **Products:** `bandchat_pro_monthly`, `bandchat_pro_annual`, `bandchat_pro_lifetime`
- **Limits:** `server/src/lib/planLimits.js`; `getEffectivePlan()` checks expiry at read time

### Cloudflare Turnstile
- **Purpose:** Bot protection on signup
- **Config:** `TURNSTILE_SECRET_KEY` (server, `lib/turnstile.js`), `VITE_TURNSTILE_SITE_KEY` (web), `EXPO_PUBLIC_TURNSTILE_SITE_KEY` (mobile)
- **Behavior:** Verification is a no-op when the secret is unset, so unconfigured environments never block signup

### GitHub + Vercel (band websites)
- **Purpose:** Provision and rebuild per-band websites at `<slug>.bandchat.app`
- **Config:** `GITHUB_TOKEN`, `VERCEL_TOKEN`, `VERCEL_TEAM_ID`, `WEBSITE_TEMPLATE_REPO`, `WEBSITE_GITHUB_ORG`
- **Details:** See `SYNC-SPEC.md`

### Resend
- **Purpose:** Transactional email delivery
- **Usage:** Email verification, password reset, workspace invitations, content reports
- **Config:** `RESEND_API_KEY`, `RESEND_DOMAIN`
- **From address:** `noreply@bandchat.app`
- **Fallback:** If no API key, emails are logged to console

### Google OAuth
- **Purpose:** Google Sign-In authentication
- **Usage:** Login/signup via Google account, account linking
- **Config:** `GOOGLE_CLIENT_ID` (shared between server, web client, mobile), plus `GOOGLE_IOS_CLIENT_ID` for the iOS app
- **Library:** `google-auth-library` (server), `@react-oauth/google` (web client)

### Sign in with Apple
- **Purpose:** Apple ID login/signup and account linking (`/api/auth/apple`, `/api/auth/link-apple`)
- **Verification:** Identity token checked against Apple's JWKS with audience `APPLE_BUNDLE_ID`

### Railway
- **Purpose:** Server hosting and managed PostgreSQL
- **Services:** Database, server (Node.js)
- **Auto-deploy:** From `main` branch

### Vercel
- **Purpose:** Web client hosting (static Vite build) and band websites
- **Auto-deploy:** From `main` branch

### Song metadata sources
- **Services:** iTunes, Deezer, YouTube (`YOUTUBE_API_KEY`), SongBPM scraper, and Spotify (search-URL generation only; API access restricted) in `server/src/services/`
- **Usage:** Songs are created immediately, then enriched (BPM, key, duration, links) in the background with progress over Socket.IO
- **Attribution:** GetSongBPM attribution required, shown in app footer

---

## Client Architecture

### Project Structure
```
client/src/
├── components/
│   ├── auth/           # Login, Signup, GoogleSignInButton, TurnstileWidget, ForgotPassword, ResetPassword, VerifyEmailChange
│   ├── band/           # Songs, Setlists, Calendar, GigForm, Venues, StagePlotCreator, BookingInbox, LiveMode, Practice, Kitty, etc. (28 entries)
│   ├── channels/       # Sidebar, ChannelView, ChannelMembersPanel, PinnedMessagesPanel, SettingsModal, WebsiteTab, NewMessageModal
│   ├── common/         # ConfirmDialog, ContextMenu, ErrorBoundary, ImageLightbox, Modal, Skeleton, UpgradePrompt, WhatsNewModal, etc.
│   ├── landing/        # LandingPage
│   ├── legal/          # PrivacyPolicy, TermsOfService, Support
│   ├── messages/       # MessageList, MessageInput, ReactionPicker, LinkPreviewCard, SavedMessages, ActivityFeed, AllMessages
│   ├── navigation/     # MobileNav
│   ├── public/         # ShowPage, BookingForm (no auth)
│   ├── threads/        # ThreadView
│   └── workspaces/     # WorkspaceList, WorkspaceView, WorkspaceSwitcher, OnboardingWizard, SlackImportWizard, WorkspaceImportWizard, JoinWorkspace
├── context/            # AuthContext, SocketContext, ThemeContext, ToastContext
├── hooks/              # useLongPress, useOnlineStatus, useSwipeGesture, useIsAdmin
├── services/           # api.js, storage.js, userPreferences.js, push.js, badge.js, haptic.js, nativeApp.js, platform.js
├── utils/              # emojiFrequency, setlistExport, channelGroupSort, urlSafety, format helpers, etc.
client/styles/          # main.css (Tailwind + custom properties), markdown.css, stagePlot.css
```

### Key Client Patterns
- **API service** (`services/api.js`): access token in memory, single-flight `refreshAccessToken()`, cross-tab token sync over `BroadcastChannel('bandchat-auth')` (see Authentication & Security)
- **Storage wrappers** (`services/storage.js`): all persistent UI state goes through `getString`/`setJSON`/etc., which swallow Safari private-mode `QuotaExceededError` instead of crashing the error boundary
- **Synced preferences** (`services/userPreferences.js`, mirrored on mobile): theme mode/palette, per-workspace themes, sidebar sort/collapse state and blocked link-preview domains are stored server-side in `User.preferences`. Writes are debounced (500ms), deduped by value equality, flushed on `pagehide`, and cancelled across logout via an epoch counter; remote changes arrive via `preferences:updated`. Device-bound state (auth tokens, scroll position, emoji frequency, last-seen version) stays local. Design: `user-preferences-sync-plan.md`
- **Message list**: renders all loaded messages (no DOM cap); `MessageRow` is memoized with primitive per-row props and a memoized `ctx` bundle. Older pages load via cursor pagination from both an `IntersectionObserver` and a `scrollTop < 100` listener
- **Anchored windows (jump-to-message)**: `ChannelView` loads `/around/:messageId`, tracks `hasNewer`, pages forward with `?side=after`, holds incoming `message:new` events until caught up, shows a "Jump to latest" pill, and bumps `listGenerationRef` whenever the list is replaced wholesale
- **Emoji frequency** (`utils/emojiFrequency.js`): every emoji surface leads with the user's most-used emojis; any code path that applies an emoji must call `trackEmojiUsage()`
- **Code splitting**: auth/legal/public routes lazy-loaded via `lazyRetry()` in `App.jsx`

### Routes
| Path | Component | Auth |
|---|---|---|
| `/login` | Login | Public only |
| `/signup` | Signup | Public only |
| `/forgot-password` | ForgotPassword | Public only |
| `/reset-password` | ResetPassword | Public only |
| `/verify-email-change` | VerifyEmailChange | None |
| `/privacy` | PrivacyPolicy | None |
| `/terms` | TermsOfService | None |
| `/support` | Support | None |
| `/show/:gigId` | ShowPage (public show page) | None |
| `/book/:slug` | BookingForm (public booking request) | None |
| `/join/:inviteCode` | JoinWorkspace | Private |
| `/workspace/:workspaceId/*` | WorkspaceView | Private |
| `/` | WorkspaceList | Private |

### Theming
- 20+ themes via CSS custom properties (`--color-primary`, `--color-sidebar-bg`, etc.), with optional per-workspace overrides
- Auto (follows system) / light / dark mode
- Theme state lives in `ThemeContext` and is synced across devices through `userPreferences` (FREE plan limited to a subset of themes)

---

## Mobile App Architecture

### Project Structure
```
mobile/src/
├── screens/            # 55 screens organized by feature
│   ├── auth/           # Login, Signup, ForgotPassword, BiometricLock
│   ├── band/           # Songs, Setlists, Gigs, Venues, StagePlotEditor, Kitty, LiveMode, Practice, etc. (28 screens)
│   ├── settings/       # Settings, EditProfile, Security, Appearance, Notifications, Upgrade, WebsiteSettings, etc. (10)
│   ├── share/          # ShareReceive (share-extension target)
│   ├── workspace/      # ChannelList, Channel, Thread, Search, Activity, Pinned, Saved, Timeline, MemberProfile, ChannelSettings
│   └── workspaces/     # WorkspaceList, OnboardingWizard
├── navigation/         # RootNavigator, AuthStack, AppStack (per-screen ErrorBoundary via `layout`)
├── components/         # MessageBubble, MessageActionSheet, ActionSheet, EmojiPicker, TurnstileModal, split/ (iPad), etc.
├── context/            # AuthContext, DatabaseContext, SocketContext, ThemeContext, ToastContext
├── hooks/              # useDiscardChangesGuard, useLayout, useMessageActions, useDebounce
├── services/           # api.js (~2000 lines, TTL cache), database.js, syncQueue.js, socketSyncHandler.js,
│                       # userPreferences.js, storage.js, notifications.js, widgetService.js
└── utils/              # audioPlaybackCoordinator, emojiFrequency, prepareImageUpload, touchTarget, haptics, formatDate, etc.
```

### Key Mobile Patterns
- **API service** (`services/api.js`): in-memory TTL cache invalidated on mutations; single-flight `refreshAccessToken()` (same rules as web — never refresh outside it); tokens in SecureStore
- **Local SQLite cache** (`expo-sqlite`, `services/database.js`): a per-user `bandchat_<userId>.db` opened by `DatabaseContext`. `socketSyncHandler.js` writes socket events (messages, songs, gigs, channels, members) into it, `ChannelScreen` shows cached messages instantly before the network fetch, and offline sends are queued in `sync_queue` (`syncQueue.js`) and replayed through the normal REST endpoints on reconnect (max 5 retries). The app works without the DB if it fails to open. See `SYNC-SPEC.md`
- **Storage wrappers** (`services/storage.js`): UI state via `getUiState`/`setUiState`/`getUiString`/`setUiString`/`removeUiState`; the default `storage` export is SecureStore-backed and for auth tokens only
- **Synced preferences** (`services/userPreferences.js`): mirror of the web module; `ThemeContext` exposes `modeSetting` (`auto`/`light`/`dark`, what the user picked) and resolved `mode`
- **Keyboard**: always `KeyboardAvoidingView` from `react-native-keyboard-controller` with `behavior="padding"` on both platforms (`KeyboardProvider` in `App.js`); Android 15+ edge-to-edge ignores window resizing
- **Insets**: bottom-anchored UI pads by `useSafeAreaInsets().bottom`; touch targets use `MIN_TOUCH_TARGET` (44 iOS / 48 Android) from `utils/touchTarget.js`
- **Unsaved edits**: edit screens use `useDiscardChangesGuard` so back gesture/button asks before discarding; sub-view forms use `usePreventRemove`
- **Audio**: every audio player registers with `utils/audioPlaybackCoordinator.js` so only one plays at a time
- **Chat video**: video attachments render outside the bubble's swipe/long-press gesture tree (see `CLAUDE.md` before changing)
- **Jump-to-message**: `ChannelScreen` mirrors the web anchored-window logic (`hasNewer`, held socket messages, `listGenerationRef`)
- **Emoji frequency**: `utils/emojiFrequency.js` (async; `peekFrequentEmojis()` for the first frame); swipe-to-react and the quick-react row also call `trackEmojiUsage()`
- **Images**: picker results go through `utils/prepareImageUpload.js` (HEIC to JPEG) before upload

### Navigation
- `@react-navigation/native-stack`
- AuthStack (Login, Signup, ForgotPassword) + AppStack (all other screens)
- Deep linking (`bandchat://`, `https://bandchat.vercel.app`) to workspaces and channels, handled by `handleDeepLink()` in `App.js`
- iPad split view (channel list + channel) when `useLayout().isSplitView` (iPad, width >= 720)
- Status bar style chosen in `App.js` (header colour, or page background for `HEADERLESS_ROUTES`)

### Native Features
- Push notifications (Expo Notifications; Android channels with distinct vibration patterns per type)
- Device calendar sync (Expo Calendar)
- In-app subscriptions (RevenueCat)
- Sign in with Apple, biometric app lock
- Share extension, home-screen quick actions, iOS widgets
- Camera and photo library (Expo Image Picker)
- Haptic feedback (Expo Haptics)
- Secure token storage (Expo Secure Store)
- Pull-to-refresh on all list screens
- Skeleton loaders for loading states
- Error boundary wrapping entire app
- Offline detection banner, cached messages, and queued offline sends

### Build Configuration
- **Bundle ID:** `com.bandchat.mobile`
- **EAS profiles:** development (dev client, internal), preview (internal), production (App Store / Play Store)
- **Plugins (partial):** expo-secure-store, expo-asset, expo-font, expo-calendar, expo-image-picker, expo-notifications, expo-media-library, expo-quick-actions, expo-apple-authentication, expo-video, plus a widget extension target (`com.bandchat.mobile.BandChatWidgets`)
