import express from 'express';
import { Resend } from 'resend';
import { authenticate, isWorkspaceMember, isWorkspaceAdmin } from '../middleware/auth.js';
import { deployLimiter, publicFormLimiter } from '../middleware/rateLimit.js';
import prisma from '../lib/prisma.js';
import { gigIdsOfSetlist } from '../lib/gigSetlistSync.js';
import { ApiError, asyncHandler } from '../lib/apiError.js';
import {
  isContactEmailVerified,
  verifiedContactRecipients,
  requestContactVerification,
  readContactToken,
  confirmContactToken,
} from '../lib/contactEmailVerification.js';

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

function escapeHtml(str) {
  if (!str) return '';
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

// Sanitize strings for email headers (prevent header injection)
function sanitizeHeader(str) {
  if (!str) return '';
  return String(str).replace(/[\r\n<>"]/g, '').trim().slice(0, 100);
}

// Email validation regex
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
import {
  forkTemplate,
  writeSiteConfig,
  createVercelProject,
  setVercelEnvVars,
  addVercelDomain,
  redirectVercelDomain,
  removeVercelDomain,
  createDeployHook,
  triggerDeploy,
  createDeployment,
  deleteVercelProject,
  deleteGithubRepo,
  generateApiToken,
  verifyApiToken,
  upgradeTemplate,
  getTemplateVersion,
  getBandRepoTemplateVersion,
  getBuildStatus,
} from '../services/websiteDeployment.js';

const router = express.Router();

const MAX_STRING = 500;
const MAX_LONG_STRING = 2000;

/**
 * Deploy / sync / upgrade only *trigger* a Vercel build, so they leave the
 * workspace 'deploying' with `websiteDeployedAt` set to the trigger time.
 * The two read endpoints call this to settle that into 'active' or 'error'
 * once Vercel has actually finished — reporting 'active' at trigger time
 * sent people to a URL that still answered 404 DEPLOYMENT_NOT_FOUND.
 *
 * Takes the workspace row (needs websiteStatus, websiteVercelId,
 * websiteDeployedAt) and returns the fields that changed, or {}.
 */
async function settleDeployStatus(workspaceId, workspace) {
  if (workspace.websiteStatus !== 'deploying' || !workspace.websiteVercelId) return {};

  const status = await getBuildStatus(workspace.websiteVercelId, workspace.websiteDeployedAt);
  if (!status || status === 'deploying') return {};

  const data = { websiteStatus: status };
  if (status === 'active') data.websiteDeployedAt = new Date();
  try {
    // Guarded on the trigger time so a build started in the meantime (which
    // moved websiteDeployedAt forward) isn't marked finished by this one.
    const { count } = await prisma.workspace.updateMany({
      where: {
        id: workspaceId,
        websiteStatus: 'deploying',
        websiteDeployedAt: workspace.websiteDeployedAt,
      },
      data,
    });
    return count ? data : {};
  } catch (err) {
    console.warn(`[website] status update failed for ${workspaceId}:`, err.message);
    return {};
  }
}

// --- Contact-email confirmation (public; reached from the emailed link) ---
//
// The link opens a page with a Confirm button rather than confirming on GET:
// mail scanners follow links in incoming mail, and a GET that confirmed would
// let them "confirm" an address its owner never saw.
function confirmPage(title, bodyHtml) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)} — BandChat</title></head>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:32rem;margin:12vh auto;padding:0 1.25rem;line-height:1.5;color:#1d1c1d">
<h1 style="font-size:1.4rem">${escapeHtml(title)}</h1>${bodyHtml}</body></html>`;
}

router.get('/contact-email/confirm', publicFormLimiter, asyncHandler(async (req, res) => {
  const parsed = readContactToken(req.query.token);
  const workspace = parsed && await prisma.workspace.findUnique({ where: { id: parsed.workspaceId }, select: { name: true } });
  res.set('Cache-Control', 'no-store');
  if (!workspace) {
    return res.status(400).type('html').send(confirmPage('This link has expired', '<p>Ask the band to send a new confirmation link from their BandChat website settings.</p>'));
  }
  res.type('html').send(confirmPage('Confirm this email address', `
<p><strong>${escapeHtml(workspace.name)}</strong> wants messages from its website's contact and song-request forms delivered to <strong>${escapeHtml(parsed.email)}</strong>.</p>
<form method="POST" action="?token=${encodeURIComponent(String(req.query.token))}">
<button type="submit" style="background:#4A154B;color:#fff;border:0;border-radius:6px;padding:0.75rem 1.5rem;font-size:1rem;cursor:pointer">Confirm address</button>
</form>
<p style="color:#616061">If you weren't expecting this, close this page and nothing will be sent to you.</p>`));
}));

router.post('/contact-email/confirm', publicFormLimiter, asyncHandler(async (req, res) => {
  const confirmed = await confirmContactToken(req.query.token);
  res.set('Cache-Control', 'no-store');
  if (!confirmed) {
    return res.status(400).type('html').send(confirmPage('This link has expired', '<p>Ask the band to send a new confirmation link from their BandChat website settings.</p>'));
  }
  res.type('html').send(confirmPage('Address confirmed', `<p>Website messages for <strong>${escapeHtml(confirmed.workspaceName)}</strong> will now be delivered to <strong>${escapeHtml(confirmed.email)}</strong>. You can close this page.</p>`));
}));

// POST /:workspaceId/contact-email/verify — (re)send confirmation links for
// the saved contact addresses that aren't confirmed yet (admin only)
router.post('/:workspaceId/contact-email/verify', authenticate, isWorkspaceAdmin, asyncHandler(async (req, res) => {
  const workspace = await prisma.workspace.findUnique({
    where: { id: req.params.workspaceId },
    select: { id: true, name: true, contactEmail: true, websiteConfig: true, verifiedContactEmails: true },
  });
  if (!workspace) throw new ApiError(404, 'Workspace not found', { code: 'NOT_FOUND' });

  const websiteStatus = await requestContactVerification(workspace, workspace.websiteConfig?.contactEmail);
  const workspaceStatus = await requestContactVerification(workspace, workspace.contactEmail);
  if (websiteStatus === 'throttled' || workspaceStatus === 'throttled') {
    throw new ApiError(429, 'A confirmation link was sent recently. Check the inbox (and spam), or try again in a few minutes.', { code: 'THROTTLED' });
  }
  if (websiteStatus === 'failed' || workspaceStatus === 'failed') {
    throw new ApiError(502, 'The confirmation email could not be sent. Please try again later.', { code: 'MAIL_FAILED' });
  }
  res.json({ contactEmailStatus: websiteStatus, workspaceContactEmailStatus: workspaceStatus });
}));

