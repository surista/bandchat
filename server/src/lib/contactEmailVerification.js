import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { Resend } from 'resend';
import prisma from './prisma.js';

/**
 * Confirmation of the addresses that website form mail is delivered to.
 *
 * A workspace admin can type any address into the website's "contact email"
 * (or the workspace's own contact email), and the public contact / song-request
 * forms then send visitor-written text there from our domain. Unconfirmed,
 * that is a mail relay: point the address at a stranger and post to the form.
 *
 * So an address only receives form mail once whoever owns the mailbox has
 * clicked a link we sent to it. Confirmed addresses are kept (lower-cased) in
 * `Workspace.verifiedContactEmails`. The email addresses of the workspace's
 * own admins count as confirmed without a round trip — they are already the
 * fallback recipients.
 */

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TOKEN_TTL = '7d';
const MAX_VERIFIED_PER_WORKSPACE = 10;

// Addresses saved before confirmation existed are trusted once, at the first
// start after this shipped. Workspaces created after the cutoff never are.
const BACKFILL_CUTOFF = new Date('2026-12-08T00:00:00Z');

export function normalizeEmail(value) {
  if (typeof value !== 'string') return '';
  const email = value.trim().toLowerCase();
  return email.length <= 254 && EMAIL_REGEX.test(email) ? email : '';
}

// Separate key from the access-token secret, so a confirmation token can never
// be mistaken for (or forged from) a session token.
function tokenSecret() {
  return crypto.createHmac('sha256', process.env.JWT_SECRET || '').update('contact-email-confirmation').digest('hex');
}

