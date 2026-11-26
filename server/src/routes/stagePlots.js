import express from 'express';
import { authenticate } from '../middleware/auth.js';
import { isWorkspaceMember } from '../middleware/auth.js';
import { apiLimiter } from '../middleware/rateLimit.js';
import prisma from '../lib/prisma.js';
import { idsBelongToWorkspace } from '../lib/workspaceScope.js';
import { checkText, TEXT_LIMITS } from '../lib/validators.js';

const router = express.Router();

// The web editor writes these numbers straight into a print document, and the
// column is free-form JSON -- so make sure the fields that are supposed to be
// numbers are numbers, and the plot is a sane size.
function stagePlotDataError(data) {
  if (data === undefined || data === null) return null;
  if (typeof data !== 'object' || Array.isArray(data)) return 'Invalid stage plot data';
  if (JSON.stringify(data).length > 100000) return 'Stage plot data too large (max 100KB)';
  const isNum = (v) => v === undefined || v === null || (typeof v === 'number' && Number.isFinite(v));
  if (!isNum(data.stageWidth) || !isNum(data.stageHeight)) return 'Invalid stage dimensions';
  if (data.items !== undefined) {
    if (!Array.isArray(data.items) || data.items.length > 500) return 'Invalid stage plot items';
    for (const item of data.items) {
      if (!item || typeof item !== 'object') return 'Invalid stage plot item';
      for (const key of ['x', 'y', 'scale', 'rotation', 'width', 'height']) {
        if (!isNum(item[key])) return `Invalid stage plot item ${key}`;
      }
    }
  }
  return null;
}

// Get all stage plots for a workspace
router.get('/workspace/:workspaceId', authenticate, isWorkspaceMember, async (req, res) => {
  try {
    const stagePlots = await prisma.stagePlot.findMany({
      where: { workspaceId: req.params.workspaceId },
      include: {
        createdBy: {
          select: { id: true, displayName: true }
        },
        gig: {
          select: { id: true, title: true, date: true }
        }
      },
      orderBy: { updatedAt: 'desc' }
    });
    res.json(stagePlots);
  } catch (error) {
    console.error('Error fetching stage plots:', error);
    res.status(500).json({ error: 'Failed to fetch stage plots' });
  }
});

// Get a single stage plot
router.get('/:id', authenticate, async (req, res) => {
  try {
    const stagePlot = await prisma.stagePlot.findUnique({
      where: { id: req.params.id },
      include: {
        createdBy: {
          select: { id: true, displayName: true }
        },
        gig: {
          select: { id: true, title: true, date: true }
        }
      }
    });

    if (!stagePlot) {
      return res.status(404).json({ error: 'Stage plot not found' });
    }

    // Verify workspace membership
    const member = await prisma.workspaceMember.findUnique({
      where: {
        userId_workspaceId: {
          userId: req.user.id,
          workspaceId: stagePlot.workspaceId
        }
      }
    });

    if (!member) {
      return res.status(403).json({ error: 'Not a workspace member' });
    }

    res.json(stagePlot);
  } catch (error) {
    console.error('Error fetching stage plot:', error);
    res.status(500).json({ error: 'Failed to fetch stage plot' });
  }
});

// Create a stage plot
router.post('/workspace/:workspaceId', authenticate, apiLimiter, isWorkspaceMember, async (req, res) => {
  try {
    const { title, data, gigId } = req.body;

    const titleErr = checkText(title, 'Title', TEXT_LIMITS.TITLE, { required: true, minTrim: 1 });
    if (titleErr) return res.status(400).json({ error: titleErr });

    const dataErr = stagePlotDataError(data);
    if (dataErr) return res.status(400).json({ error: dataErr });

    if (gigId && !(await idsBelongToWorkspace('gig', [gigId], req.params.workspaceId))) {
      return res.status(400).json({ error: 'Gig not found in this workspace' });
    }

    const stagePlot = await prisma.stagePlot.create({
      data: {
        title: title.trim(),
        data: data || { items: [], stageWidth: 900, stageHeight: 500, theme: 'default' },
        workspaceId: req.params.workspaceId,
        gigId: gigId || null,
        createdById: req.user.id
      },
      include: {
        createdBy: {
          select: { id: true, displayName: true }
        },
        gig: {
          select: { id: true, title: true, date: true }
        }
      }
    });

    // Emit socket event
    const io = req.app.get('io');
    if (io) {
      io.to(`workspace:${req.params.workspaceId}`).emit('stagePlot:created', stagePlot);
    }

    res.status(201).json(stagePlot);
  } catch (error) {
    console.error('Error creating stage plot:', error);
    res.status(500).json({ error: 'Failed to create stage plot' });
  }
});

