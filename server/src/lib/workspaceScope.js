import prisma from './prisma.js';
import { isValidUUID } from './validators.js';

/**
 * True when every id in `ids` is a row of `model` inside `workspaceId`.
 *
 * Use for any id that arrives in a request body and is about to be written as
 * a foreign key (songIds, gigId, bandMemberIds...). Membership checks cover the
 * resource in the URL; they say nothing about ids in the body, and writing one
 * unchecked links -- and then returns -- another workspace's row.
 *
 * @param {'song'|'gig'|'bandMember'|'setlist'} model
 * @param {Array<unknown>} ids
 * @param {string} workspaceId
 */
export async function idsBelongToWorkspace(model, ids, workspaceId) {
  if (!Array.isArray(ids)) return false;
  if (ids.some((id) => typeof id !== 'string' || !isValidUUID(id))) return false;
  const unique = [...new Set(ids)];
  if (unique.length === 0) return true;
  const found = await prisma[model].count({ where: { id: { in: unique }, workspaceId } });
  return found === unique.length;
}
