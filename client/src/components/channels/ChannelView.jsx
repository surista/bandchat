/**
 * @fileoverview Channel view component for displaying and sending messages.
 * Handles real-time message updates, typing indicators, and reactions.
 */

import { useState, useEffect, useRef, useLayoutEffect, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useSocket } from '../../context/SocketContext';
import { useAuth } from '../../context/AuthContext';
import useIsAdmin from '../../hooks/useIsAdmin';
import api from '../../services/api';
import MessageList from '../messages/MessageList';
import MessageInput from '../messages/MessageInput';
import ChannelMembersPanel from './ChannelMembersPanel';
import PinnedMessagesPanel from './PinnedMessagesPanel';
import { isEncoreMarker, ENCORE_DISPLAY } from '../../utils/setlistDuration';
import Skeleton from '../common/Skeleton';
import MemberProfile from '../common/MemberProfile';
import SlashCommandPicker from '../messages/SlashCommandPicker';
import useOnlineStatus from '../../hooks/useOnlineStatus';
import { useToast } from '../../context/ToastContext';
import { useEscapeToClose, useDialogFocus } from '../../hooks/useModalStack';
import { onActivateKey } from '../../utils/a11y';

/**
 * Main channel view component displaying messages and input.
 * Manages Socket.IO subscriptions for real-time updates.
 *
 * @param {Object} props
 * @param {Object} props.channel - Channel object with id, name, description, isDirect, isPrivate
 * @param {Object} props.workspace - Current workspace with members array
 * @param {function} props.onOpenThread - Callback when user clicks to open a thread
 * @param {function} props.onUpdateUnread - Callback to update unread count (called with 0 on channel select)
 */
