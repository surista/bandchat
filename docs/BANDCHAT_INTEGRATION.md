# BandChat Website Template — Integration Specification

> This document is for the BandChat development team. It describes how the
> website template works, how it should integrate with BandChat's admin UI,
> and what the end-to-end flow looks like for a non-technical band admin.
>
> **Status (verified against v1.07.79, November 2026):** shipped in v1.05.07 and extended through v1.07.58. Sections 1–10 below are the original v1.05.07 design spec, kept for context; where the implementation differs, a short **Implemented as** note says so. Section 0 is the source of truth for how it works today (`server/src/routes/website.js`, `server/src/services/websiteDeployment.js`, `client/src/components/channels/WebsiteTab.jsx`, `mobile/src/screens/settings/WebsiteSettingsScreen.js`).

---

## 0. Current Implementation (v1.07.79)

### Endpoints (`/api/website`)

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| GET | `/:workspaceId` | Member | Config + `websiteEnabled`, `websiteUrl`, `websiteStatus`, `websiteDeployedAt` |
| PUT | `/:workspaceId/config` | Admin | Save config JSON without deploying (band name required; max 50KB; per-field length caps) |
| POST | `/:workspaceId/deploy` | Admin, `deployLimiter` (5/h) | First deploy: create repo from template, write `site.config.js`, create Vercel project, set env vars, add `<slug>.bandchat.app`, create deploy hook, trigger first deployment. Redeploy: rewrite `site.config.js` + fire deploy hook |
| POST | `/:workspaceId/sync` | Admin | Push the saved config to the repo, then rebuild (deploy hook, or deployment API fallback). Clears a stuck `error` status |
| GET | `/:workspaceId/template-version` | Admin | `{ band, latest }` template versions, for the "upgrade available" hint |
| POST | `/:workspaceId/upgrade-template` | Admin, `deployLimiter` | Copy latest template source into the band repo (keeps `site.config.js`, images, synced data) and rebuild |
| DELETE | `/:workspaceId` | Admin | Delete Vercel project + GitHub repo, revoke API tokens, clear website fields |
| GET | `/:workspaceId/status` | Member | `{ status, deployedAt, url }` |
| GET | `/api/:workspaceId/data` | `Authorization: Bearer <WebsiteApiToken>` | Data feed for the band site (see below) |
| POST | `/api/:workspaceId/song-request` | Public, `publicFormLimiter` (20/h/IP) | Song request form; requires `config.features.songRequests`; stored as `SongRequest`, emailed to workspace admins |
| POST | `/api/:workspaceId/contact` | Public, `publicFormLimiter` | Contact form; stored as `ContactSubmission`, emailed to admins |

`WebsiteApiToken`: 32 random bytes, generated on first deploy, stored SHA-256 hashed, passed to the site as `BANDCHAT_API_TOKEN` / `SYNC_API_TOKEN`. The token must match the `:workspaceId` in the URL.

### What the data feed returns (`GET /api/:workspaceId/data`)

`{ workspace: { name, slug, config }, gigs, songs, setlists, bandMembers }`, filtered for a public audience:

- **Gigs** — only `type: GIG`, non-personal, and status not `CANCELLED` or `PENDING` (tentative gigs, v1.07.61, never reach the site until confirmed). `pay` is never selected. Each gig gets a `posterUrl` (first image in its media) and its `media` list.
- **Setlists** — only those with `performedAt <= now` (v1.07.51). `performedAt` is set when the linked gig is marked complete (or manually), so a setlist built ahead of an upcoming show is not exposed before it's played.
- **Songs** — title, artist, duration, key, BPM.
- **Band members** — name, image, notes, guest flag, and full `stints` (instruments + dates), so the template can work out who played what when.
- **Config** — `customizations` (YouTube embeds, custom links) is stripped unless `config.useCustomizations === true` (the kill switch in the Website tab). Data stays in the DB, so toggling back restores it.

### Per-gig lineup (v1.07.58)

