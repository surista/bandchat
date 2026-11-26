/**
 * Gig date helpers shared by every view that shows a start/end pair.
 * Mirrored in client/src/utils/gigDates.js — keep the two in sync.
 *
 * A gig that runs past midnight (21:00 → 01:00) is stored with its end on the
 * next calendar day. That is still a single-day event as far as the UI is
 * concerned, so "different calendar day" alone must not mean "multi-day".
 */
const DAY_MS = 24 * 60 * 60 * 1000;

const toDate = (v) => (v instanceof Date ? v : new Date(v));
const dayKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/** True when the event spans more than one day (and is not just a late finish). */
export function isMultiDay(start, end) {
  if (!start || !end) return false;
  const s = toDate(start);
  const e = toDate(end);
  if (isNaN(s.getTime()) || isNaN(e.getTime())) return false;
  if (dayKey(s) === dayKey(e)) return false;
  return e.getTime() - s.getTime() >= DAY_MS;
}

/**
 * For a single-day event, an end time before the start time means it
 * finishes after midnight — move the end to the following day.
 */
export function rollEndPastMidnight(start, end) {
  if (!start || !end) return end;
  if (isNaN(start.getTime()) || isNaN(end.getTime())) return end;
  if (end.getTime() >= start.getTime()) return end;
  const rolled = new Date(end);
  rolled.setDate(rolled.getDate() + 1);
  return rolled;
}

/** The last local day the event occupies (the start day for a late finish). */
export function lastEventDay(start, end) {
  return isMultiDay(start, end) ? toDate(end) : toDate(start);
}
