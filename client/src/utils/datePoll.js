// Scheduler helpers. Mirrored in client/src/utils/datePoll.js and
// mobile/src/utils/datePoll.js — keep the two in sync.
import { format, parseISO, isValid } from 'date-fns';

export const ANSWERS = ['YES', 'MAYBE', 'NO'];

// Symbol + word, so an answer never depends on colour alone.
export const ANSWER_META = {
  YES: { label: 'Yes', symbol: '○', color: '#16a34a' },
  MAYBE: { label: 'Maybe', symbol: '△', color: '#d97706' },
  NO: { label: 'No', symbol: '✕', color: '#dc2626' },
};

/** "Sat, 12 Dec 2026" from a YYYY-MM-DD day string (local, no timezone shift). */
export function formatPollDate(day) {
  const d = parseISO(day || '');
  return isValid(d) ? format(d, 'EEE, d MMM yyyy') : day || '';
}

/** A local Date → YYYY-MM-DD. */
export function toDayString(date) {
  return format(date, 'yyyy-MM-dd');
}

/** The given user's answer on one option, or null. */
export function myAnswer(option, userId) {
  return option.responses?.find(r => r.userId === userId)?.answer || null;
}

/** { YES: [names], MAYBE: [names], NO: [names] } for one option. */
export function groupResponses(option) {
  const groups = { YES: [], MAYBE: [], NO: [] };
  for (const r of option.responses || []) {
    if (groups[r.answer]) groups[r.answer].push(r.displayName);
  }
  return groups;
}

/** How many different people have answered at least one date. */
export function countRespondents(poll) {
  const ids = new Set();
  for (const opt of poll.options || []) {
    for (const r of opt.responses || []) ids.add(r.userId);
  }
  return ids.size;
}

/**
 * Ids of the date(s) that currently suit the most people: fewest "no", then
 * most "yes", then most "maybe". Empty until someone has said yes or maybe.
 */
export function bestOptionIds(poll) {
  let best = null;
  let ids = [];
  for (const opt of poll.options || []) {
    const g = groupResponses(opt);
    if (g.YES.length + g.MAYBE.length === 0) continue;
    const score = [-g.NO.length, g.YES.length, g.MAYBE.length];
    const cmp = best ? score.findIndex((v, i) => v !== best[i]) : 0;
    if (!best || (cmp !== -1 && score[cmp] > best[cmp])) {
      best = score;
      ids = [opt.id];
    } else if (cmp === -1) {
      ids.push(opt.id);
    }
  }
  return ids;
}
