import express from 'express';
import webpush from 'web-push';
import { Expo } from 'expo-server-sdk';
import prisma from '../lib/prisma.js';
import { getUnreadCount } from '../lib/unreadCount.js';
import { authenticate } from '../middleware/auth.js';
import { apiLimiter } from '../middleware/rateLimit.js';

const expo = new Expo();

const router = express.Router();

// Web Push services of the browsers we support: Chrome/Edge/Android (FCM),
// Firefox (Mozilla autopush), Safari (Apple), legacy Edge (WNS).
const PUSH_SERVICE_HOSTS = [
  'fcm.googleapis.com',
  'android.googleapis.com',
  'push.services.mozilla.com',
  'push.apple.com',
  'notify.windows.com',
];

function isPushServiceEndpoint(endpoint) {
  try {
    const url = new URL(endpoint);
    if (url.protocol !== 'https:' || url.port) return false;
    const host = url.hostname.toLowerCase();
    return PUSH_SERVICE_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
  } catch {
    return false;
  }
}

// Configure web-push with VAPID keys
if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
  webpush.setVapidDetails(
    'mailto:' + (process.env.VAPID_EMAIL || 'admin@bandchat.app'),
    process.env.VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY
  );
}

// Get VAPID public key
router.get('/vapid-key', (req, res) => {
  if (!process.env.VAPID_PUBLIC_KEY) {
    return res.status(503).json({ error: 'Push notifications not configured' });
  }
  res.json({ publicKey: process.env.VAPID_PUBLIC_KEY });
});

// Subscribe to push notifications
router.post('/subscribe', authenticate, apiLimiter, async (req, res) => {
  try {
    const { endpoint, keys } = req.body;

    if (!endpoint || !keys?.p256dh || !keys?.auth) {
      return res.status(400).json({ error: 'Invalid subscription data' });
    }

    if (typeof endpoint !== 'string' || typeof keys.p256dh !== 'string' || typeof keys.auth !== 'string' ||
        endpoint.length > 2000 || keys.p256dh.length > 500 || keys.auth.length > 500) {
      return res.status(400).json({ error: 'Invalid subscription data' });
    }

    // The server POSTs to this URL on every push for the user, so it has to be
    // a real browser push service -- not an arbitrary host of the caller's
    // choosing (blind SSRF).
    if (!isPushServiceEndpoint(endpoint)) {
      return res.status(400).json({ error: 'Unsupported push service' });
    }

    // Upsert subscription (update if exists, create if not)
    await prisma.pushSubscription.upsert({
      where: { endpoint },
      update: {
        userId: req.user.id,
        p256dh: keys.p256dh,
        auth: keys.auth
      },
      create: {
        userId: req.user.id,
        endpoint,
        p256dh: keys.p256dh,
        auth: keys.auth
      }
    });

    res.json({ message: 'Subscribed to push notifications' });
  } catch (error) {
    console.error('Push subscribe error:', error);
    res.status(500).json({ error: 'Failed to subscribe' });
  }
});

// Unsubscribe from push notifications
router.post('/unsubscribe', authenticate, async (req, res) => {
  try {
    const { endpoint } = req.body;

    await prisma.pushSubscription.deleteMany({
      where: {
        userId: req.user.id,
        endpoint
      }
    });

    res.json({ message: 'Unsubscribed from push notifications' });
  } catch (error) {
    console.error('Push unsubscribe error:', error);
    res.status(500).json({ error: 'Failed to unsubscribe' });
  }
});

// Register Expo push token (mobile)
router.post('/expo-token', authenticate, apiLimiter, async (req, res) => {
  try {
    const { token, platform } = req.body;

    if (!token || !Expo.isExpoPushToken(token)) {
      return res.status(400).json({ error: 'Invalid Expo push token' });
    }
    if (!platform || !['ios', 'android'].includes(platform)) {
      return res.status(400).json({ error: 'Invalid platform' });
    }

    // Delete any existing record for this token owned by a different user,
    // then upsert for the current user (prevents cross-user token hijacking)
    await prisma.expoPushToken.deleteMany({
      where: { token, userId: { not: req.user.id } }
    });
    await prisma.expoPushToken.upsert({
      where: { token },
      update: { platform },
      create: { userId: req.user.id, token, platform }
    });

    res.json({ message: 'Expo push token registered' });
  } catch (error) {
    console.error('Expo token register error:', error);
    res.status(500).json({ error: 'Failed to register token' });
  }
});

