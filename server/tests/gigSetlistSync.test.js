import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import app from './setup/app.js';
import { createTestUser, cleanupUser } from './helpers/auth.js';
import { createTestWorkspace, cleanupWorkspace } from './helpers/workspace.js';
import prisma from './helpers/prisma.js';

// A gig (Calendar) and its setlist (Gig Archive) must not drift apart.
describe('Gig <-> setlist sync', () => {
  let admin, workspace;

  beforeAll(async () => {
    admin = await createTestUser({ displayName: 'Sync Admin' });
    workspace = await createTestWorkspace(admin.token);
  });

  afterAll(async () => {
    await cleanupWorkspace(workspace.id);
    await cleanupUser(admin.user.id);
    await prisma.$disconnect();
  });

  const createGig = async (title, venue) => {
    const res = await request(app)
      .post(`/api/gigs/workspace/${workspace.id}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ title, venue, date: new Date(Date.now() + 7 * 86400000).toISOString(), type: 'GIG' });
    expect(res.status).toBe(201);
    const link = await prisma.gigSetlist.findFirst({ where: { gigId: res.body.id } });
    return { gigId: res.body.id, setlistId: link.setlistId };
  };

  it('editing the gig updates its setlist venue, date and matching name', async () => {
    const { gigId, setlistId } = await createGig('Sync Gig A', 'Old Venue');
    const newDate = new Date(Date.now() + 9 * 86400000).toISOString();

    const res = await request(app)
      .put(`/api/gigs/${gigId}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ title: 'Sync Gig A Renamed', venue: 'New Venue', date: newDate });
    expect(res.status).toBe(200);

    const setlist = await prisma.setlist.findUnique({ where: { id: setlistId } });
    expect(setlist.venue).toBe('New Venue');
    expect(setlist.name).toBe('Sync Gig A Renamed');
    expect(new Date(setlist.performedAt).toISOString()).toBe(newDate);
  });

  it('editing the setlist venue updates its gig', async () => {
    const { gigId, setlistId } = await createGig('Sync Gig B', 'Old Venue');

    const res = await request(app)
      .put(`/api/setlists/${setlistId}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ venue: 'Archive Venue' });
    expect(res.status).toBe(200);

    const gig = await prisma.gig.findUnique({ where: { id: gigId } });
    expect(gig.venue).toBe('Archive Venue');
  });

  it('leaves a setlist shared by two gigs alone', async () => {
    const a = await createGig('Sync Gig C', 'Venue C');
    const b = await createGig('Sync Gig D', 'Venue D');
    await prisma.gigSetlist.create({ data: { gigId: b.gigId, setlistId: a.setlistId, setNumber: 2 } });

    await request(app)
      .put(`/api/gigs/${b.gigId}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ venue: 'Venue D2' });

    const shared = await prisma.setlist.findUnique({ where: { id: a.setlistId } });
    expect(shared.venue).toBe('Venue C');
  });
});
