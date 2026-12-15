import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import app from './setup/app.js';
import { createTestUser, cleanupUser } from './helpers/auth.js';
import { createTestWorkspace, addMemberToWorkspace, cleanupWorkspace } from './helpers/workspace.js';
import prisma from './helpers/prisma.js';

describe('GET /api/workspaces/:workspaceId/waiting', () => {
  let admin, member, outsider;
  let workspaceId;
  let announcementId, pollId, pollOptionId, datePollId, dateOptionId;

  const as = (u) => ({ Authorization: `Bearer ${u.token}` });
  const waiting = (u) => request(app).get(`/api/workspaces/${workspaceId}/waiting`).set(as(u));

  beforeAll(async () => {
    admin = await createTestUser({ displayName: 'Wait Admin' });
    member = await createTestUser({ displayName: 'Wait Member' });
    outsider = await createTestUser({ displayName: 'Wait Outsider' });

    const ws = await createTestWorkspace(admin.token, { name: 'Waiting Test WS' });
    workspaceId = ws.id;
    await addMemberToWorkspace(workspaceId, member.token, admin.token);

    const announcement = await prisma.announcement.create({
      data: { title: 'Possible gig', content: 'Reply please', workspaceId, createdById: admin.user.id },
    });
    announcementId = announcement.id;
    // Not pinned = no Acknowledge button, so it must never count.
    await prisma.announcement.create({
      data: { title: 'FYI', content: 'No reply needed', isPinned: false, workspaceId, createdById: admin.user.id },
    });
    // Expired announcements are hidden everywhere else too.
    await prisma.announcement.create({
      data: { title: 'Old news', content: 'Gone', workspaceId, createdById: admin.user.id, expiresAt: new Date(Date.now() - 60000) },
    });

    const poll = await prisma.poll.create({
      data: {
        question: 'Which night?', workspaceId, createdById: admin.user.id,
        options: { create: [{ text: 'Fri', position: 0 }, { text: 'Sat', position: 1 }] },
      },
      include: { options: true },
    });
    pollId = poll.id;
    pollOptionId = poll.options[0].id;
    await prisma.poll.create({
      data: {
        question: 'Closed one', workspaceId, createdById: admin.user.id, isClosed: true,
        options: { create: [{ text: 'A', position: 0 }] },
      },
    });

    const datePoll = await prisma.datePoll.create({
      data: {
        title: 'Extra rehearsal', workspaceId, createdById: admin.user.id,
        options: { create: [{ date: '2027-03-07', position: 0 }] },
      },
      include: { options: true },
    });
    datePollId = datePoll.id;
    dateOptionId = datePoll.options[0].id;
  });

  afterAll(async () => {
    await cleanupWorkspace(workspaceId);
    await cleanupUser(admin.user.id);
    await cleanupUser(member.user.id);
    await cleanupUser(outsider.user.id);
    await prisma.$disconnect();
  });

  it('refuses non-members', async () => {
    const res = await waiting(outsider);
    expect(res.status).toBe(403);
  });

  it('lists the announcement, poll and scheduler item a member has not dealt with', async () => {
    const res = await waiting(member);
    expect(res.status).toBe(200);
    expect(res.body.counts).toEqual({ announcements: 1, polls: 1, datePolls: 1 });
    const byType = Object.fromEntries(res.body.items.map(i => [i.type, i]));
    expect(byType.announcement).toMatchObject({ id: announcementId, title: 'Possible gig', from: 'Wait Admin' });
    expect(byType.poll).toMatchObject({ id: pollId, title: 'Which night?' });
    expect(byType.datePoll).toMatchObject({ id: datePollId, title: 'Extra rehearsal' });
    expect(res.body.items).toHaveLength(3);
  });

  it('does not ask the author to acknowledge their own announcement', async () => {
    const res = await waiting(admin);
    expect(res.body.counts).toEqual({ announcements: 0, polls: 1, datePolls: 1 });
  });

  it('clears each item once the member has dealt with it', async () => {
    await prisma.announcementAcknowledgment.create({ data: { announcementId, userId: member.user.id } });
    await prisma.pollVote.create({ data: { optionId: pollOptionId, userId: member.user.id } });
    await prisma.datePollResponse.create({ data: { optionId: dateOptionId, userId: member.user.id, answer: 'YES' } });

    const res = await waiting(member);
    expect(res.body.counts).toEqual({ announcements: 0, polls: 0, datePolls: 0 });
    expect(res.body.items).toEqual([]);
    // Someone else's answers don't clear mine.
    const adminRes = await waiting(admin);
    expect(adminRes.body.counts.polls).toBe(1);
  });
});
