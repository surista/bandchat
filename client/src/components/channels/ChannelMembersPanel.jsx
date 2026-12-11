import { useState, useEffect, useRef } from 'react';
import { useSocket } from '../../context/SocketContext';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import ConfirmDialog from '../common/ConfirmDialog';

function ChannelMembersPanel({ channel, workspace, onClose }) {
  const { user } = useAuth();
  const { socket } = useSocket();
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [removeMemberId, setRemoveMemberId] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [addLoading, setAddLoading] = useState(null);
  const searchRef = useRef(null);
  // Public / private. Kept locally so the panel reflects a change as soon as
  // the server confirms it, without waiting for the socket echo.
  const [isPrivate, setIsPrivate] = useState(!!channel.isPrivate);
  const [confirmPrivacy, setConfirmPrivacy] = useState(false);
  const [privacySaving, setPrivacySaving] = useState(false);
  const [privacyError, setPrivacyError] = useState(null);

  const isAdmin = workspace.members?.find(m => m.user.id === user?.id)?.role === 'ADMIN';

  useEffect(() => {
    loadMembers();
  }, [channel.id]);

  useEffect(() => {
    setIsPrivate(!!channel.isPrivate);
  }, [channel.id, channel.isPrivate]);

  useEffect(() => {
    if (!socket) return;

    const handleMemberAdded = ({ channelId, member }) => {
      if (channelId === channel.id) {
        setMembers(prev => {
          if (prev.some(m => m.userId === member.userId)) return prev;
          return [...prev, member];
        });
      }
    };

    const handleMemberRemoved = ({ channelId, userId }) => {
      if (channelId === channel.id) {
        setMembers(prev => prev.filter(m => m.userId !== userId));
      }
    };

    socket.on('channel:member:added', handleMemberAdded);
    socket.on('channel:member:removed', handleMemberRemoved);

    return () => {
      socket.off('channel:member:added', handleMemberAdded);
      socket.off('channel:member:removed', handleMemberRemoved);
    };
  }, [socket, channel.id]);

  useEffect(() => {
    if (showAddMenu && searchRef.current) {
      searchRef.current.focus();
    }
  }, [showAddMenu]);

  const loadMembers = async () => {
    try {
      setError(null);
      const data = await api.getChannel(channel.id);
      setMembers(data.members || []);
    } catch (err) {
      console.error('Failed to load channel members:', err);
      setError(err.message || 'Failed to load members');
    } finally {
      setLoading(false);
    }
  };

  const handleAddMember = async (userId) => {
    setAddLoading(userId);
    try {
      await api.addChannelMember(channel.id, userId);
      setSearchQuery('');
    } catch (err) {
      console.error('Failed to add member:', err);
    } finally {
      setAddLoading(null);
    }
  };

  const handleRemoveMember = async (userId) => {
    try {
      await api.removeChannelMember(channel.id, userId);
      setRemoveMemberId(null);
    } catch (err) {
      console.error('Failed to remove member:', err);
      setRemoveMemberId(null);
    }
  };

  const handleTogglePrivacy = async () => {
    const next = !isPrivate;
    setConfirmPrivacy(false);
    setPrivacySaving(true);
    setPrivacyError(null);
    try {
      const updated = await api.updateChannel(channel.id, { isPrivate: next });
      setIsPrivate(!!updated.isPrivate);
      // Going public adds everyone in the workspace; going private can add
      // the admin who made the change.
      loadMembers();
    } catch (err) {
      setPrivacyError(err.message || 'Could not change the channel');
    } finally {
      setPrivacySaving(false);
    }
  };

  const isGeneral = channel.name === 'general';
  // Removing someone only sticks in a private channel. A public channel is
  // open to the whole workspace, and opening it puts you back on the list.
  const canRemoveMembers = isAdmin && isPrivate && !channel.isDirect;

  const memberUserIds = new Set(members.map(m => m.userId));
  const nonMembers = (workspace.members || []).filter(
    m => !memberUserIds.has(m.user.id)
  );
  const filteredNonMembers = searchQuery.trim()
    ? nonMembers.filter(m =>
        m.user.displayName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        m.user.email?.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : nonMembers;

  return (
    <div className="flex flex-col h-full bg-[var(--color-bg-secondary)] border-l border-[var(--color-border)]">
      {/* Header */}
      <div className="h-14 border-b border-[var(--color-border)] px-4 flex items-center justify-between shrink-0">
        <h3 className="text-[var(--color-text-primary)] font-semibold">Members</h3>
        <button
          onClick={onClose}
          className="text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] p-2 -mr-1 min-w-[44px] min-h-[44px] flex items-center justify-center"
          aria-label="Close members panel"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">
        {/* Who can see this channel */}
        {!channel.isDirect && (
          <div className="p-3 border-b border-[var(--color-border)]">
            <div className="px-2">
              <div className="text-[var(--color-text-primary)] text-sm font-medium">
                {isPrivate ? '🔒 Private channel' : '# Public channel'}
              </div>
              <p className="text-[var(--color-text-muted)] text-xs mt-1">
                {isPrivate
                  ? 'Only the members listed here can see this channel.'
                  : isAdmin && !isGeneral
                    ? 'Everyone in the workspace can see and open this channel. To limit it to certain people, make it private, then remove anyone who shouldn’t be in it.'
                    : 'Everyone in the workspace can see and open this channel.'}
              </p>
              {privacyError && (
                <p className="text-red-400 text-xs mt-1" role="alert">{privacyError}</p>
              )}
            </div>
            {isAdmin && !isGeneral && (
              <button
                onClick={() => setConfirmPrivacy(true)}
                disabled={privacySaving}
                className="mt-2 w-full flex items-center px-2 py-2 min-h-[44px] rounded-lg hover:bg-[var(--color-bg-hover)] text-blue-400 hover:text-blue-300 text-sm disabled:opacity-50"
              >
                {privacySaving ? 'Saving...' : isPrivate ? 'Make public' : 'Make private'}
              </button>
            )}
          </div>
        )}

        {/* Add Members Section */}
        {!channel.isDirect && (
          <div className="p-3 border-b border-[var(--color-border)]">
            {showAddMenu ? (
              <div>
                <input
                  ref={searchRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by name or email..."
                  className="w-full bg-[var(--color-bg-primary)] text-[var(--color-text-primary)] px-3 py-2 rounded-lg text-sm outline-none focus:ring-1 focus:ring-blue-500"
                />
                <div className="mt-2 max-h-48 overflow-y-auto space-y-1">
                  {filteredNonMembers.length === 0 ? (
                    <p className="text-[var(--color-text-muted)] text-sm px-2 py-1">
                      {nonMembers.length === 0
                        ? 'All workspace members are in this channel'
                        : 'No matching members found'}
                    </p>
                  ) : (
                    filteredNonMembers.map((m) => (
                      <button
                        key={m.user.id}
                        onClick={() => handleAddMember(m.user.id)}
                        disabled={addLoading === m.user.id}
                        className="w-full flex items-center gap-2 px-2 py-1.5 rounded hover:bg-[var(--color-bg-hover)] text-left disabled:opacity-50"
                      >
                        <div className="w-7 h-7 rounded-full bg-[var(--color-bg-tertiary)] flex items-center justify-center text-[var(--color-text-primary)] text-xs font-medium shrink-0">
                          {m.user.avatarUrl ? (
                            <img src={m.user.avatarUrl} className="w-7 h-7 rounded-full object-cover" alt="" />
                          ) : (
                            m.user.displayName?.charAt(0).toUpperCase() || '?'
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-[var(--color-text-primary)] text-sm truncate">{m.user.displayName}</div>
                        </div>
                        {addLoading === m.user.id ? (
                          <span className="text-[var(--color-text-muted)] text-xs">Adding...</span>
                        ) : (
                          <svg className="w-4 h-4 text-[var(--color-text-muted)]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                          </svg>
                        )}
                      </button>
                    ))
                  )}
                </div>
                <button
                  onClick={() => { setShowAddMenu(false); setSearchQuery(''); }}
                  className="mt-2 text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] text-sm"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                onClick={() => setShowAddMenu(true)}
                className="w-full flex items-center gap-2 px-2 py-2 rounded-lg hover:bg-[var(--color-bg-hover)] text-blue-400 hover:text-blue-300 text-sm"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
                </svg>
                Add Members
              </button>
            )}
          </div>
        )}

        {/* Members List */}
        {loading ? (
          <div className="p-4 text-[var(--color-text-muted)] text-sm">Loading members...</div>
        ) : error ? (
          <div className="p-4 text-center">
            <p className="text-red-400 text-sm mb-2">{error}</p>
            <button
              onClick={loadMembers}
              className="text-sm text-blue-400 hover:text-blue-300"
            >
              Retry
            </button>
          </div>
        ) : (
          <div className="p-2 space-y-0.5">
            {members.map((member) => {
              const memberUser = member.user;
              if (!memberUser) return null;
              const isCurrentUser = memberUser.id === user?.id;

              return (
                <div
                  key={memberUser.id}
                  className="flex items-center gap-2 px-2 py-1.5 rounded hover:bg-[var(--color-bg-hover)] group"
                >
                  <div className="w-8 h-8 rounded-full bg-[var(--color-bg-tertiary)] flex items-center justify-center text-[var(--color-text-primary)] text-sm font-medium shrink-0">
                    {memberUser.avatarUrl ? (
                      <img src={memberUser.avatarUrl} className="w-8 h-8 rounded-full object-cover" alt="" />
                    ) : (
                      memberUser.displayName?.charAt(0).toUpperCase() || '?'
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <span className="text-[var(--color-text-primary)] text-sm truncate block">
                      {memberUser.displayName}
                      {isCurrentUser && <span className="text-[var(--color-text-muted)] ml-1">(you)</span>}
                    </span>
                  </div>
                  {/* Remove button - admins, private channels only (see canRemoveMembers) */}
                  {canRemoveMembers && !isCurrentUser && (
                    <button
                      onClick={() => setRemoveMemberId(memberUser.id)}
                      className="reveal-on-hover min-w-[44px] min-h-[44px] -my-2 flex items-center justify-center text-[var(--color-text-muted)] hover:text-red-400 p-1"
                      title="Remove from channel"
                      aria-label={`Remove ${memberUser.displayName} from channel`}
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmDialog
        isOpen={removeMemberId !== null}
        title="Remove Member"
        message="Remove this member from the channel?"
        confirmText="Remove"
        confirmVariant="danger"
        onConfirm={() => handleRemoveMember(removeMemberId)}
        onCancel={() => setRemoveMemberId(null)}
      />

      <ConfirmDialog
        isOpen={confirmPrivacy}
        title={isPrivate ? 'Make this channel public?' : 'Make this channel private?'}
        message={isPrivate
          ? 'Everyone in the workspace will be able to see this channel and read its full message history.'
          : `Only the ${members.length} ${members.length === 1 ? 'person' : 'people'} in the member list will be able to see this channel. Everyone else in the workspace loses access straight away. Messages and files are kept.`}
        confirmText={isPrivate ? 'Make public' : 'Make private'}
        onConfirm={handleTogglePrivacy}
        onCancel={() => setConfirmPrivacy(false)}
      />
    </div>
  );
}

export default ChannelMembersPanel;