// GET /:workspaceId — get website config/status (any member)
router.get('/:workspaceId', authenticate, isWorkspaceMember, async (req, res) => {
  try {
    const workspace = await prisma.workspace.findUnique({
      where: { id: req.params.workspaceId },
      select: {
        id: true,
        websiteEnabled: true,
        websiteUrl: true,
        websiteConfig: true,
        websiteDeployedAt: true,
        websiteStatus: true,
        websiteVercelId: true,
        verifiedContactEmails: true,
      },
    });

    if (!workspace) {
      return res.status(404).json({ error: 'Workspace not found' });
    }

    // null = no contact email set; false = saved but its owner hasn't
    // confirmed it yet, so form mail still goes to the workspace admins.
    const savedContact = typeof workspace.websiteConfig?.contactEmail === 'string' ? workspace.websiteConfig.contactEmail.trim() : '';
    const contactEmailVerified = savedContact ? await isContactEmailVerified(workspace, savedContact) : null;

    const { websiteVercelId, verifiedContactEmails, id, ...publicFields } = workspace;
    res.json({ ...publicFields, contactEmailVerified, ...(await settleDeployStatus(req.params.workspaceId, workspace)) });
  } catch (error) {
    console.error('Get website config error:', error);
    res.status(500).json({ error: 'Failed to get website config' });
  }
});

// PUT /:workspaceId/config — save config without deploying (admin only)
// Accepts the full site.config.js structure from the client and stores as JSON.
router.put('/:workspaceId/config', authenticate, isWorkspaceAdmin, async (req, res) => {
  try {
    const body = req.body;

    if (JSON.stringify(body).length > 50000) {
      return res.status(400).json({ error: 'Config too large (max 50KB)' });
    }

    const bandName = body.bandName || body.band?.name;

    if (!bandName || typeof bandName !== 'string' || bandName.length > MAX_STRING) {
      return res.status(400).json({ error: 'Band name is required (max 500 chars)' });
    }

    // Validate string lengths on key fields
    const stringChecks = [
      [body.tagline, 'Tagline', MAX_STRING],
      [body.description, 'Description', MAX_LONG_STRING],
      [body.contactEmail, 'Contact email', MAX_STRING],
      [body.location, 'Location', MAX_STRING],
      [body.genre, 'Genre', MAX_STRING],
      [body.seo?.title, 'SEO title', MAX_STRING],
      [body.seo?.description, 'SEO description', MAX_STRING],
    ];
    for (const [val, name, max] of stringChecks) {
      if (val && (typeof val !== 'string' || val.length > max)) {
        return res.status(400).json({ error: `${name} too long (max ${max} chars)` });
      }
    }

    // Store the entire config object as-is (matches site.config.js structure)
    const workspace = await prisma.workspace.update({
      where: { id: req.params.workspaceId },
      data: { websiteConfig: body },
      select: { id: true, name: true, websiteConfig: true, verifiedContactEmails: true },
    });

    // A contact address must be confirmed by its owner before form mail goes
    // to it. 'verified' | 'sent' | 'throttled' | 'failed' | null (none set).
    const contactEmailStatus = await requestContactVerification(workspace, body.contactEmail).catch(() => 'failed');

    res.json({ config: workspace.websiteConfig, contactEmailStatus });
  } catch (error) {
    console.error('Update website config error:', error);
    res.status(500).json({ error: 'Failed to update website config' });
  }
});