// Update a stage plot
router.put('/:id', authenticate, apiLimiter, async (req, res) => {
  try {
    const existing = await prisma.stagePlot.findUnique({
      where: { id: req.params.id }
    });

    if (!existing) {
      return res.status(404).json({ error: 'Stage plot not found' });
    }

    const member = await prisma.workspaceMember.findUnique({
      where: {
        userId_workspaceId: {
          userId: req.user.id,
          workspaceId: existing.workspaceId
        }
      }
    });

    if (!member) {
      return res.status(403).json({ error: 'Not a workspace member' });
    }
    if (existing.createdById !== req.user.id && member.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Only the creator or an admin can update this stage plot' });
    }

    const { title, data, gigId } = req.body;

    if (title !== undefined) {
      const titleErr = checkText(title, 'Title', TEXT_LIMITS.TITLE, { required: true, minTrim: 1 });
      if (titleErr) return res.status(400).json({ error: titleErr });
    }

    const dataErr = stagePlotDataError(data);
    if (dataErr) return res.status(400).json({ error: dataErr });

    if (gigId && !(await idsBelongToWorkspace('gig', [gigId], existing.workspaceId))) {
      return res.status(400).json({ error: 'Gig not found in this workspace' });
    }

    const updateData = {};
    if (title !== undefined) updateData.title = title.trim();
    if (data !== undefined) updateData.data = data;
    if (gigId !== undefined) updateData.gigId = gigId || null;

    const stagePlot = await prisma.stagePlot.update({
      where: { id: req.params.id },
      data: updateData,
      include: {
        createdBy: {
          select: { id: true, displayName: true }
        },
        gig: {
          select: { id: true, title: true, date: true }
        }
      }
    });

    const io = req.app.get('io');
    if (io) {
      io.to(`workspace:${existing.workspaceId}`).emit('stagePlot:updated', stagePlot);
    }

    res.json(stagePlot);
  } catch (error) {
    console.error('Error updating stage plot:', error);
    res.status(500).json({ error: 'Failed to update stage plot' });
  }
});

// Delete a stage plot
router.delete('/:id', authenticate, apiLimiter, async (req, res) => {
  try {
    const existing = await prisma.stagePlot.findUnique({
      where: { id: req.params.id }
    });

    if (!existing) {
      return res.status(404).json({ error: 'Stage plot not found' });
    }

    const member = await prisma.workspaceMember.findUnique({
      where: {
        userId_workspaceId: {
          userId: req.user.id,
          workspaceId: existing.workspaceId
        }
      }
    });

    if (!member) {
      return res.status(403).json({ error: 'Not a workspace member' });
    }
    if (existing.createdById !== req.user.id && member.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Only the creator or an admin can delete this stage plot' });
    }

    await prisma.stagePlot.delete({
      where: { id: req.params.id }
    });

    const io = req.app.get('io');
    if (io) {
      io.to(`workspace:${existing.workspaceId}`).emit('stagePlot:deleted', { id: req.params.id });
    }

    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting stage plot:', error);
    res.status(500).json({ error: 'Failed to delete stage plot' });
  }
});

// Duplicate a stage plot
router.post('/:id/duplicate', authenticate, apiLimiter, async (req, res) => {
  try {
    const existing = await prisma.stagePlot.findUnique({
      where: { id: req.params.id }
    });

    if (!existing) {
      return res.status(404).json({ error: 'Stage plot not found' });
    }

    const member = await prisma.workspaceMember.findUnique({
      where: {
        userId_workspaceId: {
          userId: req.user.id,
          workspaceId: existing.workspaceId
        }
      }
    });

    if (!member) {
      return res.status(403).json({ error: 'Not a workspace member' });
    }

    const stagePlot = await prisma.stagePlot.create({
      data: {
        title: `${existing.title} (copy)`,
        data: existing.data,
        workspaceId: existing.workspaceId,
        createdById: req.user.id
      },
      include: {
        createdBy: {
          select: { id: true, displayName: true }
        },
        gig: {
          select: { id: true, title: true, date: true }
        }
      }
    });

    const io = req.app.get('io');
    if (io) {
      io.to(`workspace:${existing.workspaceId}`).emit('stagePlot:created', stagePlot);
    }

    res.status(201).json(stagePlot);
  } catch (error) {
    console.error('Error duplicating stage plot:', error);
    res.status(500).json({ error: 'Failed to duplicate stage plot' });
  }
});

export default router;
