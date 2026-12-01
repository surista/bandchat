import express from 'express';
import { authenticate, isWorkspaceMember } from '../middleware/auth.js';
import prisma from '../lib/prisma.js';
import { ApiError, asyncHandler } from '../lib/apiError.js';
import { validateUUID, isValidUUID, checkText, TEXT_LIMITS } from '../lib/validators.js';
import { sendPushToUser } from './push.js';

// Scheduler: someone proposes an event with candidate dates, and every member
// answers yes / maybe / no on each date. The proposer is recorded as
// `createdBy`. The serialized poll is the same for every viewer (each client
// picks its own answers out of `responses`), so one payload can be broadcast
// to the whole workspace room.

const router = express.Router();

const MAX_OPTIONS = 31;
const NOTE_MAX = 60;
const ANSWERS = ['YES', 'MAYBE', 'NO'];

const POLL_INCLUDE = {
  createdBy: { select: { id: true, displayName: true } },
  options: {
    orderBy: { position: 'asc' },
    include: {
      responses: {
        orderBy: { createdAt: 'asc' },
        include: { user: { select: { id: true, displayName: true } } },
      },
    },
  },
};

function serialize(poll) {
  return {
    id: poll.id,
    title: poll.title,
    description: poll.description,
    isClosed: poll.isClosed,
    chosenOptionId: poll.chosenOptionId,
    workspaceId: poll.workspaceId,
    createdBy: poll.createdBy,
    removedCreatorName: poll.removedCreatorName,
    createdAt: poll.createdAt,
    updatedAt: poll.updatedAt,
    options: poll.options.map(opt => ({
      id: opt.id,
      date: opt.date,
      note: opt.note,
      position: opt.position,
      responses: opt.responses.map(r => ({
        userId: r.user.id,
        displayName: r.user.displayName,
        answer: r.answer,
      })),
    })),
  };
}

// A real calendar day in YYYY-MM-DD form (rejects 2026-02-31 and the like).
function isValidDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

// Validates the candidate dates from a create/edit body and returns them
// de-duplicated and in chronological order. `id` (edit only) is passed through
// so an existing date keeps its answers.
function cleanOptions(options) {
  if (!Array.isArray(options) || options.length === 0) {
    throw new ApiError(400, 'Add at least one date', { code: 'VALIDATION' });
  }
  if (options.length > MAX_OPTIONS) {
    throw new ApiError(400, `No more than ${MAX_OPTIONS} dates`, { code: 'VALIDATION' });
  }
  const seen = new Set();
  const cleaned = [];
  for (const opt of options) {
    if (!opt || !isValidDay(opt.date)) {
      throw new ApiError(400, 'Each date must be a valid day', { code: 'VALIDATION' });
    }
    if (opt.note != null && typeof opt.note !== 'string') {
      throw new ApiError(400, 'Invalid note', { code: 'VALIDATION' });
    }
    if (opt.id != null && !isValidUUID(opt.id)) {
      throw new ApiError(400, 'Invalid date id', { code: 'VALIDATION' });
    }
    const note = (opt.note || '').trim();
    if (note.length > NOTE_MAX) {
      throw new ApiError(400, `Notes must be ${NOTE_MAX} characters or less`, { code: 'VALIDATION' });
    }
    const key = `${opt.date}|${note.toLowerCase()}`;
    if (seen.has(key)) continue; // same day + same note entered twice
    seen.add(key);
    cleaned.push({ id: opt.id || null, date: opt.date, note: note || null });
  }
  // Chronological; entries on the same day keep the order they were typed in.
  cleaned.sort((a, b) => a.date.localeCompare(b.date));
  return cleaned;
}

// Loads a poll and checks the caller belongs to its (non-deleted) workspace.
async function loadPollForMember(pollId, userId) {
  const poll = await prisma.datePoll.findUnique({ where: { id: pollId }, include: POLL_INCLUDE });
  if (!poll) throw new ApiError(404, 'Not found', { code: 'NOT_FOUND' });
  const membership = await prisma.workspaceMember.findFirst({
    where: { userId, workspaceId: poll.workspaceId, workspace: { deletedAt: null } },
  });
  if (!membership) throw new ApiError(403, 'Not a member of this workspace', { code: 'FORBIDDEN' });
  return { poll, membership };
}

function assertCanManage(poll, membership, userId) {
  if (poll.createdById !== userId && membership.role !== 'ADMIN') {
    throw new ApiError(403, 'Only the person who proposed this or an admin can do that', { code: 'FORBIDDEN' });
  }
}

function broadcast(req, poll) {
  const io = req.app.get('io');
  io?.to(`workspace:${poll.workspaceId}`).emit('datePoll:updated', poll);
}

