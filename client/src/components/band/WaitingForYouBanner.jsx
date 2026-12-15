const MAX_ROWS = 4;

const KINDS = {
  announcement: { icon: '📢', action: 'Read', view: 'announcements', label: 'Announcement' },
  poll: { icon: '🗳️', action: 'Vote', view: 'polls', label: 'Poll' },
  datePoll: { icon: '🗓️', action: 'Answer', view: 'scheduler', label: 'Scheduler' },
};

/**
 * Sidebar list of everything still waiting on the current user: announcements
 * to acknowledge, polls to vote in, Scheduler items to answer. Shown as soon as
 * the workspace loads and sits outside the collapsible sections so it can't be
 * hidden by accident. Each row opens the place where it can be dealt with.
 * Mobile twin: mobile/src/components/WaitingForYouBanner.js.
 */
function WaitingForYouBanner({ items, onOpen }) {
  if (!items || items.length === 0) return null;

  const rows = items.slice(0, MAX_ROWS);
  const extra = items.length - rows.length;

  return (
    <section
      className="mx-3 mb-3 rounded-lg overflow-hidden"
      style={{ background: 'rgba(234,179,8,0.12)', border: '1px solid rgba(234,179,8,0.4)' }}
      aria-label={`Waiting for you: ${items.length} ${items.length === 1 ? 'item' : 'items'}`}
    >
      <div className="flex items-center gap-2 px-3 pt-2 pb-1">
        <span className="text-xs font-bold uppercase tracking-wide text-yellow-400">Waiting for you</span>
        <span className="ml-auto min-w-[1.25rem] text-center text-[11px] font-bold bg-red-500 text-white rounded-full px-1.5 py-0.5">
          {items.length}
        </span>
      </div>
      <ul>
        {rows.map(item => {
          const kind = KINDS[item.type];
          if (!kind) return null;
          return (
            <li key={`${item.type}-${item.id}`}>
              <button
                onClick={() => onOpen?.(kind.view)}
                className="w-full flex items-center gap-2 px-3 py-2 text-left text-xs hover:bg-white/10 transition-colors"
                aria-label={`${kind.label}: ${item.title}${item.from ? `, from ${item.from}` : ''}. ${kind.action}`}
              >
                <span aria-hidden="true" className="flex-shrink-0">{kind.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-white truncate">{item.title}</span>
                  <span className="block text-gray-400 truncate">
                    {kind.label}{item.from ? ` · ${item.from}` : ''}
                  </span>
                </span>
                <span className="flex-shrink-0 font-bold text-yellow-400">{kind.action} →</span>
              </button>
            </li>
          );
        })}
      </ul>
      {extra > 0 && (
        <div className="px-3 pb-2 text-xs text-gray-400">+{extra} more — see the badges in the Band menu</div>
      )}
    </section>
  );
}

export default WaitingForYouBanner;