Per-gig lineups come from the authenticated gig list, `GET /api/gigs/workspace/:workspaceId`, not from the token-guarded data feed. Each `attendees[].bandMember.instruments` is resolved from that member's `InstrumentStint` history **as of the gig's date** (`resolveInstrumentsAsOfDate` in `gigs.js`), so a one-off sub or a later permanent lineup change shows correctly on each historical gig. Before v1.07.58 the field was unset and the template's Lineup section fell back to the current roster.

### Automatic rebuilds

`triggerWebsiteSync(workspaceId)` is called from song, gig, setlist, and band-member mutations. It is debounced per workspace: it fires the deploy hook 5 minutes after the last change, so a bulk import triggers one rebuild. This is Option B from §5, with the Sync button as Option C.

### Server env vars

`GITHUB_TOKEN`, `VERCEL_TOKEN`, `VERCEL_TEAM_ID`, `WEBSITE_GITHUB_ORG` (default `bandchat-sites`), `WEBSITE_TEMPLATE_REPO` (default `bandchat-website-template`), `API_URL` (public API base baked into sites; falls back to `https://$RAILWAY_PUBLIC_DOMAIN/api`), plus `RESEND_API_KEY` / `RESEND_FROM_EMAIL`, which are passed through to each site.

---

## 1. Architecture Overview

```
┌─────────────────────────────────────────────────────┐
│                   BandChat App                       │
│                                                      │
│  Bandspace Settings → "Website" tab                  │
│  ┌────────────────────────────────────────────────┐  │
│  │  Config form (name, colors, social, features)  │  │
│  │  [Deploy Website] button                       │  │
│  └────────────────┬───────────────────────────────┘  │
│                   │                                  │
└───────────────────┼──────────────────────────────────┘
                    │ API call
                    ▼
┌─────────────────────────────────────────────────────┐
│              BandChat Backend                        │
│                                                      │
│  1. Fork template repo via GitHub API                │
│  2. Write site.config.js with form data              │
│  3. Set env vars via Vercel API                      │
│  4. Trigger deploy via Vercel API                    │
│  5. Return site URL to frontend                      │
└─────────────────────────────────────────────────────┘
                    │
                    ▼
┌─────────────────────────────────────────────────────┐
│         bandchat-website-template                    │
│         (forked per band)                            │
│                                                      │
│  site.config.js ← generated by BandChat backend     │
│  .env           ← set via Vercel env vars            │
│  public/data/   ← synced from BandChat API           │
│                                                      │
│  Deployed on Vercel at:                              │
│    bandname.bandchat.com  (or custom domain)         │
└─────────────────────────────────────────────────────┘
```

### Repos

| Repo | Purpose | URL |
|------|---------|-----|
| `bandchat-website-template` | Generic template, forked per band | github.com/surista/bandchat-website-template |
| `frozen` | Frozen Assets production site (one instance) | github.com/surista/frozen |
| `bandchat` | BandChat app (manages deployments) | github.com/surista/bandchat |

---

## 2. The Template: What It Is

A React + Vite single-page application that:

- Pulls all band data (gigs, members, songs, setlists, media) from BandChat's API via a sync script
- Renders a fully-featured band website with 19 toggleable pages
- Is configured entirely via one file: `site.config.js`
- Uses environment variables for secrets (API keys, credentials)
- Deploys as a static site + serverless functions on Vercel

### site.config.js Structure

