import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import app from './setup/app.js';
import { createTestUser, cleanupUser } from './helpers/auth.js';
import { createTestWorkspace, addMemberToWorkspace, cleanupWorkspace } from './helpers/workspace.js';
import prisma from './helpers/prisma.js';
import { generateApiToken } from '../src/services/websiteDeployment.js';

describe('Website API', () => {
  let admin, member, outsider;
  let workspace;

  beforeAll(async () => {
    admin = await createTestUser({ displayName: 'Website Admin' });
    member = await createTestUser({ displayName: 'Website Member' });
    outsider = await createTestUser({ displayName: 'Website Outsider' });

    workspace = await createTestWorkspace(admin.token);
    await addMemberToWorkspace(workspace.id, member.token, admin.token);
  });

  afterAll(async () => {
    await cleanupWorkspace(workspace.id);
    await cleanupUser(admin.user.id);
    await cleanupUser(member.user.id);
    await cleanupUser(outsider.user.id);
    await prisma.$disconnect();
  });

  describe('GET /api/website/:workspaceId', () => {
    it('should return website config for member (200)', async () => {
      const res = await request(app)
        .get(`/api/website/${workspace.id}`)
        .set('Authorization', `Bearer ${member.token}`);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('websiteEnabled');
    });

    it('should reject non-member (403)', async () => {
      const res = await request(app)
        .get(`/api/website/${workspace.id}`)
        .set('Authorization', `Bearer ${outsider.token}`);

      expect(res.status).toBe(403);
    });

    it('should require authentication (401)', async () => {
      const res = await request(app)
        .get(`/api/website/${workspace.id}`);

      expect(res.status).toBe(401);
    });
  });

  describe('PUT /api/website/:workspaceId/config', () => {
    it('should reject non-admin member (403)', async () => {
      const res = await request(app)
        .put(`/api/website/${workspace.id}/config`)
        .set('Authorization', `Bearer ${member.token}`)
        .send({ bandName: 'Test Band' });

      expect(res.status).toBe(403);
    });

    it('should require authentication (401)', async () => {
      const res = await request(app)
        .put(`/api/website/${workspace.id}/config`)
        .send({ bandName: 'Test Band' });

      expect(res.status).toBe(401);
    });
  });

  describe('Public API', () => {
    it('should return 401 for /api/website/api/:workspaceId/data without token', async () => {
      const res = await request(app)
        .get(`/api/website/api/${workspace.id}/data`);

      expect(res.status).toBe(401);
    });

    describe('setlists — hides anything not yet performed', () => {
      let apiToken;
      let pastSetlist, futureSetlist, undatedSetlist;

      beforeAll(async () => {
        apiToken = await generateApiToken(workspace.id);

        const now = Date.now();
        [pastSetlist, futureSetlist, undatedSetlist] = await Promise.all([
          prisma.setlist.create({
            data: { workspaceId: workspace.id, name: 'Past Show', performedAt: new Date(now - 86400000) },
          }),
          prisma.setlist.create({
            data: { workspaceId: workspace.id, name: 'Upcoming Show', performedAt: new Date(now + 86400000) },
          }),
          prisma.setlist.create({
            data: { workspaceId: workspace.id, name: 'Not Yet Dated' }, // performedAt left null
          }),
        ]);
      });

      it('only returns setlists with performedAt in the past', async () => {
        const res = await request(app)
          .get(`/api/website/api/${workspace.id}/data`)
          .set('Authorization', `Bearer ${apiToken}`);

        expect(res.status).toBe(200);
        const names = res.body.setlists.map((s) => s.name);
        expect(names).toContain(pastSetlist.name);
        expect(names).not.toContain(futureSetlist.name);
        expect(names).not.toContain(undatedSetlist.name);
      });

      it('sends the Gig Archive lineup, venue and title for a played gig', async () => {
        const gigDate = new Date(Date.now() - 86400000);
        const [regular, guest] = await Promise.all([
          prisma.bandMember.create({
            data: { workspaceId: workspace.id, name: 'Regular Drummer', stints: { create: { instruments: ['Drums'], startDate: new Date('2020-01-01') } } },
          }),
          prisma.bandMember.create({
            data: { workspaceId: workspace.id, name: 'Guest Drummer', isGuest: true, stints: { create: { instruments: ['Drums'], startDate: new Date('2020-01-01') } } },
          }),
        ]);
        const setlist = await prisma.setlist.create({
          data: {
            workspaceId: workspace.id, name: 'Archive Title', venue: 'Archive Venue', performedAt: gigDate,
            performers: { create: { bandMemberId: guest.id } },
          },
        });
        const gig = await prisma.gig.create({
          data: {
            workspaceId: workspace.id, title: 'Calendar Title', venue: 'Old Calendar Venue', date: gigDate,
            type: 'GIG', status: 'COMPLETED', setlists: { create: { setlistId: setlist.id, setNumber: 1 } },
          },
        });

        const res = await request(app)
          .get(`/api/website/api/${workspace.id}/data`)
          .set('Authorization', `Bearer ${apiToken}`);

        expect(res.status).toBe(200);
        const sent = res.body.gigs.find((g) => g.id === gig.id);
        expect(sent.venue).toBe('Archive Venue');
        expect(sent.title).toBe('Archive Title');
        expect(sent.setlistId).toBeUndefined();
        expect(sent.setlists).toBeUndefined();
        expect(sent.attendees).toHaveLength(1);
        expect(sent.attendees[0]).toMatchObject({
          status: 'ATTENDING',
          bandMember: { id: guest.id, name: 'Guest Drummer', isGuest: true, instruments: ['Drums'] },
        });
        expect(sent.attendees.some((a) => a.bandMember.id === regular.id)).toBe(false);
      });
    });
  });
});
