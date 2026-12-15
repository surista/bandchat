import { useState, useEffect, useCallback } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useSocket } from '../context/SocketContext';
import api from '../services/api';

const EMPTY = { items: [], counts: { announcements: 0, polls: 0, datePolls: 0 } };

// Every socket event that can add or clear something waiting on this user.
const EVENTS = [
  'announcement:created', 'announcement:updated', 'announcement:acknowledged', 'announcement:deleted',
  'poll:created', 'poll:voted', 'poll:closed', 'poll:deleted',
  'datePoll:created', 'datePoll:updated', 'datePoll:deleted',
  'connect',
];

/**
 * Announcements to acknowledge, polls to vote in and Scheduler items to answer
 * for the current user in one workspace. The server decides what counts
 * (GET /workspaces/:id/waiting); this just keeps the answer fresh.
 * Web twin: client/src/hooks/useWaitingItems.js.
 */
export default function useWaitingItems(workspaceId) {
  const { socket } = useSocket();
  const [waiting, setWaiting] = useState(EMPTY);

  const load = useCallback(() => {
    if (!workspaceId) return;
    api.getWaitingItems(workspaceId)
      .then(data => setWaiting({ items: data?.items || [], counts: { ...EMPTY.counts, ...data?.counts } }))
      .catch(() => {});
  }, [workspaceId]);

  // On open, and again whenever the user comes back to the screen (e.g. after
  // voting or acknowledging somewhere else).
  useFocusEffect(load);

  useEffect(() => {
    if (!socket) return;
    EVENTS.forEach(e => socket.on(e, load));
    return () => EVENTS.forEach(e => socket.off(e, load));
  }, [socket, load]);

  return waiting;
}