// Unregister Expo push token (on logout)
router.delete('/expo-token', authenticate, apiLimiter, async (req, res) => {
  try {
    const { token } = req.body;

    if (token) {
      await prisma.expoPushToken.deleteMany({
        where: { userId: req.user.id, token }
      });
    } else {
      // Delete all tokens for this user (full logout)
      await prisma.expoPushToken.deleteMany({
        where: { userId: req.user.id }
      });
    }

    res.json({ message: 'Expo push token removed' });
  } catch (error) {
    console.error('Expo token unregister error:', error);
    res.status(500).json({ error: 'Failed to unregister token' });
  }
});

// Get notification snooze status
router.get('/snooze-status', authenticate, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { notificationsSnoozedUntil: true }
    });
    res.json({ snoozedUntil: user?.notificationsSnoozedUntil || null });
  } catch (error) {
    console.error('Get snooze status error:', error);
    res.status(500).json({ error: 'Failed to get snooze status' });
  }
});

// Set notification snooze
router.post('/snooze', authenticate, apiLimiter, async (req, res) => {
  try {
    const { duration } = req.body; // 'off' | 30 | 60 | 120 | 'indefinitely'

    let snoozedUntil = null;
    if (duration === 30) {
      snoozedUntil = new Date(Date.now() + 30 * 60 * 1000);
    } else if (duration === 60) {
      snoozedUntil = new Date(Date.now() + 60 * 60 * 1000);
    } else if (duration === 120) {
      snoozedUntil = new Date(Date.now() + 120 * 60 * 1000);
    } else if (duration === 'indefinitely') {
      snoozedUntil = new Date('2099-12-31');
    }
    // 'off' or invalid value leaves snoozedUntil as null (notifications active)

    await prisma.user.update({
      where: { id: req.user.id },
      data: { notificationsSnoozedUntil: snoozedUntil }
    });

    res.json({ snoozedUntil });
  } catch (error) {
    console.error('Set snooze error:', error);
    res.status(500).json({ error: 'Failed to set snooze' });
  }
});

// Get total unread count for app badge synchronization
// iOS HIG: Badge should always reflect actual server state
router.get('/unread-count', authenticate, async (req, res) => {
  try {
    const count = await getUnreadCount(req.user.id);
    if (count === null) return res.status(503).json({ error: 'Unread count temporarily unavailable' });
    res.json({ count });
  } catch (error) {
    console.error('Get unread count error:', error);
    res.status(500).json({ error: 'Failed to get unread count' });
  }
});

// Get notification preferences for a workspace
router.get('/preferences/:workspaceId', authenticate, async (req, res) => {
  try {
    const member = await prisma.workspaceMember.findUnique({
      where: {
        userId_workspaceId: {
          userId: req.user.id,
          workspaceId: req.params.workspaceId
        }
      },
      select: {
        notifyDMs: true,
        notifyMentions: true,
        notifyGigChanges: true,
        notifyAnnouncements: true,
        notifyChannelMessages: true
      }
    });

    if (!member) {
      return res.status(403).json({ error: 'Not a workspace member' });
    }

    res.json(member);
  } catch (error) {
    console.error('Get notification preferences error:', error);
    res.status(500).json({ error: 'Failed to get notification preferences' });
  }
});

// Update notification preferences for a workspace
router.put('/preferences/:workspaceId', authenticate, apiLimiter, async (req, res) => {
  try {
    const { notifyDMs, notifyMentions, notifyGigChanges, notifyAnnouncements, notifyChannelMessages } = req.body;

    const member = await prisma.workspaceMember.findUnique({
      where: {
        userId_workspaceId: {
          userId: req.user.id,
          workspaceId: req.params.workspaceId
        }
      }
    });

    if (!member) {
      return res.status(403).json({ error: 'Not a workspace member' });
    }

    const data = {};
    if (typeof notifyDMs === 'boolean') data.notifyDMs = notifyDMs;
    if (typeof notifyMentions === 'boolean') data.notifyMentions = notifyMentions;
    if (typeof notifyGigChanges === 'boolean') data.notifyGigChanges = notifyGigChanges;
    if (typeof notifyAnnouncements === 'boolean') data.notifyAnnouncements = notifyAnnouncements;
    if (typeof notifyChannelMessages === 'boolean') data.notifyChannelMessages = notifyChannelMessages;

    const updated = await prisma.workspaceMember.update({
      where: {
        userId_workspaceId: {
          userId: req.user.id,
          workspaceId: req.params.workspaceId
        }
      },
      data,
      select: {
        notifyDMs: true,
        notifyMentions: true,
        notifyGigChanges: true,
        notifyAnnouncements: true,
        notifyChannelMessages: true
      }
    });

    res.json(updated);
  } catch (error) {
    console.error('Update notification preferences error:', error);
    res.status(500).json({ error: 'Failed to update notification preferences' });
  }
});