// POST /:workspaceId/deploy — full deploy pipeline (admin, rate-limited)
router.post('/:workspaceId/deploy', authenticate, isWorkspaceAdmin, deployLimiter, async (req, res) => {
  const { workspaceId } = req.params;

  try {
    const workspace = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: {
        slug: true,
        name: true,
        websiteEnabled: true,
        websiteVercelId: true,
        websiteRepoName: true,
        // Needed by the redeploy branch below: without it the saved address
        // read as undefined, so a redeploy fell back to the site's original
        // name and overwrote an address set with "Change address".
        websiteUrl: true,
        websiteConfig: true,
      },
    });

    if (!workspace) {
      return res.status(404).json({ error: 'Workspace not found' });
    }

    if (!workspace.websiteConfig) {
      return res.status(400).json({ error: 'Please save website config first' });
    }

    // Generate slug from workspace slug, config band name, or workspace name
    const rawSlug = workspace.slug
      || workspace.websiteConfig?.bandName
      || workspace.name
      || workspaceId.slice(0, 8);
    const bandSlug = rawSlug.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

    // Mark as deploying. The trigger time doubles as the marker
    // settleDeployStatus() uses to find the builds this request starts.
    const triggeredAt = new Date();
    await prisma.workspace.update({
      where: { id: workspaceId },
      data: { websiteStatus: 'deploying', websiteDeployedAt: triggeredAt },
    });

    try {
      const isRedeploy = workspace.websiteEnabled && workspace.websiteRepoName && workspace.websiteVercelId;

      let repoName, vercelProjectId, deployHookUrl, domain;

      if (isRedeploy) {
        // Redeploy: update config in existing repo and trigger rebuild
        repoName = workspace.websiteRepoName;
        vercelProjectId = workspace.websiteVercelId;
        domain = workspace.websiteUrl?.replace('https://', '') || `${bandSlug}.bandchat.app`;

        // Update site config in existing repo
        await writeSiteConfig(repoName, workspace.websiteConfig);

        // Trigger rebuild via deploy hook (or direct if no hook)
        const ws = await prisma.workspace.findUnique({
          where: { id: workspaceId },
          select: { websiteDeployHook: true },
        });
        deployHookUrl = ws?.websiteDeployHook;
        if (deployHookUrl) {
          await triggerDeploy(deployHookUrl);
        }
      } else {
        // Fresh deploy: create repo, Vercel project, everything
        repoName = await forkTemplate(bandSlug);

        // Write site config
        await writeSiteConfig(repoName, workspace.websiteConfig);

        // Create Vercel project
        vercelProjectId = await createVercelProject(repoName, bandSlug);

        // Generate API token for data sync
        const apiToken = await generateApiToken(workspaceId);

        // Set env vars on Vercel
        const apiUrl = process.env.API_URL || (process.env.RAILWAY_PUBLIC_DOMAIN
          ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}/api`
          : 'http://localhost:3001/api');
        domain = `${bandSlug}.bandchat.app`;
        const config = workspace.websiteConfig;
        await setVercelEnvVars(vercelProjectId, {
          BANDCHAT_API_URL: apiUrl,
          BANDCHAT_API_TOKEN: apiToken,
          BANDCHAT_WORKSPACE_ID: workspaceId,
          VITE_BANDCHAT_URL: apiUrl,
          VITE_WORKSPACE_ID: workspaceId,
          SYNC_BANDCHAT_URL: apiUrl,
          SYNC_WORKSPACE_ID: workspaceId,
          SYNC_API_TOKEN: apiToken,
          SITE_DOMAIN: domain,
          BAND_NAME: config.bandName || workspace.name,
          CONTACT_EMAIL: config.contactEmail || '',
          ...(process.env.RESEND_API_KEY && { RESEND_API_KEY: process.env.RESEND_API_KEY }),
          ...(process.env.RESEND_FROM_EMAIL && { RESEND_FROM_EMAIL: process.env.RESEND_FROM_EMAIL }),
        });

        // Add custom domain
        await addVercelDomain(vercelProjectId, domain);

        // Create deploy hook
        deployHookUrl = await createDeployHook(vercelProjectId);

        // Trigger initial deploy — use direct API deployment (deploy hooks don't work for first build)
        await createDeployment(vercelProjectId, repoName);
      }

      // 9. Update workspace
      const updated = await prisma.workspace.update({
        where: { id: workspaceId },
        data: {
          websiteEnabled: true,
          websiteUrl: `https://${domain}`,
          websiteRepoName: repoName,
          websiteVercelId: vercelProjectId,
          websiteDeployHook: deployHookUrl,
          // Still building on Vercel — settleDeployStatus() flips this to
          // 'active' once the deployment is READY.
          websiteDeployedAt: triggeredAt,
          websiteStatus: 'deploying',
        },
        select: {
          websiteEnabled: true,
          websiteUrl: true,
          websiteDeployedAt: true,
          websiteStatus: true,
        },
      });

      res.json(updated);
    } catch (deployError) {
      // Mark as error
      await prisma.workspace.update({
        where: { id: workspaceId },
        data: { websiteStatus: 'error' },
      });
      throw deployError;
    }
  } catch (error) {
    console.error('Website deploy error:', error);
    res.status(500).json({ error: error.message || 'Deployment failed' });
  }
});

// GET /:workspaceId/template-version — return the band's current template
// version (from their repo's package.json) + the latest available template
// version (from the upstream template repo). Used by the UI to surface an
// "Upgrade available" hint and the Upgrade Template button.
router.get('/:workspaceId/template-version', authenticate, isWorkspaceAdmin, async (req, res) => {
  try {
    const workspace = await prisma.workspace.findUnique({
      where: { id: req.params.workspaceId },
      select: { websiteRepoName: true, websiteEnabled: true },
    });
    if (!workspace?.websiteEnabled || !workspace.websiteRepoName) {
      return res.json({ band: null, latest: null });
    }
    const [band, latest] = await Promise.all([
      getBandRepoTemplateVersion(workspace.websiteRepoName).catch(() => null),
      getTemplateVersion().catch(() => null),
    ]);
    res.json({ band, latest });
  } catch (error) {
    console.error('Get template version error:', error);
    res.status(500).json({ error: 'Failed to read template version' });
  }
});

// POST /:workspaceId/upgrade-template — copy latest template source files
// into the band's repo (preserving site.config.js, uploaded images, synced
// data, etc.) and trigger a rebuild. Admin only, rate-limited via the
// existing deployLimiter since this involves many GitHub API calls.
router.post('/:workspaceId/upgrade-template', authenticate, isWorkspaceAdmin, deployLimiter, async (req, res) => {
  try {
    const workspace = await prisma.workspace.findUnique({
      where: { id: req.params.workspaceId },
      select: {
        websiteRepoName: true,
        websiteEnabled: true,
        websiteDeployHook: true,
        websiteVercelId: true,
      },
    });
    if (!workspace?.websiteEnabled || !workspace.websiteRepoName) {
      return res.status(400).json({ error: 'Website not deployed — nothing to upgrade' });
    }

    const triggeredAt = new Date();
    const summary = await upgradeTemplate(workspace.websiteRepoName);

    // Trigger a rebuild so the band's site picks up the new template source.
    if (workspace.websiteDeployHook) {
      await triggerDeploy(workspace.websiteDeployHook).catch((err) => {
        console.warn(`[upgrade-template] deploy hook failed: ${err.message}`);
      });
    } else if (workspace.websiteVercelId && workspace.websiteRepoName) {
      await createDeployment(workspace.websiteVercelId, workspace.websiteRepoName).catch((err) => {
        console.warn(`[upgrade-template] createDeployment failed: ${err.message}`);
      });
    }

    // Mark the site as deploying — Vercel build will finish async. UI shows
    // a "rebuilding" state until settleDeployStatus() sees it finish.
    await prisma.workspace.update({
      where: { id: req.params.workspaceId },
      data: { websiteStatus: 'deploying', websiteDeployedAt: triggeredAt },
    }).catch(() => {});

    res.json({ message: 'Template upgraded — site rebuilding', ...summary });
  } catch (error) {
    console.error('Upgrade template error:', error);
    res.status(500).json({ error: error.message || 'Upgrade failed' });
  }
});

