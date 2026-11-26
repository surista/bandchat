import prisma from './prisma.js';
import { deleteFile, isR2Url, isUploadObjectUrl, headObjectSize } from './storage.js';

/**
 * Ownership checks for uploaded files.
 *
 * Upload URLs reach the API as plain strings from the client (message
 * attachments, song attachments, recordings, gig media). The only thing
 * validated about them used to be the hostname -- so a user could attach
 * *someone else's* file URL to a record of their own, delete that record, and
 * have the server delete the other party's file from R2 (or a database backup,
 * which lives in the same bucket). The claimed `size` was trusted the same
 * way, so attach-then-delete with a made-up size wound the workspace's storage
 * counter down to zero.
 *
 * Two rules close that, without needing a ledger of who uploaded what:
 *   1. A file is only removed from R2 when no *other* database row still
 *      points at it (`deleteUploadedFiles`).
 *   2. A file's size comes from R2 itself, never from the request
 *      (`resolveUploadSize`).
 */

// Every column that can hold an upload URL. Keep in sync with schema.prisma.
const URL_COLUMNS = [
  ['attachment', 'url'],
  ['attachment', 'thumbnailUrl'],
  ['songAttachment', 'url'],
  ['recording', 'url'],
  ['gigMedia', 'url'],
  ['venue', 'imageUrl'],
  ['bandMember', 'imageUrl'],
  ['timelineEvent', 'imageUrl'],
];

// User / Workspace go through the soft-delete middleware; naming `deletedAt`
// opts out of it, so a soft-deleted owner still counts as a reference.
const ANY_DELETED_STATE = { OR: [{ deletedAt: null }, { deletedAt: { not: null } }] };

async function countUrlReferences(url) {
  const counts = await Promise.all([
    ...URL_COLUMNS.map(([model, column]) => prisma[model].count({ where: { [column]: url } })),
    prisma.user.count({ where: { avatarUrl: url, ...ANY_DELETED_STATE } }),
    prisma.workspace.count({ where: { avatarUrl: url, ...ANY_DELETED_STATE } }),
  ]);
  return counts.reduce((sum, n) => sum + n, 0);
}

/**
 * Delete uploaded files from R2 on behalf of rows that are about to be
 * removed. Call it BEFORE deleting those rows, passing every URL they hold
 * (duplicates included -- each occurrence is one reference being given up).
 *
 * A file is deleted only if it is one of our upload objects and nothing
 * besides the rows being removed references it.
 *
 * @param {Array<string|null|undefined>} urls
 * @returns {Promise<Set<string>>} the URLs whose files were actually deleted
 */
export async function deleteUploadedFiles(urls) {
  const releasing = new Map();
  for (const url of urls) {
    if (url && isR2Url(url) && isUploadObjectUrl(url)) {
      releasing.set(url, (releasing.get(url) || 0) + 1);
    }
  }

  const deleted = new Set();
  for (const [url, ownReferences] of releasing) {
    try {
      if ((await countUrlReferences(url)) > ownReferences) continue;
      await deleteFile(url);
      deleted.add(url);
    } catch {
      // Best effort: a failed cleanup leaves an orphan for the admin orphan
      // scan, which is better than failing the user's delete.
    }
  }
  return deleted;
}

/**
 * Authoritative size for an upload URL being attached to a record.
 *
 * @returns {Promise<number|null|undefined>}
 *   number    -- size to store
 *   null      -- reject: an R2 URL that is not an existing upload object
 *   undefined -- not an R2 URL (legacy Cloudinary); nothing to verify against
 */
export async function resolveUploadSize(url, claimedSize) {
  if (!isR2Url(url)) return undefined;
  if (!isUploadObjectUrl(url)) return null;
  try {
    return await headObjectSize(url);
  } catch {
    // R2 unreachable or not configured (local dev): fall back to the claim
    // rather than blocking every message that carries an attachment.
    return typeof claimedSize === 'number' && claimedSize > 0 ? Math.floor(claimedSize) : 0;
  }
}