function apiBaseUrl() {
  return process.env.API_URL || (process.env.RAILWAY_PUBLIC_DOMAIN
    ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}/api`
    : 'http://localhost:3001/api');
}

function escapeHtml(str) {
  return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

export function signContactToken(workspaceId, email) {
  return jwt.sign({ w: workspaceId, e: email }, tokenSecret(), { algorithm: 'HS256', expiresIn: TOKEN_TTL });
}

/** @returns {{ workspaceId: string, email: string } | null} */
export function readContactToken(token) {
  try {
    const decoded = jwt.verify(String(token || ''), tokenSecret(), { algorithms: ['HS256'] });
    const email = normalizeEmail(decoded.e);
    return decoded.w && email ? { workspaceId: decoded.w, email } : null;
  } catch {
    return null;
  }
}

async function adminEmails(workspaceId) {
  const admins = await prisma.workspaceMember.findMany({
    where: { workspaceId, role: 'ADMIN' },
    select: { user: { select: { email: true } } },
  });
  return new Set(admins.map((a) => normalizeEmail(a.user?.email)).filter(Boolean));
}

/**
 * May website form mail for this workspace be delivered to `email`?
 * `workspace` needs `id` and `verifiedContactEmails`.
 */
export async function isContactEmailVerified(workspace, email, knownAdminEmails = null) {
  const address = normalizeEmail(email);
  if (!address) return false;
  if ((workspace.verifiedContactEmails || []).includes(address)) return true;
  return (knownAdminEmails || await adminEmails(workspace.id)).has(address);
}

/** The addresses form mail may go to, in order of preference. May be empty. */
export async function verifiedContactRecipients(workspace, candidates) {
  const admins = await adminEmails(workspace.id);
  const out = [];
  for (const candidate of candidates) {
    const address = normalizeEmail(candidate);
    if (address && !out.includes(address) && await isContactEmailVerified(workspace, address, admins)) {
      out.push(address);
    }
  }
  return { recipients: out, adminEmails: [...admins] };
}

// Confirmation mail is itself mail to an address nobody has proved they own,
// so it is throttled per workspace: a few an hour, and never the same address
// twice within two minutes. In-memory is enough — one server process.
const sendLog = new Map(); // workspaceId -> [{ at, email }]
const MAX_SENDS_PER_HOUR = 5;
const SAME_ADDRESS_GAP_MS = 2 * 60 * 1000;

function throttled(workspaceId, email) {
  const now = Date.now();
  const recent = (sendLog.get(workspaceId) || []).filter((s) => now - s.at < 60 * 60 * 1000);
  sendLog.set(workspaceId, recent);
  if (recent.length >= MAX_SENDS_PER_HOUR) return true;
  return recent.some((s) => s.email === email && now - s.at < SAME_ADDRESS_GAP_MS);
}

/**
 * Email a confirmation link to `email` unless it is already confirmed.
 * @returns {Promise<'verified'|'sent'|'throttled'|'failed'|null>} null when
 *   there is no usable address.
 */
export async function requestContactVerification(workspace, email) {
  const address = normalizeEmail(email);
  if (!address) return null;
  if (await isContactEmailVerified(workspace, address)) return 'verified';
  if (throttled(workspace.id, address)) return 'throttled';

  const link = `${apiBaseUrl()}/website/contact-email/confirm?token=${encodeURIComponent(signContactToken(workspace.id, address))}`;
  if (!resend) {
    if (process.env.NODE_ENV !== 'production') console.log('[DEV] Contact email confirmation link:', link);
    return 'failed';
  }

  const name = escapeHtml(workspace.name || 'A band');
  try {
    const { error } = await resend.emails.send({
      from: `BandChat <noreply@${process.env.RESEND_DOMAIN || 'resend.dev'}>`,
      to: address,
      subject: 'Confirm this address for website messages',
      html: `
        <h2>Confirm this email address</h2>
        <p>${name} on BandChat wants messages from its website's contact and song-request forms delivered to this address.</p>
        <p><a href="${link}" style="background:#4A154B;color:white;padding:12px 24px;text-decoration:none;border-radius:4px;display:inline-block;">Review and confirm</a></p>
        <p>Or copy this link: ${link}</p>
        <p>The link expires in 7 days. If you weren't expecting this, ignore it and nothing will be sent to you.</p>
      `,
    });
    if (error) {
      console.error('Contact email confirmation failed to send:', error);
      return 'failed';
    }
  } catch (err) {
    console.error('Contact email confirmation failed to send:', err);
    return 'failed';
  }
  sendLog.get(workspace.id).push({ at: Date.now(), email: address });
  return 'sent';
}

/**
 * Record the address in a confirmation token as confirmed.
 * @returns {Promise<{ email: string, workspaceName: string } | null>}
 */
export async function confirmContactToken(token) {
  const parsed = readContactToken(token);
  if (!parsed) return null;
  const workspace = await prisma.workspace.findUnique({
    where: { id: parsed.workspaceId },
    select: { id: true, name: true, verifiedContactEmails: true },
  });
  if (!workspace) return null;
  const current = workspace.verifiedContactEmails || [];
  if (!current.includes(parsed.email)) {
    await prisma.workspace.update({
      where: { id: workspace.id },
      // Newest last; drop the oldest once the list is full.
      data: { verifiedContactEmails: [...current, parsed.email].slice(-MAX_VERIFIED_PER_WORKSPACE) },
    });
  }
  return { email: parsed.email, workspaceName: workspace.name };
}

/**
 * One-time: trust the contact addresses that workspaces created before
 * confirmation existed had already saved, so their forms keep delivering.
 * Safe to call on every start — each workspace is processed once.
 */
export async function backfillVerifiedContactEmails() {
  const pending = await prisma.workspace.findMany({
    where: { contactEmailsBackfilled: false, createdAt: { lt: BACKFILL_CUTOFF } },
    select: { id: true, contactEmail: true, websiteConfig: true, verifiedContactEmails: true },
  });
  for (const ws of pending) {
    const existing = [ws.websiteConfig?.contactEmail, ws.contactEmail].map(normalizeEmail).filter(Boolean);
    const merged = [...new Set([...(ws.verifiedContactEmails || []), ...existing])].slice(-MAX_VERIFIED_PER_WORKSPACE);
    await prisma.workspace.update({
      where: { id: ws.id },
      data: { verifiedContactEmails: merged, contactEmailsBackfilled: true },
    });
  }
  return pending.length;
}