```javascript
{
  band: {
    name: "The Rockers",           // Band name
    tagline: "Tokyo Rock Legends", // Shown in hero section
    description: "...",            // Short description
    location: "Tokyo, Japan",      // City, Country
    genre: "Rock Covers",          // Genre label
    founded: 2024,                 // Year
    story: ["paragraph 1", "..."], // About page content
  },
  domain: "therockers.bandchat.com",
  emails: {
    info: "info@therockers.com",
    privacy: "privacy@therockers.com",
  },
  social: [
    { platform: "instagram", url: "https://...", label: "Instagram" },
    { platform: "facebook", url: "https://...", label: "Facebook" },
    { platform: "youtube", url: "https://...", label: "YouTube" },
  ],
  theme: {
    primaryAccent: "#ff3250",   // Main brand color (buttons, accents)
    secondaryAccent: "#ffc800", // Secondary color (highlights)
  },
  images: {
    logo: "/images/logos/logo.png",
    ogImage: "https://therockers.bandchat.com/images/logos/logo.png",
    favicon: "/images/icons/favicon.svg",
    heroImages: ["/images/site/hero-1.webp"],
  },
  features: {
    songs: true,        // Song repertoire page
    archive: true,      // Past gigs archive
    setlists: true,     // Setlists page
    timeline: true,     // Band history timeline
    media: true,        // Photo/video gallery
    stats: true,        // Stats and charts
    blog: false,        // Blog (not yet in BandChat)
    community: false,   // Announcements/polls
    merch: false,       // Merchandise page
    trivia: true,       // Random trivia popups
    songRequests: true, // Song request form
    aiAgents: false,    // AI agents panel (admin only)
  },
  seo: {
    title: "The Rockers | Rock Covers in Tokyo",
    description: "Tokyo's rock covers band...",
  },
  agents: null, // AI agent config (or object with amp/buzz/riff)
}
```

### Environment Variables (set in Vercel)

| Variable | Required | Description |
|----------|----------|-------------|
| `SITE_DOMAIN` | Yes | Band's domain (e.g. `therockers.bandchat.com`) |
| `CONTACT_EMAIL` | Yes | Where contact form emails go |
| `BAND_NAME` | Yes | Band name (for email sender) |
| `VITE_BANDCHAT_URL` | Yes | BandChat API URL |
| `VITE_WORKSPACE_ID` | Yes | Band's BandChat workspace ID |
| `SYNC_BANDCHAT_URL` | Yes | Same as VITE_BANDCHAT_URL |
| `SYNC_EMAIL` | Yes | BandChat login for sync script |
| `SYNC_PASSWORD` | Yes | BandChat password for sync script |
| `SYNC_WORKSPACE_ID` | Yes | Same as VITE_WORKSPACE_ID |
| `RESEND_API_KEY` | For email | Resend API key (shared across all sites) |
| `RESEND_FROM_EMAIL` | For email | Sender email address |
| `ANTHROPIC_API_KEY` | For AI agents | Anthropic API key (shared) |

> **Implemented as:** on first deploy BandChat sets `BANDCHAT_API_URL`, `BANDCHAT_API_TOKEN`, `BANDCHAT_WORKSPACE_ID`, `VITE_BANDCHAT_URL`, `VITE_WORKSPACE_ID`, `SYNC_BANDCHAT_URL`, `SYNC_WORKSPACE_ID`, `SYNC_API_TOKEN`, `SITE_DOMAIN`, `BAND_NAME`, `CONTACT_EMAIL`, and (when set on the server) `RESEND_API_KEY` / `RESEND_FROM_EMAIL`. Generated sites sync with the API token. `SYNC_EMAIL` / `SYNC_PASSWORD` are not set by BandChat; only a hand-built site that syncs through user-authenticated routes needs them. `ANTHROPIC_API_KEY` is not set automatically.

---

## 3. Admin UI: "Website" Tab in Bandspace Settings

### Location
Add a new tab in Bandspace Settings called **"Website"** (alongside existing tabs like Members, Billing, etc.)

> **Implemented as:** Settings → Website on web (`WebsiteTab.jsx`) and mobile (`WebsiteSettingsScreen.js`). Beyond this spec it adds genre template presets, logo/hero uploads, font pairings, advanced customizations (YouTube embeds, custom links) behind a `useCustomizations` toggle, Save Config in every state, Sync, Upgrade Template, and Delete.

### States

#### State 1: No website yet
```
┌──────────────────────────────────────────────┐
│  🌐 Launch Your Band Website                │
│                                              │
│  Get a professional website for your band    │
│  in minutes. Powered by BandChat.            │
│                                              │
│  [Get Started →]                             │
└──────────────────────────────────────────────┘
```

#### State 2: Configuration form
Shown after clicking "Get Started" or when editing an existing site.

