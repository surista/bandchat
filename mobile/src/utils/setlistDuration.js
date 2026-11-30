/**
 * Setlist duration calculation (mobile mirror of client/src/utils/setlistDuration.js).
 * Keep these two files in sync — they must produce identical numbers so the
 * same setlist shows the same total on web and mobile.
 *
 * Returns two numbers:
 *   - actualSecs: sum of song/break/MC durations as-is.
 *   - paddedSecs: actualSecs + Ns between every pair of songs (realistic gig
 *                 runtime), where N is the workspace-configured transition
 *                 padding (15s default).
 *
 * The last song of the final set is NOT padded. Songs in earlier sets are
 * padded (including the last one, because its trailing transition feeds
 * into the set break).
 */

export const DEFAULT_TRANSITION_PADDING_SECS = 15;

/**
 * Fallback length for an MC section with no explicit duration. Mirrors
 * client/src/utils/setlistDuration.js — keep the two in sync. MC items already
 * saved with an explicit 60 keep it; this only covers new and null-duration items.
 */
export const MC_DEFAULT_DURATION_SECS = 30;

// Boolean, not the truthy `song` object it used to leak — the name reads as a
// predicate and callers other than .filter() should be able to trust it.
export function isSongItem(item) {
  return Boolean(item?.type === 'SONG' || (!item?.type && item?.song));
}

export function getItemActualDuration(item) {
  if (!item) return 0;
  if (item.type === 'SET_BREAK') return item.duration || 0;
  if (item.type === 'MC') return item.duration || MC_DEFAULT_DURATION_SECS;
  return item.song?.duration || 0;
}

function resolvePadding(paddingSecs) {
  if (paddingSecs === 0) return 0;
  if (typeof paddingSecs === 'number' && paddingSecs > 0) return paddingSecs;
  return DEFAULT_TRANSITION_PADDING_SECS;
}

export function computeSetlistDuration(items, paddingSecs) {
  const pad = resolvePadding(paddingSecs);
  const list = Array.isArray(items) ? items : [];
  const actualSecs = list.reduce((sum, it) => sum + getItemActualDuration(it), 0);
  const songCount = list.filter(isSongItem).length;
  const padCount = Math.max(0, songCount - 1);
  const paddedSecs = actualSecs + padCount * pad;
  return { actualSecs, paddedSecs, songCount, paddingSecs: pad };
}

export function computeSetDuration(items, { isFinalSet, paddingSecs }) {
  const pad = resolvePadding(paddingSecs);
  const list = Array.isArray(items) ? items : [];
  const actualSecs = list.reduce((sum, it) => sum + getItemActualDuration(it), 0);
  const songCount = list.filter(isSongItem).length;
  const padCount = isFinalSet ? Math.max(0, songCount - 1) : songCount;
  const paddedSecs = actualSecs + padCount * pad;
  return { actualSecs, paddedSecs, songCount, paddingSecs: pad };
}

/**
 * Count SET_BREAK items that actually separate sets, skipping any leading
 * break before the first real content item. Set count for display is this
 * plus one.
 */
export function getEffectiveSetBreakCount(items) {
  const list = Array.isArray(items) ? items : [];
  const firstContentIdx = list.findIndex(s => s.type !== 'SET_BREAK');
  if (firstContentIdx < 0) return 0;
  return list.filter((s, i) => s.type === 'SET_BREAK' && i > firstContentIdx).length;
}

export function formatSetlistDuration(totalSecs) {
  const secs = Math.max(0, Math.round(totalSecs || 0));
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * An encore is stored as a SET_BREAK whose label is "Encore" — no separate
 * item type, so every place that already splits sets on SET_BREAK (exports,
 * live mode, durations, older app versions) keeps working. Callers only need
 * this to title the section "Encore" instead of "Set N".
 */
export const ENCORE_LABEL = 'Encore';
export const ENCORE_BREAK_SECS = 300;
export function isEncoreBreak(item) {
  return item?.type === 'SET_BREAK' && (item.label || '').trim().toLowerCase() === 'encore';
}