// POST /:workspaceId/sync — push latest config to GitHub repo + trigger
// Vercel rebuild via deploy hook. Admin only.
//
// Previously this only triggered the rebuild without writing site.config.js
// to the band's repo first — which meant changes saved in the BandChat UI
// (via PUT /config) sat in the DB but never reached the deployed site until
// the next full Deploy. Now Sync = "push my current config + rebuild," which
// matches the user's mental model.
router.post('/:workspaceId/sync', authenticate, isWorkspaceAdmin, async (req, res) => {
  try {
    const workspace = await prisma.workspace.findUnique({
      where: { id: req.params.workspaceId },
      select: {
        websiteEnabled: true,
        websiteDeployHook: true,
        websiteVercelId: true,
        websiteRepoName: true,
        websiteConfig: true,
      },
    });

    if (!workspace?.websiteEnabled) {
      return res.status(400).json({ error: 'Website not deployed' });
    }

    const triggeredAt = new Date();

    // Push latest config to the band's GitHub repo so the rebuild picks it up.
    // Non-fatal if it fails — the rebuild will still happen with whatever's in
    // the repo, which is no worse than the old behavior.
    if (workspace.websiteRepoName && workspace.websiteConfig) {
      try {
        await writeSiteConfig(workspace.websiteRepoName, workspace.websiteConfig);
      } catch (err) {
        console.warn(`[website-sync] writeSiteConfig failed for ${req.params.workspaceId}:`, err.message);
      }
    }

    let triggered = false;
    if (workspace.websiteDeployHook) {
      await triggerDeploy(workspace.websiteDeployHook);
      triggered = true;
    } else if (workspace.websiteVercelId && workspace.websiteRepoName) {
      // Fallback: trigger via deployment API
      await createDeployment(workspace.websiteVercelId, workspace.websiteRepoName);
      triggered = true;
    } else {
      return res.status(400).json({ error: 'No deploy hook or project configured' });
    }

    // Vercel does the actual build async, so the site is 'deploying' until
    // settleDeployStatus() sees the build finish (or fail). This also clears
    // a stuck 'error' state — previously that field never updated on sync, so
    // a workspace that errored once would forever show the red banner even
    // though Sync was happily rebuilding the site behind the scenes.
    if (triggered) {
      await prisma.workspace.update({
        where: { id: req.params.workspaceId },
        data: { websiteStatus: 'deploying', websiteDeployedAt: triggeredAt },
      }).catch((err) => {
        console.warn(`[website-sync] status update failed for ${req.params.workspaceId}:`, err.message);
      });
    }

    res.json({ message: 'Sync triggered', status: 'deploying' });
  } catch (error) {
    console.error('Website sync error:', error);
    res.status(500).json({ error: 'Sync failed' });
  }
});

// Band sites live at <name>.bandchat.app.
const SITE_BASE_DOMAIN = 'bandchat.app';
// Names that are, or could plausibly become, part of BandChat itself.
const RESERVED_SITE_NAMES = new Set([
  'www', 'app', 'api', 'admin', 'mail', 'email', 'smtp', 'imap', 'pop', 'mx', 'send', 'ftp',
  'cdn', 'static', 'assets', 'files', 'media', 'status', 'support', 'help', 'docs', 'blog',
  'dev', 'staging', 'test', 'beta', 'demo', 'preview', 'bandchat', 'login', 'auth', 'account',
  'billing', 'pay', 'shop', 'store', 'book', 'show', 'sites', 'site', 'web', 'ns1', 'ns2',
]);

// PUT /:workspaceId/address — move the band's website to a new
// <name>.bandchat.app address (admin). The address is otherwise fixed when the
// site is first published, from the workspace's name at that time, so a band
// that later renames itself is stuck with the old one. The old address is
// kept and redirects to the new one, so links already shared keep working.
router.put('/:workspaceId/address', authenticate, isWorkspaceAdmin, deployLimiter, asyncHandler(async (req, res) => {
  const { workspaceId } = req.params;

  const raw = typeof req.body?.subdomain === 'string' ? req.body.subdomain.trim().toLowerCase() : '';
  // Accept a pasted full address as well as the bare name.
  const name = raw.replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(new RegExp(`\\.${SITE_BASE_DOMAIN.replace('.', '\\.')}$`), '');
  if (!/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(name) || name.includes('--')) {
    throw new ApiError(400, 'Use 3–40 lowercase letters, numbers or hyphens, starting and ending with a letter or number.', { code: 'INVALID_ADDRESS' });
  }
  if (RESERVED_SITE_NAMES.has(name)) {
    throw new ApiError(400, 'That address is reserved. Please choose another.', { code: 'ADDRESS_RESERVED' });
  }

  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: {
      websiteEnabled: true,
      websiteUrl: true,
      websiteVercelId: true,
      websiteRepoName: true,
      websiteDeployHook: true,
    },
  });
  if (!workspace?.websiteEnabled || !workspace.websiteVercelId || !workspace.websiteUrl) {
    throw new ApiError(400, 'Publish the website before changing its address.', { code: 'WEBSITE_NOT_DEPLOYED' });
  }

  const oldDomain = workspace.websiteUrl.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!oldDomain.endsWith(`.${SITE_BASE_DOMAIN}`)) {
    throw new ApiError(400, 'This website uses its own domain, which can\'t be changed here.', { code: 'CUSTOM_DOMAIN' });
  }
  const newDomain = `${name}.${SITE_BASE_DOMAIN}`;
  if (newDomain === oldDomain) {
    return res.json({ websiteUrl: workspace.websiteUrl, websiteStatus: 'active', unchanged: true });
  }

  const takenBy = await prisma.workspace.findFirst({
    where: { websiteUrl: `https://${newDomain}`, id: { not: workspaceId } },
    select: { id: true },
  });
  if (takenBy) {
    throw new ApiError(409, 'That address is already taken. Please choose another.', { code: 'ADDRESS_TAKEN' });
  }

  const projectId = workspace.websiteVercelId;

  // 1. Attach the new address to the site.
  let addedNow = true;
  try {
    await addVercelDomain(projectId, newDomain);
  } catch (err) {
    if (err.status !== 409) {
      console.error('[website-address] add domain failed:', err.message);
      throw new ApiError(502, 'Could not set up the new address. Please try again.', { code: 'ADDRESS_SETUP_FAILED' });
    }
    // 409 is either "another site has it" or "this site already has it" —
    // the latter when moving back to an address the site used before, which
    // is still attached as a redirect. Clearing the redirect only succeeds if
    // the domain is on this project, which tells the two apart.
    try {
      await redirectVercelDomain(projectId, newDomain, null);
      addedNow = false;
    } catch {
      throw new ApiError(409, 'That address is already taken. Please choose another.', { code: 'ADDRESS_TAKEN' });
    }
  }

  // 2. Tell the site its new address — its contact and song-request forms
  //    only accept submissions from the address in SITE_DOMAIN.
  try {
    await setVercelEnvVars(projectId, { SITE_DOMAIN: newDomain }, { upsert: true });
  } catch (err) {
    console.error('[website-address] env update failed:', err.message);
    // Leave the site exactly as it was rather than half-moved.
    if (addedNow) {
      await removeVercelDomain(projectId, newDomain).catch((e) =>
        console.error('[website-address] rollback failed:', e.message));
    } else {
      await redirectVercelDomain(projectId, newDomain, oldDomain).catch((e) =>
        console.error('[website-address] rollback failed:', e.message));
    }
    throw new ApiError(502, 'Could not set up the new address. Please try again.', { code: 'ADDRESS_SETUP_FAILED' });
  }

  // 3. Keep the old address alive as a redirect. Not fatal: without it both
  //    addresses simply serve the site.
  let oldAddressRedirects = true;
  try {
    await redirectVercelDomain(projectId, oldDomain, newDomain);
  } catch (err) {
    oldAddressRedirects = false;
    console.warn('[website-address] redirect of old address failed:', err.message);
  }

  // 4. Rebuild so the new SITE_DOMAIN takes effect.
  const triggeredAt = new Date();
  let rebuilding = false;
  try {
    if (workspace.websiteDeployHook) {
      await triggerDeploy(workspace.websiteDeployHook);
      rebuilding = true;
    } else if (workspace.websiteRepoName) {
      await createDeployment(projectId, workspace.websiteRepoName);
      rebuilding = true;
    }
  } catch (err) {
    console.warn('[website-address] rebuild trigger failed:', err.message);
  }

  const updated = await prisma.workspace.update({
    where: { id: workspaceId },
    data: {
      websiteUrl: `https://${newDomain}`,
      ...(rebuilding && { websiteStatus: 'deploying', websiteDeployedAt: triggeredAt }),
    },
    select: { websiteUrl: true, websiteStatus: true, websiteDeployedAt: true },
  });

  res.json({ ...updated, previousUrl: `https://${oldDomain}`, oldAddressRedirects });
}));

