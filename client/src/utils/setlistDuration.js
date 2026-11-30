/**
 * Setlist duration calculation.
 *
 * We report two numbers:
 *   - actualSecs:  sum of song/break/MC durations as-is. Accurate to the songs.
 *   - paddedSecs:  actualSecs + Ns between every pair of songs in the setlist,
 *                  where N is the workspace-configured transition padding
 *                  (15s default). The padded total is the realistic gig length
 *                  — bands need a few seconds between songs for tuning, banter,
 *                  and gear changes.
 *
 * The last song of the setlist is NOT padded (no transition to pad *into*).
 * When multiple sets exist, songs inside a set do receive their trailing pad
 * (because there's a transition from last-song-of-set to the break), but the
 * very last song of the very last set does not.
 */

export const DEFAULT_TRANSITION_PADDING_SECS = 15;

/**
 * Fallback length for an MC section with no explicit duration. Applies to new
 * MC items and to any stored item whose duration is null — MC items already
 * saved with an explicit 60 keep it, since that is real data, not a default.
 */
export const MC_DEFAULT_DURATION_SECS = 30;

// Boolean, not the truthy `song` object it used to leak — the name reads as a
// predicate and callers other than .filter() should be able to trust it.
export function isSongItem(item) {
  return Boolean(item?.type === 'SONG' || (!item?.type && item?.song));
}

/**
 * Sum actual duration for a setlist item. No rounding, no padding.
 */
export function getItemActualDuration(item) {
  if (!item) return 0;
  if (item.type === 'SET_BREAK') return item.duration || 0;
  if (isEncoreMarker(item)) return 0;
  if (item.type === 'MC') return item.duration || MC_DEFAULT_DURATION_SECS;
  return item.song?.duration || 0;
}

function resolvePadding(paddingSecs) {
  if (paddingSecs === 0) return 0;
  if (typeof paddingSecs === 'number' && paddingSecs > 0) return paddingSecs;
  return DEFAULT_TRANSITION_PADDING_SECS;
}

/**
 * Compute actual and padded totals for a setlist (array of items).
 * Returns { actualSecs, paddedSecs, songCount, paddingSecs }.
 */
export function computeSetlistDuration(items, paddingSecs) {
  const pad = resolvePadding(paddingSecs);
  const list = Array.isArray(items) ? items : [];
  const actualSecs = list.reduce((sum, it) => sum + getItemActualDuration(it), 0);
  const songCount = list.filter(isSongItem).length;
  const padCount = Math.max(0, songCount - 1);
  const paddedSecs = actualSecs + padCount * pad;
  return { actualSecs, paddedSecs, songCount, paddingSecs: pad };
}

/**
 * Compute padded duration for a single SET within a multi-set gig.
 * All songs in a non-final set are padded (including the last, because it
 * transitions into the break). In the final set, the very last song is not.
 */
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
 * Format a "HH:MM" 24-hour clock string as 12-hour with AM/PM.
 */
export function formatTime12h(time24) {
  if (!time24) return '';
  const [h, m] = time24.split(':').map(Number);
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

/**
 * Add (or subtract) minutes to a "HH:MM" 24-hour clock string, wrapping
 * around midnight.
 */
export function addMinutesToTime(time24, minutes) {
  if (!time24) return '';
  const [h, m] = time24.split(':').map(Number);
  const totalMins = Math.round(h * 60 + m + minutes);
  const newH = Math.floor(totalMins / 60) % 24;
  const newM = totalMins % 60;
  return `${String(newH).padStart(2, '0')}:${String(newM).padStart(2, '0')}`;
}

/**
 * Format a seconds value as "M:SS" (or "H:MM:SS" if >= 1 hour).
 */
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
 * The encore marker is a line inside the last set ("~ Encore ~"), not a
 * section of its own. It is stored as an MC item labelled "Encore" — no
 * separate item type, so older app versions still show it as a one-line
 * marker. It takes no time and is not counted as an MC.
 */
export const ENCORE_LABEL = 'Encore';
export const ENCORE_DISPLAY = '~ Encore ~';
export function isEncoreMarker(item) {
  return item?.type === 'MC' && (item.label || '').trim().toLowerCase() === 'encore';
}