// Validate that a push notification URL is safe (relative path or app domain only)
function sanitizePushUrl(url) {
  if (!url) return undefined;
  // Allow relative paths (e.g., /workspace/...)
  if (url.startsWith('/')) return url;
  // Allow app domain URLs
  const allowedOrigins = [
    process.env.CLIENT_URL,
    process.env.VITE_API_URL
  ].filter(Boolean);
  try {
    const parsed = new URL(url);
    if (allowedOrigins.some(origin => parsed.origin === new URL(origin).origin)) {
      return url;
    }
  } catch {
    // Not a valid URL — reject
  }
  // Discard arbitrary external URLs to prevent open redirect via push notifications
  return undefined;
}

// Workspace names are capped when prefixed onto a push title so the actual
// title (sender/channel) survives lock-screen truncation.
const WORKSPACE_PREFIX_MAX = 20;

// Helper function to send push notification to a user
// options: { category: 'mention'|'dm'|'gig'|'announcement'|'channel', workspaceId: string }
export const sendPushToUser = async (userId, payload, options = {}) => {
  if (!process.env.VAPID_PUBLIC_KEY) return;

  // Sanitize URL in payload to prevent open redirect
  if (payload.url) {
    payload.url = sanitizePushUrl(payload.url);
  }

  try {
    // Check if user has snoozed notifications
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { notificationsSnoozedUntil: true }
    });

    if (user?.notificationsSnoozedUntil && new Date(user.notificationsSnoozedUntil) > new Date()) {
      return; // Notifications are snoozed, skip sending
    }

    // Set below for multi-workspace users; null means "show the title as-is".
    let workspaceLabel = null;
    let prefixedTitle = null;

    // Workspace-scoped pushes: fail closed. Recipients are often derived from
    // ChannelMember rows, so a stale row must never deliver a push for a
    // workspace the user no longer belongs to.
    if (options.workspaceId) {
      const [member, membershipCount] = await Promise.all([
        prisma.workspaceMember.findUnique({
          where: {
            userId_workspaceId: {
              userId,
              workspaceId: options.workspaceId
            }
          },
          include: { workspace: { select: { name: true, deletedAt: true } } }
        }),
        prisma.workspaceMember.count({ where: { userId, workspace: { deletedAt: null } } })
      ]);

      if (!member || member.workspace?.deletedAt) {
        console.debug(`[push] dropped for user ${userId}: not a member of workspace ${options.workspaceId}${member ? ' (workspace deleted)' : ''}`);
        return; // Not (or no longer) a member of this workspace
      }

      // Per-workspace notification preferences
      if (options.category) {
        const categoryMap = {
          mention: 'notifyMentions',
          dm: 'notifyDMs',
          gig: 'notifyGigChanges',
          announcement: 'notifyAnnouncements',
          channel: 'notifyChannelMessages'
        };

        const prefKey = categoryMap[options.category];
        if (prefKey && member[prefKey] === false) {
          return; // User has disabled this notification category
        }
      }

      // Users in several workspaces get pushes from all of them on the same
      // device; label the source so they don't read as belonging to whichever
      // workspace is open. Skipped for single-workspace users (just noise).
      // iOS gets it as a native subtitle so the title (sender/channel) is never
      // truncated away; web and Android get a capped prefix on the title.
      if (membershipCount > 1 && member.workspace?.name && payload.title) {
        workspaceLabel = member.workspace.name;
        const cappedName = workspaceLabel.length > WORKSPACE_PREFIX_MAX
          ? `${workspaceLabel.slice(0, WORKSPACE_PREFIX_MAX - 1).trimEnd()}…`
          : workspaceLabel;
        prefixedTitle = `${cappedName} · ${payload.title}`;
      }
    }

    // Send web push notifications
    const subscriptions = await prisma.pushSubscription.findMany({
      where: { userId }
    });

    const webNotifications = subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth
            }
          },
          JSON.stringify(prefixedTitle ? { ...payload, title: prefixedTitle } : payload)
        );
      } catch (error) {
        // Remove invalid subscriptions
        if (error.statusCode === 404 || error.statusCode === 410) {
          await prisma.pushSubscription.delete({
            where: { id: sub.id }
          }).catch(err => console.warn('Failed to remove invalid push subscription:', err.message));
        }
      }
    });

    // Send Expo push notifications (mobile)
    const expoTokens = await prisma.expoPushToken.findMany({
      where: { userId }
    });

    // Calculate total unread count for badge. Use the actual server value even
    // if it's 0 — never default to a minimum of 1, or iOS will show a phantom
    // badge after the user reads the message on another device. On DB error
    // (null return), omit the badge field entirely so iOS leaves the badge
    // alone rather than clearing it.
    const badgeCount = await getUnreadCount(userId);

    // Map notification category to Android notification channel ID
    const androidChannelId = {
      dm: 'messages',
      channel: 'messages',
      mention: 'mentions',
      gig: 'events',
      announcement: 'announcements',
    }[options.category] || 'default';

    const expoMessages = expoTokens
      .filter(t => Expo.isExpoPushToken(t.token))
      .map(t => ({
        to: t.token,
        sound: 'default',
        ...(workspaceLabel && t.platform === 'ios'
          ? { title: payload.title, subtitle: workspaceLabel }
          : { title: prefixedTitle || payload.title }),
        body: payload.body,
        ...(badgeCount !== null && { badge: badgeCount }),
        channelId: androidChannelId,
        priority: 'high',
        ...(payload.threadId && { threadId: payload.threadId }),
        data: {
          url: payload.url,
          channelId: payload.channelId,
          workspaceId: payload.workspaceId,
          tag: payload.tag,
        },
      }));

    const expoNotifications = (async () => {
      if (expoMessages.length === 0) return;
      const stats = { tokens: expoMessages.length, sent: 0, failed: 0, removed: 0 };
      const chunks = expo.chunkPushNotifications(expoMessages);

      for (const chunk of chunks) {
        // One retry on transient network errors. Non-transient errors
        // (programmer mistakes, malformed messages) are not worth retrying;
        // device-level errors come back inside a 'ok' response as per-ticket
        // error details and are handled below.
        let tickets = null;
        let lastErr = null;
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            tickets = await expo.sendPushNotificationsAsync(chunk);
            break;
          } catch (err) {
            lastErr = err;
            const transient =
              err?.code === 'ETIMEDOUT' ||
              err?.code === 'ECONNRESET' ||
              err?.code === 'ENOTFOUND' ||
              err?.code === 'ENETUNREACH' ||
              /fetch failed|network|socket hang up/i.test(err?.message || '');
            if (transient && attempt === 0) {
              await new Promise(r => setTimeout(r, 800));
              continue;
            }
            break;
          }
        }
        if (!tickets) {
          stats.failed += chunk.length;
          console.error(`[push] chunk send failed userId=${userId}:`, lastErr?.message || lastErr);
          continue;
        }

        // Clean up invalid/expired tokens (per-ticket error handling)
        for (let i = 0; i < tickets.length; i++) {
          const ticket = tickets[i];
          if (ticket.status === 'ok') {
            stats.sent++;
          } else if (ticket.status === 'error') {
            stats.failed++;
            const errorType = ticket.details?.error;
            if (errorType === 'DeviceNotRegistered' || errorType === 'InvalidCredentials') {
              const badToken = chunk[i].to;
              stats.removed++;
              await prisma.expoPushToken.deleteMany({
                where: { token: badToken }
              }).catch(err => console.warn('[push] failed to remove invalid Expo token:', err.message));
            } else {
              console.warn(`[push] ticket error userId=${userId} type=${errorType || 'unknown'} msg=${ticket.message}`);
            }
          }
        }
      }

      // Single summary line per user-send so we can grep prod logs for the
      // success/failure ratio when triaging "notifications are flaky" reports.
      console.log(
        `[push] expo userId=${userId} category=${options.category || 'default'} ` +
        `tokens=${stats.tokens} sent=${stats.sent} failed=${stats.failed} removed=${stats.removed}`
      );
    })();

    await Promise.all([...webNotifications, expoNotifications]);
  } catch (error) {
    console.error('Send push error:', error);
  }
};

export default router;