// DELETE /:workspaceId — tear down website (admin)
router.delete('/:workspaceId', authenticate, isWorkspaceAdmin, async (req, res) => {
  const { workspaceId } = req.params;

  try {
    const workspace = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: {
        websiteVercelId: true,
        websiteRepoName: true,
      },
    });

    if (!workspace) {
      return res.status(404).json({ error: 'Workspace not found' });
    }

    // Delete Vercel project
    if (workspace.websiteVercelId) {
      await deleteVercelProject(workspace.websiteVercelId).catch(err =>
        console.error('Vercel deletion warning:', err.message)
      );
    }

    // Delete GitHub repo
    if (workspace.websiteRepoName) {
      await deleteGithubRepo(workspace.websiteRepoName).catch(err =>
        console.error('GitHub deletion warning:', err.message)
      );
    }

    // Delete API tokens
    await prisma.websiteApiToken.deleteMany({ where: { workspaceId } });

    // Clear workspace website fields
    await prisma.workspace.update({
      where: { id: workspaceId },
      data: {
        websiteEnabled: false,
        websiteUrl: null,
        websiteRepoName: null,
        websiteVercelId: null,
        websiteConfig: null,
        websiteDeployedAt: null,
        websiteStatus: null,
        websiteDeployHook: null,
      },
    });

    res.json({ message: 'Website deleted' });
  } catch (error) {
    console.error('Website delete error:', error);
    res.status(500).json({ error: 'Failed to delete website' });
  }
});

// GET /:workspaceId/status — check Vercel deploy status (any member)
router.get('/:workspaceId/status', authenticate, isWorkspaceMember, async (req, res) => {
  try {
    const workspace = await prisma.workspace.findUnique({
      where: { id: req.params.workspaceId },
      select: {
        websiteStatus: true,
        websiteDeployedAt: true,
        websiteUrl: true,
        websiteVercelId: true,
      },
    });

    if (!workspace) {
      return res.status(404).json({ error: 'Workspace not found' });
    }

    const settled = await settleDeployStatus(req.params.workspaceId, workspace);

    res.json({
      status: settled.websiteStatus ?? workspace.websiteStatus,
      deployedAt: settled.websiteDeployedAt ?? workspace.websiteDeployedAt,
      url: workspace.websiteUrl,
    });
  } catch (error) {
    console.error('Website status error:', error);
    res.status(500).json({ error: 'Failed to get status' });
  }
});

// Instruments a member played on a given date: the stint covering that date,
// else their most recent stint (guests often have a single open-ended one).
// `stints` must be ordered newest first.
function instrumentsOnDate(stints, date) {
  if (!stints?.length) return [];
  const at = new Date(date);
  const active = stints.find((st) => new Date(st.startDate) <= at && (!st.endDate || new Date(st.endDate) >= at));
  return (active || stints[0]).instruments || [];
}