**Section 1: Band Identity**
- Band Name (pre-filled from workspace name)
- Tagline (text input, placeholder: "Your Tagline Here")
- Description (textarea, 1-2 sentences)
- Location (text input, e.g. "Tokyo, Japan")
- Genre (text input or dropdown)
- Band Story (textarea, supports multiple paragraphs)

**Section 2: Branding**
- Primary Color (color picker, default #ff3250)
- Secondary Color (color picker, default #ffc800)
- Logo (image upload → uploaded to R2, URL stored)
- Hero Images (multi-image upload → R2, URLs stored)

**Section 3: Social Media**
- Instagram URL (text input)
- Facebook URL (text input)
- YouTube URL (text input)
- (all optional)

**Section 4: Contact**
- Contact Email (pre-filled from admin email)
- Privacy Email (optional, defaults to contact email)

**Section 5: Features**
Toggle switches for each feature:
- ☑ Songs  ☑ Gig Archive  ☑ Timeline  ☑ Media
- ☑ Stats  ☐ Blog  ☐ Merch  ☐ Community
- ☑ Trivia Popups  ☑ Song Requests

**Section 6: Domain**
- Subdomain: `[________].bandchat.com` (auto-generated from band name)
- Custom Domain: `[________]` (optional, with DNS instructions)

```
[Save Draft]  [Deploy Website →]
```

#### State 3: Deployed
```
┌──────────────────────────────────────────────┐
│  🟢 Your website is live!                    │
│                                              │
│  URL: https://therockers.bandchat.com        │
│  Last deployed: March 15, 2026               │
│  Status: Active                              │
│                                              │
│  [Edit Settings]  [Sync Data]  [View Site →] │
└──────────────────────────────────────────────┘
```

---

## 4. Backend: Deployment Flow

When admin clicks **"Deploy Website"**, BandChat backend should:

> **Implemented as:** see §0. Differences from the steps below: the repo is created with GitHub's **generate-from-template** API (`POST /repos/{org}/{template}/generate`) in `WEBSITE_GITHUB_ORG`, not forked. The domain is `<slug>.bandchat.app`, not `.bandchat.com`. Images are uploaded through the normal `/api/uploads` flow, not a separate `websites/` R2 path. A Vercel deploy hook is created and stored in `websiteDeployHook`, but the first build uses the deployments API because deploy hooks don't work for a first build.

### Step 1: Fork the template
```javascript
// GitHub API: fork the template repo into a service account or org
const response = await fetch('https://api.github.com/repos/surista/bandchat-website-template/forks', {
  method: 'POST',
  headers: { Authorization: `token ${GITHUB_TOKEN}` },
  body: JSON.stringify({
    name: `website-${bandSlug}`,      // e.g. "website-the-rockers"
    default_branch_only: true,
  }),
});
```

### Step 2: Write site.config.js
```javascript
// GitHub API: create/update file in the forked repo
const configContent = generateSiteConfig(formData); // JSON → JS export
await fetch(`https://api.github.com/repos/${org}/website-${bandSlug}/contents/site.config.js`, {
  method: 'PUT',
  headers: { Authorization: `token ${GITHUB_TOKEN}` },
  body: JSON.stringify({
    message: 'Configure site for ' + formData.band.name,
    content: Buffer.from(configContent).toString('base64'),
    sha: existingSha, // if updating
  }),
});
```

### Step 3: Upload images to R2
```javascript
// Upload logo and hero images to Cloudflare R2
// Store URLs in config
const logoUrl = await uploadToR2(logoFile, `websites/${bandSlug}/logo.png`);
const heroUrls = await Promise.all(
  heroFiles.map((f, i) => uploadToR2(f, `websites/${bandSlug}/hero-${i}.webp`))
);
```

### Step 4: Create Vercel project
```javascript
// Vercel API: create project linked to the forked repo
const project = await fetch('https://api.vercel.com/v11/projects', {
  method: 'POST',
  headers: { Authorization: `Bearer ${VERCEL_TOKEN}` },
  body: JSON.stringify({
    name: `bandchat-${bandSlug}`,
    gitRepository: {
      type: 'github',
      repo: `${org}/website-${bandSlug}`,
    },
    framework: 'vite',
  }),
});
```

### Step 5: Set environment variables
```javascript
// Vercel API: set env vars for the project
const envVars = [
  { key: 'SITE_DOMAIN', value: `${bandSlug}.bandchat.com` },
  { key: 'CONTACT_EMAIL', value: formData.emails.info },
  { key: 'BAND_NAME', value: formData.band.name },
  { key: 'VITE_BANDCHAT_URL', value: BANDCHAT_API_URL },
  { key: 'VITE_WORKSPACE_ID', value: workspaceId },
  { key: 'SYNC_BANDCHAT_URL', value: BANDCHAT_API_URL },
  { key: 'SYNC_EMAIL', value: serviceAccountEmail },
  { key: 'SYNC_PASSWORD', value: serviceAccountPassword },
  { key: 'SYNC_WORKSPACE_ID', value: workspaceId },
  { key: 'RESEND_API_KEY', value: SHARED_RESEND_KEY },
  { key: 'RESEND_FROM_EMAIL', value: `${formData.band.name} <noreply@bandchat.com>` },
];