function ChannelView({ channel, workspace, onOpenThread, onUpdateUnread, onChannelRead, openThreadId, onOpenSearch, onStartDM, onMuteChannel, onAddToLibrary, channels, onSelectChannel, onSplitRight, handlesDeepLinks = true }) {
  const { user } = useAuth();
  const { socket, joinChannel, startTyping, stopTyping, presenceMap } = useSocket();
  const isOnline = useOnlineStatus();
  const toast = useToast();
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState(null);
  // Set while the loaded list is an anchored window (a jump to an older
  // message) that doesn't reach the present yet. Mirrored in refs because
  // the socket handlers are registered once and read them through closures.
  // While set: newer pages load on scroll-down, live messages are held back
  // (appending them would sit after a silent gap) and merged in once the
  // window catches up, and a "Jump to latest" button is shown.
  const [hasNewer, setHasNewerState] = useState(false);
  const hasNewerRef = useRef(false);
  const newerCursorRef = useRef(null);
  const heldNewMessagesRef = useRef([]);
  const [loadingNewer, setLoadingNewer] = useState(false);
  const loadingNewerRef = useRef(false);
  // Bumped whenever the message list is replaced wholesale (anchored jump,
  // jump to latest) so an in-flight page fetch for the OLD list is dropped
  // instead of being spliced onto the new, unrelated one.
  const listGenerationRef = useRef(0);
  const setWindowEdge = useCallback((more, cursor = null) => {
    hasNewerRef.current = !!more;
    newerCursorRef.current = more ? cursor : null;
    if (!more) heldNewMessagesRef.current = [];
    setHasNewerState(!!more);
  }, []);
  // Same-channel deep-link re-target: MessageList's highlight effect must
  // not look for the target until the anchored window has actually loaded
  // (it used to fire at a fixed 300ms, find nothing, and toast an error).
  // landedHighlightId keeps the target alive after ?msg= is cleared from the
  // URL at 2.5s, in case the fetch took longer than that.
  const [aroundLoadingFor, setAroundLoadingFor] = useState(null);
  const [landedHighlightId, setLandedHighlightId] = useState(null);
  useEffect(() => {
    if (!landedHighlightId) return;
    const t = setTimeout(() => setLandedHighlightId(null), 2500);
    return () => clearTimeout(t);
  }, [landedHighlightId]);
  const [typingUsers, setTypingUsers] = useState([]);
  const [shouldScrollToBottom, setShouldScrollToBottom] = useState(false);
  const [showMembers, setShowMembers] = useState(false);
  const [pinnedMessages, setPinnedMessages] = useState([]);
  const [showPinned, setShowPinned] = useState(false);
  const [savedMessageIds, setSavedMessageIds] = useState(new Set());
  const [profileUserId, setProfileUserId] = useState(null);
  const [editingDescription, setEditingDescription] = useState(false);
  const [descriptionDraft, setDescriptionDraft] = useState('');
  const [slashCommandType, setSlashCommandType] = useState(null);
  const [showSetlistPicker, setShowSetlistPicker] = useState(false);
  // Side panels / popover: Escape closes the topmost one; focus moves into a
  // panel when it opens and back to its trigger when it closes.
  const membersPanelRef = useRef(null);
  const pinnedPanelRef = useRef(null);
  useEscapeToClose(showMembers, () => setShowMembers(false));
  useEscapeToClose(showPinned, () => setShowPinned(false));
  useEscapeToClose(showSetlistPicker, () => setShowSetlistPicker(false));
  useDialogFocus(showMembers, membersPanelRef);
  useDialogFocus(showPinned, pinnedPanelRef);
  // Screen-reader announcement for messages arriving from other people.
  const [liveAnnouncement, setLiveAnnouncement] = useState(null); // { id, text }
  const [setlistPickerList, setSetlistPickerList] = useState([]);
  const [loadError, setLoadError] = useState(null);
  const [setlistExpanded, setSetlistExpanded] = useState(false);
  const [setlistSongs, setSetlistSongs] = useState(null);
  const isAdmin = useIsAdmin(workspace);
  const [searchParams, setSearchParams] = useSearchParams();
  // Only the primary pane acts on ?msg= / ?thread= deep links. A split-view
  // pane sees the same URL, and handling it there too fired a duplicate
  // /around fetch and could consume ?thread= before the main pane did.
  const highlightMessageId = (handlesDeepLinks && searchParams.get('msg')) || null;
  const autoOpenThreadId = (handlesDeepLinks && searchParams.get('thread')) || null;

  // Clear the msg param after reading so it doesn't persist on navigation
  useEffect(() => {
    if (highlightMessageId) {
      // Remove msg param from URL without navigation
      const timer = setTimeout(() => {
        setSearchParams(prev => {
          const next = new URLSearchParams(prev);
          next.delete('msg');
          return next;
        }, { replace: true });
      }, 2500);
      return () => clearTimeout(timer);
    }
  }, [highlightMessageId, setSearchParams]);

  // Auto-open thread view when arriving from a thread-reply notification or
  // an Activity/All Messages click (both set ?thread=<parentId>). Waits for
  // the initial message page to load, then resolves the parent message
  // object and calls onOpenThread once. Keyed per autoOpenThreadId (not a
  // plain boolean latch) so a SECOND thread-reply click while staying on the
  // same channel still opens — a plain latch set true on the first click
  // would silently block every click after it for the rest of the channel
  // mount. The msg= param is preserved so ThreadView can scroll to/highlight
  // the specific reply within the thread.
  const threadAutoOpenedForRef = useRef(null);
  // The reply a search result/notification pointed at never appears in this
  // top-level message list (only its parent does) — once the thread panel
  // has claimed it, suppress MessageList's own highlight-seek for the same
  // id so it doesn't show a confusing "not in current view" toast right
  // after successfully opening the thread.
  const [highlightClaimedByThread, setHighlightClaimedByThread] = useState(null);
  useEffect(() => {
    if (!autoOpenThreadId || loading) return;
    if (threadAutoOpenedForRef.current === autoOpenThreadId) return;
    threadAutoOpenedForRef.current = autoOpenThreadId;

    const openParent = (parent) => {
      setHighlightClaimedByThread(highlightMessageId);
      onOpenThread?.(parent);
      setSearchParams(prev => {
        const next = new URLSearchParams(prev);
        next.delete('thread');
        return next;
      }, { replace: true });
    };

    // Fast path: the parent is a top-level message and already in the
    // currently-loaded page.
    const loadedParent = messages.find(m => m.id === autoOpenThreadId);
    if (loadedParent) {
      openParent(loadedParent);
      return;
    }

    // Fallback: an older thread whose parent isn't in the loaded page (the
    // channel message list only paginates top-level messages, and this
    // effect used to just silently give up here). Fetch the parent directly
    // by id instead — getReplies() was built for exactly this case.
    // Deliberately NOT cancelled by effect re-runs: the latch above means a
    // re-run (any socket message changes `messages`) would never retry, so
    // cancelling here silently dropped the thread open in busy channels.
    // Only drop the result if a different thread target has since taken over.
    const targetId = autoOpenThreadId;
    api.getReplies(targetId).then(data => {
      if (threadAutoOpenedForRef.current !== targetId) return;
      if (data?.parent) {
        openParent(data.parent);
      } else {
        toast.info('That thread could not be opened — the message may have been deleted.');
      }
    }).catch(() => {
      if (threadAutoOpenedForRef.current !== targetId) return;
      toast.info('That thread could not be opened — the message may have been deleted.');
    });
  }, [autoOpenThreadId, messages, loading, onOpenThread, setSearchParams, toast, highlightMessageId]);

  const lastReadAtRef = useRef(null);
  const firstUnreadMessageIdRef = useRef(null);
  const stickToBottomRef = useRef(false);
  // Tracks which `${channelId}:${highlightMessageId}` pair has already had an
  // anchored-fetch attempt (successful or not), whether that happened inside
  // the channel-init effect below or the same-channel re-target effect
  // further down. Prevents double-fetching and lets the latter effect know
  // whether init() already handled the current target.
  const highlightHandledRef = useRef(null);
  const descriptionSavedRef = useRef(false);
  const messagesEndRef = useRef(null);
  const messagesContainerRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const typingTimersRef = useRef({});
  const channelIdRef = useRef(channel.id);
  channelIdRef.current = channel.id;
  const userIdRef = useRef(user.id);
  userIdRef.current = user.id;
  const openThreadIdRef = useRef(openThreadId);
  openThreadIdRef.current = openThreadId;

  useEffect(() => {
    // Capture lastRead before marking channel as read
    lastReadAtRef.current = channel.lastRead || null;
    setSetlistExpanded(false);
    setSetlistSongs(null);

    // Immediately clear the unread badge when channel is selected
    onUpdateUnread(0);

    // Dismiss any push notifications for this channel
    if (navigator.serviceWorker?.controller) {
      navigator.serviceWorker.controller.postMessage({ type: 'DISMISS_CHANNEL_NOTIFICATIONS', channelId: channel.id });
      navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_BADGE' });
    }

    let cancelled = false;

    // Load messages FIRST, then join socket room to prevent race condition.
    // This ensures no gap between the API snapshot and socket subscription
    // where messages could be lost.
    let usedAround = false;
    const init = async () => {
      setLoading(true);
      try {
        // A deep link (search result, thread-reply notification, in-message
        // link) may point at a message far older than the latest page. Try
        // to load a window anchored around it first; fall back to the
        // normal latest-page load if it's not found (e.g. deleted, or the
        // link is stale) so the channel still opens.
        let data = null;
        if (highlightMessageId) {
          highlightHandledRef.current = `${channel.id}:${highlightMessageId}`;
          try {
            const around = await api.getMessagesAround(channel.id, highlightMessageId);
            data = {
              messages: around.messages,
              hasMore: around.hasMoreBefore,
              nextCursor: around.beforeCursor,
              hasNewer: around.hasMoreAfter,
              newerCursor: around.afterCursor,
            };
            usedAround = true;
          } catch {
            // Fall through to the normal load below.
          }
        }
        if (!data) {
          data = await api.getMessages(channel.id);
        }
        if (cancelled) return;
        listGenerationRef.current++;
        setMessages(data.messages);
        setHasMore(data.hasMore);
        setNextCursor(data.nextCursor);
        setWindowEdge(!!data.hasNewer, data.newerCursor);

        // If there's a legitimate first-unread message (and no explicit deep
        // link — e.g. a search result or thread-reply notification — is
        // already directing scroll elsewhere), jump straight there instead
        // of forcing scroll-to-bottom. That's what clicking a channel with
        // an unread badge should do. Falls back to bottom when everything's
        // already read.
        let unreadTarget = null;
        if (!highlightMessageId && lastReadAtRef.current) {
          const lastReadTime = new Date(lastReadAtRef.current).getTime();
          unreadTarget = data.messages.find(m =>
            m.author?.id !== user.id && new Date(m.createdAt).getTime() > lastReadTime
          ) || null;
        }
        firstUnreadMessageIdRef.current = unreadTarget?.id || null;
        // Establish "bottom" (most recent) as the baseline position so the
        // channel can never open stranded at the top. When there's a first
        // unread message, MessageList scrolls up to it on top of this baseline;
        // if that scroll can't locate the element for any reason, we're left at
        // the most recent message — exactly "first unread, otherwise most
        // recent." Skipped when we loaded an anchored window around a deep
        // link instead of the latest page — MessageList's highlight effect
        // positions the view there instead, and bottom isn't even in the
        // loaded window.
        setShouldScrollToBottom(!usedAround);

        // Mark channel as read BEFORE joining socket room so any new messages
        // that arrive after join will correctly be "after" the read timestamp
        try {
          await api.markChannelRead(channel.id);
          onChannelRead?.(channel.id);
        } catch (err) {
          console.error('Failed to mark channel as read:', err);
        }

        // Join socket room after mark-read completes
        if (!cancelled) joinChannel(channel.id);
      } catch (err) {
        if (!cancelled) {
          console.error('Failed to load messages:', err);
          setLoadError('Could not load messages. Please try again.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
          // Baseline bottom scroll after React paints the messages. When
          // there's a first-unread target, MessageList's scroll-to effect runs
          // afterward and moves up to it; if it can't find the element we stay
          // here at the most recent message. Skipped entirely when we loaded
          // an anchored window (usedAround) — "bottom" of that window isn't a
          // meaningful position, and it would otherwise flash there briefly
          // before MessageList's highlight effect corrects it.
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              if (!cancelled && !usedAround && messagesContainerRef.current) {
                messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
              }
            });
          });
        }
      }
    };

    init();
    loadPinnedMessages();
    loadSavedMessageIds();

    return () => {
      cancelled = true;
      // Deliberately no leaveChannel() here. The server joins every channel
      // room on connect, and message:new / message:reply go only to those
      // rooms — leaving when the view switched channels stopped the sidebar's
      // unread badges for every channel visited this session until the next
      // reconnect.
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
    };
  }, [channel.id]);

  // Handles a message deep link (search result, Activity/All Messages click)
  // that points at a channel the user is ALREADY viewing. The init effect
  // above is keyed only on channel.id, so it never re-runs in that case --
  // without this, clicking a different message in the same open channel did
  // nothing, since nothing re-fetched and MessageList's own highlight effect
  // only ever searches whatever page is already loaded.
  useEffect(() => {
    if (!highlightMessageId || loading) return;
    const key = `${channel.id}:${highlightMessageId}`;
    if (highlightHandledRef.current === key) return;
    highlightHandledRef.current = key;
    if (messages.some(m => m.id === highlightMessageId)) return; // already loaded

    // Not cancelled on effect cleanup: ?msg= is cleared from the URL at
    // 2.5s, which re-runs this effect and would otherwise throw away a slow
    // fetch. Superseded results are dropped via the handled-key check.
    const targetId = highlightMessageId;
    const chId = channel.id;
    setLandedHighlightId(null);
    setAroundLoadingFor(targetId);
    api.getMessagesAround(chId, targetId).then(around => {
      if (chId !== channelIdRef.current || highlightHandledRef.current !== key) return;
      listGenerationRef.current++;
      setMessages(around.messages);
      setHasMore(around.hasMoreBefore);
      setNextCursor(around.beforeCursor);
      setWindowEdge(around.hasMoreAfter, around.afterCursor);
      setLandedHighlightId(targetId);
    }).catch(() => {
      // Leave messages as-is; handing the target to MessageList lets its
      // highlight effect show the "not in current view" toast.
      if (highlightHandledRef.current === key) setLandedHighlightId(targetId);
    }).finally(() => {
      setAroundLoadingFor(cur => (cur === targetId ? null : cur));
    });
    // `messages` is read above but deliberately not a dependency -- it
    // changes on every socket event, and the highlightHandledRef guard above
    // already ensures this effect's actual fetch only ever runs once per
    // (channel, highlightMessageId) pair.
    // eslint-disable-next-line
  }, [highlightMessageId, channel.id, loading]);

  // Scroll to bottom after messages are rendered (useLayoutEffect runs
  // synchronously before paint, so the user never sees an unscrolled state)
  useLayoutEffect(() => {
    if (shouldScrollToBottom && !loading && messagesContainerRef.current) {
      messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
      setShouldScrollToBottom(false);
    }
  }, [shouldScrollToBottom, messages, loading]);

  // Stay pinned to the latest message while content below the fold is still
  // growing. Images, YouTube thumbnails and link previews have no reserved
  // height and load after the initial scroll-to-bottom, which left the view
  // short of the newest message. While the user is at the bottom, any growth
  // re-pins; scrolling up releases it.
  useEffect(() => {
    const container = messagesContainerRef.current;
    if (!container || loading || typeof ResizeObserver === 'undefined') return undefined;
    const atBottom = () =>
      !hasNewerRef.current &&
      container.scrollHeight - container.scrollTop - container.clientHeight < 80;
    // Opening on a first-unread message scrolls away from the bottom a moment
    // later; don't fight that.
    stickToBottomRef.current = !firstUnreadMessageIdRef.current && atBottom();
    const onScroll = () => { stickToBottomRef.current = atBottom(); };
    container.addEventListener('scroll', onScroll, { passive: true });
    const observer = new ResizeObserver(() => {
      if (stickToBottomRef.current) container.scrollTop = container.scrollHeight;
    });
    Array.from(container.children).forEach(child => observer.observe(child));
    return () => {
      container.removeEventListener('scroll', onScroll);
      observer.disconnect();
    };
  }, [channel.id, loading]);

  // Re-join channel room and refresh messages on socket reconnection
  // (server loses room memberships, and messages sent during disconnect are missed)
  useEffect(() => {
    if (socket) {
      const handleReconnect = () => {
        const chId = channelIdRef.current;
        joinChannel(chId);
        // Viewing an anchored older window: don't yank the user back to the
        // latest page. Anything missed during the disconnect is newer than
        // the window and arrives via forward pagination / Jump to latest.
        if (hasNewerRef.current) return;
        // Re-fetch messages to catch anything missed during disconnect
        api.getMessages(chId).then(data => {
          if (chId === channelIdRef.current) {
            setMessages(data.messages);
            setHasMore(data.hasMore);
            setNextCursor(data.nextCursor);
          }
        }).catch(err => console.warn('Failed to refresh messages on reconnect:', err.message));
      };
      socket.on('connect', handleReconnect);
      return () => socket.off('connect', handleReconnect);
    }
  }, [socket]);

  useEffect(() => {
    if (socket) {
      socket.on('message:new', handleNewMessage);
      socket.on('message:updated', handleUpdatedMessage);
      socket.on('message:deleted', handleDeletedMessage);
      socket.on('message:reply', handleNewReply);
      socket.on('typing:start', handleTypingStart);
      socket.on('typing:stop', handleTypingStop);
      socket.on('reaction:added', handleReactionAdded);
      socket.on('reaction:removed', handleReactionRemoved);
      socket.on('message:pinned', handleMessagePinned);
      socket.on('message:unpinned', handleMessageUnpinned);

      return () => {
        socket.off('message:new', handleNewMessage);
        socket.off('message:updated', handleUpdatedMessage);
        socket.off('message:deleted', handleDeletedMessage);
        socket.off('message:reply', handleNewReply);
        socket.off('typing:start', handleTypingStart);
        socket.off('typing:stop', handleTypingStop);
        socket.off('reaction:added', handleReactionAdded);
        socket.off('reaction:removed', handleReactionRemoved);
        socket.off('message:pinned', handleMessagePinned);
        socket.off('message:unpinned', handleMessageUnpinned);
        Object.values(typingTimersRef.current).forEach(clearTimeout);
        typingTimersRef.current = {};
      };
    }
  }, [socket]);

  const [loadingMore, setLoadingMore] = useState(false);
  const sentinelRef = useRef(null);
  // Synchronous in-flight guard. `loadingMore` is React state and `setState`
  // is async — fast scrolls can fire 2–5 scroll/observer callbacks before
  // React commits the `true`, all passing the `!loadingMore` check and firing
  // duplicate fetches with the same cursor. The ref flips synchronously so
  // only the first wins.
  const loadingMoreRef = useRef(false);

  const loadMoreMessages = useCallback(async () => {
    if (!hasMore || !nextCursor || loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);

    const container = messagesContainerRef.current;
    const prevScrollHeight = container?.scrollHeight || 0;
    const generation = listGenerationRef.current;

    try {
      const data = await api.getMessages(channel.id, nextCursor);
      // The list was replaced (e.g. a same-channel jump) while this page was
      // in flight -- its cursor belongs to the old list, so drop it.
      if (generation !== listGenerationRef.current) return;
      setMessages(prev => {
        // Defensive de-dupe: even with the ref guard, a server retry or out-of-order
        // socket arrival could attempt to insert an id we already have.
        const existing = new Set(prev.map(m => m.id));
        const fresh = data.messages.filter(m => !existing.has(m.id));
        return [...fresh, ...prev];
      });
      setHasMore(data.hasMore);
      setNextCursor(data.nextCursor);

      // Restore scroll position after prepending
      requestAnimationFrame(() => {
        if (container) {
          container.scrollTop = container.scrollHeight - prevScrollHeight;
        }
      });
    } catch (err) {
      console.error('Failed to load more messages:', err);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [hasMore, nextCursor, channel.id]);

  // Forward pagination from an anchored window toward the present.
  const loadNewerMessages = useCallback(async () => {
    if (!hasNewerRef.current || !newerCursorRef.current || loadingNewerRef.current) return;
    loadingNewerRef.current = true;
    setLoadingNewer(true);
    const generation = listGenerationRef.current;
    const chId = channel.id;
    try {
      const data = await api.getMessagesAround(chId, newerCursorRef.current, 50, { side: 'after' });
      if (generation !== listGenerationRef.current || chId !== channelIdRef.current) return;
      // Reached the present: fold in live messages held back meanwhile.
      const held = data.hasMoreAfter ? [] : heldNewMessagesRef.current;
      setMessages(prev => {
        const seen = new Set(prev.map(m => m.id));
        const fresh = [...data.messages, ...held].filter(m => {
          if (seen.has(m.id)) return false;
          seen.add(m.id);
          return true;
        });
        if (held.length > 0) fresh.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
        return fresh.length > 0 ? [...prev, ...fresh] : prev;
      });
      setWindowEdge(data.hasMoreAfter, data.afterCursor);
    } catch (err) {
      // "Jump to latest" stays visible as the recovery path.
      console.error('Failed to load newer messages:', err);
    } finally {
      loadingNewerRef.current = false;
      setLoadingNewer(false);
    }
  }, [channel.id, setWindowEdge]);

  // Leave an anchored window and reload the channel's latest page.
  const jumpToLatest = useCallback(async () => {
    const chId = channel.id;
    try {
      const data = await api.getMessages(chId);
      if (chId !== channelIdRef.current) return;
      listGenerationRef.current++;
      setMessages(data.messages);
      setHasMore(data.hasMore);
      setNextCursor(data.nextCursor);
      setWindowEdge(false);
      setShouldScrollToBottom(true);
    } catch (err) {
      console.error('Failed to load latest messages:', err);
      toast.error('Could not load the latest messages');
    }
  }, [channel.id, setWindowEdge, toast]);

  // IntersectionObserver for infinite scroll. Belt-and-suspenders: the observer
  // is the primary trigger, but we also attach a scroll listener that fires
  // loadMoreMessages when the user reaches the top of the container. The
  // observer-only approach was unreliable in production — single-fire on
  // initial entry, no retry on subsequent scroll-to-top events.
  useEffect(() => {
    const sentinel = sentinelRef.current;
    const container = messagesContainerRef.current;
    if (!container) return;

    let observer = null;
    if (sentinel) {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries[0].isIntersecting && hasMore && !loadingMoreRef.current) {
            loadMoreMessages();
          }
        },
        { root: container, threshold: 0.1 }
      );
      observer.observe(sentinel);
    }

    const onScroll = () => {
      if (container.scrollTop < 100 && hasMore && !loadingMoreRef.current) {
        loadMoreMessages();
      }
      if (hasNewerRef.current && !loadingNewerRef.current &&
          container.scrollHeight - container.scrollTop - container.clientHeight < 200) {
        loadNewerMessages();
      }
    };
    container.addEventListener('scroll', onScroll, { passive: true });

    return () => {
      if (observer) observer.disconnect();
      container.removeEventListener('scroll', onScroll);
    };
  }, [hasMore, loadMoreMessages, loadNewerMessages]);

  const loadPinnedMessages = async () => {
    try {
      const chId = channelIdRef.current;
      const data = await api.getPinnedMessages(chId);
      if (chId === channelIdRef.current) {
        setPinnedMessages(data);
      }
    } catch (err) {
      console.error('Failed to load pinned messages:', err);
    }
  };

  const handleNewMessage = (message) => {
    if (message.channelId === channelIdRef.current) {
      if (hasNewerRef.current) {
        // Anchored older window: hold it until forward pagination reaches
        // the present (see loadNewerMessages) instead of appending it after
        // a gap of not-yet-loaded messages.
        if (!heldNewMessagesRef.current.some(m => m.id === message.id)) {
          heldNewMessagesRef.current.push(message);
        }
        return;
      }
      setMessages(prev => {
        // Deduplicate: if message already exists (e.g., from API response), skip
        if (prev.some(m => m.id === message.id)) {
          return prev;
        }

        // Check if this is confirming an optimistic message we sent
        const optimisticIndex = prev.findIndex(
          m => m.pending && m.author?.id === message.author?.id && m.content === message.content
        );

        if (optimisticIndex !== -1) {
          // Replace optimistic message with real one
          const updated = [...prev];
          updated[optimisticIndex] = message;
          return updated;
        }

        // New message from someone else (or no matching optimistic)
        return [...prev, message];
      });

      // Only auto-scroll if user is near bottom (within 100px) or sent the message themselves
      const container = messagesContainerRef.current;
      const isNearBottom = container &&
        (container.scrollHeight - container.scrollTop - container.clientHeight < 100);
      if (isNearBottom || message.author?.id === userIdRef.current) {
        scrollToBottom();
      }

      // Mark as read if it's not our message
      if (message.author?.id !== userIdRef.current) {
        setLiveAnnouncement({
          id: message.id,
          text: `${message.author?.displayName || 'Someone'}: ${message.content || 'sent an attachment'}`,
        });
        const readChannelId = channelIdRef.current;
        api.markChannelRead(readChannelId).then(() => onChannelRead?.(readChannelId)).catch(() => {});
      }
    }
  };

  const handleUpdatedMessage = (message) => {
    setMessages(prev =>
      prev.map(m => (m.id === message.id ? message : m))
    );
  };

  const handleDeletedMessage = ({ messageId }) => {
    setMessages(prev => prev.filter(m => m.id !== messageId));
  };

  const handleNewReply = ({ parentId, message: reply }) => {
    setMessages(prev =>
      prev.map(m =>
        m.id === parentId
          ? {
              ...m,
              _count: { replies: (m._count?.replies || 0) + 1 },
              unreadReplies: (reply.author?.id !== userIdRef.current && openThreadIdRef.current !== parentId)
                ? (m.unreadReplies || 0) + 1
                : m.unreadReplies || 0
            }
          : m
      )
    );
  };

  const handleTypingStart = ({ channelId, user: typingUser }) => {
    if (channelId === channelIdRef.current && typingUser.id !== userIdRef.current) {
      setTypingUsers(prev => {
        if (!prev.find(u => u.id === typingUser.id)) {
          return [...prev, typingUser];
        }
        return prev;
      });
      // Auto-clear after 5 seconds if no typing:stop received
      clearTimeout(typingTimersRef.current[typingUser.id]);
      typingTimersRef.current[typingUser.id] = setTimeout(() => {
        setTypingUsers(prev => prev.filter(u => u.id !== typingUser.id));
        delete typingTimersRef.current[typingUser.id];
      }, 5000);
    }
  };

  const handleTypingStop = ({ channelId, userId }) => {
    if (channelId === channelIdRef.current) {
      clearTimeout(typingTimersRef.current[userId]);
      delete typingTimersRef.current[userId];
      setTypingUsers(prev => prev.filter(u => u.id !== userId));
    }
  };

  const handleReactionAdded = ({ messageId, reaction }) => {
    setMessages(prev =>
      prev.map(m => {
        if (m.id === messageId) {
          const reactions = m.reactions || [];
          // Check if this exact reaction already exists
          const exists = reactions.some(r => r.id === reaction.id);
          if (!exists) {
            return { ...m, reactions: [...reactions, reaction] };
          }
        }
        return m;
      })
    );
  };

  const handleReactionRemoved = ({ messageId, emoji, userId }) => {
    setMessages(prev =>
      prev.map(m => {
        if (m.id === messageId) {
          const reactions = (m.reactions || []).filter(
            r => !(r.emoji === emoji && r.user.id === userId)
          );
          return { ...m, reactions };
        }
        return m;
      })
    );
  };

  const handleMessagePinned = (pinnedMessage) => {
    if (pinnedMessage.message?.channelId === channelIdRef.current || pinnedMessage.channelId === channelIdRef.current) {
      setPinnedMessages(prev => {
        // Avoid duplicates
        if (prev.some(p => p.id === pinnedMessage.id)) return prev;
        return [pinnedMessage, ...prev];
      });
    }
  };

  const handleMessageUnpinned = ({ messageId, channelId }) => {
    if (channelId === channelIdRef.current) {
      setPinnedMessages(prev => prev.filter(p => p.messageId !== messageId));
    }
  };

  const handlePinMessage = async (messageId) => {
    try {
      await api.pinMessage(messageId);
    } catch (err) {
      console.error('Failed to pin message:', err);
      toast.error('Failed to pin message');
    }
  };

  const handleUnpinMessage = async (messageId) => {
    try {
      await api.unpinMessage(messageId);
    } catch (err) {
      console.error('Failed to unpin message:', err);
      toast.error('Failed to unpin message');
    }
  };

  const pinnedMessageIds = useMemo(() => new Set(pinnedMessages.map(p => p.messageId)), [pinnedMessages]);

  const loadSavedMessageIds = async () => {
    try {
      const data = await api.getSavedMessages(channel.workspaceId);
      setSavedMessageIds(new Set(data.map(s => s.messageId)));
    } catch (err) {
      console.error('Failed to load saved messages:', err);
    }
  };

  const handleSaveMessage = async (messageId) => {
    try {
      await api.saveMessage(messageId);
      setSavedMessageIds(prev => new Set([...prev, messageId]));
    } catch (err) {
      console.error('Failed to save message:', err);
      toast.error('Failed to save message');
    }
  };

  const handleUnsaveMessage = async (messageId) => {
    try {
      await api.unsaveMessage(messageId);
      setSavedMessageIds(prev => {
        const next = new Set(prev);
        next.delete(messageId);
        return next;
      });
    } catch (err) {
      console.error('Failed to unsave message:', err);
      toast.error('Failed to unsave message');
    }
  };

  const scrollToBottom = (instant = false) => {
    // Use requestAnimationFrame to ensure DOM is updated
    requestAnimationFrame(() => {
      if (messagesContainerRef.current) {
        const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        if (instant || reduced) {
          messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
        } else {
          messagesContainerRef.current.scrollTo({
            top: messagesContainerRef.current.scrollHeight,
            behavior: 'smooth'
          });
        }
      }
    });
  };

  const handleSendMessage = async (content, files = []) => {
    // Sending from an anchored older window: go back to the present first so
    // the new message lands after the real latest message, not after a gap.
    if (hasNewerRef.current) {
      await jumpToLatest();
      if (hasNewerRef.current) setWindowEdge(false);
    }
    // Build optimistic attachments from local files (show preview before upload)
    const optimisticAttachments = files.map((file, i) => ({
      id: `temp-att-${Date.now()}-${i}`,
      type: file.type.startsWith('image/') ? 'IMAGE' : file.type.startsWith('audio/') ? 'AUDIO' : file.type.startsWith('video/') ? 'VIDEO' : 'DOCUMENT',
      url: file.type.startsWith('image/') ? URL.createObjectURL(file) : null,
      filename: file.name,
      size: file.size,
      pending: true
    }));

    // Create optimistic message immediately for instant feedback
    const optimisticMessage = {
      id: `temp-${Date.now()}`,
      content: content || '',
      channelId: channel.id,
      author: {
        id: user.id,
        displayName: user.displayName,
        avatarUrl: user.avatarUrl
      },
      attachments: optimisticAttachments,
      reactions: [],
      createdAt: new Date().toISOString(),
      pending: true,
      _count: { replies: 0 }
    };

    // Add optimistic message to UI immediately
    if (content || files.length > 0) {
      setMessages(prev => [...prev, optimisticMessage]);
      scrollToBottom();
    }

    try {
      let attachments = null;

      // Upload files if any
      if (files.length > 0) {
        const uploadPromises = files.map(file => api.uploadFile(file, channel.workspaceId));
        const uploadedFiles = await Promise.all(uploadPromises);
        attachments = uploadedFiles.map(file => ({
          type: file.type,
          url: file.url,
          filename: file.filename,
          size: file.size,
          ...(file.thumbnailUrl && { thumbnailUrl: file.thumbnailUrl }),
          ...(file.width && { width: file.width }),
          ...(file.height && { height: file.height })
        }));
      }

      // Send message with attachments — use API response to replace optimistic message
      // directly instead of relying solely on socket event (which can be missed)
      const savedMessage = await api.sendMessage(channel.id, content || '', null, attachments);
      setMessages(prev => prev.map(m =>
        m.id === optimisticMessage.id ? savedMessage : m
      ));

      // Revoke object URLs to free memory
      optimisticAttachments.forEach(a => {
        if (a.url?.startsWith('blob:')) URL.revokeObjectURL(a.url);
      });
    } catch (err) {
      // Remove optimistic message on error
      setMessages(prev => prev.filter(m => m.id !== optimisticMessage.id));
      // Revoke object URLs on error too
      optimisticAttachments.forEach(a => {
        if (a.url?.startsWith('blob:')) URL.revokeObjectURL(a.url);
      });
      console.error('Failed to send message:', err);
      throw err; // Re-throw to show error in MessageInput
    }
  };

  const handleTyping = () => {
    startTyping(channelIdRef.current);

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    typingTimeoutRef.current = setTimeout(() => {
      stopTyping(channelIdRef.current);
    }, 2000);
  };

  const handleEditMessage = async (messageId, content) => {
    try {
      await api.updateMessage(messageId, content);
      return true;
    } catch (err) {
      console.error('Failed to edit message:', err);
      toast.error(err.message || 'Failed to edit message');
      // Tell MessageList to stay in edit mode and keep the draft.
      return false;
    }
  };

  const handleDeleteMessage = async (messageId) => {
    try {
      await api.deleteMessage(messageId);
    } catch (err) {
      console.error('Failed to delete message:', err);
      toast.error('Failed to delete message');
    }
  };

  const handleTogglePreview = async (messageId) => {
    try {
      await api.toggleMessagePreview(messageId);
    } catch (err) {
      console.error('Failed to toggle preview:', err);
    }
  };

  const handleOpenThread = (message) => {
    // Clear local unread state for this thread
    setMessages(prev =>
      prev.map(m => m.id === message.id ? { ...m, unreadReplies: 0 } : m)
    );
    onOpenThread(message);
  };

  const handleAddReaction = async (messageId, emoji) => {
    try {
      await api.addReaction(messageId, emoji);
    } catch (err) {
      console.error('Failed to add reaction:', err);
      toast.error('Failed to add reaction');
    }
  };

  const handleRemoveReaction = async (messageId, emoji) => {
    try {
      await api.removeReaction(messageId, emoji);
    } catch (err) {
      console.error('Failed to remove reaction:', err);
      toast.error('Failed to remove reaction');
    }
  };

  return (
    <>
    <div className="flex-1 flex flex-col bg-[var(--color-bg-secondary)] min-h-0">
      {/* Channel Header */}
      <div className="h-14 border-b border-[var(--color-border)] px-4 flex items-center shrink-0">
        {channel.isDirect ? (
          <>
            <div className="relative mr-2 flex-shrink-0">
              <div className="w-8 h-8 rounded-full bg-[var(--color-bg-tertiary)] flex items-center justify-center text-[var(--color-text-primary)] font-medium">
                {channel.otherMembers?.[0]?.displayName?.charAt(0).toUpperCase() || '?'}
              </div>
              {channel.otherMembers?.[0]?.id && (
                <span className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[var(--color-bg-secondary)] ${
                  presenceMap[channel.otherMembers[0].id] === 'online' ? 'bg-green-500' :
                  presenceMap[channel.otherMembers[0].id] === 'away' ? 'bg-yellow-500' :
                  'bg-gray-500'
                }`} />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-[var(--color-text-primary)] font-semibold leading-tight truncate">
                {channel.otherMembers?.map(m => m.displayName).join(', ') || 'Direct Message'}
              </h2>
              {channel.otherMembers?.[0]?.id && presenceMap[channel.otherMembers[0].id] === 'online' && (
                <span className="text-xs text-green-500">Active</span>
              )}
              {channel.otherMembers?.[0]?.id && presenceMap[channel.otherMembers[0].id] === 'away' && (
                <span className="text-xs text-yellow-500">Away</span>
              )}
            </div>
          </>
        ) : (
          <>
            <span className="text-[var(--color-text-muted)] mr-2">
              {channel.isPrivate ? '🔒' : '#'}
            </span>
            <h2 className="text-[var(--color-text-primary)] font-semibold truncate min-w-0">{channel.name}</h2>
            {editingDescription ? (
              <input
                autoFocus
                className="ml-4 text-sm bg-[var(--color-bg-tertiary)] text-[var(--color-text-primary)] border border-[var(--color-border)] rounded px-2 py-0.5 hidden md:inline-block flex-1 max-w-xs"
                value={descriptionDraft}
                onChange={(e) => setDescriptionDraft(e.target.value)}
                onKeyDown={async (e) => {
                  if (e.key === 'Enter') {
                    descriptionSavedRef.current = true;
                    try {
                      await api.updateChannel(channel.id, { description: descriptionDraft || null });
                      toast.success('Topic updated');
                    } catch (err) {
                      toast.error('Failed to update topic');
                    }
                    setEditingDescription(false);
                  } else if (e.key === 'Escape') {
                    descriptionSavedRef.current = true;
                    setEditingDescription(false);
                  }
                }}
                onBlur={async () => {
                  if (descriptionSavedRef.current) {
                    descriptionSavedRef.current = false;
                    return;
                  }
                  try {
                    await api.updateChannel(channel.id, { description: descriptionDraft || null });
                    toast.success('Topic updated');
                  } catch (err) {
                    toast.error('Failed to update topic');
                  }
                  setEditingDescription(false);
                }}
                placeholder="Add a topic..."
                maxLength={200}
              />
            ) : (
              <span
                className={`ml-4 text-[var(--color-text-muted)] text-sm truncate hidden md:inline ${isAdmin ? 'cursor-pointer hover:text-[var(--color-text-secondary)]' : ''}`}
                onClick={isAdmin ? () => { setDescriptionDraft(channel.description || ''); setEditingDescription(true); } : undefined}
                {...(isAdmin ? {
                  role: 'button',
                  tabIndex: 0,
                  'aria-label': channel.description ? `Edit topic: ${channel.description}` : 'Add a topic',
                  onKeyDown: onActivateKey(() => { setDescriptionDraft(channel.description || ''); setEditingDescription(true); }),
                } : {})}
              >
                {channel.description || (isAdmin ? 'Add a topic...' : '')}
              </span>
            )}
          </>
        )}
        <div className="ml-auto flex items-center gap-1 flex-shrink-0">
          <button
            onClick={async () => {
              const newMuted = !channel.muted;
              try {
                await api.muteChannel(channel.id, newMuted);
                onMuteChannel?.(channel.id, newMuted);
              } catch (err) {
                if (import.meta.env.DEV) console.error('Failed to toggle mute:', err);
                toast.error(err.message || `Failed to ${newMuted ? 'mute' : 'unmute'} channel`);
              }
            }}
            className={`p-2.5 min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded hover:bg-[var(--color-bg-tertiary)] transition-colors ${channel.muted ? 'text-yellow-500' : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]'}`}
            title={channel.muted ? 'Unmute channel' : 'Mute channel'}
            aria-label={channel.muted ? 'Unmute channel' : 'Mute channel'}
          >
            {channel.muted ? (
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />
              </svg>
            ) : (
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072M18.364 5.636a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
              </svg>
            )}
          </button>
          {onOpenSearch && (
            <button
              onClick={onOpenSearch}
              className="p-2.5 min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded hover:bg-[var(--color-bg-tertiary)] transition-colors text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] !hidden md:!inline-flex"
              title="Search messages"
              aria-label="Search messages"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </button>
          )}
          <button
            onClick={() => setShowPinned(prev => !prev)}
            className={`p-2.5 min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded hover:bg-[var(--color-bg-tertiary)] transition-colors relative ${showPinned ? 'text-[var(--color-text-primary)] bg-[var(--color-bg-tertiary)]' : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]'}`}
            title="Pinned messages"
            aria-label="Pinned messages"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" />
            </svg>
            {pinnedMessages.length > 0 && (
              <span className="absolute -top-1 -right-1 bg-blue-500 text-white text-xs rounded-full w-4 h-4 flex items-center justify-center font-medium">
                {pinnedMessages.length}
              </span>
            )}
          </button>
          {!channel.isDirect && (
            <div className="relative">
              <button
                onClick={async () => {
                  if (showSetlistPicker) {
                    setShowSetlistPicker(false);
                    return;
                  }
                  try {
                    const data = await api.getSetlists(workspace.id);
                    setSetlistPickerList(data);
                  } catch (e) {
                    console.error('Failed to load setlists for picker:', e);
                    // Don't open an empty picker that reads as "No setlists yet"
                    toast.error(e.message || 'Failed to load setlists');
                    return;
                  }
                  setShowSetlistPicker(true);
                }}
                className={`p-2.5 min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded hover:bg-[var(--color-bg-tertiary)] transition-colors ${showSetlistPicker ? 'text-[var(--color-text-primary)] bg-[var(--color-bg-tertiary)]' : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]'}`}
                title="Pin a setlist"
                aria-label="Pin a setlist"
              >
                <span className="text-base">📋</span>
              </button>
              {showSetlistPicker && (
                <>
                <div className="fixed inset-0 z-40" onClick={() => setShowSetlistPicker(false)} />
                <div className="absolute right-0 top-full mt-1 w-64 bg-[var(--color-modal-bg)] border border-[var(--color-border)] rounded-lg shadow-xl z-50 py-1 max-h-64 overflow-y-auto">
                  {setlistPickerList.length === 0 ? (
                    <div className="px-3 py-2 text-sm text-[var(--color-text-muted)]">No setlists yet</div>
                  ) : (
                    setlistPickerList.map(s => (
                      <button
                        key={s.id}
                        onClick={async () => {
                          try {
                            await api.pinSetlist(channel.id, s.id);
                          } catch (e) {
                            console.error('Failed to pin setlist:', e);
                            toast.error(e.message || 'Failed to pin setlist');
                          }
                          setShowSetlistPicker(false);
                        }}
                        className="w-full text-left px-3 py-2 text-sm hover:bg-[var(--color-bg-tertiary)] text-[var(--color-text-primary)] flex items-center justify-between"
                      >
                        <span className="truncate">{s.name}</span>
                        {channel.pinnedSetlistId === s.id && (
                          <span className="text-green-400 text-xs ml-2">pinned</span>
                        )}
                      </button>
                    ))
                  )}
                </div>
                </>
              )}
            </div>
          )}
          <button
            onClick={() => setShowMembers(prev => !prev)}
            className={`p-2.5 min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded hover:bg-[var(--color-bg-tertiary)] transition-colors ${showMembers ? 'text-[var(--color-text-primary)] bg-[var(--color-bg-tertiary)]' : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]'}`}
            title="Members"
            aria-label="Members"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197m13.5-9a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0z" />
            </svg>
          </button>
          {onSplitRight && (
            <button
              onClick={onSplitRight}
              className="p-2.5 min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded hover:bg-[var(--color-bg-tertiary)] transition-colors text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] !hidden lg:!inline-flex"
              title="Open in split view (pin this channel to the right pane)"
              aria-label="Open in split view"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 4v16M4 4h16v16H4z" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {/* Offline Banner */}
      {!isOnline && (
        <div className="offline-banner px-4 py-2 text-center text-sm flex items-center justify-center gap-2">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 5.636a9 9 0 010 12.728M5.636 18.364a9 9 0 010-12.728m2.828 9.9a5 5 0 010-7.072m7.072 0a5 5 0 010 7.072" />
          </svg>
          You're offline — showing cached messages
        </div>
      )}

      {/* Pinned Setlist Banner — expandable */}
      {channel.pinnedSetlist && (
        <div className="bg-[var(--color-bg-tertiary)] border-b border-[var(--color-border)]">
          <div className="px-4 py-2 flex items-center justify-between">
            <button
              className="flex items-center gap-2 text-sm flex-1 text-left"
              aria-expanded={setlistExpanded}
              onClick={async () => {
                if (!setlistExpanded && !setlistSongs) {
                  try {
                    const data = await api.getSetlist(channel.pinnedSetlist.id);
                    setSetlistSongs(data.songs || []);
                  } catch (e) {
                    console.error('Failed to load pinned setlist songs:', e);
                    // Stay collapsed rather than showing a perpetual "Loading..."
                    toast.error(e.message || 'Failed to load setlist songs');
                    return;
                  }
                }
                setSetlistExpanded(prev => !prev);
              }}
            >
              <span className="text-[var(--color-text-muted)] text-xs">{setlistExpanded ? '▼' : '▶'}</span>
              <span className="text-[var(--color-text-muted)]">📋</span>
              <span className="font-medium text-[var(--color-text-primary)]">{channel.pinnedSetlist.name}</span>
              <span className="text-[var(--color-text-muted)]">
                {channel.pinnedSetlist._count?.songs || 0}{' '}
                {channel.pinnedSetlist._count?.songs === 1 ? 'song' : 'songs'}
              </span>
            </button>
            {isAdmin && (
              <button
                onClick={async () => {
                  try {
                    await api.unpinSetlist(channel.id);
                    setSetlistExpanded(false);
                    setSetlistSongs(null);
                  } catch (e) {
                    console.error('Failed to unpin setlist:', e);
                    toast.error(e.message || 'Failed to unpin setlist');
                  }
                }}
                className="text-xs text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] ml-2"
                title="Unpin setlist"
              >
                Unpin
              </button>
            )}
          </div>
          {setlistExpanded && (
            <div className="px-4 pb-3 max-h-64 overflow-y-auto">
              {!setlistSongs ? (
                <div className="text-sm text-[var(--color-text-muted)] py-1">Loading...</div>
              ) : setlistSongs.length === 0 ? (
                <div className="text-sm text-[var(--color-text-muted)] py-1">No songs in this setlist</div>
              ) : (
                <div className="space-y-0.5">
                  {(() => {
                    let setNumber = 1;
                    let songIndex = 0;
                    // Check if there are any SET_BREAK items
                    const hasSetBreaks = setlistSongs.some(ss => ss.type === 'SET_BREAK');
                    return setlistSongs.map((ss) => {
                      if (ss.type === 'SET_BREAK') {
                        setNumber++;
                        songIndex = 0;
                        return (
                          <div key={ss.id} className="my-2 border-t border-[var(--color-border)]" />
                        );
                      }
                      // The encore divider is not an entry: no number, and the
                      // songs after it carry on counting.
                      if (isEncoreMarker(ss)) {
                        return (
                          <div key={ss.id} className="py-1 text-center text-sm text-purple-300 italic">{ENCORE_DISPLAY}</div>
                        );
                      }
                      songIndex++;
                      // Show "Set 1" header before the first song if there are set breaks
                      const showSetHeader = hasSetBreaks && songIndex === 1;
                      return (
                        <div key={ss.id}>
                          {showSetHeader && (
                            <div className={`flex items-center gap-2 py-1.5 ${setNumber > 1 ? '' : ''}`}>
                              <span className="text-xs font-semibold text-green-400 uppercase tracking-wider">Set {setNumber}</span>
                            </div>
                          )}
                          <div className="flex items-center gap-2 text-sm py-1 px-2 rounded hover:bg-[var(--color-bg-secondary)]">
                            <span className="text-[var(--color-text-muted)] w-5 text-right text-xs">{songIndex}</span>
                            {ss.type === 'MC' ? (
                              <span className="text-yellow-400 italic">{ss.label || 'MC Break'}</span>
                            ) : ss.song ? (
                              <>
                                <span className="text-[var(--color-text-primary)]">{ss.song.shortName || ss.song.title}</span>
                                {ss.song.artist && <span className="text-[var(--color-text-muted)] text-xs">— {ss.song.artist}</span>}
                                {ss.song.key && <span className="text-purple-400 text-xs ml-auto">{ss.song.key}</span>}
                                {ss.song.bpm && <span className="text-blue-400 text-xs">{ss.song.bpm}</span>}
                              </>
                            ) : (
                              <span className="text-[var(--color-text-muted)] italic">{ss.label || 'Unknown'}</span>
                            )}
                          </div>
                        </div>
                      );
                    });
                  })()}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Messages */}
      <div ref={messagesContainerRef} className="flex-1 overflow-y-auto overflow-x-hidden">
        {loadError && messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center px-4">
            <div className="text-4xl mb-3">💬</div>
            <p className="text-[var(--color-text-muted)] mb-3">{loadError}</p>
            <button onClick={() => { setLoadError(null); setLoading(true); }} className="text-sm text-[var(--color-primary)] hover:underline">Try again</button>
          </div>
        ) : loading ? (
          <div className="px-4 py-2">
            {Array.from({length: 8}).map((_, i) => <Skeleton.Message key={i} />)}
          </div>
        ) : (
          <>
            {hasMore && (
              <div ref={sentinelRef} className="text-center py-2">
                {loadingMore && (
                  <div className="flex items-center justify-center gap-2 text-[var(--color-text-muted)] text-sm py-2">
                    <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                    Loading...
                  </div>
                )}
              </div>
            )}
            <MessageList
              messages={messages}
              currentUser={user}
              onOpenThread={handleOpenThread}
              onEditMessage={handleEditMessage}
              onDeleteMessage={handleDeleteMessage}
              onAddReaction={handleAddReaction}
              onRemoveReaction={handleRemoveReaction}
              onPinMessage={handlePinMessage}
              onUnpinMessage={handleUnpinMessage}
              pinnedMessageIds={pinnedMessageIds}
              onSaveMessage={handleSaveMessage}
              onUnsaveMessage={handleUnsaveMessage}
              savedMessageIds={savedMessageIds}
              lastReadAt={lastReadAtRef.current}
              members={workspace?.members || []}
              onAvatarClick={setProfileUserId}
              onAddToLibrary={onAddToLibrary}
              onTogglePreview={handleTogglePreview}
              workspaceId={workspace?.id}
              channels={channels}
              onSelectChannel={onSelectChannel}
              highlightMessageId={(() => {
                if (aroundLoadingFor) return null;
                const target = highlightMessageId || landedHighlightId;
                return target !== highlightClaimedByThread ? target : null;
              })()}
              scrollToMessageId={firstUnreadMessageIdRef.current}
            />
            {hasNewer && (
              <div className="sticky bottom-3 flex justify-center pointer-events-none py-2">
                <button
                  type="button"
                  onClick={jumpToLatest}
                  className="pointer-events-auto inline-flex items-center gap-2 rounded-full px-4 py-2 min-h-[44px] text-sm font-medium shadow-lg bg-[var(--color-primary)] text-white hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[var(--color-primary)]"
                >
                  {loadingNewer ? 'Loading newer messages…' : 'Jump to latest'}
                  <svg aria-hidden="true" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                  </svg>
                </button>
              </div>
            )}
            <div ref={messagesEndRef} />
          </>
        )}
      </div>

      {/* Announces messages from other people to screen readers. A dedicated
          region rather than aria-live on the message list: the list also
          changes when older pages load, messages are edited, or reactions
          land, and none of that should be read out. */}
      <div className="sr-only" role="log" aria-live="polite" aria-relevant="additions">
        {liveAnnouncement && <div key={liveAnnouncement.id}>{liveAnnouncement.text}</div>}
      </div>

      {/* Typing Indicator — the live wrapper stays mounted so its content
          appearing is announced; the dots are decorative. */}
      <div role="status" aria-live="polite">
        {typingUsers.length > 0 && (
          <div className="px-4 py-2 text-[var(--color-text-muted)] text-sm">
            <span className="inline-flex items-center gap-1" aria-hidden="true">
              <span className="typing-dot w-1.5 h-1.5 bg-[var(--color-text-muted)] rounded-full" />
              <span className="typing-dot w-1.5 h-1.5 bg-[var(--color-text-muted)] rounded-full" />
              <span className="typing-dot w-1.5 h-1.5 bg-[var(--color-text-muted)] rounded-full" />
            </span>
            <span className="ml-2">
              {typingUsers.map(u => u.displayName).join(', ')}{' '}
              {typingUsers.length === 1 ? 'is' : 'are'} typing...
            </span>
          </div>
        )}
      </div>

      {/* Message Input */}
      <MessageInput
        channelName={channel.isDirect
          ? channel.otherMembers?.map(m => m.displayName).join(', ') || 'Direct Message'
          : channel.name
        }
        onSend={handleSendMessage}
        onTyping={handleTyping}
        members={workspace?.members || []}
        disabled={!isOnline}
        workspaceId={workspace?.id}
        onSlashCommand={setSlashCommandType}
        channels={channels}
      />

      {/* Members Panel */}
      {showMembers && (
        <>
          <div className="fixed inset-0 z-40 bg-black/50 md:bg-transparent" onClick={() => setShowMembers(false)} />
          <div ref={membersPanelRef} tabIndex={-1} role="dialog" aria-label="Channel members" className="fixed inset-0 z-50 md:left-auto md:w-80 md:border-l md:border-[var(--color-border)] safe-area-top bg-[var(--color-bg-secondary)] outline-none">
            <ChannelMembersPanel
              channel={channel}
              workspace={workspace}
              onClose={() => setShowMembers(false)}
            />
          </div>
        </>
      )}

      {/* Pinned Messages Panel */}
      {showPinned && (
        <>
          <div className="fixed inset-0 z-40 bg-black/50 md:bg-transparent" onClick={() => setShowPinned(false)} />
          <div ref={pinnedPanelRef} tabIndex={-1} role="dialog" aria-label="Pinned messages" className="fixed inset-0 z-50 md:left-auto md:w-80 md:border-l md:border-[var(--color-border)] safe-area-top bg-[var(--color-bg-secondary)] outline-none">
            <PinnedMessagesPanel
              pinnedMessages={pinnedMessages}
              onUnpin={handleUnpinMessage}
              onClose={() => setShowPinned(false)}
            />
          </div>
        </>
      )}
    </div>

    {profileUserId && (
      <MemberProfile
        userId={profileUserId}
        workspaceId={workspace?.id}
        onClose={() => setProfileUserId(null)}
        onStartDM={profileUserId !== user?.id ? onStartDM : null}
      />
    )}
    {slashCommandType && (
      <SlashCommandPicker
        type={slashCommandType}
        workspaceId={workspace?.id}
        onClose={() => setSlashCommandType(null)}
        onSelect={(type, id, title) => {
          setSlashCommandType(null);
          handleSendMessage(`[${type}:${id}]`);
        }}
      />
    )}
    </>
  );
}

export default ChannelView;
