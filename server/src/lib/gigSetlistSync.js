/**
 * Keep a gig (the Calendar event) and its setlist (what the Gig Archive
 * shows) telling the same story.
 *
 * The same facts live on both records — venue, date, name — and they used to
 * be copied once when the setlist was created and never again, so editing one
 * left the other stale: the Gig Archive (and the band's website) showed one
 * venue while the Calendar showed another. These helpers copy a change across
 * whenever either side is edited.
 *
 * They only act on a 1:1 pair: a setlist linked to exactly one gig. A setlist
 * reused for several gigs has no single venue/date, so it is left alone.
 *
 * Both are best-effort and never throw — a failed copy must not fail the edit
 * that triggered it.
 */

import prisma from './prisma.js';

const sameTime = (a, b) => (a ? new Date(a).getTime() : null) === (b ? new Date(b).getTime() : null);
const norm = (v) => (v || '').trim();

/** Ids of every gig linked to a setlist (multi-set link or the legacy one). */
export function gigIdsOfSetlist(setlist) {
  return [...new Set([
    ...(setlist.gigs || []).map((g) => g.id),
    ...(setlist.gigSetlists || []).map((gs) => gs.gigId),
  ])];
}

const LINKS = { gigs: { select: { id: true } }, gigSetlists: { select: { gigId: true } } };

/**
 * After a gig was edited: push its venue / date / title to its setlist(s).
 * `before` is the gig as it was; `after` as it is now.
 */
export async function syncSetlistsFromGig(before, after) {
  try {
    const venueChanged = norm(before.venue) !== norm(after.venue);
    const dateChanged = !sameTime(before.date, after.date);
    const titleChanged = norm(before.title) !== norm(after.title);
    if (!venueChanged && !dateChanged && !titleChanged) return;

    const setlists = await prisma.setlist.findMany({
      where: {
        workspaceId: after.workspaceId,
        OR: [{ gigs: { some: { id: after.id } } }, { gigSetlists: { some: { gigId: after.id } } }],
      },
      select: { id: true, name: true, performedAt: true, ...LINKS },
    });

    for (const sl of setlists) {
      if (gigIdsOfSetlist(sl).length !== 1) continue; // shared setlist
      const data = {};
      if (venueChanged) data.venue = norm(after.venue) || null;
      // performedAt doubles as "this has been played" (it gates the public
      // website), so move it only if it is already set — never set it here.
      if (dateChanged && sl.performedAt) data.performedAt = after.date;
      // Rename only a setlist that carried the gig's old title; a hand-picked
      // name is the band's choice.
      if (titleChanged && norm(sl.name) === norm(before.title) && norm(after.title)) data.name = after.title;
      if (Object.keys(data).length > 0) {
        await prisma.setlist.update({ where: { id: sl.id }, data });
      }
    }
  } catch (err) {
    console.error('syncSetlistsFromGig error:', err);
  }
}

/**
 * After a setlist was edited: push its venue / name to its gig. Returns the
 * ids of gigs that changed. The date is not copied this way — a setlist's
 * performedAt is a day, the gig's date carries the start time, and the Gig
 * Archive already shows the gig's date.
 */
export async function syncGigFromSetlist(before, after) {
  try {
    const venueChanged = norm(before.venue) !== norm(after.venue);
    const nameChanged = norm(before.name) !== norm(after.name);
    if (!venueChanged && !nameChanged) return [];

    const links = await prisma.setlist.findUnique({ where: { id: after.id }, select: LINKS });
    const gigIds = links ? gigIdsOfSetlist(links) : [];
    if (gigIds.length !== 1) return [];

    const gig = await prisma.gig.findUnique({
      where: { id: gigIds[0] },
      select: { id: true, title: true, venue: true, venueId: true, venueRecord: { select: { name: true } } },
    });
    if (!gig) return [];

    const data = {};
    if (venueChanged && norm(gig.venue) !== norm(after.venue)) {
      data.venue = norm(after.venue) || null;
      // The gig may point at a saved Venue; drop that link if it is now a
      // different place, or the Calendar would show the old venue's details.
      if (gig.venueId && norm(gig.venueRecord?.name).toLowerCase() !== norm(after.venue).toLowerCase()) {
        data.venueId = null;
      }
    }
    if (nameChanged && norm(gig.title) === norm(before.name) && norm(after.name)) data.title = after.name;
    if (Object.keys(data).length === 0) return [];

    await prisma.gig.update({ where: { id: gig.id }, data });
    return [gig.id];
  } catch (err) {
    console.error('syncGigFromSetlist error:', err);
    return [];
  }
}
