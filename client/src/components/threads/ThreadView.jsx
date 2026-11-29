import { useState, useEffect, useRef, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { format } from 'date-fns';
import { useSocket } from '../../context/SocketContext';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import ReactionDisplay from '../messages/ReactionDisplay';
import ReactionPicker from '../messages/ReactionPicker';
import { MessageContent } from '../messages/MessageList';
import ImageLightbox from '../common/ImageLightbox';
import Skeleton from '../common/Skeleton';
import useSwipeGesture from '../../hooks/useSwipeGesture';
import { handleDownload } from '../../utils/download';
import { formatFileSize } from '../../utils/format';
import { MAX_IMAGE_SIZE, MAX_AUDIO_SIZE, isImageFile, isAudioFile, getPastedImages } from '../../utils/fileValidation';
import MemberProfile from '../common/MemberProfile';
import ConfirmDialog from '../common/ConfirmDialog';
import { useToast } from '../../context/ToastContext';
import getInitial from '../../utils/getInitial';
import ContextMenu from '../common/ContextMenu';
import useLongPress from '../../hooks/useLongPress';
import { onActivateKey } from '../../utils/a11y';

function ThreadView({ message, channelId, workspaceId, onClose, onThreadRead, members, onStartDM }) {
  const { user } = useAuth();
  const { socket } = useSocket();
  const toast = useToast();
  const [replies, setReplies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  // Actions menu for the parent message / a reply (long-press on touch, the
  // "…" button for keyboard and screen readers). { messageId, x, y }
  const [actionMenu, setActionMenu] = useState(null);
  // Screen-reader announcement for replies arriving from other people.
  const [liveAnnouncement, setLiveAnnouncement] = useState(null); // { id, text }
  const [content, setContent] = useState('');
  const [sending, setSending] = useState(false);
  const [parentReactions, setParentReactions] = useState(message.reactions || []);
  const [reactionPickerMessageId, setReactionPickerMessageId] = useState(null);
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [previews, setPreviews] = useState([]);
  const [fileError, setFileError] = useState('');
  const [lightboxImage, setLightboxImage] = useState(null);
  const [profileUserId, setProfileUserId] = useState(null);
  const [editingReplyId, setEditingReplyId] = useState(null);
  const [editContent, setEditContent] = useState('');
  const [deleteReplyId, setDeleteReplyId] = useState(null);
  const [searchParams] = useSearchParams();
  // Captured once at mount rather than read reactively: ChannelView clears
  // the shared ?msg= param ~2.5s after it first appears, but loadReplies()
  // below is async and can still be in flight past that point on a slow
  // connection — reading searchParams live would then see null and silently
  // drop the highlight. The id itself never needs to change over this
  // component's lifetime.
  const [highlightMessageId] = useState(() => searchParams.get('msg') || null);
  const [highlightedId, setHighlightedId] = useState(null);
  const repliesEndRef = useRef(null);
  const fileInputRef = useRef(null);
  const replyTextareaRef = useRef(null);
  const editTextareaRef = useRef(null);
  const contentRef = useRef('');

  const wrapReplySelection = useCallback((before, after) => {
    const ta = replyTextareaRef.current;
    if (!ta) return;
    const val = contentRef.current;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const selected = val.slice(start, end);
    const newContent = val.slice(0, start) + before + selected + (after || before) + val.slice(end);
    setContent(newContent);
    contentRef.current = newContent;
    const cursorPos = selected ? start + before.length + selected.length + (after || before).length : start + before.length;
    setTimeout(() => {
      ta.focus();
      ta.setSelectionRange(selected ? start : cursorPos, selected ? start + before.length + selected.length + (after || before).length : cursorPos);
    }, 0);
  }, []);

  const insertReplyLinePrefix = useCallback((prefix) => {
    const ta = replyTextareaRef.current;
    if (!ta) return;
    const val = contentRef.current;
    const start = ta.selectionStart;
    const lineStart = val.lastIndexOf('\n', start - 1) + 1;
    const newContent = val.slice(0, lineStart) + prefix + val.slice(lineStart);
    setContent(newContent);
    contentRef.current = newContent;
    setTimeout(() => { ta.focus(); ta.setSelectionRange(start + prefix.length, start + prefix.length); }, 0);
  }, []);
  const swipeRef = useSwipeGesture({
    onSwipeRight: onClose,
  });

  // Build avatar lookup from workspace members (includes BandMember fallback)
  const memberAvatarMap = new Map();
  if (members) {
    for (const m of members) {
      if (m.user?.avatarUrl) memberAvatarMap.set(m.user.id, m.user.avatarUrl);
    }
  }

  useEffect(() => {
    loadReplies();
    // Mark thread as read on open (only if there are unread replies)
    if (message.unreadReplies > 0) {
      api.markThreadRead(message.id).catch(err => console.warn('markThreadRead failed:', err.message));
      if (onThreadRead) onThreadRead(message.id);
    }
  }, [message.id]);

  useEffect(() => {
    if (socket) {
      socket.on('message:reply', handleNewReply);
      socket.on('message:updated', handleUpdatedReply);
      socket.on('message:deleted', handleDeletedReply);
      socket.on('reaction:added', handleReactionAdded);
      socket.on('reaction:removed', handleReactionRemoved);

      return () => {
        socket.off('message:reply', handleNewReply);
        socket.off('message:updated', handleUpdatedReply);
        socket.off('message:deleted', handleDeletedReply);
        socket.off('reaction:added', handleReactionAdded);
        socket.off('reaction:removed', handleReactionRemoved);
      };
    }
  }, [socket, message.id]);

  const loadReplies = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await api.getReplies(message.id);
      setReplies(data.replies || []);
      // Skip the scroll-to-bottom jump when we're about to scroll to a specific
      // highlighted message instead (e.g. arriving from search or a notification).
      if (!highlightMessageId) scrollToBottom();
    } catch (err) {
      console.error('Failed to load replies:', err);
      // Surface it — an empty list here would read as "No replies yet".
      setLoadError(err.message || 'Failed to load replies');
    } finally {
      setLoading(false);
    }
  };

  // Scroll to and highlight a specific reply (or the parent message) when
  // arriving via a search result or thread-reply notification. Mirrors the
  // equivalent effect in MessageList.jsx. ChannelView owns clearing the
  // ?msg= param a couple seconds after it first appears.
  useEffect(() => {
    if (!highlightMessageId || loading) return;
    if (!/^[a-zA-Z0-9_-]+$/.test(highlightMessageId)) return;
    const timer = setTimeout(() => {
      // Scoped to this panel's own root, not document-wide — the same
      // message can also be rendered in MessageList behind this panel in
      // desktop split view, and an unscoped query could match that copy
      // instead of the row actually inside this thread.
      const el = swipeRef.current?.querySelector(`[data-message-id="${highlightMessageId}"]`);
      if (el) {
        const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
        setHighlightedId(highlightMessageId);
        setTimeout(() => setHighlightedId(null), 2000);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [highlightMessageId, loading]);

  const handleNewReply = ({ parentId, message: newReply }) => {
    if (parentId === message.id) {
      setReplies(prev => [...prev, newReply]);
      scrollToBottom();
      // Mark thread as read when new replies arrive from others
      if (newReply.author.id !== user.id) {
        setLiveAnnouncement({
          id: newReply.id,
          text: `${newReply.author.displayName || 'Someone'} replied: ${newReply.content || 'sent an attachment'}`,
        });
        api.markThreadRead(message.id).catch(err => console.warn('markThreadRead failed:', err.message));
      }
    }
  };

  const handleUpdatedReply = (updatedReply) => {
    setReplies(prev =>
      prev.map(r => (r.id === updatedReply.id ? updatedReply : r))
    );
  };

  const handleDeletedReply = ({ messageId, parentId }) => {
    if (parentId === message.id) {
      setReplies(prev => prev.filter(r => r.id !== messageId));
    }
  };

  const handleReactionAdded = ({ messageId, reaction }) => {
    if (messageId === message.id) {
      // Parent message reaction
      setParentReactions(prev => {
        const exists = prev.some(r => r.id === reaction.id);
        if (!exists) {
          return [...prev, reaction];
        }
        return prev;
      });
    } else {
      // Reply reaction
      setReplies(prev =>
        prev.map(r => {
          if (r.id === messageId) {
            const reactions = r.reactions || [];
            const exists = reactions.some(rx => rx.id === reaction.id);
            if (!exists) {
              return { ...r, reactions: [...reactions, reaction] };
            }
          }
          return r;
        })
      );
    }
  };

  const handleReactionRemoved = ({ messageId, emoji, userId }) => {
    if (messageId === message.id) {
      // Parent message reaction
      setParentReactions(prev =>
        prev.filter(r => !(r.emoji === emoji && r.user.id === userId))
      );
    } else {
      // Reply reaction
      setReplies(prev =>
        prev.map(r => {
          if (r.id === messageId) {
            const reactions = (r.reactions || []).filter(
              rx => !(rx.emoji === emoji && rx.user.id === userId)
            );
            return { ...r, reactions };
          }
          return r;
        })
      );
    }
  };

  const handleAddReaction = async (messageId, emoji) => {
    try {
      await api.addReaction(messageId, emoji);
    } catch (err) {
      console.error('Failed to add reaction:', err);
      toast.error(err.message || 'Failed to add reaction');
    }
    setReactionPickerMessageId(null);
  };

  const handleRemoveReaction = async (messageId, emoji) => {
    try {
      await api.removeReaction(messageId, emoji);
    } catch (err) {
      console.error('Failed to remove reaction:', err);
      toast.error(err.message || 'Failed to remove reaction');
    }
  };

  // Long-press (touch) opens the actions menu for the message under the
  // finger — same event-delegation pattern as MessageList.
  const messageLongPress = useLongPress({
    onLongPress: ({ x, y }) => {
      const el = document.elementFromPoint(x, y);
      const messageId = el?.closest?.('[data-message-id]')?.getAttribute('data-message-id');
      if (messageId) setActionMenu({ messageId, x, y });
    },
  });
  const longPressHandlers = {
    onTouchStart: messageLongPress.onTouchStart,
    onTouchMove: messageLongPress.onTouchMove,
    onTouchEnd: messageLongPress.onTouchEnd,
    onTouchCancel: messageLongPress.onTouchCancel,
  };

  const openActionMenuFromButton = (e, messageId) => {
    e.stopPropagation();
    // Keyboard/assistive activation reports (0,0) — anchor to the button.
    const rect = e.currentTarget.getBoundingClientRect();
    const fromPointer = e.clientX !== 0 || e.clientY !== 0;
    setActionMenu({
      messageId,
      x: fromPointer ? e.clientX : rect.left,
      y: fromPointer ? e.clientY : rect.bottom,
    });
  };

  const handleCopyText = (text) => {
    if (!text) return;
    Promise.resolve()
      .then(() => navigator.clipboard.writeText(text))
      .then(() => toast.success('Text copied'))
      .catch(() => toast.error('Failed to copy text'));
  };

  // Visually hidden until focused; see the matching button in MessageList.
  const actionsButtonClass = "sr-only focus:not-sr-only focus:absolute focus:right-2 focus:top-2 focus:z-20 focus:min-w-[44px] focus:min-h-[44px] focus:flex focus:items-center focus:justify-center focus:rounded focus:bg-[var(--color-bg-tertiary)] focus:text-[var(--color-text-primary)]";

  const handleStartEditReply = (reply) => {
    setEditingReplyId(reply.id);
    setEditContent(reply.content);
  };

  const handleCancelEditReply = () => {
    setEditingReplyId(null);
    setEditContent('');
  };

  const handleSaveEditReply = async () => {
    const trimmed = editContent.trim();
    const original = replies.find(r => r.id === editingReplyId);
    if (!trimmed || trimmed === original?.content) {
      handleCancelEditReply();
      return;
    }
    try {
      const updated = await api.updateMessage(editingReplyId, trimmed);
      setReplies(prev => prev.map(r => (r.id === updated.id ? updated : r)));
    } catch (err) {
      toast.error(err.message || 'Failed to edit message');
      return;
    }
    handleCancelEditReply();
  };

  const handleDeleteReply = async () => {
    const id = deleteReplyId;
    setDeleteReplyId(null);
    if (!id) return;
    try {
      await api.deleteMessage(id);
      setReplies(prev => prev.filter(r => r.id !== id));
    } catch (err) {
      toast.error(err.message || 'Failed to delete message');
    }
  };

  const handleToggleReaction = (messageId, emoji, hasReacted) => {
    if (hasReacted) {
      handleRemoveReaction(messageId, emoji);
    } else {
      handleAddReaction(messageId, emoji);
    }
  };

  const scrollToBottom = () => {
    setTimeout(() => {
      // Respect prefers-reduced-motion: CSS @media query suppresses CSS
      // animations but JS-driven scrollIntoView ignores it without this guard.
      const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      repliesEndRef.current?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
    }, 100);
  };

  const handleFileSelect = (e) => {
    const files = Array.from(e.target.files);
    setFileError('');

    const validFiles = [];
    for (const file of files) {
      const isImage = isImageFile(file);
      const isAudio = isAudioFile(file);

      if (!isImage && !isAudio) {
        setFileError(`File "${file.name}" is not a supported type`);
        continue;
      }

      const maxSize = isAudio ? MAX_AUDIO_SIZE : MAX_IMAGE_SIZE;
      const limitMB = maxSize / (1024 * 1024);
      if (file.size > maxSize) {
        setFileError(`File "${file.name}" exceeds ${limitMB}MB limit`);
        continue;
      }

      validFiles.push(file);
    }

    if (validFiles.length > 0) {
      setSelectedFiles(prev => [...prev, ...validFiles]);

      validFiles.forEach(file => {
        if (isImageFile(file)) {
          const reader = new FileReader();
          reader.onload = (e) => {
            setPreviews(prev => [...prev, {
              name: file.name,
              url: e.target.result,
              size: file.size,
              type: 'image'
            }]);
          };
          reader.readAsDataURL(file);
        } else {
          setPreviews(prev => [...prev, {
            name: file.name,
            url: null,
            size: file.size,
            type: 'audio'
          }]);
        }
      });
    }

    e.target.value = '';
  };

  // Paste an image (screenshot, copied picture) straight into the reply box.
  const handlePaste = (e) => {
    const imageFiles = getPastedImages(e);
    if (imageFiles.length === 0) return;
    e.preventDefault();
    setFileError('');

    const room = Math.max(0, 5 - selectedFiles.length);
    const accepted = [];
    for (const file of imageFiles) {
      if (file.size > MAX_IMAGE_SIZE) {
        setFileError(`Pasted image exceeds ${MAX_IMAGE_SIZE / (1024 * 1024)}MB limit`);
        continue;
      }
      if (accepted.length >= room) {
        setFileError('Maximum 5 files per message');
        break;
      }
      accepted.push(file);
    }
    if (accepted.length === 0) return;

    setSelectedFiles(prev => [...prev, ...accepted]);
    accepted.forEach(file => {
      const reader = new FileReader();
      reader.onload = (e) => {
        setPreviews(prev => [...prev, {
          name: file.name || `pasted-image-${Date.now()}.png`,
          url: e.target.result,
          size: file.size,
          type: 'image'
        }]);
      };
      reader.readAsDataURL(file);
    });
  };

  const removeFile = (index) => {
    setSelectedFiles(prev => prev.filter((_, i) => i !== index));
    setPreviews(prev => prev.filter((_, i) => i !== index));
  };

  const handleSend = async (e) => {
    e.preventDefault();
    if ((!content.trim() && selectedFiles.length === 0) || sending) return;

    setSending(true);
    setFileError('');
    try {
      // Upload files first if any
      let attachments = [];
      if (selectedFiles.length > 0) {
        if (selectedFiles.length === 1) {
          const uploaded = await api.uploadFile(selectedFiles[0], workspaceId);
          attachments = [{ type: uploaded.type, url: uploaded.url, filename: uploaded.filename, size: uploaded.size }];
        } else {
          const result = await api.uploadFiles(selectedFiles, workspaceId);
          attachments = result.files.map(f => ({ type: f.type, url: f.url, filename: f.filename, size: f.size }));
        }
      }

      await api.sendMessage(channelId, content.trim(), message.id, attachments);
      setContent('');
      setSelectedFiles([]);
      setPreviews([]);
    } catch (err) {
      console.error('Failed to send reply:', err);
      setFileError(err.message || 'Failed to send reply');
    } finally {
      setSending(false);
    }
  };

  const formatTime = (date) => format(new Date(date), 'dd-MMM-yyyy, h:mm a');

  // Thread content renders through the same <MessageContent> the channel uses.
  // It previously had a local mentions-only renderer, which meant replies got
  // @mentions but no links, markdown, code blocks or embeds — a URL in a reply
  // was inert plain text. Anything MessageContent needs but a thread doesn't
  // have (channels, blockedDomains, onAddToLibrary, onTogglePreview) is
  // optional there and degrades to the plain-link path.
  const renderThreadContent = (text, msg, isOwn) => {
    if (!text) return null;
    return (
      <MessageContent
        content={text}
        message={msg}
        members={members}
        workspaceId={workspaceId}
        isOwn={isOwn}
        onOpenLightbox={(m, src) => setLightboxImage({ src, alt: 'Shared image' })}
      />
    );
  };

  return (
    <aside
      ref={swipeRef}
      role="complementary"
      aria-label="Thread"
      className="flex flex-col h-full bg-[var(--color-bg-secondary)]"
    >
      {/* Header */}
      <div className="h-14 border-b border-[var(--color-border)] px-4 flex items-center justify-between">
        <h2 className="text-[var(--color-text-primary)] font-semibold">Thread</h2>
        <button
          onClick={onClose}
          className="text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] transition-colors text-xl min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded"
          aria-label="Close thread"
          title="Close thread"
        >
          ×
        </button>
      </div>

      {/* Original Message */}
      <div data-message-id={message.id} {...longPressHandlers} className={`p-4 border-b border-[var(--color-border)] group relative ${highlightedId === message.id ? 'msg-highlight' : ''}`}>
        <button
          type="button"
          className={actionsButtonClass}
          onClick={(e) => openActionMenuFromButton(e, message.id)}
          aria-label="Message actions"
          aria-haspopup="menu"
        >...</button>
        <div className="flex gap-3">
          <div
            className={`w-9 h-9 rounded bg-slack-green flex-shrink-0 flex items-center justify-center text-white font-medium ${message.author?.id ? 'cursor-pointer hover:opacity-80' : ''}`}
            onClick={() => message.author?.id && setProfileUserId(message.author.id)}
            role={message.author?.id ? 'button' : undefined}
            tabIndex={message.author?.id ? 0 : undefined}
            onKeyDown={(e) => {
              if (message.author?.id && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                setProfileUserId(message.author.id);
              }
            }}
            aria-label={message.author?.id ? `View profile of ${message.author.displayName || 'user'}` : undefined}
          >
            {(() => {
              const avatarSrc = message.author?.avatarUrl || (message.author?.id && memberAvatarMap.get(message.author.id));
              return avatarSrc ? (
                <img src={avatarSrc} alt={message.author?.displayName || 'User'} className="w-full h-full rounded object-cover" />
              ) : (
                getInitial(message.author?.displayName || message.removedUserName || 'Deleted User')
              );
            })()}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-baseline gap-2">
              <span
                className={`font-semibold text-[var(--color-text-primary)] ${message.author?.id ? 'cursor-pointer hover:underline' : ''}`}
                onClick={() => message.author?.id && setProfileUserId(message.author.id)}
                role={message.author?.id ? 'button' : undefined}
                tabIndex={message.author?.id ? 0 : undefined}
                onKeyDown={(e) => {
                  if (message.author?.id && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    setProfileUserId(message.author.id);
                  }
                }}
              >
                {message.author?.displayName || message.removedUserName || 'Deleted User'}
              </span>
              <span className="text-xs text-[var(--color-text-muted)]">
                {formatTime(message.createdAt)}
              </span>
            </div>
            <div className="message-content text-[var(--color-text-secondary)] break-words whitespace-pre-wrap">
              {renderThreadContent(message.content, message, message.author?.id === user.id)}
            </div>
            <ReactionDisplay
              reactions={parentReactions}
              currentUserId={user.id}
              onToggleReaction={(emoji, hasReacted) => handleToggleReaction(message.id, emoji, hasReacted)}
            />
          </div>
        </div>
        <div className="mt-2 text-xs text-[var(--color-text-muted)]">
          {replies.length} {replies.length === 1 ? 'reply' : 'replies'}
        </div>
        {/* Reaction button for parent message. Hover/focus toolbar from `sm`
            up; on touch widths the long-press menu (or the "…" button) is
            the way in, mirroring MessageList. */}
        <div className={`absolute right-4 top-4 z-10 hidden sm:block transition-opacity ${reactionPickerMessageId === message.id ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'}`}>
          {reactionPickerMessageId === message.id && (
            <div className="absolute right-0 top-full mt-1 z-10">
              <ReactionPicker
                onSelect={(emoji) => handleAddReaction(message.id, emoji)}
                onClose={() => setReactionPickerMessageId(null)}
              />
            </div>
          )}
          <button
            onClick={() => setReactionPickerMessageId(
              reactionPickerMessageId === message.id ? null : message.id
            )}
            className="p-1.5 bg-[var(--color-bg-tertiary)] hover:bg-[var(--color-bg-secondary)] rounded border border-[var(--color-border)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
            title="Add reaction"
            aria-label="Add reaction"
          >
            😀
          </button>
        </div>
      </div>

      {/* Replies */}
      <div className="flex-1 overflow-y-auto" {...longPressHandlers}>
        {loading ? (
          <div className="p-4">
            {Array.from({length: 3}).map((_, i) => <Skeleton.Message key={i} />)}
          </div>
        ) : loadError ? (
          <div role="alert" className="flex flex-col items-center justify-center gap-3 h-32 px-4 text-center text-sm">
            <p className="text-red-400">Couldn't load replies: {loadError}</p>
            <button type="button" onClick={loadReplies} className="btn btn-secondary">Try again</button>
          </div>
        ) : replies.length === 0 ? (
          <div className="flex items-center justify-center h-32 text-[var(--color-text-muted)] text-sm">
            No replies yet. Start the conversation!
          </div>
        ) : (
          <div className="p-4 space-y-4">
            {replies.map((reply) => (
              <div key={reply.id} data-message-id={reply.id} className={`flex gap-3 group relative px-2 -mx-2 rounded ${highlightedId === reply.id ? 'msg-highlight' : ''}`}>
                {editingReplyId !== reply.id && (
                  <button
                    type="button"
                    className={actionsButtonClass}
                    onClick={(e) => openActionMenuFromButton(e, reply.id)}
                    aria-label="Reply actions"
                    aria-haspopup="menu"
                  >...</button>
                )}
                <div
                  className={`w-8 h-8 rounded bg-slack-green flex-shrink-0 flex items-center justify-center text-white text-sm font-medium ${reply.author?.id ? 'cursor-pointer hover:opacity-80' : ''}`}
                  onClick={() => reply.author?.id && setProfileUserId(reply.author.id)}
                  role={reply.author?.id ? 'button' : undefined}
                  tabIndex={reply.author?.id ? 0 : undefined}
                  onKeyDown={(e) => {
                    if (reply.author?.id && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      setProfileUserId(reply.author.id);
                    }
                  }}
                  aria-label={reply.author?.id ? `View profile of ${reply.author.displayName || 'user'}` : undefined}
                >
                  {(() => {
                    const avatarSrc = reply.author?.avatarUrl || (reply.author?.id && memberAvatarMap.get(reply.author.id));
                    return avatarSrc ? (
                      <img src={avatarSrc} alt={reply.author?.displayName || 'User'} className="w-full h-full rounded object-cover" />
                    ) : (
                      getInitial(reply.author?.displayName || reply.removedUserName || 'Deleted User')
                    );
                  })()}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline gap-2">
                    <span
                      className={`font-semibold text-[var(--color-text-primary)] text-sm ${reply.author?.id ? 'cursor-pointer hover:underline' : ''}`}
                      onClick={() => reply.author?.id && setProfileUserId(reply.author.id)}
                      role={reply.author?.id ? 'button' : undefined}
                      tabIndex={reply.author?.id ? 0 : undefined}
                      onKeyDown={(e) => {
                        if (reply.author?.id && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          setProfileUserId(reply.author.id);
                        }
                      }}
                    >
                      {reply.author?.displayName || reply.removedUserName || 'Deleted User'}
                    </span>
                    <span className="text-xs text-[var(--color-text-muted)]">
                      {formatTime(reply.createdAt)}
                    </span>
                  </div>
                  {editingReplyId === reply.id ? (
                    <div className="mt-1">
                      <textarea
                        ref={(el) => {
                          editTextareaRef.current = el;
                          if (el) {
                            el.style.height = 'auto';
                            el.style.height = el.scrollHeight + 'px';
                          }
                        }}
                        value={editContent}
                        onChange={(e) => {
                          setEditContent(e.target.value);
                          e.target.style.height = 'auto';
                          e.target.style.height = e.target.scrollHeight + 'px';
                        }}
                        className="w-full bg-[var(--color-bg-tertiary)] text-[var(--color-text-primary)] rounded p-2 resize-vertical min-h-[2.5rem] text-sm"
                        rows={1}
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            handleSaveEditReply();
                          }
                          if (e.key === 'Escape') {
                            handleCancelEditReply();
                          }
                        }}
                      />
                      <div className="flex items-center text-xs mt-1 gap-2">
                        <span className="text-[var(--color-text-muted)] flex-1">
                          <kbd className="px-1 bg-[var(--color-bg-tertiary)] rounded">Enter</kbd> save · <kbd className="px-1 bg-[var(--color-bg-tertiary)] rounded">Esc</kbd> cancel
                        </span>
                        <button type="button" onClick={handleCancelEditReply} className="min-h-[44px] min-w-[44px] px-2 md:min-h-0 md:min-w-0 md:px-0 text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]">Cancel</button>
                        <button type="button" onClick={handleSaveEditReply} className="min-h-[44px] min-w-[44px] px-2 md:min-h-0 md:min-w-0 md:px-0 text-slack-blue hover:underline">Save</button>
                      </div>
                    </div>
                  ) : (
                    <div className="message-content text-[var(--color-text-secondary)] text-sm break-words whitespace-pre-wrap">
                      {renderThreadContent(reply.content, reply, reply.author?.id === user.id)}
                      {reply.updatedAt && reply.createdAt && new Date(reply.updatedAt).getTime() - new Date(reply.createdAt).getTime() > 1000 && (
                        <span className="text-xs text-[var(--color-text-muted)] ml-1">(edited)</span>
                      )}
                    </div>
                  )}
                  {/* Attachments */}
                  {reply.attachments?.length > 0 && (
                    <div className="mt-2 space-y-2">
                      {reply.attachments.map((att) => (
                        <div key={att.id}>
                          {att.type === 'IMAGE' && (
                            <div className="relative inline-block group/img">
                              <img
                                src={att.url}
                                alt={att.filename}
                                className="max-w-sm max-h-60 rounded cursor-pointer"
                                loading="lazy"
                                role="button"
                                tabIndex={0}
                                aria-label={`Open image ${att.filename}`}
                                onClick={() => setLightboxImage({ src: att.url, alt: att.filename })}
                                onKeyDown={onActivateKey(() => setLightboxImage({ src: att.url, alt: att.filename }))}
                              />
                              <div className="absolute bottom-2 right-2 opacity-100 sm:opacity-0 sm:group-hover/img:opacity-100 sm:focus-within:opacity-100 transition-opacity">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDownload(att.url, att.filename);
                                  }}
                                  className="bg-gray-900/80 text-white px-2 py-1 rounded text-xs hover:bg-gray-900 flex items-center justify-center gap-1 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0"
                                  title="Download"
                                  aria-label={`Download ${att.filename}`}
                                >
                                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                                  </svg>
                                </button>
                              </div>
                              <div className="text-xs text-[var(--color-text-muted)] mt-1">{att.filename}</div>
                            </div>
                          )}
                          {att.type === 'VIDEO' && (
                            <div className="relative inline-block group/video">
                              <video src={att.url} controls className="max-w-sm rounded" />
                              {/* Top-right, not bottom — the native <video controls>
                                  bar already occupies the bottom edge. */}
                              <div className="absolute top-2 right-2 opacity-100 sm:opacity-0 sm:group-hover/video:opacity-100 sm:focus-within:opacity-100 transition-opacity">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDownload(att.url, att.filename);
                                  }}
                                  className="bg-gray-900/80 text-white px-2 py-1 rounded text-xs hover:bg-gray-900 flex items-center justify-center gap-1 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0"
                                  title="Download"
                                  aria-label={`Download ${att.filename}`}
                                >
                                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                                  </svg>
                                </button>
                              </div>
                            </div>
                          )}
                          {att.type === 'AUDIO' && (
                            <div className="bg-[var(--color-bg-tertiary)] rounded-lg p-2 max-w-sm">
                              <div className="flex items-center gap-2 mb-2">
                                <div className="w-8 h-8 bg-[var(--color-bg-secondary)] rounded flex items-center justify-center flex-shrink-0">
                                  <svg className="w-4 h-4 text-[var(--color-text-secondary)]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3" />
                                  </svg>
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="text-xs text-[var(--color-text-primary)] truncate">{att.filename}</div>
                                </div>
                                <button
                                  onClick={() => handleDownload(att.url, att.filename)}
                                  className="p-1 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] transition-colors"
                                  title="Download"
                                  aria-label={`Download ${att.filename}`}
                                >
                                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                                  </svg>
                                </button>
                              </div>
                              <audio src={att.url} controls preload="none" className="w-full" />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  {/* Reactions */}
                  <ReactionDisplay
                    reactions={reply.reactions}
                    currentUserId={user.id}
                    onToggleReaction={(emoji, hasReacted) => handleToggleReaction(reply.id, emoji, hasReacted)}
                  />
                </div>
                {/* Hover toolbar for reply: react, edit (own), delete (own) */}
                {editingReplyId !== reply.id && (
                  <div className={`absolute right-0 top-0 z-10 hidden sm:flex transition-opacity items-center gap-1 bg-[var(--color-bg-tertiary)] border border-[var(--color-border)] rounded ${reactionPickerMessageId === reply.id ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'}`}>
                    {reactionPickerMessageId === reply.id && (
                      <div className="absolute right-0 top-full mt-1 z-10">
                        <ReactionPicker
                          onSelect={(emoji) => handleAddReaction(reply.id, emoji)}
                          onClose={() => setReactionPickerMessageId(null)}
                        />
                      </div>
                    )}
                    <button
                      onClick={() => setReactionPickerMessageId(
                        reactionPickerMessageId === reply.id ? null : reply.id
                      )}
                      className="p-1 hover:bg-[var(--color-bg-secondary)] rounded text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] text-sm"
                      title="Add reaction"
                      aria-label="Add reaction"
                    >
                      😀
                    </button>
                    {reply.author?.id === user.id && (
                      <>
                        <button
                          onClick={() => handleStartEditReply(reply)}
                          className="p-1 hover:bg-[var(--color-bg-secondary)] rounded text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] text-sm"
                          title="Edit"
                          aria-label="Edit reply"
                        >
                          ✏️
                        </button>
                        <button
                          onClick={() => setDeleteReplyId(reply.id)}
                          className="p-1 hover:bg-[var(--color-bg-secondary)] rounded text-[var(--color-text-secondary)] hover:text-red-400 text-sm"
                          title="Delete"
                          aria-label="Delete reply"
                        >
                          🗑️
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}
            <div ref={repliesEndRef} />
          </div>
        )}
      </div>

      {/* Announces replies from other people to screen readers. A dedicated
          region (rather than aria-live on the list) so loading or editing
          existing replies isn't re-announced. */}
      <div className="sr-only" role="log" aria-live="polite" aria-relevant="additions">
        {liveAnnouncement && <div key={liveAnnouncement.id}>{liveAnnouncement.text}</div>}
      </div>

      {/* Reply Input */}
      <form onSubmit={handleSend} className="p-4 border-t border-[var(--color-border)]">
        {/* File error */}
        {fileError && (
          <div className="mb-2 text-red-400 text-xs">{fileError}</div>
        )}

        {/* File previews */}
        {previews.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            {previews.map((preview, index) => (
              <div
                key={preview.name + '-' + preview.size}
                className="relative bg-[var(--color-bg-tertiary)] rounded p-2 flex items-center gap-2"
              >
                {preview.type === 'audio' ? (
                  <div className="w-10 h-10 bg-[var(--color-bg-secondary)] rounded flex items-center justify-center">
                    <svg className="w-5 h-5 text-[var(--color-text-secondary)]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3" />
                    </svg>
                  </div>
                ) : (
                  <img
                    src={preview.url}
                    alt={preview.name}
                    className="w-10 h-10 object-cover rounded"
                  />
                )}
                <div className="flex flex-col min-w-0">
                  <span className="text-xs text-[var(--color-text-primary)] truncate max-w-[100px]">
                    {preview.name}
                  </span>
                  <span className="text-xs text-[var(--color-text-muted)]">
                    {formatFileSize(preview.size)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => removeFile(index)}
                  // before: pseudo-element extends the hit area to ~44px without growing the badge
                  className="absolute -top-2 -right-2 w-5 h-5 bg-red-500 text-white rounded-full text-xs hover:bg-red-600 flex items-center justify-center before:absolute before:-inset-3 before:content-['']"
                  aria-label={`Remove ${preview.name}`}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="bg-[var(--color-bg-tertiary)] rounded-lg">
          <textarea
            ref={replyTextareaRef}
            value={content}
            onPaste={handlePaste}
            onChange={(e) => { setContent(e.target.value); contentRef.current = e.target.value; }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend(e);
              }
              if ((e.ctrlKey || e.metaKey) && !e.shiftKey) {
                if (e.key === 'b') { e.preventDefault(); wrapReplySelection('**'); }
                if (e.key === 'i') { e.preventDefault(); wrapReplySelection('*'); }
                if (e.key === 'e') { e.preventDefault(); wrapReplySelection('`'); }
              }
              if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'X') {
                e.preventDefault(); wrapReplySelection('~~');
              }
            }}
            placeholder="Reply..."
            className="w-full bg-transparent text-[var(--color-text-primary)] px-4 py-3 resize-none outline-none placeholder-gray-400 text-sm"
            rows={2}
            disabled={sending}
          />
          <div className="flex items-center justify-between px-3 py-2">
            <div className="flex items-center gap-1">
              {/* Formatting toolbar */}
              <div className="hidden md:flex items-center gap-0.5 pr-2 mr-1 border-r border-[var(--color-border)]">
                <button type="button" onClick={() => wrapReplySelection('**')} className="p-1 text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] transition-colors rounded hover:bg-[var(--color-bg-secondary)]" title="Bold (Ctrl+B)" disabled={sending}>
                  <span className="font-bold text-xs w-4 h-4 flex items-center justify-center">B</span>
                </button>
                <button type="button" onClick={() => wrapReplySelection('*')} className="p-1 text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] transition-colors rounded hover:bg-[var(--color-bg-secondary)]" title="Italic (Ctrl+I)" disabled={sending}>
                  <span className="italic text-xs w-4 h-4 flex items-center justify-center">I</span>
                </button>
                <button type="button" onClick={() => wrapReplySelection('~~')} className="p-1 text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] transition-colors rounded hover:bg-[var(--color-bg-secondary)]" title="Strikethrough" disabled={sending}>
                  <span className="line-through text-xs w-4 h-4 flex items-center justify-center">S</span>
                </button>
                <button type="button" onClick={() => wrapReplySelection('`')} className="p-1 text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] transition-colors rounded hover:bg-[var(--color-bg-secondary)]" title="Code (Ctrl+E)" disabled={sending}>
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" /></svg>
                </button>
                <button type="button" onClick={() => insertReplyLinePrefix('> ')} className="p-1 text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] transition-colors rounded hover:bg-[var(--color-bg-secondary)]" title="Quote" disabled={sending}>
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg>
                </button>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,audio/*"
                multiple
                onChange={handleFileSelect}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="p-1.5 text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] transition-colors"
                title="Add file"
                disabled={sending}
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
              </button>
            </div>
            <button
              type="submit"
              disabled={(!content.trim() && selectedFiles.length === 0) || sending}
              className="bg-slack-green text-white px-3 py-1 rounded text-sm font-medium hover:bg-green-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {sending ? '...' : 'Reply'}
            </button>
          </div>
        </div>
      </form>
      {lightboxImage && (
        <ImageLightbox
          src={lightboxImage.src}
          alt={lightboxImage.alt}
          onClose={() => setLightboxImage(null)}
        />
      )}

      {profileUserId && (
        <MemberProfile
          userId={profileUserId}
          workspaceId={workspaceId}
          onClose={() => setProfileUserId(null)}
          onStartDM={profileUserId !== user?.id ? onStartDM : null}
        />
      )}

      {/* Mobile reaction picker (opened from the actions menu) — the inline
          picker lives in the hover toolbar, which is hidden below `sm`. */}
      {reactionPickerMessageId && (
        <div className="sm:hidden fixed inset-0 z-[10000]" role="dialog" aria-modal="true" aria-label="Add reaction">
          <div className="absolute inset-0 bg-black/50" aria-hidden="true" onClick={() => setReactionPickerMessageId(null)} />
          <div className="absolute bottom-0 left-0 right-0 pb-[env(safe-area-inset-bottom)]">
            <ReactionPicker
              onSelect={(emoji) => handleAddReaction(reactionPickerMessageId, emoji)}
              onClose={() => setReactionPickerMessageId(null)}
            />
          </div>
        </div>
      )}

      <ContextMenu
        isOpen={actionMenu !== null}
        position={actionMenu || { x: 0, y: 0 }}
        onClose={() => setActionMenu(null)}
        items={(() => {
          const id = actionMenu?.messageId;
          if (!id) return [];
          const isParent = id === message.id;
          const target = isParent ? message : replies.find(r => r.id === id);
          if (!target) return [];
          const isOwnReply = !isParent && target.author?.id === user.id;
          return [
            { label: 'Add Reaction', icon: '😀', onClick: () => setReactionPickerMessageId(id) },
            { label: 'Copy Text', icon: '📋', onClick: () => handleCopyText(target.content), show: !!target.content },
            { divider: true, label: 'divider', onClick: () => {}, show: isOwnReply },
            { label: 'Edit Reply', icon: '✏️', onClick: () => handleStartEditReply(target), show: isOwnReply },
            { label: 'Delete Reply', icon: '🗑️', variant: 'danger', onClick: () => setDeleteReplyId(id), show: isOwnReply },
          ];
        })()}
      />

      <ConfirmDialog
        isOpen={deleteReplyId !== null}
        title="Delete Reply"
        message="Are you sure you want to delete this reply? This cannot be undone."
        confirmText="Delete"
        confirmVariant="danger"
        onConfirm={handleDeleteReply}
        onCancel={() => setDeleteReplyId(null)}
      />
    </aside>
  );
}

export default ThreadView;
