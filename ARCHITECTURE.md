# BandChat Architecture

This document describes the technical architecture, data flow, and design decisions of BandChat.

## Table of Contents

- [System Overview](#system-overview)
- [Technology Stack](#technology-stack)
- [Data Model](#data-model)
- [Authentication Flow](#authentication-flow)
- [Real-time Communication](#real-time-communication)
- [API Design](#api-design)
- [Frontend Architecture](#frontend-architecture)
- [Security](#security)
- [Performance Considerations](#performance-considerations)

---

## System Overview

BandChat is a Slack-like collaboration platform designed for bands and musicians. It combines real-time messaging with band-specific features like song management, setlist building, gig tracking, and availability calendars.

There are two parallel frontends for the same backend: the React web client (`client/`, hosted on Vercel) and the Expo/React Native mobile app (`mobile/`). The diagram shows the web client; the mobile app talks to the server the same way (REST + Socket.IO) and adds a local SQLite cache. The server also provisions optional per-band public websites (see `SYNC-SPEC.md`).

```
┌─────────────────────────────────────────────────────────────────┐
│                        Client (React)                           │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────────┐    │
│  │   Auth   │  │ Messages │  │  Band    │  │   Common     │    │
│  │  Context │  │   View   │  │ Features │  │  Components  │    │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘  └──────────────┘    │
│       │             │             │                             │
│  ┌────┴─────────────┴─────────────┴───────────────────────┐    │
│  │              API Service (fetch)                        │    │
│  │              Socket.IO Client                           │    │
│  └─────────────────────────────────────────────────────────┘    │
└───────────────────────────────┬─────────────────────────────────┘
                                │ HTTPS / WSS
                                ▼
┌───────────────────────────────────────────────────────────────┐
│                      Server (Express)                          │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────────┐   │
│  │   Auth   │  │   REST   │  │ Socket   │  │   Services   │   │
│  │Middleware│  │  Routes  │  │ Handlers │  │  (R2, etc.)  │   │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘  └──────────────┘   │
│       │             │             │                            │
│  ┌────┴─────────────┴─────────────┴───────────────────────┐   │
│  │                    Prisma ORM                           │   │
│  └─────────────────────────────────────────────────────────┘   │
└───────────────────────────────┬────────────────────────────────┘
                                │
                                ▼
                    ┌───────────────────┐
                    │    PostgreSQL     │
                    │     Database      │
                    └───────────────────┘
```

---

## Technology Stack

### Frontend
| Technology | Purpose |
|------------|---------|
| **React 18** | UI framework with hooks |
| **Vite** | Build tool and dev server |
| **Tailwind CSS** | Utility-first styling |
| **React Router 6** | Client-side routing |
| **Socket.IO Client** | Real-time communication |
| **@dnd-kit** | Drag and drop for setlists |
| **date-fns** | Date formatting and manipulation |

### Mobile
| Technology | Purpose |
|------------|---------|
| **Expo SDK 54 / React Native** | Native iOS + Android app |
| **React Navigation (native-stack)** | Navigation |
| **expo-sqlite** | Local message cache and offline send queue |
| **react-native-keyboard-controller** | Keyboard avoidance on both platforms |
| **react-native-purchases** | RevenueCat in-app subscriptions |
| **Expo Notifications / SecureStore** | Push notifications, token storage |

### Backend
| Technology | Purpose |
|------------|---------|
| **Node.js** | Runtime environment |
| **Express** | HTTP server and routing |
| **Socket.IO** | WebSocket server |
| **Prisma** | Database ORM |
| **PostgreSQL** | Primary database |
| **JWT** | Authentication tokens |
| **Cloudflare R2** | File storage (images, audio, video, backups) |
| **sharp** | Server-side image thumbnails |
| **Resend** | Transactional emails |
| **RevenueCat** | Subscription management |
| **web-push / expo-server-sdk** | Web and mobile push notifications |
| **Cloudflare Turnstile** | Bot protection on signup |
| **GitHub + Vercel APIs** | Band website provisioning |

---

## Data Model

The Prisma schema (`server/prisma/schema.prisma`) has 57 models and 8 enums. The diagrams below show the main relationships; `TECHNICAL.md` lists every model.

### Core Entities

```
User ─────────────┬────────── WorkspaceMember ──────────── Workspace
                  │                                            │
                  │                                            │
                  ▼                                            ▼
            ChannelMember ────────── Channel ◄────────── ChannelGroup
                  │                     │
                  │                     │
                  ▼                     ▼
               Message ◄─────────── Attachment
                  │
                  ├── Reaction
                  ├── ThreadRead / PinnedMessage
                  └── SavedMessage / Mention   (per-user bookmarks, @mentions)
```

User and Workspace are soft-deleted (`deletedAt`, 30-day grace period); a Prisma middleware in `server/src/lib/prisma.js` filters them out of every query automatically.

### Band Features

```
Workspace
    │
    ├── Song ──────────────── SongAttachment
    │     │
    │     ├── PracticeSession
    │     └── SetlistSong ──── Setlist ──── GigSetlist ──── Gig ◄──── Venue
    │           │                  │                          │
    │           └── SetlistSongNote└── SetlistPerformer       ├── GigAttendee
    │               (per-user)              │                 ├── GigSong
    │                                       │                 ├── GigMedia
    │                                       │                 ├── GigComment
    │                                       │                 ├── GigChannelPost (tentative gig cards)
    │                                       │                 └── StagePlot
    │                                       ▼
    ├── BandMember ◄─────────────── InstrumentStint
    │
    ├── Medley ──────────────── MedleySong
    │
    ├── Contact
    │
    ├── Announcement ──────── AnnouncementAcknowledgment
    │
    ├── Poll ──────────────── PollOption ──────── PollVote
    │
    ├── TimelineEvent
    │
    ├── MemberAvailability
    │
    ├── Recording
    │
    ├── BandKitty ──────────── KittyTransaction
    │
    ├── Achievement awards (MemberAchievement, BandAchievement)
    │
    └── Website & bookings (WebsiteApiToken, SongRequest, ContactSubmission, BookingRequest)
```

### Key Relationships

| Relationship | Description |
|--------------|-------------|
| User → Workspaces | Users can belong to multiple workspaces (bands) |
| Workspace → Channels | Each workspace has multiple channels |
| Channel → Messages | Messages belong to channels, can have threads (parentId) |
| Workspace → Songs | Songs are workspace-specific |
| Song → Setlist | Songs are added to setlists via SetlistSong junction |
| Gig → Setlists | Gigs can have multiple setlists (multi-set support) |
| BandMember → InstrumentStint | Track instrument history over time |
| BandMember ↔ User | Optional link between band members and user accounts |
| Gig → Venue | Optional link to a shared venue record (free-text `venue`/`address` still supported) |
| Gig status | `PENDING` = tentative (admin confirms or rejects), then `SCHEDULED` → `COMPLETED` / `CANCELLED` |
| Gig → visibility | `isPersonal` limits a gig and its comments to the creator + admins; `isPublic` exposes a public show page |
| Workspace → Plan | Per-workspace FREE/PRO (`plan`, `planExpiresAt`), limits in `server/src/lib/planLimits.js` |
| User → Preferences | `User.preferences` (Json) holds UI settings synced across devices |

### Permission Model

```
Workspace
    │
    ├── ADMIN
    │   ├── Manage members (invite, remove, change roles)
    │   ├── Delete channels
    │   ├── Manage locked gigs; confirm/reject tentative gigs
    │   ├── Create announcements and band members
    │   ├── Workspace settings, kitty settings, iCal token, .ics import
    │   ├── Band website, booking inbox, subscription activation
    │   ├── Delete any event comment
    │   └── Regenerate timeline
    │
    └── MEMBER
        ├── Create channels
        ├── Send messages
        ├── Manage songs, setlists, gigs (incl. creating tentative gigs)
        ├── Comment on events (edit own comments)
        ├── Update own profile
        └── Set own availability and attendance
```

System admins (`User.isSystemAdmin`) are a separate, platform-wide role for the standalone `/admin` dashboard and `/api/admin/*`. Neither role implies the other.

---

## Authentication Flow

### JWT Token Strategy

BandChat uses short-lived access tokens with refresh tokens for security:

```
┌──────────┐         ┌──────────┐         ┌──────────┐
│  Client  │         │  Server  │         │    DB    │
└────┬─────┘         └────┬─────┘         └────┬─────┘
     │                    │                    │
     │  POST /login       │                    │
     │  {email, password} │                    │
     │───────────────────►│                    │
     │                    │  Verify user       │
     │                    │───────────────────►│
     │                    │◄───────────────────│
     │                    │                    │
     │                    │  Generate tokens   │
     │  {accessToken,     │  Store refresh     │
     │   refreshToken}    │───────────────────►│
     │◄───────────────────│                    │
     │                    │                    │
     │  API Request       │                    │
     │  Auth: Bearer xxx  │                    │
     │───────────────────►│                    │
     │                    │  Verify JWT        │
     │  Response          │                    │
     │◄───────────────────│                    │
     │                    │                    │
     │  (Token expired)   │                    │
     │  POST /refresh     │                    │
     │  {refreshToken}    │                    │
     │───────────────────►│                    │
     │                    │  Verify + rotate   │
     │  {new tokens}      │───────────────────►│
     │◄───────────────────│                    │
```

### Token Details

| Token | Lifetime | Storage | Purpose |
|-------|----------|---------|---------|
| Access Token | 1 hour | Memory (web) / SecureStore (mobile) | API authentication |
| Refresh Token | 14 days | httpOnly cookie + `sessionStorage` fallback (web) / SecureStore (mobile) | Obtain new access tokens |

The web `sessionStorage` copy exists because the client (Vercel) and API (Railway) are on different sites, so browsers often block the refresh cookie as third-party.

### Refresh Rotation and Deduplication

Refresh tokens are **single-use with no grace period**: `POST /api/auth/refresh` deletes the presented token and issues a new one. Two refreshes racing on the same token means the loser gets `401 "Refresh token has been revoked"`, which both clients treat as a real logout.

- **Single-flight refresh**: both `client/src/services/api.js` and `mobile/src/services/api.js` share one in-flight `_refreshPromise` inside `refreshAccessToken()`. All callers (401 retry, socket `connect_error`, app resume) go through it; never call the underlying refresh directly or add caller-side locks.
- **Cross-tab sync (web)**: `ApiService` broadcasts every `setTokens()`/`clearTokens()` over `BroadcastChannel('bandchat-auth')` so other open tabs adopt the rotated token instead of later presenting a revoked one.
- **Known gaps**: web and mobile can still race each other, and a tab reopened after other tabs rotated the token is out of luck. The full fix is a short server-side reuse-grace window (needs a schema change).
- Server restarts (each Railway deploy) drop every socket at once; the reconnect storm is when these races show up.

### Signup Protection

Email/password signup requires a Cloudflare Turnstile token (web widget, mobile `TurnstileModal`), verified by `server/src/lib/turnstile.js`. Verification is skipped when `TURNSTILE_SECRET_KEY` is unset.

### Google / Apple OAuth Flow

Google uses the flow below (`POST /auth/google`). Sign in with Apple follows the same shape via `POST /auth/apple`, verifying the identity token against Apple's JWKS.

```
Client                    Server                    Google
   │                         │                         │
   │  Click "Sign in with    │                         │
   │  Google" button         │                         │
   │────────────────────────►│                         │
   │                         │                         │
   │  (Google popup)         │                         │
   │◄────────────────────────────────────────────────►│
   │  Google ID Token        │                         │
   │                         │                         │
   │  POST /auth/google      │                         │
   │  {credential}           │                         │
   │────────────────────────►│                         │
   │                         │  Verify token           │
   │                         │────────────────────────►│
   │                         │  User info              │
   │                         │◄────────────────────────│
   │                         │                         │
   │                         │  Create/find user       │
   │  {accessToken, user}    │  Generate tokens        │
   │◄────────────────────────│                         │
```

---

## Real-time Communication

### Socket.IO Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                      Socket.IO Server                        │
│                                                              │
│  ┌─────────────────┐  ┌─────────────────┐                   │
│  │  workspace:123  │  │  workspace:456  │   (Rooms)         │
│  │                 │  │                 │                    │
│  │  ┌───────────┐  │  │  ┌───────────┐  │                   │
│  │  │channel:a  │  │  │  │channel:x  │  │                   │
│  │  │ User1     │  │  │  │ User3     │  │                   │
│  │  │ User2     │  │  │  └───────────┘  │                   │
│  │  └───────────┘  │  │                 │                   │
│  │  ┌───────────┐  │  │                 │                   │
│  │  │channel:b  │  │  │                 │                   │
│  │  │ User1     │  │  │                 │                   │
│  │  └───────────┘  │  │                 │                   │
│  └─────────────────┘  └─────────────────┘                   │
└─────────────────────────────────────────────────────────────┘
```

### Event Flow

1. **Connection**: Client connects with JWT in auth
2. **Join Workspace**: Client joins `workspace:{id}` room
3. **Join Channel**: Client joins `channel:{id}` room
4. **Message Sent**:
   - HTTP POST creates message
   - Server emits `message:new` to channel room
5. **Real-time Updates**: All channel members receive event

### Key Events

| Event | Direction | Payload | Trigger |
|-------|-----------|---------|---------|
| `message:new` | Server→Client | Message object | New message created |
| `message:updated` | Server→Client | Message object | Message edited |
| `message:deleted` | Server→Client | `{messageId, channelId, parentId}` | Message deleted |
| `typing:start` | Both | `{channelId, user}` | User typing |
| `typing:stop` | Both | `{channelId, userId}` | User stopped |
| `gig:created` | Server→Client | Gig object | New gig |
| `reaction:added` | Server→Client | Reaction object | Emoji added |
| `mention` | Server→Client | `{messageId, channelId}` | User @mentioned |
| `preferences:updated` | Server→Client | preferences patch | Synced settings changed on another device |
| `badge:update` | Server→Client | `{count}` | App-icon unread count changed |

Per-user events (mentions, read state, preferences, badge counts, personal-gig updates) go to a `user:{id}` room that every socket joins on connect. The server caps each user at 5 concurrent sockets and rate-limits client events per user. `TECHNICAL.md` lists every event.

---

## API Design

### RESTful Patterns

```
GET    /api/workspaces              # List all
POST   /api/workspaces              # Create
GET    /api/workspaces/:id          # Get one
PUT    /api/workspaces/:id          # Update
DELETE /api/workspaces/:id          # Delete

# Nested resources
GET    /api/channels/workspace/:wid # Channels in workspace
POST   /api/channels/workspace/:wid # Create in workspace
GET    /api/messages/channel/:cid   # Messages in channel
```

### Authentication Middleware Chain

```javascript
router.get('/resource/:id',
  authenticate,        // Verify JWT, set req.user
  isWorkspaceMember,   // Check workspace membership
  async (req, res) => {
    // Handler
  }
);
```

### Response Patterns

**Success:**
```json
{
  "id": "...",
  "name": "...",
  // resource fields
}
```

**Error:**
```json
{
  "error": "Human-readable message",
  "code": "OPTIONAL_MACHINE_CODE",
  "requestId": "..."
}
```

New routes throw `ApiError` inside `asyncHandler` (`server/src/lib/apiError.js`); the global handler in `app.js` formats the body and attaches the `requestId` from `middleware/requestId.js`. Older routes still use inline `try/catch` returning `{ error }`.

**Paginated:**
```json
{
  "messages": [...],
  "hasMore": true,
  "nextCursor": "..."
}
```

The cursor is the UUID of the oldest loaded message (validated with `isValidUUID()`). For jump-to-message, `GET /api/messages/channel/:id/around/:messageId` returns an anchored window with `hasMoreBefore` / `hasMoreAfter`; `?side=after` pages forward. Clients track `hasNewer` while the window doesn't reach the present, hold incoming `message:new` events until caught up, and show a "Jump to latest" pill. `/api/messages/*` responses are sent with `Cache-Control: no-store`.

---

## Frontend Architecture

### Component Hierarchy

```
ErrorBoundary
└── GoogleOAuthProvider
    └── BrowserRouter
        └── ThemeProvider (context)
            └── AuthProvider (context)
                └── SocketProvider (context)
                    └── ToastProvider (context)
                        └── App (Routes)
                            ├── PublicRoute
                            │   ├── Login
                            │   └── Signup
                            │
                            ├── Public pages (no auth)
                            │   ├── ShowPage      (/show/:gigId)
                            │   └── BookingForm   (/book/:slug)
                            │
                            └── PrivateRoute
                                └── WorkspaceView
                                    ├── Sidebar (channels, DMs, band menu)
                                    │   └── SettingsModal
                                    │
                                    ├── ChannelView
                                    │   ├── MessageList
                                    │   └── MessageInput
                                    │
                                    ├── ThreadView
                                    │
                                    └── BandFeatures
                                        ├── SongList
                                        ├── SetlistBuilder
                                        ├── GigCalendar
                                        └── ...
```

### Component Quick Reference

Visual layout of the main workspace screen:

```
┌─────────────────────────────────────────────────────────────────┐
│                        WorkspaceView                            │
├─────────────────┬───────────────────────────────┬───────────────┤
│                 │                               │               │
│    Sidebar      │       ChannelView             │  ThreadView   │
│                 │                               │   (panel)     │
│  ┌───────────┐  │  ┌─────────────────────────┐  │               │
│  │ Channels  │  │  │      MessageList        │  │  (opens when  │
│  │ Sections  │  │  │                         │  │  you click    │
│  │ DMs       │  │  │  (shows all messages)   │  │  "X replies") │
│  │ Band Menu │  │  │                         │  │               │
│  │ Members   │  │  └─────────────────────────┘  │               │
│  │ Settings  │  │  ┌─────────────────────────┐  │               │
│  └───────────┘  │  │     MessageInput        │  │               │
│                 │  │  (text box + file btn)  │  │               │
│                 │  └─────────────────────────┘  │               │
└─────────────────┴───────────────────────────────┴───────────────┘
```

**Main UI Components:**

| Common Name | Component File | Description |
|-------------|----------------|-------------|
| Sidebar | `Sidebar.jsx` | Left panel with channels, DMs, band menu, members |
| Channel view / main area | `ChannelView.jsx` | Center area showing messages for selected channel |
| Message list | `MessageList.jsx` | Scrollable list of messages |
| Message input / text box | `MessageInput.jsx` | Compose area with file upload button |
| Thread / thread panel | `ThreadView.jsx` | Right panel for threaded replies |
| Emoji picker | `ReactionPicker.jsx` | Popup for selecting emoji reactions |
| Confirm dialog | `ConfirmDialog.jsx` | Modal for delete confirmations |
| Member profile | `MemberProfile.jsx` | Popup showing user details |

**Band Features (accessed via sidebar menu):**

| Common Name | Component File | Description |
|-------------|----------------|-------------|
| Songs | `SongList.jsx` | Song database with BPM, key, lyrics |
| Setlists | `SetlistList.jsx` | List of setlists |
| Setlist builder | `SetlistBuilder.jsx` | Drag-and-drop setlist editor |
| Gigs / calendar | `GigCalendar.jsx` | Upcoming and past gigs |
| Gig archive | `GigArchive.jsx` | Historical gig data |
| Availability | `AvailabilityCalendar.jsx` | Member availability calendar |
| Polls | `PollsList.jsx` | Band voting/polls |
| Recordings | `RecordingsList.jsx` | Practice/gig recordings |
| Contacts | `ContactsList.jsx` | Venues, promoters, contacts |
| Band kitty | `BandKitty.jsx` | Shared band finances |
| Announcements | `AnnouncementsList.jsx` | Pinned announcements |
| Venues | `VenueList.jsx` / `VenueForm.jsx` | Shared venue records |
| Stage plots | `StagePlotCreator.jsx` | Drag-and-drop stage plot editor |
| Booking inbox | `BookingInbox.jsx` | Requests from the public booking form (web only) |
| Live mode | `LiveMode.jsx` | On-stage setlist view |
| Practice | `PracticeDashboard.jsx` | Practice tracker with streaks |
| Website | `WebsiteTab.jsx` (in Settings) | Band website config and deploy |

**Auth Components:**

| Common Name | Component File |
|-------------|----------------|
| Login page | `Login.jsx` |
| Signup page | `Signup.jsx` |
| Forgot password | `ForgotPassword.jsx` |
| Reset password | `ResetPassword.jsx` |

### State Management

| State | Location | Purpose |
|-------|----------|---------|
| Auth state | AuthContext | User, tokens, login/logout |
| Socket | SocketContext | Connection, event handlers |
| Theme | ThemeContext | Color theme + auto/light/dark mode (synced via userPreferences) |
| Synced preferences | `services/userPreferences.js` | Account-level UI settings stored in `User.preferences`, live-updated via `preferences:updated` |
| Local UI state | `services/storage.js` | Device-only persisted state (wrapped `localStorage`, never throws) |
| Workspace data | WorkspaceView state | Current workspace, channels |
| Messages | ChannelView state | Current channel messages |
| UI state | Component state | Modals, forms, loading |

### Data Fetching Pattern

```javascript
// In component
const [data, setData] = useState(null);
const [loading, setLoading] = useState(true);

useEffect(() => {
  loadData();
}, [dependency]);

const loadData = async () => {
  setLoading(true);
  try {
    const result = await api.getData(id);
    setData(result);
  } catch (err) {
    console.error('Failed to load:', err);
  } finally {
    setLoading(false);
  }
};
```

Persistent UI state always goes through the storage wrappers (`services/storage.js` on web, `getUiState`/`setUiState` on mobile), never raw `localStorage`/`AsyncStorage`: Safari private mode throws on `setItem`, and one unwrapped throw blanks the screen via the error boundary.

### Mobile App

The mobile app mirrors the web architecture (contexts for auth, socket, theme, toast; an `ApiService` with the same refresh rules) with a few additions:

- **API cache**: in-memory TTL cache in `mobile/src/services/api.js`, invalidated on mutations.
- **Local SQLite** (`DatabaseContext` + `services/database.js`): a per-user database that caches channels, messages, songs, gigs and members. `socketSyncHandler.js` writes socket events into it, the channel screen renders cached messages before the network responds, and messages sent offline are queued (`syncQueue.js`) and replayed through the normal REST endpoints on reconnect. The app keeps working via the API if the database fails to open. See `SYNC-SPEC.md`.
- **Synced preferences**: `services/userPreferences.js` mirrors the web module; `ThemeContext` exposes `modeSetting` (what the user picked: `auto`/`light`/`dark`) and the resolved `mode`.
- **Platform plumbing**: `react-native-keyboard-controller` for keyboard avoidance, `useDiscardChangesGuard` for unsaved-edit protection on back gestures, `audioPlaybackCoordinator` so only one audio player plays at a time, and `emojiFrequency` (shared storage shape with web) for most-used emoji ordering.
- **iPad**: split view (channel list + channel) when `useLayout().isSplitView`.

---

## Security

### Authentication
- Passwords hashed with bcrypt (12 rounds)
- JWT with HS256 signing; production refuses to start with a missing, short or common `JWT_SECRET`/`JWT_REFRESH_SECRET`
- Single-use refresh token rotation, stored as SHA-256 hashes
- Session revocation support (logout, logout-all, password reset revokes all sessions)
- Cloudflare Turnstile on signup

### Authorization
- Workspace membership verified on each request
- Admin-only actions explicitly checked (`isWorkspaceAdmin`); platform admin routes behind `isSystemAdmin`
- Channel privacy enforced
- Personal gigs and their comments restricted to the creator + admins

### Input Validation
- Request body validation in routes (`checkText()` / `TEXT_LIMITS`, `isValidUUID()` in `server/src/lib/validators.js`)
- Prisma prevents SQL injection
- File uploads validated by magic bytes with MIME-derived extensions; size limits per type (images 15MB, audio/video 500MB, documents 10MB) and per-workspace storage quotas
- Synced preferences guarded against prototype pollution, deep nesting and oversize payloads

### Rate Limiting
- General API: 5000 req/15min per user (JWT decoded inline in `userKey()`), falling back to IP; OPTIONS preflights skipped
- Auth endpoints: 10 req/15min
- Refresh: 10/min
- Message sending: 30/min per user
- Uploads, link previews, search, exports, imports, public forms and website deploys have their own limiters (see `TECHNICAL.md`)
- Socket events rate-limited per user per event

### CORS and Headers
- Origins explicitly whitelisted (`CLIENT_URL`)
- Credentials allowed for cookies
- Helmet CSP on the API; the web client's CSP is set in `client/vercel.json`
- Every request gets a request ID, returned in error bodies

### Audit
- Security-relevant actions are recorded in `AuditLog` via `logAudit()` (`server/src/lib/audit.js`), viewable in the system admin dashboard

---

## Performance Considerations

### Database
- Indexes on frequently queried columns
- Pagination for message lists (cursor-based), plus anchored windows for jump-to-message
- Eager loading where appropriate (Prisma `include`)
- Unread badge count computed in one raw SQL query (`server/src/lib/unreadCount.js`)

### Real-time
- Room-based Socket.IO (not broadcast to all)
- Typing indicators throttled
- Connection authentication once
- 1MB max payload, max 5 sockets per user

### Frontend
- Code splitting: auth, legal, public and workspace routes lazy-loaded via `lazyRetry()` in `App.jsx`
- Message rows memoized (`MessageRow` with primitive props + memoized `ctx`); no DOM cap on loaded messages
- Server-generated 400px thumbnails for images
- Image lazy loading
- Tailwind CSS purging for production

### Caching
- Mobile API: In-memory TTL cache with auto-invalidation on mutations
- Mobile SQLite cache for instant channel loads and offline reads
- Song metadata enriched once in the background and stored on the song
- Static assets via CDN (Cloudflare R2)
- `/api/messages/*` deliberately uncached (`Cache-Control: no-store`)

---

## Deployment Architecture

### Production (Vercel + Railway)

```
┌──────────────────┐      ┌──────────────────────────────────┐
│      Vercel      │      │             Railway              │
│                  │      │                                  │
│  ┌────────────┐  │      │  ┌──────────────┐                │
│  │  Frontend  │──┼──────┼─►│              │                │
│  │  (Static)  │  │      │  │   Backend    │                │
│  └────────────┘  │      │  │   (Node.js)  │                │
│  ┌────────────┐  │      │  │              │                │
│  │ Band sites │──┼──────┼─►│              │                │
│  │ (per band) │  │      │  └──────┬───────┘                │
│  └────────────┘  │      │         ▼                        │
│                  │      │  ┌──────────────┐                │
│                  │      │  │  PostgreSQL  │                │
│                  │      │  └──────────────┘                │
└──────────────────┘      └──────────────────────────────────┘
                                   │                │
                                   ▼                ▼
                            ┌─────────────┐  ┌─────────────┐
                            │Cloudflare R2│  │   Resend    │
                            │  (Storage)  │  │  (Emails)   │
                            └─────────────┘  └─────────────┘
```

Both hosts auto-deploy from `main`. Mobile builds go through EAS Build. The server also runs background jobs: hourly refresh-token cleanup, a daily verified database backup to R2, and a daily purge of soft-deleted users/workspaces past their 30-day grace period.

### Environment Configuration

See `.env.example` files for all configuration options. Key considerations:

- `DATABASE_URL`: PostgreSQL connection string
- `JWT_SECRET` / `JWT_REFRESH_SECRET`: at least 32 random characters; production won't start otherwise
- `CLIENT_URL`: For CORS and email links
- `R2_*`: Cloudflare R2 storage
- Optional services (Resend, Turnstile, YouTube, website provisioning) degrade gracefully if not configured

`TECHNICAL.md` has the full variable list for server, web and mobile.