// GET /api/:workspaceId/data — public data endpoint for website sync (WebsiteApiToken auth)
router.get('/api/:workspaceId/data', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Missing API token' });
    }

    const token = authHeader.split(' ')[1];
    const verifiedWorkspaceId = await verifyApiToken(token);

    if (!verifiedWorkspaceId || verifiedWorkspaceId !== req.params.workspaceId) {
      return res.status(401).json({ error: 'Invalid API token' });
    }

    const workspaceId = req.params.workspaceId;

    // Fetch all public band data in parallel
    const [workspace, gigs, songs, setlists, bandMembers] = await Promise.all([
      prisma.workspace.findUnique({
        where: { id: workspaceId },
        select: {
          name: true,
          slug: true,
          websiteConfig: true,
        },
      }),
      prisma.gig.findMany({
        where: {
          workspaceId,
          isPersonal: false,
          type: 'GIG',
          status: { notIn: ['CANCELLED', 'PENDING'] },
        },
        // This payload feeds the band's PUBLIC website, so it should carry
        // only what a fan should see. `pay` (the band's fee for the gig) has
        // no public use and is deliberately not selected.
        //
        // NOTE: `notes` and the soundCheck/eventStart times are still included
        // because a template may legitimately render them as gig details
        // ("doors at 8, all ages"), but they're free-text fields bands also
        // use for internal reminders. Worth revisiting against what the
        // template actually renders.
        select: {
          id: true,
          title: true,
          type: true,
          date: true,
          endDate: true,
          venue: true,
          address: true,
          notes: true,
          status: true,
          soundCheckTime: true,
          eventStartTime: true,
          performanceStartTime: true,
          // Internal: used below to find the gig's setlist(s) for the
          // "Who Played" lineup, then stripped from the payload.
          setlistId: true,
          setlists: { select: { setlistId: true }, orderBy: { setNumber: 'asc' } },
          media: {
            select: {
              id: true,
              type: true,
              url: true,
              caption: true,
            },
            orderBy: { createdAt: 'asc' },
          },
        },
        orderBy: { date: 'asc' },
      }),
      prisma.song.findMany({
        where: { workspaceId },
        select: {
          id: true,
          title: true,
          artist: true,
          duration: true,
          key: true,
          bpm: true,
        },
        orderBy: { title: 'asc' },
      }),
      prisma.setlist.findMany({
        // performedAt is only set when the linked gig is marked COMPLETED
        // (see the "complete gig" flow in gigs.js), or manually by the band —
        // filtering to <= now excludes both future-dated and not-yet-dated
        // setlists, so a setlist built ahead of an upcoming show doesn't leak
        // its songs on the band's public website before it's been played.
        where: { workspaceId, performedAt: { lte: new Date() } },
        select: {
          id: true,
          name: true,
          description: true,
          performedAt: true,
          venue: true,
          songs: {
            select: {
              position: true,
              type: true,
              label: true,
              duration: true,
              song: {
                // duration + key feed the site's per-set running times and
                // gig stats; without duration every set totalled 0 minutes.
                select: { id: true, title: true, artist: true, duration: true, key: true },
              },
            },
            orderBy: { position: 'asc' },
          },
          // Internal (stripped below): an auto-created setlist's name is
          // derived from the gig title, sometimes with a date suffix.
          isAutoCreated: true,
          // Internal (stripped below): which gigs use this setlist.
          gigs: { select: { id: true } },
          gigSetlists: { select: { gigId: true } },
          // "Who Played" from the Gig Archive.
          performers: {
            select: {
              bandMember: {
                select: {
                  id: true,
                  name: true,
                  imageUrl: true,
                  isGuest: true,
                  stints: {
                    select: { instruments: true, startDate: true, endDate: true },
                    orderBy: { startDate: 'desc' },
                  },
                },
              },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.bandMember.findMany({
        where: { workspaceId },
        select: {
          id: true,
          name: true,
          imageUrl: true,
          notes: true,
          isGuest: true,
          stints: {
            select: {
              instruments: true,
              startDate: true,
              endDate: true,
            },
            orderBy: { startDate: 'desc' },
          },
        },
        orderBy: { name: 'asc' },
      }),
    ]);

    if (!workspace) {
      return res.status(404).json({ error: 'Workspace not found' });
    }

    // Apply the advanced-customizations kill switch. When the band flips
    // useCustomizations to false from the BandChat Settings → Website tab,
    // strip the `customizations` sub-object from the deployed-site payload.
    // The data is preserved server-side (it's still in websiteConfig in the
    // DB) so flipping back ON restores everything without re-entry.
    const config = workspace.websiteConfig || {};
    const useCustomizations = config.useCustomizations === true;
    const safeConfig = useCustomizations
      ? config
      : { ...config, customizations: undefined };

    // Tier 2: Auto-pull first image from each gig's media as a convenience
    // `posterUrl`. Templates that want "show a poster for this gig" can read
    // gig.posterUrl directly instead of re-implementing the lookup. Falls
    // back to null if the gig has no image media.
    //
    // Lineup: the band records who actually played a gig as "Who Played" in
    // the Gig Archive, which is stored on the gig's setlist (SetlistPerformer).
    // Without it the site template falls back to "whoever was a member on that
    // date", which shows the regular drummer on a night a guest sat in. Send
    // it as `attendees` — the shape the template already renders as the lineup.
    const setlistById = new Map(setlists.map((sl) => [sl.id, sl]));
    const DAY_MS = 24 * 60 * 60 * 1000;
    const enrichedGigs = gigs.map(({ setlistId, setlists: gigSetlists, ...g }) => {
      const firstImage = g.media?.find((m) => m.type === 'image');
      const linkedIds = [...new Set([setlistId, ...(gigSetlists || []).map((gs) => gs.setlistId)].filter(Boolean))];
      let linked = linkedIds.map((id) => setlistById.get(id)).filter(Boolean);
      // The Gig Archive also pairs an unlinked setlist with a gig on the same
      // day; mirror that only when the match is unambiguous.
      if (linked.length === 0) {
        const sameDay = setlists.filter((sl) =>
          sl.performers.length > 0 && sl.performedAt &&
          Math.abs(new Date(sl.performedAt) - new Date(g.date)) < DAY_MS);
        if (sameDay.length === 1) linked = sameDay;
      }
      const seen = new Set();
      const attendees = [];
      for (const sl of linked) {
        for (const { bandMember: m } of sl.performers) {
          if (!m || seen.has(m.id)) continue;
          seen.add(m.id);
          attendees.push({
            status: 'ATTENDING',
            bandMember: {
              id: m.id,
              name: m.name,
              imageUrl: m.imageUrl,
              isGuest: m.isGuest,
              instruments: instrumentsOnDate(m.stints, g.date),
            },
          });
        }
      }
      // The Gig Archive is the source of truth for a played gig, and it shows
      // the setlist's name and venue ahead of the Calendar event's. Do the
      // same here so the site can't show a venue the archive no longer does.
      // (Title only when there is a single, hand-named setlist — with several,
      // their names are per-set labels, and an auto-created one is just the
      // gig title, possibly with a date suffix.)
      //
      // Only a setlist that belongs to this gig alone can speak for it: one
      // reused across several gigs has a single name/venue for all of them.
      const own = linked.filter((sl) => gigIdsOfSetlist(sl).every((id) => id === g.id));
      const title = (linked.length === 1 && own.length === 1 && !own[0].isAutoCreated && own[0].name?.trim()) || g.title;
      const venue = own.find((sl) => sl.venue?.trim())?.venue || g.venue;
      return { ...g, title, venue, posterUrl: firstImage?.url || null, attendees };
    });

    const publicSetlists = setlists.map(({ isAutoCreated, gigs: _gigs, gigSetlists: _gigSetlists, ...sl }) => ({
      ...sl,
      performers: sl.performers.map(({ bandMember: m }) => ({
        bandMember: { id: m.id, name: m.name, imageUrl: m.imageUrl },
      })),
    }));

    // How many times each song has been played: one per appearance in a
    // performed setlist (the query above only returns those), so a setlist
    // built for an upcoming show doesn't count. The site's "most played"
    // stats read this as `_count.setlistSongs`.
    const playCounts = new Map();
    for (const sl of setlists) {
      for (const item of sl.songs) {
        if (item.song?.id) playCounts.set(item.song.id, (playCounts.get(item.song.id) || 0) + 1);
      }
    }
    const songsWithPlays = songs.map((song) => ({
      ...song,
      _count: { setlistSongs: playCounts.get(song.id) || 0 },
    }));

    res.json({
      workspace: {
        name: workspace.name,
        slug: workspace.slug,
        config: safeConfig,
      },
      gigs: enrichedGigs,
      songs: songsWithPlays,
      setlists: publicSetlists,
      bandMembers,
    });
  } catch (error) {
    console.error('Website data endpoint error:', error);
    res.status(500).json({ error: 'Failed to fetch data' });
  }
});

/**
 * Email something a visitor submitted on the band's website to the band.
 * Goes to the contact email in the website settings — the address the band
 * chose and the one shown on the site's contact page — then the workspace's
 * own contact email, then the workspace admins. A contact address is only
 * used once its owner has confirmed it (lib/contactEmailVerification.js);
 * until then the mail goes to the admins. Returns how many recipients it
 * reached. `workspace` needs id, name, websiteConfig, contactEmail and
 * verifiedContactEmails.
 */
async function deliverWebsiteMail(workspace, { subject, html, replyTo }) {
  const config = workspace.websiteConfig;
  const { recipients: confirmed, adminEmails } = await verifiedContactRecipients(
    workspace,
    [config?.contactEmail, workspace.contactEmail],
  );
  const recipients = confirmed.length ? [confirmed[0]] : adminEmails;

  const bandName = config?.bandName || workspace.name;
  let delivered = 0;
  for (const to of recipients) {
    if (!resend) {
      console.log('[DEV] Website email would be sent to:', to);
      delivered++;
      continue;
    }
    try {
      // The Resend SDK reports most failures in the returned `error` rather
      // than throwing, so a bare await/catch reads as success.
      const { error: sendError } = await resend.emails.send({
        from: `${sanitizeHeader(bandName)} via BandChat <noreply@${process.env.RESEND_DOMAIN || 'resend.dev'}>`,
        to,
        ...(replyTo && { replyTo }),
        subject,
        html,
      });
      if (sendError) {
        console.error('Failed to send website email:', sendError);
      } else {
        delivered++;
      }
    } catch (err) {
      console.error('Failed to send website email:', err);
    }
  }
  return delivered;
}

// POST /api/:workspaceId/song-request — public song request submission
router.post('/api/:workspaceId/song-request', publicFormLimiter, async (req, res) => {
  try {
    const { workspaceId } = req.params;
    const { songTitle, artist, submitterEmail, notes } = req.body;
    // The website's request form doesn't ask for a name.
    const submitterName = typeof req.body.submitterName === 'string' && req.body.submitterName.trim()
      ? req.body.submitterName
      : 'Website visitor';

    // Validation
    if (!songTitle?.trim()) {
      return res.status(400).json({ error: 'Song title is required' });
    }
    if (songTitle.length > MAX_STRING) {
      return res.status(400).json({ error: 'Song title too long (max 500 chars)' });
    }
    if (artist && artist.length > MAX_STRING) {
      return res.status(400).json({ error: 'Artist name too long (max 500 chars)' });
    }
    if (submitterName.length > MAX_STRING) {
      return res.status(400).json({ error: 'Name too long (max 500 chars)' });
    }
    if (submitterEmail && submitterEmail.length > MAX_STRING) {
      return res.status(400).json({ error: 'Email too long (max 500 chars)' });
    }
    if (notes && notes.length > MAX_LONG_STRING) {
      return res.status(400).json({ error: 'Notes too long (max 2000 chars)' });
    }

    // Workspace must exist and not be deleted
    const workspace = await prisma.workspace.findFirst({
      where: { id: workspaceId, deletedAt: null },
      select: { id: true, name: true, websiteConfig: true, websiteEnabled: true, contactEmail: true, verifiedContactEmails: true },
    });

    // Same rule as the contact form: no published website, no public form.
    if (!workspace || !workspace.websiteEnabled) {
      return res.status(404).json({ error: 'Band not found' });
    }

    // Check if song requests are enabled
    const config = workspace.websiteConfig;
    if (!config?.features?.songRequests) {
      return res.status(400).json({ error: 'Song requests are not enabled for this band' });
    }

    // Store the request
    await prisma.songRequest.create({
      data: {
        workspaceId,
        songTitle: songTitle.trim(),
        artist: artist?.trim() || null,
        submitterName: submitterName.trim(),
        submitterEmail: submitterEmail?.trim() || null,
        notes: notes?.trim() || null,
      },
    });

    {
      const bandName = config?.bandName || workspace.name;
      const timestamp = new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
      const emailHtml = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h2 style="color: #059669;">New Song Request</h2>
          <p style="color: #6b7280;">Someone submitted a song request via your band website.</p>
          <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
            <tr><td style="padding: 8px 0; color: #6b7280; width: 120px;">From</td><td style="padding: 8px 0; font-weight: 600;">${escapeHtml(submitterName.trim())}</td></tr>
            ${submitterEmail ? `<tr><td style="padding: 8px 0; color: #6b7280;">Email</td><td style="padding: 8px 0;"><a href="mailto:${escapeHtml(submitterEmail.trim())}" style="color: #2563eb;">${escapeHtml(submitterEmail.trim())}</a></td></tr>` : ''}
            <tr><td style="padding: 8px 0; color: #6b7280;">Song</td><td style="padding: 8px 0; font-weight: 600;">${escapeHtml(songTitle.trim())}</td></tr>
            ${artist ? `<tr><td style="padding: 8px 0; color: #6b7280;">Artist</td><td style="padding: 8px 0;">${escapeHtml(artist.trim())}</td></tr>` : ''}
            <tr><td style="padding: 8px 0; color: #6b7280;">Received</td><td style="padding: 8px 0;">${timestamp}</td></tr>
          </table>
          ${notes ? `
          <div style="background: #f3f4f6; border-radius: 8px; padding: 16px; margin: 16px 0;">
            <div style="color: #6b7280; font-size: 12px; margin-bottom: 4px;">Notes:</div>
            <div style="color: #111827; white-space: pre-wrap;">${escapeHtml(notes.trim())}</div>
          </div>
          ` : ''}
          <p style="color: #9ca3af; font-size: 12px; margin-top: 24px;">This request was submitted through your ${escapeHtml(bandName)} website.</p>
        </div>
      `;

      const delivered = await deliverWebsiteMail(workspace, {
        subject: `🎵 Song Request: ${sanitizeHeader(songTitle.trim().slice(0, 50))}`,
        html: emailHtml,
        replyTo: submitterEmail && EMAIL_REGEX.test(submitterEmail.trim()) ? submitterEmail.trim() : undefined,
      });
      // The request is stored either way, but nothing in BandChat lists the
      // stored copies — email is the only way one reaches the band.
      if (delivered === 0) {
        return res.status(502).json({ error: 'Your request could not be delivered. Please contact the band directly.' });
      }
    }

    res.status(201).json({ message: 'Song request submitted successfully' });
  } catch (error) {
    console.error('Song request error:', error);
    res.status(500).json({ error: 'Failed to submit song request' });
  }
});

// POST /api/:workspaceId/contact — public contact form submission
router.post('/api/:workspaceId/contact', publicFormLimiter, async (req, res) => {
  try {
    const { workspaceId } = req.params;
    const { name, email, subject, message } = req.body;

    // Validation
    if (!name?.trim()) {
      return res.status(400).json({ error: 'Name is required' });
    }
    if (!email?.trim()) {
      return res.status(400).json({ error: 'Email is required' });
    }
    if (!message?.trim()) {
      return res.status(400).json({ error: 'Message is required' });
    }
    if (name.length > MAX_STRING) {
      return res.status(400).json({ error: 'Name too long (max 500 chars)' });
    }
    if (email.length > MAX_STRING) {
      return res.status(400).json({ error: 'Email too long (max 500 chars)' });
    }
    if (subject && subject.length > MAX_STRING) {
      return res.status(400).json({ error: 'Subject too long (max 500 chars)' });
    }
    if (message.length > MAX_LONG_STRING) {
      return res.status(400).json({ error: 'Message too long (max 2000 chars)' });
    }

    // Email validation
    if (!EMAIL_REGEX.test(email.trim())) {
      return res.status(400).json({ error: 'Please enter a valid email address' });
    }

    // Workspace must exist and not be deleted
    const workspace = await prisma.workspace.findFirst({
      where: { id: workspaceId, deletedAt: null },
      select: { id: true, name: true, websiteConfig: true, websiteEnabled: true, contactEmail: true, verifiedContactEmails: true },
    });

    // The form only exists on a band's published website. Without this check
    // anyone could email the admins of ANY workspace, by id, with their own
    // content and reply-to address.
    if (!workspace || !workspace.websiteEnabled) {
      return res.status(404).json({ error: 'Band not found' });
    }

    // Store the submission
    await prisma.contactSubmission.create({
      data: {
        workspaceId,
        name: name.trim(),
        email: email.trim(),
        subject: subject?.trim() || null,
        message: message.trim(),
      },
    });

    let delivered = 0;
    {
      const config = workspace.websiteConfig;
      const bandName = config?.bandName || workspace.name;
      const timestamp = new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
      const emailHtml = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h2 style="color: #2563eb;">New Contact Message</h2>
          <p style="color: #6b7280;">Someone sent a message via your band website contact form.</p>
          <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
            <tr><td style="padding: 8px 0; color: #6b7280; width: 120px;">From</td><td style="padding: 8px 0; font-weight: 600;">${escapeHtml(name.trim())}</td></tr>
            <tr><td style="padding: 8px 0; color: #6b7280;">Email</td><td style="padding: 8px 0;"><a href="mailto:${escapeHtml(email.trim())}" style="color: #2563eb;">${escapeHtml(email.trim())}</a></td></tr>
            ${subject ? `<tr><td style="padding: 8px 0; color: #6b7280;">Subject</td><td style="padding: 8px 0;">${escapeHtml(subject.trim())}</td></tr>` : ''}
            <tr><td style="padding: 8px 0; color: #6b7280;">Received</td><td style="padding: 8px 0;">${timestamp}</td></tr>
          </table>
          <div style="background: #f3f4f6; border-radius: 8px; padding: 16px; margin: 16px 0;">
            <div style="color: #6b7280; font-size: 12px; margin-bottom: 4px;">Message:</div>
            <div style="color: #111827; white-space: pre-wrap;">${escapeHtml(message.trim())}</div>
          </div>
          <p style="color: #9ca3af; font-size: 12px; margin-top: 24px;">This message was sent through your ${escapeHtml(bandName)} website. Reply directly to the sender at <a href="mailto:${escapeHtml(email.trim())}" style="color: #2563eb;">${escapeHtml(email.trim())}</a></p>
        </div>
      `;

      delivered = await deliverWebsiteMail(workspace, {
        subject: subject ? `📬 ${sanitizeHeader(subject.trim().slice(0, 50))}` : `📬 Contact from ${sanitizeHeader(name.trim().slice(0, 30))}`,
        html: emailHtml,
        replyTo: email.trim(),
      });
    }

    // The message is stored either way, but nobody reads the stored copy —
    // email is the only way it reaches the band. Tell the visitor when it
    // didn't go out so they can use the address on the page instead.
    if (delivered === 0) {
      return res.status(502).json({ error: 'Your message could not be delivered. Please email the band directly.' });
    }

    res.status(201).json({ message: 'Message sent successfully' });
  } catch (error) {
    console.error('Contact form error:', error);
    res.status(500).json({ error: 'Failed to send message' });
  }
});

export default router;