for (const env of envVars) {
  await fetch(`https://api.vercel.com/v10/projects/${projectId}/env`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${VERCEL_TOKEN}` },
    body: JSON.stringify({ ...env, type: 'encrypted', target: ['production'] }),
  });
}
```

### Step 6: Add custom domain
```javascript
// Vercel API: add bandname.bandchat.com domain
await fetch(`https://api.vercel.com/v10/projects/${projectId}/domains`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${VERCEL_TOKEN}` },
  body: JSON.stringify({ name: `${bandSlug}.bandchat.com` }),
});
```

### Step 7: Trigger initial data sync
```javascript
// Either:
// a) Call the sync script via a Vercel serverless function
// b) Run sync from BandChat backend and commit the data to the repo
// c) Use a Vercel deploy hook that runs sync as part of the build
```

### Step 8: Trigger deployment
```javascript
// Vercel API: create deployment (or it auto-deploys from the git push)
await fetch('https://api.vercel.com/v13/deployments', {
  method: 'POST',
  headers: { Authorization: `Bearer ${VERCEL_TOKEN}` },
  body: JSON.stringify({
    name: `bandchat-${bandSlug}`,
    gitSource: {
      type: 'github',
      org: org,
      repo: `website-${bandSlug}`,
      ref: 'main',
    },
  }),
});
```

### Step 9: Store deployment info in BandChat DB
```javascript
// Save to workspace record:
workspace.website = {
  repoUrl: `https://github.com/${org}/website-${bandSlug}`,
  siteUrl: `https://${bandSlug}.bandchat.com`,
  vercelProjectId: projectId,
  deployedAt: new Date(),
  config: formData,
};
```

---

## 5. Data Sync Strategy

The website uses static JSON files synced from BandChat. Two sync strategies:

### Option A: Build-time sync (simplest)
Add to the Vercel build command:
```
node scripts/sync.js && vite build
```
Data is synced every time the site rebuilds. Trigger a rebuild when data changes in BandChat.

### Option B: Webhook-triggered sync
When data changes in BandChat (new gig, updated member, etc.):
1. BandChat calls a Vercel deploy hook URL
2. Vercel rebuilds the site, running sync as part of the build
3. Site updates within ~60 seconds

### Option C: Manual sync button
Admin clicks "Sync Data" in the Website tab:
1. BandChat backend runs the sync script
2. Commits updated JSON to the band's repo
3. Vercel auto-deploys from the commit

**Recommended: Option B** (webhook) for automatic updates, with Option C as a manual fallback.

> **Implemented as:** Option B with a 5-minute per-workspace debounce (`triggerWebsiteSync`), plus Option C. The Sync button also rewrites `site.config.js` from the saved config before rebuilding. The site fetches data at build time from `GET /api/website/api/:workspaceId/data` using its API token.

---

## 6. DNS Setup for *.bandchat.com

### One-time setup (you do this once):

1. Add a wildcard CNAME record on `bandchat.com`:
   ```
   *.bandchat.com  CNAME  cname.vercel-dns.com
   ```
   > **Implemented as:** sites use `*.bandchat.app`. Custom domains are not yet automated from the Website tab.

2. In Vercel, each project gets its subdomain added via API (Step 6 above).

3. Vercel handles SSL automatically for each subdomain.

### Custom domains (optional per band):
If a band wants `therockers.com`:
1. Band buys the domain
2. Band adds CNAME record: `therockers.com → cname.vercel-dns.com`
3. BandChat backend adds the domain to their Vercel project via API
4. Show DNS instructions in the Website tab

---

## 7. Costs

| Item | Cost | Notes |
|------|------|-------|
| Vercel Pro | $20/mo | Covers all band sites under one account |
| Resend | $0 | Free tier (3k emails/mo) |
| Anthropic | ~$1-9/mo | Only if AI agents enabled |
| R2 Storage | ~$0 | Free tier (10GB) |
| GitHub | $0 | Public repos, unlimited forks |

Marginal cost per additional band site: ~$0 until bandwidth/compute limits are hit (~50-100 sites).

---

## 8. Database Schema Addition

Add to the Workspace/Bandspace model:

```prisma
model Workspace {
  // ... existing fields ...

  // Website
  websiteEnabled    Boolean   @default(false)
  websiteUrl        String?
  websiteRepoUrl    String?
  websiteVercelId   String?
  websiteConfig     Json?     // Stores the site.config.js content
  websiteDeployedAt DateTime?
  websiteStatus     String?   // 'deploying' | 'active' | 'error' | 'disabled'
}
```

> **Implemented as:** `websiteEnabled`, `websiteUrl`, `websiteRepoName` (repo name rather than URL), `websiteVercelId`, `websiteConfig` (Json), `websiteDeployedAt`, `websiteStatus` (`'deploying' | 'active' | 'error'`), and `websiteDeployHook`, plus a separate `WebsiteApiToken` model (hashed token per workspace, cascade-deleted with the workspace). Soft-delete purge also deletes the Vercel project and GitHub repo.

---

## 9. Security Considerations

- **Service account**: Create a dedicated BandChat user for sync operations (not the admin's personal credentials). *Implemented as a per-workspace `WebsiteApiToken` instead, so no user credentials are stored on Vercel.*
- **Public payload**: the data feed excludes gig `pay`, tentative/cancelled gigs, and not-yet-performed setlists (see §0). Gig `notes` and soundcheck/doors times are still included and are worth reviewing against what templates render
- **Public forms**: song-request/contact endpoints are rate-limited (20/h/IP), length-capped, and HTML-escape and header-sanitize everything that goes into admin emails
- **GitHub token**: Use a fine-grained token scoped to only the template repos
- **Vercel token**: Use a team-level token, not personal
- **Shared API keys**: Resend and Anthropic keys are shared across all band sites via Vercel env vars — scope spending limits
- **CSP headers**: Each band site's `vercel.json` needs its CSP `img-src` updated to include R2 domain and any custom image hosts

---

## 10. UI Copy for the Website Tab

### Empty state
> **Launch Your Band Website**
>
> Get a professional website for your band in minutes. Your website automatically stays in sync with your BandChat data — gigs, members, songs, setlists, and photos all update automatically.
>
> Includes: upcoming shows, gig archive, band member profiles, song repertoire, photo gallery, stats, contact form, and more.
>
> **[Get Started]**

### Deploying state
> **Setting up your website...**
>
> This usually takes about 60 seconds. We're creating your site, syncing your data, and making everything look great.
>
> [progress indicator]

### Active state
> **Your website is live!**
>
> 🌐 **[bandname.bandchat.com →]**
>
> Last synced: 2 hours ago
>
> **[Edit Settings]** **[Sync Now]** **[View Site →]**

### Error state
> **Something went wrong**
>
> We couldn't deploy your website. This is usually temporary.
>
> **[Try Again]** **[Contact Support]**
