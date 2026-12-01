import { useState, useEffect, useCallback } from 'react';
import { useSocket } from '../../context/SocketContext';
import api from '../../services/api';

/**
 * Sidebar reminder: open Scheduler items the current user has not answered.
 * Shown as soon as the workspace loads (i.e. on login) and stays until they
 * answer or the item is closed. Mobile twin: components/SchedulerPendingBanner.js.
 */
function SchedulerPendingBanner({ workspaceId, onOpen }) {
  const { socket } = useSocket();
  const [pending, setPending] = useState([]);

  const load = useCallback(() => {
    api.getPendingDatePolls(workspaceId).then(setPending).catch(() => {});
  }, [workspaceId]);

  useEffect(() => {
    setPending([]);
    load();
  }, [load]);

  // Any change to a date poll (new one, my answer, closed, deleted) can change
  // what is pending, so just re-ask. Also re-ask after a reconnect.
  useEffect(() => {
    if (!socket) return;
    const events = ['datePoll:created', 'datePoll:updated', 'datePoll:deleted', 'connect'];
    events.forEach(e => socket.on(e, load));
    return () => events.forEach(e => socket.off(e, load));
  }, [socket, load]);

  if (pending.length === 0) return null;

  const first = pending[0];
  const proposer = first.createdBy?.displayName || first.removedCreatorName;
  return (
    <button
      onClick={onOpen}
      className="mx-3 mb-3 px-3 py-2 rounded-lg text-left transition-colors hover:brightness-110 block w-[calc(100%-1.5rem)]"
      style={{ background: 'rgba(234,179,8,0.15)', border: '1px solid rgba(234,179,8,0.4)' }}
      aria-label={`${pending.length === 1 ? `"${first.title}" needs` : `${pending.length} scheduler items need`} your answer. Open Scheduler`}
    >
      <div className="flex items-center gap-2 text-xs">
        <span aria-hidden="true">🗓️</span>
        <span className="font-semibold text-white truncate">
          {pending.length === 1 ? first.title : `${pending.length} dates to answer`}
        </span>
        <span className="ml-auto flex-shrink-0 font-bold text-yellow-400">Answer →</span>
      </div>
      <div className="mt-0.5 text-xs text-gray-400 truncate">
        {pending.length === 1
          ? `${proposer ? `${proposer} is asking` : 'Someone is asking'} which dates work for you`
          : pending.map(p => p.title).join(' · ')}
      </div>
    </button>
  );
}

export default SchedulerPendingBanner;
