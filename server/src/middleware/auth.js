import jwt from 'jsonwebtoken';
import prisma from '../lib/prisma.js';

export const authenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'No token provided' });
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });

    // Use raw query to bypass soft-delete middleware — we need to check deletedAt ourselves
    const user = await prisma.user.findFirst({
      where: { id: decoded.userId, deletedAt: null },
      select: {
        id: true,
        email: true,
        displayName: true,
        avatarUrl: true,
        isSystemAdmin: true
      }
    });

    if (!user) {
      return res.status(401).json({ error: 'Account has been deleted' });
    }

    req.user = user;
    next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError') {
      return res.status(401).json({ error: 'Invalid token' });
    }
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Token expired' });
    }
    return res.status(500).json({ error: 'Authentication failed' });
  }
};

export const isWorkspaceMember = async (req, res, next) => {
  try {
    const { workspaceId } = req.params;
    const userId = req.user.id;

    // WorkspaceMember isn't covered by the soft-delete middleware, so the
    // workspace's own deletedAt has to be checked here -- otherwise members
    // keep full access to a deleted workspace for its 30-day grace period.
    const membership = await prisma.workspaceMember.findFirst({
      where: { userId, workspaceId, workspace: { deletedAt: null } }
    });

    if (!membership) {
      return res.status(403).json({ error: 'Not a member of this workspace' });
    }

    req.workspaceMembership = membership;
    next();
  } catch (error) {
    return res.status(500).json({ error: 'Authorization failed' });
  }
};

export const isWorkspaceAdmin = async (req, res, next) => {
  try {
    const { workspaceId } = req.params;
    const userId = req.user.id;

    // WorkspaceMember isn't covered by the soft-delete middleware, so the
    // workspace's own deletedAt has to be checked here -- otherwise members
    // keep full access to a deleted workspace for its 30-day grace period.
    const membership = await prisma.workspaceMember.findFirst({
      where: { userId, workspaceId, workspace: { deletedAt: null } }
    });

    if (!membership || membership.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Admin access required' });
    }

    req.workspaceMembership = membership;
    next();
  } catch (error) {
    return res.status(500).json({ error: 'Authorization failed' });
  }
};

export const isChannelMember = async (req, res, next) => {
  try {
    const { channelId } = req.params;
    const userId = req.user.id;

    const channel = await prisma.channel.findUnique({
      where: { id: channelId },
      include: {
        members: {
          where: { userId }
        }
      }
    });

    if (!channel) {
      return res.status(404).json({ error: 'Channel not found' });
    }

    // For public channels, just check workspace membership
    if (!channel.isPrivate) {
      const workspaceMembership = await prisma.workspaceMember.findUnique({
        where: {
          userId_workspaceId: { userId, workspaceId: channel.workspaceId }
        }
      });

      if (!workspaceMembership) {
        return res.status(403).json({ error: 'Not a member of this workspace' });
      }
    } else {
      // For private channels, check channel membership
      if (channel.members.length === 0) {
        return res.status(403).json({ error: 'Not a member of this channel' });
      }
    }

    req.channel = channel;
    next();
  } catch (error) {
    return res.status(500).json({ error: 'Authorization failed' });
  }
};

export const isSystemAdmin = (req, res, next) => {
  if (!req.user?.isSystemAdmin) {
    return res.status(403).json({ error: 'System admin access required' });
  }
  next();
};
