import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import app from './setup/app.js';
import { createTestUser, cleanupUser } from './helpers/auth.js';
import { createTestWorkspace, addMemberToWorkspace, cleanupWorkspace } from './helpers/workspace.js';
import prisma from './helpers/prisma.js';

describe('Date Polls (Scheduler) API', () => {
  let admin, member, outsider;
  let workspaceId;
  let pollId, optionIds;

  const as = (u) => ({ Authorization: `Bearer ${u.token}` });

  beforeAll(async () => {
    admin = await createTestUser({ displayName: 'Sched Admin' });
    member = await createTestUser({ displayName: 'Sched Member' });
    outsider = await createTestUser({ displayName: 'Sched Outsider' });

    const ws = await createTestWorkspace(admin.token, { name: 'Scheduler Test WS' });
    workspaceId = ws.id;
    await addMemberToWorkspace(workspaceId, member.token, admin.token);
  });

  afterAll(async () => {
    await cleanupWorkspace(workspaceId);
    await cleanupUser(admin.user.id);
    await cleanupUser(member.user.id);
    await cleanupUser(outsider.user.id);
    await prisma.$disconnect();
  });

  it('creates a poll, records the proposer and sorts dates', async () => {
    const res = await request(app)
      .post(`/api/date-polls/workspace/${workspaceId}`)
      .set(as(member))
      .send({
        title: 'Extra rehearsal',
        options: [
          { date: '2027-03-14', note: '19:00~' },
          { date: '2027-03-07' },
          { date: '2027-03-07' }, // duplicate, dropped
        ],
      });

    expect(res.status).toBe(201);
    expect(res.body.createdBy.id).toBe(member.user.id);
    expect(res.body.options.map(o => o.date)).toEqual(['2027-03-07', '2027-03-14']);
    expect(res.body.options[1].note).toBe('19:00~');
    pollId = res.body.id;
    optionIds = res.body.options.map(o => o.id);
  });

  it('rejects a missing title, no dates, and impossible dates', async () => {
    const url = `/api/date-polls/workspace/${workspaceId}`;
    const noTitle = await request(app).post(url).set(as(admin)).send({ options: [{ date: '2027-03-07' }] });
    const noDates = await request(app).post(url).set(as(admin)).send({ title: 'x', options: [] });
    const badDate = await request(app).post(url).set(as(admin)).send({ title: 'x', options: [{ date: '2027-02-31' }] });
    expect(noTitle.status).toBe(400);
    expect(noDates.status).toBe(400);
    expect(badDate.status).toBe(400);
  });

  it('saves, changes and clears answers per date', async () => {
    const url = `/api/date-polls/${pollId}/responses`;
    let res = await request(app).put(url).set(as(admin))
      .send({ responses: { [optionIds[0]]: 'YES', [optionIds[1]]: 'MAYBE' } });
    expect(res.status).toBe(200);
    expect(res.body.options[0].responses).toEqual([
      { userId: admin.user.id, displayName: 'Sched Admin', answer: 'YES' },
    ]);

    res = await request(app).put(url).set(as(admin)).send({ responses: { [optionIds[0]]: 'NO' } });
    expect(res.body.options[0].responses[0].answer).toBe('NO');
    expect(res.body.options[1].responses[0].answer).toBe('MAYBE'); // untouched

    res = await request(app).put(url).set(as(admin)).send({ responses: { [optionIds[0]]: null } });
    expect(res.body.options[0].responses).toEqual([]);
  });

  it('lists a poll as pending only for members who have not answered', async () => {
    const url = `/api/date-polls/workspace/${workspaceId}/pending`;
    // admin still has a MAYBE on the second date; member has answered nothing
    const forAdmin = await request(app).get(url).set(as(admin));
    const forMember = await request(app).get(url).set(as(member));
    expect(forAdmin.status).toBe(200);
    expect(forAdmin.body.some(p => p.id === pollId)).toBe(false);
    expect(forMember.body.some(p => p.id === pollId)).toBe(true);
    expect(forMember.body.find(p => p.id === pollId).createdBy.id).toBe(member.user.id);
  });

  it('rejects bad answers, foreign options and non-members', async () => {
    const url = `/api/date-polls/${pollId}/responses`;
    const badAnswer = await request(app).put(url).set(as(admin)).send({ responses: { [optionIds[0]]: 'PERHAPS' } });
    const badOption = await request(app).put(url).set(as(admin))
      .send({ responses: { '00000000-0000-4000-8000-000000000000': 'YES' } });
    const notMember = await request(app).put(url).set(as(outsider)).send({ responses: { [optionIds[0]]: 'YES' } });
    const notMemberList = await request(app).get(`/api/date-polls/workspace/${workspaceId}`).set(as(outsider));
    expect(badAnswer.status).toBe(400);
    expect(badOption.status).toBe(400);
    expect(notMember.status).toBe(403);
    expect(notMemberList.status).toBe(403);
  });

  it('lets only the proposer or an admin close, and blocks answers once closed', async () => {
    const other = await createTestUser({ displayName: 'Sched Other' });
    await addMemberToWorkspace(workspaceId, other.token, admin.token);
    const denied = await request(app).post(`/api/date-polls/${pollId}/close`).set(as(other)).send({});
    expect(denied.status).toBe(403);

    const closed = await request(app).post(`/api/date-polls/${pollId}/close`).set(as(member))
      .send({ chosenOptionId: optionIds[1] });
    expect(closed.status).toBe(200);
    expect(closed.body.isClosed).toBe(true);
    expect(closed.body.chosenOptionId).toBe(optionIds[1]);

    const answer = await request(app).put(`/api/date-polls/${pollId}/responses`).set(as(other))
      .send({ responses: { [optionIds[0]]: 'YES' } });
    expect(answer.status).toBe(400);

    const openList = await request(app).get(`/api/date-polls/workspace/${workspaceId}`).set(as(admin));
    expect(openList.body.some(p => p.id === pollId)).toBe(false);
    const allList = await request(app).get(`/api/date-polls/workspace/${workspaceId}?includeClosed=true`).set(as(admin));
    expect(allList.body.some(p => p.id === pollId)).toBe(true);

    const reopened = await request(app).post(`/api/date-polls/${pollId}/reopen`).set(as(admin));
    expect(reopened.body.isClosed).toBe(false);
    expect(reopened.body.chosenOptionId).toBe(null);
    await cleanupUser(other.user.id);
  });

  it('deletes (admin can delete someone else\'s)', async () => {
    const res = await request(app).delete(`/api/date-polls/${pollId}`).set(as(admin));
    expect(res.status).toBe(200);
    const gone = await request(app).get(`/api/date-polls/${pollId}`).set(as(admin));
    expect(gone.status).toBe(404);
  });
});
