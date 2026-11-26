# BandChat API Documentation

Base URL: `/api`

## Table of Contents

- [Authentication](#authentication)
- [Rate Limiting](#rate-limiting)
- [Error Responses](#error-responses)
- [Endpoints](#endpoints)
  - [Auth](#auth)
  - [User Preferences](#user-preferences)
  - [Workspaces](#workspaces)
  - [Channels](#channels)
  - [Channel Groups](#channel-groups)
  - [Messages](#messages)
  - [Songs](#songs)
  - [Setlists](#setlists)
  - [Gigs](#gigs)
  - [Band Members](#band-members)
  - [Availability](#availability)
  - [Contacts](#contacts)
  - [Venues](#venues)
  - [Announcements](#announcements)
  - [Polls](#polls)
  - [Medleys](#medleys)
  - [Timeline](#timeline)
  - [Recordings](#recordings)
  - [Achievements](#achievements)
  - [Suggestions](#suggestions)
  - [Practice](#practice)
  - [Band Kitty](#band-kitty)
  - [Stage Plots](#stage-plots)
  - [Push Notifications](#push-notifications)
  - [Uploads](#uploads)
  - [Link Preview](#link-preview)
  - [Reports & Blocks](#reports--blocks)
  - [Subscriptions](#subscriptions)
  - [Sync](#sync)
  - [Website](#website)
  - [Public Show Pages](#public-show-pages)
  - [Booking Requests](#booking-requests)
  - [Slack Import](#slack-import)
  - [Workspace Import](#workspace-import)
  - [System Admin](#system-admin)
- [Socket.IO Events](#socketio-events)

---

## Authentication

Most endpoints require authentication via JWT token in the Authorization header:

```
Authorization: Bearer <access_token>
```

Access tokens are obtained from `/api/auth/signup`, `/api/auth/login`, `/api/auth/google`, `/api/auth/apple` or `/api/auth/refresh` and expire after **1 hour**. Refresh tokens are valid for **14 days**, are single-use (each `/refresh` call deletes the presented token and issues a new pair), and are stored server-side only as SHA-256 hashes.

Every endpoint that issues tokens also sets the refresh token as an httpOnly cookie for web clients; mobile clients send it in the request body instead.

### Permission Levels

| Level | Description |
|-------|-------------|
| **Public** | No authentication required |
| **Authenticated** | Valid JWT token required |
| **Workspace Member** | Must be a member of the workspace |
| **Workspace Admin** | Must have ADMIN role in the workspace |
| **System Admin** | `User.isSystemAdmin` (platform-wide, independent of workspace roles) |

Some features are gated on the workspace's plan (FREE/PRO). When a Pro-only feature or a Free-plan limit is hit, the response is `403` with `{ "error": "...", "upgrade": true }`.

Route params named `workspaceId`, `channelId`, `messageId`, `songId`, `gigId`, `setlistId`, `memberId`, `userId`, `recordingId`, `medleyId`, `pollId`, `announcementId`, `contactId`, `groupId`, `transactionId` and `venueId` are validated as UUIDs before reaching the route; a malformed value returns `400 { "error": "Invalid <param>" }`.

---

## Rate Limiting

- General API: 5000 requests per 15 minutes — keyed per authenticated user (JWT decoded inline) when the request carries a `Authorization: Bearer` header, otherwise by IP. CORS preflights (`OPTIONS`) are not counted.
- Auth endpoints (signup, login, Google/Apple sign-in, password change/reset, email change, account deletion, resend verification): 10 attempts per 15 minutes
- Verification / reset token endpoints (`verify-email`, `verify-email-change`, `verify-reset-token`): 10 attempts per 15 minutes
- Refresh token endpoint: 10 attempts per minute
- Message sending: 30 messages per minute per user
- Message search / timeline / activity: 30 requests per minute per user
- Data export (user + workspace): 5 requests per hour per user
- Sync pull: 60 requests per minute
- Uploads: 10 per minute
- Link preview: 20 per minute
- Invite-code join: 5 attempts per 15 minutes
- iCal feed (`calendar.ics`): 10 requests per minute
- Website deploy / template upgrade: 5 per hour
- Workspace import (parse/execute): 5 per 15 minutes
- Public website forms (song requests, contact) and public booking form: 20 submissions per hour per IP
- Public booking page lookup: 60 per hour per IP
- System admin API: 30 requests per minute

When rate-limited, responses return HTTP 429. Limiters defined with standard headers return `RateLimit-Limit` / `RateLimit-Remaining` / `RateLimit-Reset` (RFC draft-07 standard headers).

---

## Error Responses

All errors follow this format:

```json
{
  "error": "Human-readable error message"
}
```

Some errors add fields: `code` (machine-readable, e.g. `ACCOUNT_EXISTS`, `SLUG_REQUIRED`, `PREF_TOO_LARGE`), `upgrade: true` (plan limit), and `requestId` (included on unhandled 500s and on errors thrown via `ApiError`, for quoting in bug reports).

| Status | Meaning |
|--------|---------|
| 400 | Bad Request - Invalid input |
| 401 | Unauthorized - Missing or invalid token |
| 402 | Payment Required - No active subscription found (subscription activation) |
| 403 | Forbidden - Insufficient permissions, or plan limit (`upgrade: true`) |
| 404 | Not Found - Resource doesn't exist |
| 409 | Conflict - Duplicate or concurrent state change |
| 413 | Payload Too Large - Storage quota or preferences size exceeded |
| 429 | Too Many Requests - Rate limited |
| 500 | Internal Server Error |
| 502/503/504 | Upstream service failed / not configured / timed out |

---

## Endpoints

### Auth

Base path: `/api/auth`

#### Register

```http
POST /signup
```

Creates a new user account. Sends verification email if email service configured.

**Request Body:**
```json
{
  "email": "user@example.com",
  "password": "securepassword",
  "displayName": "John Doe",
  "turnstileToken": "cloudflare-turnstile-token"
}
```

`turnstileToken` is a Cloudflare Turnstile token. It is verified after the basic input checks but before any database lookup; a failed check returns `400 { "error": "Verification failed. Please try again." }`. Verification is skipped (always passes) when `TURNSTILE_SECRET_KEY` is not configured on the server.

**Response:** `201 Created`
```json
{
  "user": { "id": "...", "email": "...", "displayName": "..." },
  "accessToken": "eyJhbGc...",
  "refreshToken": "eyJhbGc...",
  "message": "Account created. Please check your email to verify your account."
}
```

---

#### Verify Email

```http
POST /verify-email
```

**Request Body:** `{ "token": "token-from-email" }`

---

#### Resend Verification Email

```http
POST /resend-verification
```

**Auth:** Required

---

#### Login

```http
POST /login
```

**Request Body:**
```json
{
  "email": "user@example.com",
  "password": "securepassword"
}
```

**Response:** `200 OK`
```json
{
  "user": { "id": "...", "email": "...", "displayName": "...", "avatarUrl": "..." },
  "accessToken": "eyJhbGc...",
  "refreshToken": "eyJhbGc..."
}
```

---

#### Google OAuth

```http
POST /google
```

Sign in or sign up with Google. Creates account if user doesn't exist.

**Request Body:**
```json
{
  "credential": "google-id-token"
}
```

**Response:** `200 OK` for an existing Google user, `201 Created` for a new account — `{ user, accessToken, refreshToken, isNewUser }`. Returns `409 { code: "ACCOUNT_EXISTS" }` when a password account already uses that email (log in first, then link via `POST /link-google`).

---

#### Apple Sign-In

```http
POST /apple
```

**Request Body:**
```json
{
  "identityToken": "apple-identity-token",
  "fullName": { "givenName": "John", "familyName": "Doe" }
}
```

Same response shape as Google. Tokens whose `iat` is more than 5 minutes old are rejected (`401 "Apple token is too old"`). Creating a new account requires Apple to return an email; if it doesn't, the response is `400 { code: "APPLE_EMAIL_MISSING" }`. `409 { code: "ACCOUNT_EXISTS" }` as for Google.

---

#### Link Google / Apple Account

```http
POST /link-google
POST /link-apple
```

**Auth:** Required

**Request Body:** `{ "credential": "..." }` (Google) or `{ "identityToken": "..." }` (Apple). Returns `409` if that provider account is already linked to another user.

---

#### Refresh Token

```http
POST /refresh
```

**Request Body:**
```json
{
  "refreshToken": "eyJhbGc..."
}
```

Web clients send the httpOnly cookie and may also send the token in the body; the server tries each present candidate (cookie first) and succeeds with the first one that is still valid. The presented token is deleted (rotation, no grace period) and a new pair is issued.

**Response:** `200 OK`
```json
{
  "user": { "id": "...", "email": "...", "displayName": "...", "avatarUrl": "..." },
  "accessToken": "eyJhbGc...",
  "refreshToken": "eyJhbGc..."
}
```

**Errors:** `400` no token supplied; `401` `"Refresh token has been revoked"` / `"Invalid or expired refresh token"` / `"Refresh token has expired"`.

---

#### Get Current User

```http
GET /me
```

**Auth:** Required

**Response:** `200 OK`
```json
{
  "id": "...",
  "email": "user@example.com",
  "displayName": "John Doe",
  "avatarUrl": "https://...",
  "bio": "Guitarist",
  "authProvider": "local",
  "googleId": null,
  "appleId": null,
  "calendarVisibility": "BUSY_ONLY",
  "createdAt": "...",
  "hasPassword": true,
  "workspaces": [
    { "role": "ADMIN", "workspace": { "id": "...", "name": "My Band" } }
  ]
}
```

---

#### Update Profile

```http
PUT /me
```

**Auth:** Required

**Request Body:**
```json
{
  "displayName": "New Name",
  "avatarUrl": "https://...",
  "bio": "New bio"
}
```

Bio max 500 characters; `avatarUrl` must be an allowed upload URL.

---

#### Update Calendar Visibility

```http
PUT /me/calendar-visibility
```

**Auth:** Required

**Request Body:** `{ "calendarVisibility": "BUSY_ONLY" }` — `BUSY_ONLY` or `DETAILED`.

---

#### Change Password

```http
PUT /password
```

**Auth:** Required

**Request Body:**
```json
{
  "currentPassword": "oldpass",
  "newPassword": "newpass",
  "refreshToken": "optional-current-refresh-token"
}
```

`currentPassword` is required when the account already has a password. All other sessions' refresh tokens are revoked; the caller's session (identified by the refresh-token cookie, or `refreshToken` in the body for mobile) is kept. If the current session can't be identified, every session is logged out — the response `message` says which happened.

---

#### Change Email

```http
POST /change-email
```

**Auth:** Required

**Request Body:** `{ "newEmail": "new@example.com", "password": "..." }`

Sends a verification link to the new address. Accounts without a password must set one first.

---

#### Verify Email Change

```http
POST /verify-email-change
```

**Request Body:** `{ "token": "token-from-email" }`

**Response:** `{ "message": "Email updated successfully", "user": { ... } }`

---

#### Logout

```http
POST /logout
POST /logout-all
```

`/logout` revokes the refresh token from the cookie or body (no auth required). `/logout-all` (**Auth:** Required) revokes every refresh token for the user.

---

#### Forgot Password

```http
POST /forgot-password
```

**Request Body:**
```json
{
  "email": "user@example.com"
}
```

Sends password reset email (requires RESEND_API_KEY). Always returns the same message whether or not the account exists.

---

#### Verify Reset Token

```http
GET /verify-reset-token?token=...
```

**Response:** `{ "valid": true }` or `{ "valid": false, "error": "..." }`

---

#### Reset Password

```http
POST /reset-password
```

**Request Body:**
```json
{
  "token": "reset-token-from-email",
  "password": "newpassword"
}
```

---

#### Delete Account

```http
DELETE /account
```

**Auth:** Required

**Request Body:** `{ "password": "..." }` (required for accounts with a password)

Soft-deletes the account (30-day grace period). Returns `400` with a `workspaces` list if the user is the only admin of any workspace (transfer the admin role first).

---

#### Export My Data

```http
GET /export
```

**Auth:** Required · **Rate limit:** 5/hour

Returns a JSON file download (`Content-Disposition: attachment`) of the user's data. Messages are capped at 10,000.

---

### User Preferences

Base path: `/api/me`

Synced per-user preferences stored as one JSON object (e.g. `theme.mode`, `sidebar.<workspaceId>.collapsedGroups`).

#### Get Preferences

```http
GET /preferences
```

**Auth:** Required

**Response:** `{ "preferences": { ... } }`

---

#### Update Preferences

```http
PUT /preferences
```

**Auth:** Required

**Request Body:**
```json
{
  "patch": { "theme": { "mode": "dark" }, "obsoleteKey": null }
}
```

The patch is deep-merged into the stored object: nested objects merge, arrays and primitives overwrite, and `null` deletes a key. `__proto__` / `constructor` / `prototype` keys are ignored. On success the server emits `preferences:updated` (`{ patch }`) to the user's other connected devices.

**Response:** `{ "preferences": { ...merged } }`

**Errors:** `400 PREF_BAD_SHAPE` (patch not an object), `400 PREF_NUL` (NUL byte in a string), `400 PREF_TOO_DEEP` (nesting > 32), `413 PREF_PATCH_TOO_LARGE` (patch > 256 KB), `413 PREF_TOO_LARGE` (merged result > 512 KB).

---

### Workspaces

Base path: `/api/workspaces`

#### List Workspaces

```http
GET /
```

**Auth:** Required

Returns all workspaces the user is a member of. Each entry includes the workspace fields plus `role`, `joinedAt`, `unreadCount`, `effectivePlan` and `planLimits`.

---

#### Create Workspace

```http
POST /
```

**Auth:** Required

**Request Body:**
```json
{
  "name": "My Band"
}
```

Max 100 characters. Creates workspace with #general channel, makes creator an ADMIN.

---

#### Get Workspace

```http
GET /:workspaceId
```

**Auth:** Workspace Member

**Response:**
```json
{
  "id": "...",
  "name": "My Band",
  "inviteCode": "ABC123",
  "effectivePlan": "PRO",
  "planLimits": { ... },
  "members": [
    { "userId": "...", "role": "ADMIN", "user": { "id": "...", "email": "...", "displayName": "...", "avatarUrl": "..." } }
  ],
  "channels": [...]
}
```

`inviteCode`, `inviteCodeExpiresAt`, `inviteMaxUses` and `inviteUsedCount` are only returned to workspace admins.

---

#### Update Workspace

```http
PUT /:workspaceId
```

**Auth:** Workspace Admin

**Request Body (all optional):**
```json
{
  "name": "My Band",
  "currency": "USD",
  "defaultEventType": "GIG",
  "defaultStartTime": "20:00",
  "defaultEndTime": "23:00",
  "defaultVenue": "The Blue Note",
  "avatarUrl": "https://...",
  "transitionPaddingSecs": 15
}
```

`transitionPaddingSecs` must be an integer 0–300.

---

#### Delete Workspace

```http
DELETE /:workspaceId
```

**Auth:** Workspace Admin

Soft-deletes the workspace (restorable by a system admin within 30 days).

---

#### Mark Workspace Read

```http
POST /:workspaceId/read
```

**Auth:** Workspace Member

Marks every channel in the workspace as read and emits `workspace:read` to the user's other devices.

---

#### Leave Workspace

```http
POST /:workspaceId/leave
```

**Auth:** Workspace Member

Returns `400` if the caller is the only member, or the last admin with nobody to promote.

---

#### Join Workspace

```http
POST /join/:inviteCode
```

**Auth:** Required · **Rate limit:** 5 attempts / 15 min

Joins workspace using invite code. Returns `403 { upgrade: true }` when the workspace is at its plan's member limit.

---

#### Generate Invite Code

```http
POST /:workspaceId/invite-code
```

**Auth:** Workspace Admin

**Request Body:**
```json
{
  "expiresInHours": 24,
  "maxUses": 10
}
```

`expiresInHours` defaults to 24 (`null` = never expires); `maxUses` defaults to unlimited. Regenerating resets the used count.

**Response:** `{ "inviteCode": "...", "expiresAt": "...", "maxUses": 10, "usedCount": 0 }`

---

#### Get Invite Code

```http
GET /:workspaceId/invite-code
```

**Auth:** Workspace Admin

---

#### Send Email Invite

```http
POST /:workspaceId/invite-email
```

**Auth:** Workspace Admin

**Request Body:**
```json
{
  "email": "newmember@example.com"
}
```

---

#### Update Member

```http
PUT /:workspaceId/members/:userId
```

**Auth:** Workspace Admin

**Request Body:**
```json
{
  "role": "ADMIN",
  "displayName": "New Name"
}
```

Role can be `ADMIN` or `MEMBER` (the only admin can't be demoted). `email` can only be changed by the account owner (`403`).

---

#### Reset Member Password

```http
POST /:workspaceId/members/:userId/reset-password
```

**Auth:** Workspace Admin

**Request Body:** `{ "newPassword": "...", "adminPassword": "..." }`

Requires the admin's own password. Cannot be used on system admins. Logs the member out of all sessions.

---

#### Remove Member

```http
DELETE /:workspaceId/members/:userId
```

**Auth:** Workspace Admin

**Query Params:**
- `postAction`: `keep` | `hide` | `delete` | `anonymize` | `merge` - What to do with their content
- `mergeUserId`: Target member when `postAction=merge`

---

#### Member Profile & Events

```http
GET /:workspaceId/members/:userId/profile
GET /:workspaceId/members/:userId/events?type=GIG
```

**Auth:** Workspace Member

`events` accepts `type` = `GIG` or `REHEARSAL`.

---

#### Export Workspace

```http
GET /:workspaceId/export
```

**Auth:** Workspace Admin · **Rate limit:** 5/hour

Returns a JSON file download of the workspace (the format accepted by [Workspace Import](#workspace-import)).

---

#### Message Author Maintenance

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/:workspaceId/relink-messages` | Workspace Admin | Re-link imported messages to matching member accounts |
| GET | `/:workspaceId/orphaned-authors` | Workspace Admin | List imported author names with no linked user |
| POST | `/:workspaceId/apply-message-mappings` | Workspace Admin | Body `{ mappings: { [authorName]: userId } }`; returns `{ totalMapped, summary }` |

`GET /:workspaceId/debug-my-gigs` and `GET /:workspaceId/members/:userId/debug-gigs` exist for development only and return `404` in production.

---

### Channels

Base path: `/api/channels`

#### List Channels

```http
GET /workspace/:workspaceId
```

**Auth:** Workspace Member

Returns all channels user has access to (public + private channels they're in), with unread counts. A pinned setlist's `_count.songs` counts only actual songs (not MC sections or set breaks).

---

#### Create Channel

```http
POST /workspace/:workspaceId
```

**Auth:** Workspace Member

**Request Body:**
```json
{
  "name": "new-channel",
  "description": "Channel description",
  "isPrivate": false,
  "memberIds": ["user-id"],
  "groupId": "optional-group-id"
}
```

Name max 200 characters, description max 5,000.

---

#### Get Channel

```http
GET /:channelId
```

**Auth:** Channel Member

---

#### Update Channel

```http
PUT /:channelId
```

**Auth:** Workspace Admin or channel creator

**Request Body:**
```json
{
  "name": "renamed-channel",
  "description": "Updated description"
}
```

---

#### Delete Channel

```http
DELETE /:channelId
```

**Auth:** Workspace Admin

Cannot delete #general channel.

---

#### Add Channel Member

```http
POST /:channelId/members
```

**Auth:** Channel Member (public channels); Workspace Admin (private channels)

**Request Body:**
```json
{
  "userId": "user-id-to-add"
}
```

---

#### Remove Channel Member

```http
DELETE /:channelId/members/:userId
```

**Auth:** Channel Member removing themselves, or Workspace Admin

---

#### Mute / Star Channel

```http
PUT /:channelId/mute
PUT /:channelId/star
```

**Auth:** Channel Member

**Request Body:** `{ "muted": true }` / `{ "starred": true }`

---

#### Mark Channel Read

```http
POST /:channelId/read
```

**Auth:** Channel Member

Clears unread count for this channel.

---

#### List Direct Messages

```http
GET /workspace/:workspaceId/dms
```

**Auth:** Workspace Member

---

#### Get/Create Direct Message

```http
POST /workspace/:workspaceId/dm
```

**Auth:** Workspace Member

**Request Body:**
```json
{
  "userIds": ["user-id-1", "user-id-2"]
}
```

Returns existing DM or creates new one (includes `otherMembers`).

---

#### Pin / Unpin Setlist

```http
POST /:channelId/pin-setlist
DELETE /:channelId/pin-setlist
```

**Auth:** Workspace Admin (pinning also requires channel membership)

**Request Body (POST):** `{ "setlistId": "..." }`. Not allowed on DMs. Response: `{ pinnedSetlist }` including `_count.songs` (songs only).

---

### Channel Groups

Base path: `/api/channel-groups`

Organize channels into collapsible groups (like Slack sections).

#### List Groups

```http
GET /workspace/:workspaceId
```

**Auth:** Workspace Member

---

#### Create Group

```http
POST /workspace/:workspaceId
```

**Auth:** Workspace Admin

**Request Body:**
```json
{
  "name": "Important Channels"
}
```

---

#### Reorder Groups

```http
PUT /workspace/:workspaceId/reorder
```

**Auth:** Workspace Admin

**Request Body:** `{ "groupIds": ["group-1", "group-2"] }`

---

#### Update / Delete Group

```http
PUT /:groupId
DELETE /:groupId
```

**Auth:** Workspace Admin

**Request Body (PUT):** `{ "name": "...", "position": 0, "isCollapsed": false }`

---

#### Move Channel to Group

```http
PUT /:groupId/channels/:channelId
```

**Auth:** Workspace Admin

**Request Body:** `{ "position": 0 }` (optional)

---

#### Remove Channel from Group

```http
DELETE /channels/:channelId
```

**Auth:** Workspace Admin

---

### Messages

Base path: `/api/messages`

Every response from this router carries `Cache-Control: no-store`.

#### Get Channel Messages

```http
GET /channel/:channelId
```

**Auth:** Channel Member

**Query Params:**
- `cursor`: Message id (UUID) of the oldest message currently loaded; returns older messages
- `limit`: Number of messages (default 50, max 100)

**Response:**
```json
{
  "messages": [...],
  "hasMore": true,
  "nextCursor": "..."
}
```

Messages are in chronological order; each includes `author`, `attachments`, `reactions`, `_count.replies` and `unreadReplies`. Messages from users the caller blocked are excluded, and Free-plan message retention applies.

---

#### Get Messages Around a Message

```http
GET /channel/:channelId/around/:messageId
```

**Auth:** Channel Member

Loads a window of top-level messages anchored on `messageId` (used for jump-to-message deep links). The window may not reach the present.

**Query Params:**
- `limit`: Messages on each side of the anchor (default 25, max 50)
- `side`: `after` — return only the anchor and newer messages (used to page forward from `afterCursor`)

**Response:**
```json
{
  "messages": [...],
  "hasMoreBefore": true,
  "hasMoreAfter": true,
  "beforeCursor": "oldest-message-id-or-null",
  "afterCursor": "newest-message-id-or-null"
}
```

Older pages are fetched with the regular list endpoint (`cursor=beforeCursor`); newer pages with `/around/<afterCursor>?side=after`. Returns `404` if the message isn't a top-level message in this channel or is outside the plan's retention window.

---

#### Send Message

```http
POST /channel/:channelId
```

**Auth:** Channel Member · **Rate limit:** 30/min

**Request Body:**
```json
{
  "content": "Hello world!",
  "parentId": "optional-for-replies",
  "attachments": [
    {
      "type": "IMAGE",
      "url": "https://...",
      "filename": "photo.jpg",
      "size": 184322,
      "thumbnailUrl": "https://...",
      "width": 3024,
      "height": 4032
    }
  ]
}
```

Content or at least one attachment is required. Content max 10,000 characters; max 10 attachments. Attachment `type` is `IMAGE` | `VIDEO` | `AUDIO` | `DOCUMENT` | `LINK`; `size` (bytes, ≤ 500 MB) is required; `url`/`thumbnailUrl` must be allowed upload URLs — invalid attachments are dropped. Replies to replies are rejected.

**Response:** `201 Created` with the message.

---

#### Update Message

```http
PUT /:messageId
```

**Auth:** Message Author

**Request Body:**
```json
{
  "content": "Updated message"
}
```

---

#### Toggle Link Preview

```http
PATCH /:messageId/preview
```

**Auth:** Message Author

Toggles `hidePreview` on the message and emits `message:updated`.

---

#### Delete Message

```http
DELETE /:messageId
```

**Auth:** Message Author or Workspace Admin

Also deletes attachment files (and their thumbnails) from storage.

---

#### Get Thread Replies

```http
GET /:messageId/replies
```

**Auth:** Workspace Member (channel membership required for private channels)

**Query Params:** `cursor` (optional)

**Response:**
```json
{
  "replies": [...],
  "parent": { "id": "...", "content": "...", "author": { ... }, "attachments": [], "reactions": [] },
  "nextCursor": null,
  "hasMore": false
}
```

Up to 200 replies per page.

---

#### Mark Thread Read

```http
POST /:messageId/thread-read
```

**Auth:** Workspace Member (channel membership required for private channels)

---

#### Add Reaction

```http
POST /:messageId/reactions
```

**Auth:** Workspace Member (channel membership required for private channels)

**Request Body:**
```json
{
  "emoji": "👍"
}
```

Max 32 characters.

---

#### Remove Reaction

```http
DELETE /:messageId/reactions/:emoji
```

---

#### Pin / Unpin Message

```http
POST /:messageId/pin
DELETE /:messageId/pin
GET /channel/:channelId/pins
```

**Auth:** Workspace Member; private-channel messages also require channel membership.

---

#### Seen By

```http
GET /:messageId/seen-by
```

**Auth:** Workspace Member (channel membership required for private channels)

**Response:** `{ "seenBy": [ { "id", "displayName", ... } ], "totalMembers": 5 }`

---

#### Saved Messages

```http
POST /:messageId/save
DELETE /:messageId/save
GET /workspace/:workspaceId/saved
```

**Auth:** Workspace Member

---

#### Search Messages

```http
GET /search/:workspaceId?q=search+term
```

**Auth:** Workspace Member · **Rate limit:** 30/min

**Query Params:** `q` (min 2 characters), `channelId`, `authorId`, `limit` (default 20, max 100)

---

#### Timeline Feed

```http
GET /timeline/:workspaceId
```

**Auth:** Workspace Member · **Rate limit:** 30/min

**Query Params:** `cursor`, `limit` (default 50, max 100). Response: `{ messages, nextCursor, hasMore }`.

---

#### Activity Feed

```http
GET /activity/:workspaceId
```

**Auth:** Workspace Member · **Rate limit:** 30/min

Reactions to your messages, mentions, and thread replies from the last 30 days, newest first.

**Query Params:** `limit` (default 50, max 100)

**Response:** `{ "items": [ { "type": "reaction" | "mention" | "thread_reply", "id", "createdAt", "actor", "message", "channelId", "channelName", "isDirect", ... } ], "hasMore": false }`

---

### Songs

Base path: `/api/songs`

#### List Songs

```http
GET /workspace/:workspaceId
```

**Auth:** Workspace Member

---

#### Create Song

```http
POST /workspace/:workspaceId
```

**Auth:** Workspace Member

**Request Body:**
```json
{
  "title": "Sweet Child O' Mine",
  "shortName": "Sweet Child",
  "artist": "Guns N' Roses",
  "key": "D",
  "bpm": 125,
  "duration": 356,
  "lyrics": "...",
  "notes": "...",
  "arrangement": "...",
  "youtubeUrl": "https://...",
  "spotifyUrl": "https://..."
}
```

Only `title` is required. Limits: title/artist 200, shortName 50, key 10, notes/arrangement 5,000, lyrics 50,000. URLs must be HTTPS. Title + artist must be unique within the workspace. Subject to the Free-plan song limit (`403 upgrade`).

---

#### Get / Update / Delete Song

```http
GET /:songId
PUT /:songId
DELETE /:songId
```

**Auth:** Workspace Member; delete requires the song's creator or a Workspace Admin.

`GET` adds `hasAudio` and `audioUrl`. `PUT` accepts the same fields as create.

---

#### Bulk Import Songs

```http
POST /workspace/:workspaceId/bulk
```

**Auth:** Workspace Member

**Request Body:**
```json
{
  "songs": [
    { "title": "Song 1", "artist": "Artist 1" },
    { "title": "Song 2", "artist": "Artist 2" }
  ],
  "fetchMetadata": true
}
```

Max 200 songs per request. Songs are created immediately (`201` with `{ created, skipped, errors, metadataMatches }`); when `fetchMetadata` is true (default) metadata enrichment continues in the background and is broadcast over Socket.IO. Returns `409` if enrichment is already running for the workspace.

---

#### Enrich Songs with Metadata

```http
POST /workspace/:workspaceId/enrich
```

**Auth:** Workspace Member

**Request Body:** `{ "songIds": ["..."] }` (optional — defaults to all songs missing metadata)

Fetches BPM, key, duration from external APIs. Returns `409` if enrichment is already running.

---

#### Metadata Service Status

```http
GET /metadata-status
```

**Auth:** Required

---

#### Song Attachments

```http
GET /:songId/attachments
POST /:songId/attachments
DELETE /:songId/attachments/:attachmentId
```

**Auth:** Workspace Member; delete requires the song's creator or a Workspace Admin.

**Request Body (POST):**
```json
{
  "filename": "chords.pdf",
  "url": "https://...",
  "type": "file",
  "size": 12345
}
```

`filename` and `url` are required; `url` must be an allowed upload URL. `type` is free-form (defaults to `file`).

---

### Setlists

Base path: `/api/setlists`

Date fields (`performedAt`) must be a valid date string starting `YYYY-MM-DD`; otherwise `400 { "error": "Date must be a valid date (YYYY-MM-DD)" }`.

#### List Setlists

```http
GET /workspace/:workspaceId
```

**Auth:** Workspace Member

---

#### Create Setlist

```http
POST /workspace/:workspaceId
```

**Auth:** Workspace Member

**Request Body:**
```json
{
  "name": "Saturday Night Set",
  "description": "Wedding gig setlist",
  "useShortNames": false,
  "performedAt": "2024-03-15",
  "venue": "Grand Ballroom",
  "startTime": "20:00"
}
```

Name must be unique within the workspace. Subject to the Free-plan setlist limit.

---

#### Get / Update / Delete Setlist

```http
GET /:setlistId
PUT /:setlistId
DELETE /:setlistId
```

**Auth:** Workspace Member; update/delete require the creator or a Workspace Admin.

---

#### Duplicate Setlist

```http
POST /:setlistId/duplicate
```

**Request Body:** `{ "name": "Copy name" }` (optional)

---

#### Add Song to Setlist

```http
POST /:setlistId/songs
```

**Request Body:**
```json
{
  "songId": "..."
}
```

The song must belong to the setlist's workspace. Appended at the end.

---

#### Add MC Section

```http
POST /:setlistId/mc
```

**Request Body:**
```json
{
  "label": "Introduce the band",
  "duration": 30
}
```

`duration` in seconds (default 30); `label` defaults to `MC`.

---

#### Add Set Break

```http
POST /:setlistId/set-break
```

**Request Body:**
```json
{
  "label": "Set Break",
  "duration": 900
}
```

`duration` in seconds (default 900).

---

#### Update / Remove Setlist Item

```http
PUT /:setlistId/items/:itemId
DELETE /:setlistId/items/:itemId
DELETE /:setlistId/songs/:songId
```

**Request Body (PUT):** `{ "label": "...", "duration": 60 }`

---

#### Reorder Setlist Items

```http
PUT /:setlistId/reorder
```

**Request Body:**
```json
{
  "itemIds": ["item-id-1", "item-id-2"]
}
```

All ids must belong to the setlist.

---

#### Import Setlist from Text

```http
POST /workspace/:workspaceId/import
```

**Request Body:**
```json
{
  "name": "Imported Set",
  "songs": [{ "title": "Song Title", "artist": "Artist" }],
  "useShortNames": false,
  "performedAt": "2024-03-15",
  "venue": "Local Pub",
  "startTime": "20:00"
}
```

Matches song titles to the existing library (title+artist, title, short name, then partial match). **Response:** `201 { setlist, results: { matched, notFound } }`; `400` with `notFound` if nothing matched.

---

#### Import Multi-Set Setlist

```http
POST /workspace/:workspaceId/import-multiset
```

**Request Body:**
```json
{
  "baseName": "Saturday Show",
  "sets": [{ "setNumber": 1, "songs": [{ "title": "...", "artist": "..." }] }],
  "gigId": "optional-gig-id",
  "performedAt": "2024-03-15",
  "venue": "Local Pub",
  "startTime": "20:00"
}
```

Creates one setlist with a `SET_BREAK` marker before each set. `gigId` must belong to the workspace.

---

#### Setlist Performers

```http
GET /:setlistId/performers
PUT /:setlistId/performers
```

**Request Body (PUT):** `{ "bandMemberIds": ["..."] }`. Both return the array of band members.

---

#### Get My Setlist Notes

```http
GET /:setlistId/my-notes
```

**Auth:** Workspace Member

Returns the caller's personal annotations for this setlist's songs (only ever the caller's own).

**Response:**
```json
{
  "setlist-song-id": { "content": "Drop D tuning", "updatedAt": "..." }
}
```

---

#### Save My Setlist Note

```http
PUT /songs/:setlistSongId/my-note
```

**Auth:** Workspace Member

**Request Body:** `{ "content": "Drop D tuning" }` (max 500 characters)

Upserts the caller's note; empty content deletes it. **Response:** `{ "setlistSongId": "...", "content": "...", "updatedAt": "..." }` (`content: ""`, `updatedAt: null` after a delete).

---

### Gigs

Base path: `/api/gigs`

Types: `GIG`, `REHEARSAL`, `RECORDING`, `OTHER`. Statuses: `PENDING` (tentative), `SCHEDULED`, `COMPLETED`, `CANCELLED`.

#### List Gigs

```http
GET /workspace/:workspaceId
```

**Auth:** Workspace Member

**Query Params:**
- `type`: one or more types, comma-separated (e.g. `GIG,REHEARSAL`)
- `status`: `PENDING` | `SCHEDULED` | `COMPLETED` | `CANCELLED`
- `from`: ISO date string
- `to`: ISO date string

Returns shared events plus the caller's own personal events (max 500). Each attendee's `bandMember.instruments` is resolved from their instrument-stint history as of that gig's date (so a one-off sub or a later lineup change displays correctly per gig).

**Response:** each gig includes `_count: { songsPlayed, comments }` so clients can surface comment-count badges on calendar rows / list cards without a follow-up fetch. `GET /workspace/:workspaceId/next` and `GET /:gigId` also return `_count.comments`.

---

#### Next Gig

```http
GET /workspace/:workspaceId/next
```

**Auth:** Workspace Member

Returns the next upcoming event, or `null`.

---

#### Gigs Across All Workspaces

```http
GET /all-workspaces
```

**Auth:** Required

**Query Params:** `type`, `status`, `from`, `to`, `excludeWorkspaceId`

---

#### My Scheduling Conflicts

```http
GET /my-conflicts
```

**Auth:** Required

**Query Params:** `from`, `to`

**Response:** `{ "conflicts": [ { "gigs": [ { "gigId", "gigTitle", "gigType", "workspaceId", "workspaceName", "venue", "effectiveStart", "effectiveEnd" }, { ... } ] } ] }`

---

#### Create Gig

```http
POST /workspace/:workspaceId
```

**Auth:** Workspace Member

**Request Body:**
```json
{
  "title": "Saturday Night Show",
  "type": "GIG",
  "status": "SCHEDULED",
  "date": "2024-03-15T20:00:00Z",
  "endDate": "2024-03-15T23:00:00Z",
  "soundCheckTime": "16:00",
  "eventStartTime": "19:00",
  "performanceStartTime": "20:00",
  "venue": "The Blue Note",
  "venueId": "optional-venue-id",
  "address": "123 Main St",
  "pay": 500,
  "notes": "Load in at 6pm",
  "setlistIds": ["setlist-id"],
  "bandMemberIds": ["band-member-id"],
  "isLocked": false,
  "isPersonal": false,
  "channelIds": ["channel-id"]
}
```

`title` and `date` are required. Limits: title/venue 200, address 500, notes 5,000. `status` may only be `SCHEDULED` (default) or `PENDING` at creation. `isLocked` is honoured only for admins. A `GIG` with no setlist gets a blank setlist auto-created.

**Tentative gigs:** with `status: "PENDING"`, `channelIds` lists channels to announce the tentative gig into (no DMs; private channels only if the creator is a member; not allowed for personal events). Tentative gigs are excluded from the iCal feed, the public website, achievements and timeline until confirmed. A tentative gig can't be re-created by editing — use [Confirm / Reject](#confirm--reject-tentative-gig).

---

#### Confirm / Reject Tentative Gig

```http
POST /:gigId/confirm
POST /:gigId/reject
```

**Auth:** Workspace Admin

Flips a `PENDING` gig to `SCHEDULED` (confirm) or `CANCELLED` (reject), emits `gig:updated`, and updates (confirm) or removes (reject) the announcement cards posted to channels. Returns the updated gig.

**Errors:** `400` gig is not pending; `409` already confirmed or rejected by a concurrent request.

---

#### Get / Update / Delete Gig

```http
GET /:gigId
PUT /:gigId
DELETE /:gigId
```

**Auth:** Workspace Member (personal events are visible only to their creator). Update/delete require the event creator or a Workspace Admin; locked events can only be changed by an admin.

`GET` adds `myPaddingBefore` / `myPaddingAfter` for the caller. `PUT` accepts the create fields plus `isPublic` (exposes the [public show page](#public-show-pages)) and `status`. Status rules on update: an existing event can't be set to `PENDING`; a tentative gig's creator may withdraw it (`CANCELLED`) but only an admin can confirm it.

---

#### Duplicate Gig

```http
POST /:gigId/duplicate
```

**Request Body:** `{ "date": "...", "title": "..." }` (both optional)

---

#### Mark Gig Complete

```http
PUT /:gigId/complete
```

**Request Body:** `{ "songIds": ["..."] }` (optional — defaults to the songs in the linked setlists)

Records which songs were actually played and sets status `COMPLETED`. Locked gigs require an admin.

---

#### My Attendance

```http
PUT /:gigId/my-attendance
```

**Request Body:** `{ "status": "ATTENDING", "paddingBefore": 30, "paddingAfter": 15 }`

Status: `ATTENDING` | `NOT_ATTENDING` | `MAYBE`. Padding values are integer minutes 0–480. Requires a band-member profile linked to the caller.

---

#### Get Gig Statistics

```http
GET /workspace/:workspaceId/stats
```

**Auth:** Workspace Member · **Pro feature**

**Response (abridged):**
```json
{
  "totalGigs": 45,
  "totalRehearsals": 120,
  "totalRevenue": 15000,
  "currency": "USD",
  "mostPlayedSongs": [...],
  "songsNeverPlayed": [...],
  "upcomingGigs": [...],
  "totalTimeGigged": { "hours": 0, "minutes": 0, "totalSeconds": 0 },
  "topVenues": [...],
  "firstGig": "...",
  "lastGig": "...",
  "uniqueSongsPlayed": 80,
  "averageSongsPerGig": 18,
  "daysSinceLastGig": 4
}
```

Also includes `mostTimeSong`, `busiestStretch`, `longestSetlist`, `longestGap`, `mostPlayedArtist`, `shortestSetlist`, `mostSongsShortestTime`.

---

#### Gig Media

```http
GET /:gigId/media
POST /:gigId/media
DELETE /:gigId/media/:mediaId
```

**Request Body (POST):**
```json
{
  "type": "image",
  "url": "https://...",
  "caption": "Great crowd tonight!"
}
```

Types: `image`, `video`, `youtube`, `link`, `audio`. URL max 2,048, caption max 500. Delete requires the uploader or an admin.

---

#### Gig Setlists

```http
POST /:gigId/setlists
DELETE /:gigId/setlists/:gigSetlistId
PUT /:gigId/setlists/reorder
POST /workspace/:workspaceId/auto-link-setlists
```

**Request Bodies:** `{ "setlistId": "...", "setNumber": 1 }` (add), `{ "gigSetlistIds": ["..."] }` (reorder). Locked gigs require an admin. `auto-link-setlists` returns `{ linkedCount, links }`.

---

#### Calendar Subscription Token

```http
GET /workspace/:workspaceId/calendar-token
POST /workspace/:workspaceId/calendar-token
```

`GET` (**Auth:** Workspace Member) returns `{ "token": "..." }` or `{ "token": null }` if none has been generated yet. `POST` (**Auth:** Workspace Admin) generates or regenerates the token (invalidating old feed URLs) and returns `{ "token": "..." }`.

---

#### iCal Feed

```http
GET /workspace/:workspaceId/calendar.ics?token=...
```

**Auth:** Public (calendar token) · **Rate limit:** 10/min

Returns an iCalendar feed of shared events, excluding cancelled and tentative ones. `401` without a token, `403` for a wrong token.

---

#### Import ICS

```http
POST /workspace/:workspaceId/preview-ics
POST /workspace/:workspaceId/import-ics
```

**Auth:** Workspace Admin

**Request Body:** `{ "icsContent": "BEGIN:VCALENDAR...", "type": "REHEARSAL" }` (`type` for import only, default `REHEARSAL`). Preview returns `{ events }`; import returns `201` with the created events, any `errors`, and a summary `message`.

---

#### List Gig Comments

```http
GET /:gigId/comments
```

**Auth:** Workspace member (personal events also require creator-or-admin)

**Response:** Array of comments, oldest first, capped at 500 entries.

```json
[
  {
    "id": "...",
    "gigId": "...",
    "content": "Set times confirmed — doors at 7.",
    "createdAt": "2026-04-18T14:30:00Z",
    "updatedAt": "2026-04-18T14:30:00Z",
    "createdBy": { "id": "...", "displayName": "Alex", "avatarUrl": "..." },
    "removedCreatorName": null
  }
]
```

Rate-limited per user (`apiLimiter`).

---

#### Add Gig Comment

```http
POST /:gigId/comments
```

**Auth:** Workspace member (personal events require creator-or-admin to see at all)

**Request Body:**
```json
{
  "content": "Set times confirmed — doors at 7."
}
```

Max 2000 chars. The server enforces a 1000-comments-per-gig cap. On success, the server emits a `gig:commentAdded` socket event and sends push notifications to the appropriate audience:

- **Shared events:** all workspace members except the author
- **Personal events (`gig.isPersonal` true):** only the creator + workspace admins (excluding the author)

Returns the created comment including `createdBy` details.

---

#### Edit Gig Comment

```http
PUT /:gigId/comments/:commentId
```

**Auth:** Comment author only

**Request Body:**
```json
{
  "content": "Updated set times."
}
```

Emits `gig:commentUpdated` to the same audience as creation.

---

#### Delete Gig Comment

```http
DELETE /:gigId/comments/:commentId
```

**Auth:** Comment author OR workspace admin

Emits `gig:commentDeleted` (`{ gigId, commentId }`).

---

### Band Members

Base path: `/api/band-members`

Track current and former band members with their instrument history.

#### List Band Members

```http
GET /workspace/:workspaceId
```

**Auth:** Workspace Member

**Response:**
```json
{
  "current": [...],
  "former": [...],
  "guests": [...],
  "all": [...]
}
```

---

#### Create Band Member

```http
POST /workspace/:workspaceId
```

**Auth:** Workspace Admin

**Request Body:**
```json
{
  "name": "John Smith",
  "imageUrl": "https://...",
  "notes": "...",
  "isGuest": false,
  "linkedUserId": "optional-user-id",
  "stints": [
    { "instruments": ["Guitar", "Vocals"], "startDate": "2020-01-15", "endDate": null }
  ]
}
```

Non-guest members need at least one stint; each stint needs at least one instrument and a `startDate`. `linkedUserId` must be a workspace member.

---

#### Get / Update / Delete Band Member

```http
GET /:memberId
PUT /:memberId
DELETE /:memberId
```

**Auth:** Workspace Member (GET); Workspace Admin (PUT/DELETE)

Instrument history is managed by sending the full `stints` array on `PUT` (same shape as create).

---

### Availability

Base path: `/api/availability`

Status: `AVAILABLE`, `UNAVAILABLE`, `MAYBE`

#### Get Team Availability

```http
GET /workspace/:workspaceId
GET /workspace/:workspaceId/me
```

**Auth:** Workspace Member

**Query Params:**
- `startDate`: Start date
- `endDate`: End date

---

#### Set Availability

```http
PUT /workspace/:workspaceId/date/:date
```

**Request Body:**
```json
{
  "status": "AVAILABLE",
  "note": "Can do evenings only"
}
```

Note max 500 characters.

---

#### Bulk Set Availability

```http
PUT /workspace/:workspaceId/bulk
```

**Request Body:** `{ "dates": ["2024-03-15", "2024-03-16"], "status": "UNAVAILABLE", "note": "..." }` (max 365 dates)

---

#### Clear Availability / Date Summary

```http
DELETE /workspace/:workspaceId/date/:date
GET /workspace/:workspaceId/summary/:date
```

---

### Contacts

Base path: `/api/contacts`

Store venue contacts, booking agents, etc.

#### List Contacts

```http
GET /workspace/:workspaceId
```

**Auth:** Workspace Member

**Query Params:**
- `category`: Filter by category

---

#### Create Contact

```http
POST /workspace/:workspaceId
```

**Auth:** Workspace Member

**Request Body:**
```json
{
  "name": "Blue Note Booking",
  "category": "venue",
  "email": "booking@bluenote.com",
  "phone": "555-1234",
  "website": "https://bluenote.com",
  "address": "123 Jazz St",
  "notes": "Ask for Mike"
}
```

Categories: `venue`, `agent`, `sound_engineer`, `photographer`, `other`

---

#### Get / Update / Delete Contact

```http
GET /:contactId
PUT /:contactId
DELETE /:contactId
```

Update/delete require the creator or a Workspace Admin.

---

### Venues

Base path: `/api/venues`

#### List / Create Venues

```http
GET /workspace/:workspaceId
POST /workspace/:workspaceId
```

**Auth:** Workspace Member

**Request Body (POST):**
```json
{
  "name": "The Blue Note",
  "address": "123 Jazz St",
  "city": "New York",
  "imageUrl": "https://...",
  "phone": "555-1234",
  "email": "info@bluenote.com",
  "website": "https://bluenote.com",
  "capacity": 300,
  "notes": "..."
}
```

`website` must start with `http://` or `https://`; `capacity` must be positive. Names are unique per workspace (`409`).

---

#### Get / Update / Delete Venue

```http
GET /:venueId
PUT /:venueId
DELETE /:venueId
```

Update/delete require the creator or a Workspace Admin.

---

### Announcements

Base path: `/api/announcements`

#### List Announcements

```http
GET /workspace/:workspaceId
```

**Auth:** Workspace Member

**Query Params:**
- `pinnedOnly`: `true` to show only pinned

Expired announcements are excluded.

---

#### Create Announcement

```http
POST /workspace/:workspaceId
```

**Auth:** Workspace Admin

**Request Body:**
```json
{
  "title": "Band Meeting",
  "content": "Please join us Wednesday at 7pm",
  "priority": "normal",
  "isPinned": true,
  "expiresAt": "2024-03-20T00:00:00Z"
}
```

Priority: `low`, `normal`, `high`, `urgent`. Title max 200, content max 10,000.

---

#### Get / Update / Delete Announcement

```http
GET /:announcementId
PUT /:announcementId
DELETE /:announcementId
```

**Auth:** Workspace Member (GET); Workspace Admin (PUT/DELETE)

---

#### Acknowledge Announcement

```http
POST /:announcementId/acknowledge
```

---

### Polls

Base path: `/api/polls`

#### List Polls

```http
GET /workspace/:workspaceId
```

**Auth:** Workspace Member

**Query Params:** `channelId`, `includeCompleted` (`true` to include closed polls)

---

#### Create Poll

```http
POST /workspace/:workspaceId
```

**Request Body:**
```json
{
  "question": "What time works for rehearsal?",
  "description": "Optional details",
  "options": ["7pm", "8pm", "9pm"],
  "allowMultiple": true,
  "isAnonymous": false,
  "expiresAt": "2024-03-20T00:00:00Z",
  "channelId": "optional-channel-id"
}
```

2–20 options, each max 200 characters. Question max 500.

---

#### Vote on Poll

```http
POST /:pollId/vote
```

**Request Body:**
```json
{
  "optionIds": ["option-id-1"]
}
```

---

#### Get / Close / Delete Poll

```http
GET /:pollId
POST /:pollId/close
DELETE /:pollId
```

Close/delete require the poll creator or a Workspace Admin.

---

### Medleys

Base path: `/api/medleys`

Group songs that are performed together.

#### List Medleys

```http
GET /workspace/:workspaceId
```

---

#### Create Medley

```http
POST /workspace/:workspaceId
```

**Request Body:**
```json
{
  "name": "80s Medley",
  "description": "Our 80s hits mashup",
  "songIds": ["song-1", "song-2", "song-3"]
}
```

At least 2 songs required.

---

#### Get / Update / Reorder / Delete Medley

```http
GET /:medleyId
PUT /:medleyId
PUT /:medleyId/reorder
DELETE /:medleyId
```

**Request Body (reorder):** `{ "songIds": [...] }`. Update/delete require the creator or a Workspace Admin.

---

### Timeline

Base path: `/api/timeline`

Band history and milestones. **Pro feature** (listing returns `403 upgrade` on Free).

#### Get Timeline

```http
GET /workspace/:workspaceId
```

---

#### Create Timeline Event

```http
POST /workspace/:workspaceId
```

**Request Body:**
```json
{
  "title": "Band Formed",
  "description": "The beginning of our journey",
  "eventType": "formation",
  "eventDate": "2020-01-01",
  "imageUrl": "https://..."
}
```

Event types: `formation`, `first_gig`, `gig`, `rehearsal`, `member_joined`, `member_left`, `album_release`, `milestone`, `custom`

---

#### Update / Delete Timeline Event

```http
PUT /:eventId
DELETE /:eventId
```

Requires the creator or a Workspace Admin.

---

#### Auto-Generate Timeline

```http
POST /workspace/:workspaceId/generate
```

Automatically creates timeline events from gigs, rehearsals, and member data (cancelled and tentative events are skipped). **Response:** `{ created, events }`

---

#### Regenerate Timeline

```http
POST /workspace/:workspaceId/regenerate
```

**Auth:** Workspace Admin

Clears auto-generated events and recreates from current data. **Response:** `{ deleted, created, events }`

---

### Recordings

Base path: `/api/recordings`

#### List Recordings

```http
GET /workspace/:workspaceId
GET /song/:songId
```

**Query Params (workspace list):** `songId`, `type` (`audio` | `video`)

---

#### Create Recording

```http
POST /workspace/:workspaceId
```

**Request Body:**
```json
{
  "title": "Live at Blue Note",
  "description": "Great performance!",
  "url": "https://...",
  "type": "audio",
  "duration": 245,
  "songId": "optional-song-id"
}
```

`title`, `url` and `type` are required. Types: `audio`, `video`.

---

#### Get / Update / Delete Recording

```http
GET /:recordingId
PUT /:recordingId
DELETE /:recordingId
```

**Request Body (PUT):** `{ "title", "description", "songId" }`. Update/delete require the creator or a Workspace Admin.

---

### Achievements

Base path: `/api/achievements`

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/definitions` | Authenticated | All achievement definitions |
| POST | `/reseed` | System Admin | Re-seed default achievement definitions |
| GET | `/workspace/:workspaceId/band` | Workspace Member | Band achievements earned |
| GET | `/workspace/:workspaceId/members` | Workspace Member | Member achievements across the workspace |
| GET | `/workspace/:workspaceId/me` | Workspace Member | Caller's achievements |
| POST | `/workspace/:workspaceId/check` | Workspace Member | Evaluate and award newly earned achievements (cancelled/tentative events don't count); response stats include `currency` |
| POST | `/workspace/:workspaceId/award` | Workspace Admin | Body `{ achievementCode, userId? }` (`userId` required for member achievements) |
| POST | `/workspace/:workspaceId/reset-band-badges` | Workspace Admin | Clear band achievements |
| GET | `/workspace/:workspaceId/leaderboard` | Workspace Member | Member leaderboard |

---

### Suggestions

Base path: `/api/suggestions`

AI-powered song and setlist recommendations. All endpoints require Workspace Member and are a **Pro feature** (Song Intelligence).

#### Get Mashup Suggestions

```http
GET /workspace/:workspaceId/mashups/:songId
```

Find songs that would work well in a medley based on key and BPM compatibility.

---

#### Get Transition Analysis

```http
GET /workspace/:workspaceId/transitions
```

**Query Params:**
- `minScore`: Minimum compatibility score (0-100, default 50)

Returns all compatible song transitions.

---

#### Get Repertoire Recommendations

```http
GET /workspace/:workspaceId/recommendations
```

**Query Params:** `limit` (default 20)

Analyzes your song library and suggests gaps to fill.

---

#### Optimize Setlist Order

```http
POST /workspace/:workspaceId/optimize-setlist
```

**Request Body:**
```json
{
  "songIds": ["song-1", "song-2", "song-3"]
}
```

Returns optimal song ordering for musical flow.

---

### Practice

Base path: `/api/practice`

Practice tracker. Workspace endpoints are a **Pro feature**.

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/workspace/:workspaceId` | Workspace Member | Log a session: `{ songId, duration, notes?, practicedAt? }` — duration 1–480 minutes, notes max 2,000 |
| GET | `/workspace/:workspaceId/me` | Workspace Member | Caller's sessions; query `cursor`, `limit` (default 20) |
| GET | `/workspace/:workspaceId/summary` | Workspace Member | Streaks and totals; query `timezone` (default `UTC`) |
| DELETE | `/:sessionId` | Session owner | Delete own session |

---

### Band Kitty

Base path: `/api/kitty`

Shared band finances. **Pro feature.**

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/workspace/:workspaceId` | Workspace Member | Kitty with transactions and `currentBalance` |
| PUT | `/workspace/:workspaceId` | Workspace Admin | `{ startingBalance, balanceAsOfDate, currency }` |
| POST | `/workspace/:workspaceId/transactions` | Workspace Member | `{ type, category, amount, description, date, gigId }` — type `GIG_PAY` \| `FEE` \| `EXPENSE` \| `OTHER_INCOME`; description max 500 |
| PUT | `/transactions/:transactionId` | Creator or Workspace Admin | Update `{ type, category, amount, description, date }` |
| DELETE | `/transactions/:transactionId` | Creator or Workspace Admin | Delete transaction |

---

### Stage Plots

Base path: `/api/stage-plots`

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/workspace/:workspaceId` | Workspace Member | List stage plots |
| POST | `/workspace/:workspaceId` | Workspace Member | `{ title, data, gigId? }` — title required (max 200), `data` max 100 KB serialized |
| GET | `/:id` | Workspace Member | Get stage plot |
| PUT | `/:id` | Creator or Workspace Admin | Same fields as create |
| DELETE | `/:id` | Creator or Workspace Admin | Delete |
| POST | `/:id/duplicate` | Workspace Member | Duplicate |

---

### Push Notifications

Base path: `/api/push`

#### Get VAPID Public Key

```http
GET /vapid-key
```

Returns `{ "publicKey": "..." }` for web push subscriptions (`503` if not configured).

---

#### Subscribe to Web Push

```http
POST /subscribe
```

**Auth:** Required

**Request Body:**
```json
{
  "endpoint": "https://...",
  "keys": { "p256dh": "...", "auth": "..." }
}
```

---

#### Unsubscribe from Web Push

```http
POST /unsubscribe
```

**Auth:** Required

**Request Body:** `{ "endpoint": "https://..." }`

---

#### Register / Remove Expo Push Token

```http
POST /expo-token
DELETE /expo-token
```

**Auth:** Required

**Request Body:** `{ "token": "ExponentPushToken[...]", "platform": "ios" }` (`platform` is `ios` or `android`; DELETE needs only `token`).

---

#### Snooze Notifications

```http
GET /snooze-status
POST /snooze
```

**Auth:** Required

**Request Body (POST):** `{ "duration": 60 }` — `30`, `60`, `120` (minutes), `"indefinitely"`, or `"off"`. Response: `{ "snoozedUntil": "..." | null }`.

---

#### Unread Count

```http
GET /unread-count
```

**Auth:** Required

**Response:** `{ "count": 3 }` (`503` if temporarily unavailable)

---

#### Notification Preferences

```http
GET /preferences/:workspaceId
PUT /preferences/:workspaceId
```

**Auth:** Workspace Member

**Request Body (PUT):** `{ "notifyDMs", "notifyMentions", "notifyGigChanges", "notifyAnnouncements", "notifyChannelMessages" }` (booleans)

---

### Uploads

Base path: `/api/uploads`

**Allowed types (verified by magic bytes, not declared MIME):**
- Images: JPEG, PNG, GIF, WebP, HEIC/HEIF (max 15MB)
- Audio: MP3, WAV, OGG, WebM, AAC, M4A, MP4-audio (max 500MB)
- Video: MP4, QuickTime, WebM, AVI, MKV (max 500MB)
- Documents: PDF, ZIP (max 10MB)
- Guitar Pro: .gp / .gp3 / .gp4 / .gp5 / .gpx / .gp6 / .gp7 (custom signature detection)

**iPhone HEIC note:** The mobile client transcodes HEIC/HEIF to JPEG on-device via `expo-image-manipulator` before upload. HEIC is accepted as a server fallback when a client skips that step; the Sharp thumbnail pipeline returns no thumbnail if libvips lacks libheif (upload still succeeds).

Rate limit: 10 uploads/minute per user.

#### Upload Single File

```http
POST /
```

**Content-Type:** `multipart/form-data`

**Body:**
- `file` — the file
- `workspaceId` — required for per-workspace storage quota accounting (caller must be a member)
- `scope=avatar` — alternative to `workspaceId` for profile avatars only: must be an image, max 10MB, not billed to any workspace

**Response:**
```json
{
  "url": "https://pub-<r2>.r2.dev/...",
  "filename": "image.jpg",
  "size": 184322,
  "type": "IMAGE",
  "thumbnailUrl": "https://pub-<r2>.r2.dev/thumbnails/...",
  "width": 3024,
  "height": 4032
}
```

`thumbnailUrl`, `width`, `height` are omitted for non-image types or when thumbnail generation failed.

**Errors:**
- `400` — invalid file type, over size limit, missing `workspaceId`, or malformed upload
- `403` — not a member of `workspaceId`
- `413` — storage quota reached for the workspace (`upgrade: true`)
- `429` — rate limited

---

#### Upload Multiple Files

```http
POST /multiple
```

**Content-Type:** `multipart/form-data`

**Body:**
- `files` — up to 5 files (each subject to the per-type size limits above)
- `workspaceId` — required

Validates all files by magic bytes before uploading any. If any fails, none are persisted. **Response:** `{ "files": [ ...same shape as single upload ] }`

---

### Link Preview

Base path: `/api/link-preview`

```http
GET /?url=https://example.com
```

**Auth:** Required · **Rate limit:** 20/min

Fetches Open Graph metadata (with SSRF protection: private/link-local addresses rejected and the connection pinned to the validated IP). **Response:** `{ "title", "description", "image", "favicon", "url" }`. Errors: `400` invalid URL / not HTML / too large, `502` upstream failure, `504` timeout.

---

### Reports & Blocks

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/api/reports` | Workspace Member | Report a message: `{ messageId, reason }` (reason max 2,000; can't report your own; `409` if already reported) |
| GET | `/api/blocks` | Authenticated | List users the caller has blocked |
| POST | `/api/blocks` | Authenticated | Block a user: `{ blockedUserId }` |
| DELETE | `/api/blocks/:blockedUserId` | Authenticated | Unblock |

Messages from blocked users are filtered out of message lists, threads and search.

---

### Subscriptions

Base path: `/api/subscriptions`

#### Get Plan

```http
GET /:workspaceId/plan
```

**Auth:** Workspace Member

**Response:**
```json
{
  "plan": "PRO",
  "effectivePlan": "PRO",
  "planSource": "APPLE",
  "planExpiresAt": "...",
  "planProductId": "bandchat_pro_monthly",
  "planUpdatedAt": "...",
  "limits": { ... },
  "usage": { "members": 5, "songs": 120, "setlists": 14, "storageBytes": "123456" }
}
```

---

#### Activate Pro

```http
POST /:workspaceId/activate
```

**Auth:** Workspace Admin

Verifies the caller's active RevenueCat entitlement and activates Pro. Returns the updated plan fields. Errors: `402` no active subscription, `502` RevenueCat unreachable.

---

#### RevenueCat Webhook

```http
POST /webhooks/revenuecat
```

**Auth:** RevenueCat webhook secret (Authorization header); `503` if not configured.

---

### Sync

Base path: `/api/sync`

Offline sync for the mobile app.

#### Pull

```http
GET /:workspaceId/pull
```

**Auth:** Workspace Member · **Rate limit:** 60/min

**Query Params:** `since` (ISO timestamp), `entities` (comma-separated subset of `channels,messages,songs,gigs,members`; default all)

**Response:** `{ "serverTime": "...", "channels": [...], "messages": [...], ... }`

---

#### Push

```http
POST /:workspaceId/push
```

**Auth:** Workspace Member

**Request Body:** `{ "operations": [ { "operation": "create", "entity": "message", "entityId": "temp-id", "payload": { ... } } ] }` (max 100 operations)

Currently handles message create and message delete (own messages, or any as admin). **Response:** `{ "results": [ { "tempId", "serverId", "status": "success" | "error", "data" | "error" } ] }`

---

### Website

Base path: `/api/website`

Band website generation and the public data API used by deployed band sites.

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/:workspaceId` | Workspace Member | Website settings/status |
| PUT | `/:workspaceId/config` | Workspace Admin | Save site config (stored as-is; `bandName` required; max 50 KB). Returns `{ config }` |
| POST | `/:workspaceId/deploy` | Workspace Admin · 5/hour | Create/deploy the site (config must be saved first) |
| GET | `/:workspaceId/template-version` | Workspace Admin | `{ band, latest }` template versions (`null`s if not deployed) |
| POST | `/:workspaceId/upgrade-template` | Workspace Admin · 5/hour | Upgrade the band's site to the latest template and trigger a rebuild |
| POST | `/:workspaceId/sync` | Workspace Admin | Push current config and trigger a rebuild; returns `{ message, status: "active" }` |
| DELETE | `/:workspaceId` | Workspace Admin | Delete the website |
| GET | `/:workspaceId/status` | Workspace Member | Deployment status |

#### Public Website Data

```http
GET /api/:workspaceId/data
```

**Auth:** Website API token (`Authorization: Bearer <website-api-token>`)

**Response:**
```json
{
  "workspace": { "name": "...", "slug": "...", "config": { ... } },
  "gigs": [ { "id", "title", "date", "venue", "media": [...], "posterUrl": "..." } ],
  "songs": [...],
  "setlists": [...],
  "bandMembers": [...]
}
```

Only shared `GIG` events that aren't cancelled or tentative; `pay` is never included. `posterUrl` is the gig's first image. Only setlists with `performedAt` in the past are included. `config.customizations` is stripped unless `config.useCustomizations` is `true`.

#### Public Website Forms

```http
POST /api/:workspaceId/song-request
POST /api/:workspaceId/contact
```

**Auth:** Public · **Rate limit:** 20/hour per IP

**Request Bodies:** `{ songTitle, artist?, submitterName, submitterEmail?, notes? }` and `{ name, email, subject?, message }`. Text fields max 500 characters; notes/message max 2,000. Song requests must be enabled for the band.

---

### Public Show Pages

Base path: `/api/public/shows`

```http
GET /:gigId
```

**Auth:** Public (rate-limited by the general limiter, keyed by IP)

Returns a fan-facing view of a gig with `isPublic = true` (otherwise `404`).

**Response:**
```json
{
  "gigId": "...",
  "bandName": "My Band",
  "title": "Saturday Night Show",
  "date": "...",
  "endDate": "...",
  "venue": "The Blue Note",
  "address": "123 Main St",
  "setlist": [
    { "type": "song", "title": "...", "artist": "..." },
    { "type": "set_break", "label": "Set Break" },
    { "type": "mc", "label": "MC" }
  ],
  "setlistRevealed": true,
  "media": [ { "id": "...", "type": "image", "url": "...", "caption": "..." } ]
}
```

The setlist is withheld (`setlistRevealed: false`, empty `setlist`) until the gig's status is `COMPLETED`. Media is limited to `image`, `youtube` and `video`. No internal data (members, pay, notes) is exposed.

---

### Booking Requests

Base path: `/api/bookings`

Public booking form at `/book/<slug>` plus the admin inbox. A workspace must set a slug and opt in with `bookingEnabled`.

#### Public Booking Page

```http
GET /public/:slug
```

**Auth:** Public · **Rate limit:** 60/hour per IP

**Response:** `{ "bandName": "...", "avatarUrl": "..." }`. The same `404` is returned whether the slug doesn't exist or bookings aren't enabled.

---

#### Submit Booking Request

```http
POST /public/:slug
```

**Auth:** Public · **Rate limit:** 20/hour per IP

**Request Body:**
```json
{
  "requesterName": "Jane Promoter",
  "requesterEmail": "jane@example.com",
  "requesterPhone": "555-1234",
  "venueName": "The Blue Note",
  "eventDate": "2026-12-31",
  "feeOffer": "$500",
  "message": "We'd love to book you for New Year's Eve."
}
```

Required: `requesterName` (≥ 2 chars), a valid `requesterEmail`, `message` (≥ 5 chars). Max lengths: name 120, email 200, phone 40, venue 200, fee 60, message 4,000. **Response:** `201 { "ok": true, "id": "..." }`; emits `bookingRequest:new` to each workspace admin.

---

#### Booking Settings

```http
GET /workspace/:workspaceId/settings
PUT /workspace/:workspaceId/settings
```

**Auth:** Workspace Admin

**Request Body (PUT):** `{ "bookingEnabled": true }`. Enabling without a workspace slug returns `400 { code: "SLUG_REQUIRED" }`. Both return `{ slug, bookingEnabled }`.

---

#### Booking Inbox

```http
GET /workspace/:workspaceId?status=new&limit=50
```

**Auth:** Workspace Admin

`status`: `new` | `responded` | `archived`; `limit` default 50, max 200. **Response:** `{ "items": [ ...requests with respondedBy ] }`

---

#### Update / Delete Booking Request

```http
PUT /:id
DELETE /:id
```

**Auth:** Workspace Admin of the request's workspace

**Request Body (PUT):** `{ "status": "responded" }` (`new` | `responded` | `archived`; `responded` records `respondedAt` / `respondedBy`). DELETE returns `{ "ok": true }`.

---

### Slack Import

Base path: `/api/slack-import`

All endpoints require Workspace Admin and the Slack-import plan feature.

| Method | Path | Description |
|--------|------|-------------|
| POST | `/workspace/:workspaceId/parse` | Upload a Slack export ZIP (`multipart/form-data`, field `file`, max 100 MB) and get back channels/users plus an `importSessionId` |
| POST | `/workspace/:workspaceId/import` | `{ importSessionId, userMapping, channelSelection, options }` — run the import |
| POST | `/workspace/:workspaceId/update-files` | Re-upload the ZIP (field `file`) to backfill file attachments for already-imported messages |

---

### Workspace Import

Base path: `/api/workspace-import`

Imports a BandChat workspace export (from `GET /api/workspaces/:workspaceId/export`). **Auth:** Required · **Rate limit:** 5 per 15 min.

| Method | Path | Description |
|--------|------|-------------|
| POST | `/parse` | Upload the export JSON (`multipart/form-data`, field `file`, max 50 MB); returns a `sessionId` and a summary |
| POST | `/execute` | `{ sessionId, userMapping, options }` — run the import |

---

### System Admin

Base path: `/api/admin`

All endpoints require **System Admin** and are rate-limited to 30 requests/minute.

| Method | Path | Description |
|--------|------|-------------|
| GET | `/stats` | Platform overview counts and trends |
| GET | `/users` | Query `search` (email/name, max 200 chars), `page` (default 1), `limit` (default 50, max 200). Returns `{ users, total, page, limit }` |
| GET | `/users/:userId` | User detail |
| POST | `/users/:userId/toggle-admin` | Toggle `isSystemAdmin` (not on yourself) |
| GET | `/workspaces` | Query `search`, `page`, `limit` (as above). Returns `{ workspaces, total, page, limit }`; each workspace includes `owner`, `messageCount`, `lastLogin` |
| POST | `/workspaces/:workspaceId/plan` | Toggle plan FREE ↔ PRO (PRO set as `MANUAL`, no expiry) |
| POST | `/workspaces/bulk-delete` | Soft-delete many workspaces: `{ workspaceIds: [...] }` (1–100). Returns `{ deletedCount, deletedNames }` |
| DELETE | `/workspaces/:workspaceId` | Soft-delete one workspace (30-day grace period) |
| GET | `/storage/stats` | R2 storage stats and per-workspace usage |
| GET | `/storage/orphans` | Scan for R2 objects with no DB record |
| POST | `/storage/cleanup` | Delete orphans: `{ dryRun }` (default `true`) |
| POST | `/storage/recalculate` | Recalculate `storageUsedBytes` for every workspace |
| POST | `/backups` | Create a database backup |
| GET | `/backups` | List backups |
| GET | `/backups/download/:filename` | Download a backup |
| POST | `/backups/restore-preview` | `{ key }` |
| POST | `/backups/restore` | `{ key, confirmPhrase: "RESTORE DATABASE" }` |
| POST | `/workspaces/:workspaceId/backup` | Back up one workspace |
| GET | `/workspaces/:workspaceId/backups` | List a workspace's backups |
| POST | `/workspace-backups/preview` | `{ key }` |
| POST | `/workspace-backups/restore` | `{ key, confirmPhrase: "RESTORE WORKSPACE" }` |
| GET | `/workspace-backups/download/:workspaceId/:filename` | Download a workspace backup |
| GET | `/deleted` | Soft-deleted users and workspaces with days remaining |
| POST | `/users/:userId/restore` | Restore a soft-deleted user |
| POST | `/workspaces/:workspaceId/restore` | Restore a soft-deleted workspace |
| DELETE | `/users/:userId/purge` | Permanently delete a soft-deleted user |
| DELETE | `/workspaces/:workspaceId/purge` | Permanently delete a soft-deleted workspace (with R2 cleanup) |
| GET | `/audit` | Audit log; query `action` (prefix), `actorId`, `limit` (default 50, max 200), `cursor`. Returns `{ entries, hasMore, nextCursor }` |
| GET | `/audit/stats` | `{ total, last24h, last7d, topActions }` |

---

## Socket.IO Events

Connect to the Socket.IO server at the same host as the API. Authenticate by including the JWT token:

```javascript
const socket = io(SOCKET_URL, {
  auth: { token: accessToken }
});
```

### Client Events (emit)

| Event | Payload | Description |
|-------|---------|-------------|
| `join:workspace` | `workspaceId` | Join workspace room |
| `leave:workspace` | `workspaceId` | Leave workspace room |
| `join:channel` | `channelId` | Join channel room |
| `leave:channel` | `channelId` | Leave channel room |
| `typing:start` | `{ channelId }` | User started typing |
| `typing:stop` | `{ channelId }` | User stopped typing |

### Server Events (listen)

| Event | Payload | Description |
|-------|---------|-------------|
| `message:new` | `Message` | New message in channel |
| `message:updated` | `Message` | Message was edited (also emitted when the author toggles its link preview) |
| `message:deleted` | `{ messageId }` | Message was deleted |
| `message:reply` | `{ parentId, message }` | Reply added to thread |
| `reaction:added` | `{ messageId, reaction }` | Reaction added |
| `reaction:removed` | `{ messageId, emoji, userId }` | Reaction removed |
| `typing:start` | `{ channelId, user }` | Someone started typing |
| `typing:stop` | `{ channelId, userId }` | Someone stopped typing |
| `channel:created` | `Channel` | New channel created |
| `channel:updated` | `Channel` | Channel was updated |
| `channel:deleted` | `{ channelId }` | Channel was deleted |
| `member:joined` | `{ workspaceId, member }` | New workspace member |
| `member:removed` | `{ workspaceId, userId }` | Member removed |
| `workspace:read` | `{ workspaceId }` | You marked a workspace read on another device |
| `gig:created` | `Gig` | New gig created |
| `gig:updated` | `Gig` | Gig was updated (including tentative gig confirmed/rejected) |
| `gig:deleted` | `{ gigId }` | Gig was deleted |
| `gig:commentAdded` | `{ gigId, comment }` | Event comment posted (workspace-wide for shared events, creator + admins for personal events) |
| `gig:commentUpdated` | `{ gigId, comment }` | Event comment edited (same audience as added) |
| `gig:commentDeleted` | `{ gigId, commentId }` | Event comment deleted (same audience as added) |
| `setlist:created` | `Setlist` | New setlist created |
| `setlist:updated` | `Setlist` | Setlist was updated |
| `announcement:created` | `Announcement` | New announcement |
| `preferences:updated` | `{ patch }` | Your synced preferences changed on another device |
| `bookingRequest:new` | `{ workspaceId, request }` | New public booking request (workspace admins only) |
| `mention` | `{ messageId, channelId }` | You were mentioned |

---

## Health Check

```http
GET /api/health
```

**Response:**
```json
{
  "status": "ok",
  "timestamp": "2024-03-15T12:00:00.000Z"
}
```
