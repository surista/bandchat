# BandChat Website Sync Specification

This document defines the API contract between BandChat and public band websites. BandChat provisions each band's website itself (GitHub repo from a template + Vercel project at `<slug>.bandchat.app`); the original hand-built band website (frozen) still uses the legacy login-based pull described below.

**Not to be confused with** `/api/sync`, the **mobile offline sync** API. That one is summarized at the end of this document under [Mobile Offline Sync](#mobile-offline-sync-apisync).

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                        BandChat Server                          │
│                    (Source of Truth)                            │
│                                                                 │
│  ┌─────────┐ ┌─────────┐ ┌─────────┐ ┌──────────┐ ┌──────────┐  │
│  │  Gigs   │ │  Songs  │ │Setlists │ │ Members  │ │ Website  │  │
│  │         │ │         │ │         │ │          │ │  config  │  │
│  └────┬────┘ └────┬────┘ └────┬────┘ └────┬─────┘ └────┬─────┘  │
│       └───────────┴───────────┴───────────┴────────────┘        │
│                               │                                 │
│   /api/website/* (management)   /api/website/api/:id/* (sites)  │
│   services/websiteDeployment.js (GitHub + Vercel APIs)          │
└───────────────┬───────────────────────────────┬─────────────────┘
                │                               ▲
   Provision / push config / rebuild            │ HTTPS (Pull)
   (GitHub repo, Vercel deploy hook)            │ Bearer WebsiteApiToken
                ▼                               │ (legacy: email/password JWT)
┌───────────────────────────────────────────────┴───────────────────┐
│          Band repo  bandchat-sites/bandchat-<slug>                │
│          (created from bandchat-website-template)                 │
│                                                                   │
│  site.config.js        ← written by BandChat on deploy/sync       │
│  scripts/sync.js       → writes static JSON to /public/data/      │
└───────────────────────────────┬───────────────────────────────────┘
                                │ Vercel build
                                ▼
┌───────────────────────────────────────────────────────────────────┐
│              Public Website (Vercel, <slug>.bandchat.app)         │
│                                                                   │
│  /public/data/  gigs-upcoming, gigs-archive, songs, setlists,     │
│                 band-members, timeline, announcements, polls,     │
│                 media, stats, blog (.json)                        │
│  /api/          Vercel functions (contact, song-request, auth,    │
│                 chat)                                             │
└───────────────────────────────────────────────────────────────────┘
```

## Sync Model

**Direction:** PULL for data (the website reads from BandChat); PUSH for rebuilds (BandChat triggers the website's Vercel deploy hook)

**Provisioning:** `POST /api/website/:workspaceId/deploy` (workspace admin, from Settings → Website on web or `WebsiteSettingsScreen` on mobile). A first deploy creates the repo from the template, writes `site.config.js` from `Workspace.websiteConfig`, creates the Vercel project, generates a `WebsiteApiToken`, sets the project's env vars, adds the `<slug>.bandchat.app` domain, creates a deploy hook and starts the first build. A redeploy rewrites `site.config.js` and fires the deploy hook.

**Trigger:**
- Manual: `POST /api/website/:workspaceId/sync` pushes the current config to the repo and fires the deploy hook (falls back to the Vercel deployment API)
- Automatic: `triggerWebsiteSync(workspaceId)` fires the deploy hook 5 minutes after the last song create/update/delete or gig create/update/confirm/reject/delete (debounced per workspace, in-memory, fire-and-forget)
- Legacy site: manual (`node scripts/sync.js`)

**Authentication:**
- Provisioned sites: `Authorization: Bearer <WebsiteApiToken>` (64 hex chars; stored only as a SHA-256 hash, scoped to one workspace)
- Legacy site: email/password login, receives a JWT access token

**Caching:** Website caches JSON for 5 minutes client-side

**Template status (checked against the local `bandchat-website-template` v1.3.2):** the template's `scripts/sync.js` still uses the legacy email/password flow and the legacy endpoints, and it is not part of `npm run build`. The server already provisions `SYNC_API_TOKEN` and exposes the token-based data endpoint, but the template does not call it yet, so deployed sites rebuild from whatever JSON is committed in `public/data/`.

---

## API Endpoints

### Website Data (called by the band website)

| Method | Endpoint | Auth | Purpose |
|--------|----------|------|---------|
| GET | `/api/website/api/:workspaceId/data` | WebsiteApiToken | All public band data in one payload |
| POST | `/api/website/api/:workspaceId/song-request` | None (20/hour/IP) | Fan song request; requires `config.features.songRequests`; stored as `SongRequest`, emailed to admins |
| POST | `/api/website/api/:workspaceId/contact` | None (20/hour/IP) | Contact form; stored as `ContactSubmission`, emailed to admins with reply-to |

**`/data` response:**
```json
{
  "workspace": { "name": "...", "slug": "...", "config": { } },
  "gigs": [ ],
  "songs": [ ],
  "setlists": [ ],
  "bandMembers": [ ]
}
```

### Website Management (called by BandChat clients)

| Method | Endpoint | Auth | Purpose |
|--------|----------|------|---------|
| GET | `/api/website/:workspaceId` | Member | Config + status (`websiteEnabled`, `websiteUrl`, `websiteConfig`, `websiteDeployedAt`, `websiteStatus`) |
| PUT | `/api/website/:workspaceId/config` | Admin | Save `site.config.js`-shaped config without deploying (max 50KB) |
| POST | `/api/website/:workspaceId/deploy` | Admin (5/hour) | Provision or redeploy |
| POST | `/api/website/:workspaceId/sync` | Admin | Push config + rebuild |
| GET | `/api/website/:workspaceId/status` | Member | `status` (`deploying` / `active` / `error`), `deployedAt`, `url` |
| GET | `/api/website/:workspaceId/template-version` | Admin | Band repo's template version vs. latest |
| POST | `/api/website/:workspaceId/upgrade-template` | Admin (5/hour) | Copy latest template source into the band repo (keeps `site.config.js`, images, synced data) and rebuild |
| DELETE | `/api/website/:workspaceId` | Admin | Delete Vercel project, GitHub repo and API tokens; clear website fields |

### Legacy Authenticated Endpoints (`scripts/sync.js`)

All require `Authorization: Bearer <token>` from a workspace member's login.

| Method | Endpoint | Returns |
|--------|----------|---------|
| POST | `/api/auth/login` | `{ accessToken, user }` from `{ email, password }` |
| GET | `/api/gigs/workspace/:workspaceId` | All gigs with setlists, attendees, media |
| GET | `/api/songs/workspace/:workspaceId` | All songs |
| GET | `/api/setlists/workspace/:workspaceId` | All setlists with songs and performers |
| GET | `/api/band-members/workspace/:workspaceId` | Current, former, and guest members |
| GET | `/api/timeline/workspace/:workspaceId` | Timeline events |
| GET | `/api/announcements/workspace/:workspaceId` | Announcements |
| GET | `/api/polls/workspace/:workspaceId` | Polls with options and vote counts |

These are the regular app endpoints, so they return full (private) records; the legacy script strips private fields itself (see Sync Transformations).

---

## Data Schemas

Schemas below are what `/api/website/api/:workspaceId/data` returns. The server selects only these fields.

### Workspace

```typescript
interface PublicWorkspace {
  name: string;
  slug?: string;
  config: object;   // Workspace.websiteConfig (site.config.js structure)
}

// `config.customizations` is stripped unless `config.useCustomizations === true`
// (kill switch in Settings → Website; the data stays stored server-side)
```

### Gig (Public Fields)

```typescript
interface PublicGig {
  id: string;
  title: string;
  type: 'GIG';
  date: string;          // ISO datetime
  endDate?: string;
  soundCheckTime?: string;      // "HH:mm" format
  eventStartTime?: string;      // "HH:mm" format (doors open)
  performanceStartTime?: string; // "HH:mm" format (band goes on)
  venue?: string;
  address?: string;
  notes?: string;
  status: 'SCHEDULED' | 'COMPLETED';
  media: GigMedia[];     // { id, type, url, caption }, oldest first
  posterUrl: string | null;  // first image in media, for convenience
}

// FILTER: isPersonal=false, type='GIG', status not CANCELLED or PENDING (tentative)
// EXCLUDED (private): pay, isLocked, isPersonal, isPublic, venueId, createdById,
//                     attendees, setlists
```

### Song (Public Fields)

```typescript
interface PublicSong {
  id: string;
  title: string;
  artist?: string;
  key?: string;
  bpm?: number;
  duration?: number;     // seconds
}

// EXCLUDED (private): lyrics, notes, arrangement, attachments, shortName,
//                     youtubeUrl, spotifyUrl, usage counts
```

### Setlist (Public Fields)

```typescript
interface PublicSetlist {
  id: string;
  name: string;
  description?: string;
  performedAt: string;   // ISO datetime, always <= now
  venue?: string;
  songs: SetlistSong[];
}

interface SetlistSong {
  position: number;
  type: 'SONG' | 'MC' | 'SET_BREAK';
  duration?: number;
  label?: string;        // for MC/SET_BREAK sections
  song?: {
    id: string;
    title: string;
    artist?: string;
  };
}

// FILTER: performedAt <= now, so a setlist built for an upcoming show is not
// published before it's played (performedAt is set when the gig is completed)
// EXCLUDED: performers, personal setlist notes
```

### Band Member (Public Fields)

```typescript
interface PublicBandMember {
  id: string;
  name: string;
  imageUrl?: string;
  notes?: string;        // public bio
  isGuest: boolean;
  stints: MemberStint[]; // newest first
}

interface MemberStint {
  instruments: string[];
  startDate?: string;
  endDate?: string;      // null = current member
}
```

### Legacy-Only Data

The legacy script additionally publishes timeline events (`id, title, description, eventType, eventDate, imageUrl`), pinned non-expired announcements (`id, title, content, priority, isPinned, createdAt, createdBy.displayName`), non-anonymous polls (`id, question, description, allowMultiple, isClosed, expiresAt, createdAt, options[{ id, text, position, _count.votes }]`), and computed stats:

```typescript
interface PublicStats {
  totalGigs: number;      // archived gigs only
  totalSongs: number;
  totalMembers: number;   // excluding guests
  totalVenues: number;
  topVenues: { venue: string; count: number }[];
  lastUpdated: string;    // ISO datetime
}
```

None of these are in the token-based `/data` payload.

---

## Sync Transformations

**Server-side** (`/data` endpoint):

| Data | Transformation |
|------|----------------|
| Gigs | Only public `GIG`-type events that are not cancelled or tentative; `pay` never selected; `posterUrl` derived from first image |
| Setlists | Only those with `performedAt <= now` |
| Songs | Only `id, title, artist, duration, key, bpm` |
| Config | `customizations` removed unless `useCustomizations` is true |

**Legacy script** (`scripts/sync.js`):

| Data | Transformation |
|------|----------------|
| Gigs | Split into `upcoming` (future, not cancelled) and `archive` (past or completed) |
| Gigs | Filter out `isPersonal=true` and non-GIG types |
| Songs | Strip `lyrics`, `notes`, `arrangement` |
| Announcements | Only sync pinned + non-expired |
| Polls | Exclude anonymous polls |
| Media | Flatten from all gigs into single array |

Note the legacy script does not filter tentative (`PENDING`) gigs or future setlists; the server-side endpoint does.

---

## Output Files

Written to `/public/data/` by the template's `scripts/sync.js`:

| File | Source | Content |
|------|--------|---------|
| `gigs-upcoming.json` | Gigs | Future gigs, sorted by date ascending |
| `gigs-archive.json` | Gigs | Past gigs, sorted by date descending |
| `songs.json` | Songs | All songs |
| `setlists.json` | Setlists | All setlists with songs |
| `band-members.json` | Band Members | All members (current, former, guests) |
| `timeline.json` | Timeline | All events |
| `announcements.json` | Announcements | Pinned, non-expired only |
| `polls.json` | Polls | Non-anonymous only |
| `media.json` | Gigs | All media from all gigs |
| `stats.json` | Computed | Aggregate statistics |
| `blog.json` | N/A | Empty (no blog in BandChat yet) |

---

## Environment Variables

**Set on each provisioned Vercel project by BandChat:**
```
BANDCHAT_API_URL / VITE_BANDCHAT_URL / SYNC_BANDCHAT_URL   # BandChat API URL
BANDCHAT_API_TOKEN / SYNC_API_TOKEN                        # WebsiteApiToken (plaintext, only copy)
BANDCHAT_WORKSPACE_ID / VITE_WORKSPACE_ID / SYNC_WORKSPACE_ID
SITE_DOMAIN                                                # <slug>.bandchat.app
BAND_NAME, CONTACT_EMAIL
RESEND_API_KEY, RESEND_FROM_EMAIL                          # if configured on the server
```

**BandChat server** (for provisioning): `GITHUB_TOKEN`, `VERCEL_TOKEN`, `VERCEL_TEAM_ID`, `WEBSITE_TEMPLATE_REPO` (default `bandchat-website-template`), `WEBSITE_GITHUB_ORG` (default `bandchat-sites`), `API_URL` (else derived from `RAILWAY_PUBLIC_DOMAIN`).

**Legacy website (.env):**
```
SYNC_BANDCHAT_URL=https://bandchat.app
SYNC_EMAIL=admin@yourband.com
SYNC_PASSWORD=your-password
SYNC_WORKSPACE_ID=your-workspace-uuid
```

---

## Security Considerations

1. **Private data exclusion:** Lyrics, notes, arrangement, pay, attendees, personal and tentative gigs, and not-yet-performed setlists are never in the `/data` payload
2. **Anonymous polls:** Never exposed to public website
3. **Authentication:** Provisioned sites use a per-workspace API token (hashed at rest, must match the `:workspaceId` in the path, deleted when the website is torn down). The legacy flow requires valid workspace member credentials
4. **HTTPS only:** All API calls over TLS
5. **Public forms:** Rate-limited per IP, input length-capped, HTML-escaped in notification emails, header-sanitized subjects
6. **Known caveat:** gig `notes` and the sound-check/doors times are still published because templates may render them, but bands also use them for internal reminders (flagged in `website.js`)

---

## Future Enhancements

| Feature | Description |
|---------|-------------|
| Token-based template sync | Template build pulls from `/api/website/api/:id/data` with `SYNC_API_TOKEN` (and runs on every Vercel build) instead of the login-based script |
| Selective sync | Choose which gigs/songs to make public |
| Blog integration | Pull from designated channel or new blog entity |

Done since v1.2: push model (deploy hook, auto-triggered on song/gig changes) and the "Publish to Website" UI (Deploy / Sync in Settings → Website, web and mobile).

---

## Additional Endpoints

These are not used by the website sync but are related public or admin surfaces:

| Method | Endpoint | Purpose |
|--------|----------|---------|
| POST | `/api/gigs/workspace/:id/import-ics` | Import gig/rehearsal from .ics calendar file (admin) |
| POST | `/api/gigs/workspace/:id/preview-ics` | Preview .ics content before importing (admin) |
| GET | `/api/gigs/workspace/:id/calendar.ics?token=...` | iCal feed of the workspace calendar |
| GET | `/api/public/shows/:gigId` | Public show page data for gigs with `isPublic=true` (web `/show/:gigId`); setlist withheld until COMPLETED |
| GET/POST | `/api/bookings/public/:slug` | Public booking form (web `/book/:slug`), stored as `BookingRequest` |

---

## Mobile Offline Sync (`/api/sync`)

A separate system from the website sync, for the mobile app's local SQLite cache.

**Server** (`server/src/routes/sync.js`, workspace members only):

| Method | Endpoint | Purpose |
|--------|----------|---------|
| GET | `/api/sync/:workspaceId/pull?since=<ISO>&entities=channels,messages,songs,gigs,members` | Delta pull of records with `updatedAt > since` (all records if `since` omitted). Returns `serverTime` plus each entity; messages are top-level only, max 500 per entity; members always returned in full. 60/min |
| POST | `/api/sync/:workspaceId/push` | Batch of up to 100 `{ operation, entity, entityId, payload }`; supports message create/delete; returns `{ results: [{ tempId, serverId, status }] }` |

Deletions are not tracked server-side (records are hard-deleted); clients learn about them from socket events.

**Mobile** (`mobile/src/services/`):

| Module | Role |
|--------|------|
| `database.js` | Per-user `bandchat_<userId>.db` (expo-sqlite) with `channels`, `messages`, `songs`, `gigs`, `members`, `sync_queue`, `sync_state` tables; opened by `DatabaseContext` after login, closed on logout |
| `socketSyncHandler.js` | Writes socket events (`message:*`, `reaction:*`, `song:*`, `gig:*`, `channel:*`, `member:joined`) into SQLite and emits `dbEventEmitter` notifications |
| `syncQueue.js` | Messages sent while offline are queued (`ChannelScreen`) and replayed on socket reconnect through the **regular REST endpoints** (not `/sync/push`); max 5 retries, then marked `failed`; temp IDs swapped for server IDs |
| `syncService.js` | `initialSync` / `incrementalSync` / `pushChanges` wrappers around `/sync/pull`; currently not called from any screen or context |

`ChannelScreen` reads cached messages from SQLite to render instantly, then replaces them with the network response. Everything degrades to plain API usage if the database fails to open.

---

## Version History

| Date | Version | Changes |
|------|---------|---------|
| 2026-11-20 | 2.0 | Documented managed websites (provisioning, WebsiteApiToken, `/data` endpoint, deploy-hook push, template upgrade), corrected gig/setlist enums and filters, marked login-based pull as legacy, added mobile offline sync section |
| 2026-03-11 | 1.2 | Added gig time fields (soundCheckTime, eventStartTime, performanceStartTime) |
| 2026-03-02 | 1.1 | Added ICS import endpoints |
| 2026-03-02 | 1.0 | Initial specification |