// List a workspace's date polls (open ones first, newest first)
router.get('/workspace/:workspaceId', authenticate, validateUUID('workspaceId'), isWorkspaceMember, asyncHandler(async (req, res) => {
  const polls = await prisma.datePoll.findMany({
    where: {
      workspaceId: req.params.workspaceId,
      ...(req.query.includeClosed !== 'true' && { isClosed: false }),
    },
    include: POLL_INCLUDE,
    orderBy: [{ isClosed: 'asc' }, { createdAt: 'desc' }],
  });
  res.json(polls.map(serialize));
}));

// Open polls the caller has not answered at all yet — drives the "needs your
// answer" reminder shown when a member opens the workspace.
router.get('/workspace/:workspaceId/pending', authenticate, validateUUID('workspaceId'), isWorkspaceMember, asyncHandler(async (req, res) => {
  const polls = await prisma.datePoll.findMany({
    where: {
      workspaceId: req.params.workspaceId,
      isClosed: false,
      options: { none: { responses: { some: { userId: req.user.id } } } },
    },
    select: {
      id: true,
      title: true,
      createdAt: true,
      removedCreatorName: true,
      createdBy: { select: { id: true, displayName: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
  res.json(polls);
}));

// Propose an event with candidate dates
router.post('/workspace/:workspaceId', authenticate, validateUUID('workspaceId'), isWorkspaceMember, asyncHandler(async (req, res) => {
  const { title, description, options } = req.body || {};

  const textError =
    checkText(title, 'Title', TEXT_LIMITS.TITLE, { required: true, minTrim: 1 }) ||
    checkText(description, 'Description', TEXT_LIMITS.SHORT_TEXT);
  if (textError) throw new ApiError(400, textError, { code: 'VALIDATION' });

  const cleaned = cleanOptions(options);

  const created = await prisma.datePoll.create({
    data: {
      title: title.trim(),
      description: typeof description === 'string' && description.trim() ? description.trim() : null,
      workspaceId: req.params.workspaceId,
      createdById: req.user.id,
      options: { create: cleaned.map((opt, position) => ({ date: opt.date, note: opt.note, position })) },
    },
    include: POLL_INCLUDE,
  });
  const poll = serialize(created);

  const io = req.app.get('io');
  io?.to(`workspace:${poll.workspaceId}`).emit('datePoll:created', poll);

  // Tell the rest of the band there is something to answer. Never let a push
  // failure fail the request.
  try {
    const members = await prisma.workspaceMember.findMany({
      where: { workspaceId: poll.workspaceId, userId: { not: req.user.id } },
      select: { userId: true },
    });
    const body = poll.title.length > 100 ? `${poll.title.substring(0, 100)}...` : poll.title;
    members.forEach(m => {
      Promise.resolve(sendPushToUser(m.userId, {
        title: `${req.user.displayName} is asking which dates work`,
        body,
        tag: `date-poll-${poll.id}`,
        url: `/workspace/${poll.workspaceId}?view=scheduler`,
        workspaceId: poll.workspaceId,
        threadId: poll.workspaceId,
      }, { category: 'announcement', workspaceId: poll.workspaceId })).catch(() => {});
    });
  } catch (err) {
    console.error('Date poll push error:', err);
  }

  res.status(201).json(poll);
}));

// Get one
router.get('/:pollId', authenticate, validateUUID('pollId'), asyncHandler(async (req, res) => {
  const { poll } = await loadPollForMember(req.params.pollId, req.user.id);
  res.json(serialize(poll));
}));

// Edit (proposer or admin) while it is still open: title, details and the
// list of dates. A date sent with its `id` is kept — its answers survive
// unless the day itself changed, in which case they are cleared because they
// were given for a different day. Dates left out are removed with their
// answers; dates without an `id` are added.
router.put('/:pollId', authenticate, validateUUID('pollId'), asyncHandler(async (req, res) => {
  const { poll, membership } = await loadPollForMember(req.params.pollId, req.user.id);
  assertCanManage(poll, membership, req.user.id);
  if (poll.isClosed) throw new ApiError(400, 'Reopen it before editing', { code: 'CLOSED' });

  const { title, description, options } = req.body || {};
  const textError =
    checkText(title, 'Title', TEXT_LIMITS.TITLE, { required: true, minTrim: 1 }) ||
    checkText(description, 'Description', TEXT_LIMITS.SHORT_TEXT);
  if (textError) throw new ApiError(400, textError, { code: 'VALIDATION' });

  const cleaned = cleanOptions(options);
  const existing = new Map(poll.options.map(o => [o.id, o]));
  const keptIds = new Set();
  for (const opt of cleaned) {
    if (!opt.id) continue;
    if (!existing.has(opt.id) || keptIds.has(opt.id)) {
      throw new ApiError(400, 'That date is not part of this poll', { code: 'VALIDATION' });
    }
    keptIds.add(opt.id);
  }
  const removedIds = poll.options.filter(o => !keptIds.has(o.id)).map(o => o.id);
  const movedIds = cleaned.filter(o => o.id && existing.get(o.id).date !== o.date).map(o => o.id);

  await prisma.$transaction([
    prisma.datePollOption.deleteMany({ where: { id: { in: removedIds } } }),
    prisma.datePollResponse.deleteMany({ where: { optionId: { in: movedIds } } }),
    ...cleaned.map((opt, position) => (
      opt.id
        ? prisma.datePollOption.update({ where: { id: opt.id }, data: { date: opt.date, note: opt.note, position } })
        : prisma.datePollOption.create({ data: { pollId: poll.id, date: opt.date, note: opt.note, position } })
    )),
    prisma.datePoll.update({
      where: { id: poll.id },
      data: {
        title: title.trim(),
        description: typeof description === 'string' && description.trim() ? description.trim() : null,
      },
    }),
  ]);

  const updated = serialize(await prisma.datePoll.findUnique({ where: { id: poll.id }, include: POLL_INCLUDE }));
  broadcast(req, updated);
  res.json(updated);
}));

// Save the caller's answers. Body: { responses: { [optionId]: 'YES' | 'MAYBE' | 'NO' | null } }
// Only the options named are touched; null clears an answer.
router.put('/:pollId/responses', authenticate, validateUUID('pollId'), asyncHandler(async (req, res) => {
  const { poll } = await loadPollForMember(req.params.pollId, req.user.id);
  if (poll.isClosed) throw new ApiError(400, 'This has been closed', { code: 'CLOSED' });

  const responses = req.body?.responses;
  if (!responses || typeof responses !== 'object' || Array.isArray(responses)) {
    throw new ApiError(400, 'Invalid responses', { code: 'VALIDATION' });
  }
  const entries = Object.entries(responses);
  if (entries.length === 0 || entries.length > MAX_OPTIONS) {
    throw new ApiError(400, 'Invalid responses', { code: 'VALIDATION' });
  }
  const optionIds = new Set(poll.options.map(o => o.id));
  for (const [optionId, answer] of entries) {
    if (!isValidUUID(optionId) || !optionIds.has(optionId)) {
      throw new ApiError(400, 'That date is not part of this poll', { code: 'VALIDATION' });
    }
    if (answer !== null && !ANSWERS.includes(answer)) {
      throw new ApiError(400, 'Answer must be YES, MAYBE or NO', { code: 'VALIDATION' });
    }
  }

  await prisma.$transaction(entries.map(([optionId, answer]) => (
    answer === null
      ? prisma.datePollResponse.deleteMany({ where: { optionId, userId: req.user.id } })
      : prisma.datePollResponse.upsert({
          where: { optionId_userId: { optionId, userId: req.user.id } },
          create: { optionId, userId: req.user.id, answer },
          update: { answer },
        })
  )));

  const updated = serialize(await prisma.datePoll.findUnique({ where: { id: poll.id }, include: POLL_INCLUDE }));
  broadcast(req, updated);
  res.json(updated);
}));

// Close (proposer or admin), optionally recording the date that was picked
router.post('/:pollId/close', authenticate, validateUUID('pollId'), asyncHandler(async (req, res) => {
  const { poll, membership } = await loadPollForMember(req.params.pollId, req.user.id);
  assertCanManage(poll, membership, req.user.id);

  const chosenOptionId = req.body?.chosenOptionId ?? null;
  if (chosenOptionId !== null && !poll.options.some(o => o.id === chosenOptionId)) {
    throw new ApiError(400, 'That date is not part of this poll', { code: 'VALIDATION' });
  }

  const updated = serialize(await prisma.datePoll.update({
    where: { id: poll.id },
    data: { isClosed: true, chosenOptionId },
    include: POLL_INCLUDE,
  }));
  broadcast(req, updated);
  res.json(updated);
}));

// Reopen (proposer or admin)
router.post('/:pollId/reopen', authenticate, validateUUID('pollId'), asyncHandler(async (req, res) => {
  const { poll, membership } = await loadPollForMember(req.params.pollId, req.user.id);
  assertCanManage(poll, membership, req.user.id);

  const updated = serialize(await prisma.datePoll.update({
    where: { id: poll.id },
    data: { isClosed: false, chosenOptionId: null },
    include: POLL_INCLUDE,
  }));
  broadcast(req, updated);
  res.json(updated);
}));

// Delete (proposer or admin)
router.delete('/:pollId', authenticate, validateUUID('pollId'), asyncHandler(async (req, res) => {
  const { poll, membership } = await loadPollForMember(req.params.pollId, req.user.id);
  assertCanManage(poll, membership, req.user.id);

  await prisma.datePoll.delete({ where: { id: poll.id } });
  const io = req.app.get('io');
  io?.to(`workspace:${poll.workspaceId}`).emit('datePoll:deleted', { pollId: poll.id, workspaceId: poll.workspaceId });
  res.json({ message: 'Deleted' });
}));

export default router;
