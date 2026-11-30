import { useState, useEffect, useCallback, useRef, useMemo, useLayoutEffect, memo } from 'react';
import {
  View,
  Text,
  FlatList,
  Alert,
  Modal,
  TextInput,
  TouchableOpacity,
  Pressable,
  ScrollView,
  ActivityIndicator,
  Keyboard,
  Platform,
  StyleSheet,
  AppState,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useHeaderHeight } from '@react-navigation/elements';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useSocket } from '../../context/SocketContext';
import { useToast } from '../../context/ToastContext';
import api from '../../services/api';
import userPreferences, { useUserPreference } from '../../services/userPreferences';
import { Image } from 'expo-image';
import notificationService from '../../services/notifications';
import { getLocalMessages, upsertMessages, upsertMessage as upsertLocalMessage, updateLocalMessage } from '../../services/database';
import { Ionicons } from '@expo/vector-icons';
import ErrorState from '../../components/ErrorState';
import { enqueue as enqueueSync } from '../../services/syncQueue';
import MessageBubble from '../../components/MessageBubble';
import MessageInput from '../../components/MessageInput';
import MessageActionSheet from '../../components/MessageActionSheet';
import EmojiPicker from '../../components/EmojiPicker';
import ImageViewer from '../../components/ImageViewer';
import ActionSheet from '../../components/ActionSheet';
import ReactionUsersSheet from '../../components/ReactionUsersSheet';
import { selectionFeedback, successNotification, errorNotification } from '../../utils/haptics';
import { isSongItem, isEncoreMarker, ENCORE_DISPLAY } from '../../utils/setlistDuration';
import { format, isSameDay } from 'date-fns';
import { useLayout } from '../../hooks/useLayout';
import useMessageActions from '../../hooks/useMessageActions';
import { MIN_TOUCH_TARGET } from '../../utils/touchTarget';

const GROUP_THRESHOLD_MS = 5 * 60 * 1000; // 5 minutes

// Memoized row component so MessageBubble's React.memo actually prevents re-renders.
// Each prop is a primitive or stable callback — no inline objects/arrays that break shallow comparison.
const MessageRow = memo(function MessageRow({
  item,
  isGrouped,
  showDate,
  dateLabel,
  showUnreadDivider,
  seenByText,
  isOwn,
  isHighlighted,
  onLongPress,
  onReplyPress,
  onImagePress,
  onReactionPress,
  onReactionLongPress,
  onSwipeReply,
  onSwipeReact,
  onAvatarPress,
  members,
  onTogglePreview,
  blockedDomains,
  onLinkLongPress,
  channels,
  onChannelPress,
  colors,
  showRepliesInline,
  inlineReplies,
}) {
  return (
    <View>
      {seenByText ? (
        <Text style={[styles.seenByText, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>
          {seenByText}
        </Text>
      ) : null}
      {showUnreadDivider ? (
        <View style={styles.unreadDivider}>
          <View style={styles.unreadLine} />
          <Text style={styles.unreadText} maxFontSizeMultiplier={1.5}>New messages</Text>
          <View style={styles.unreadLine} />
        </View>
      ) : null}
      {showDate ? (
        <View style={styles.dateSeparator}>
          <View style={[styles.dateLine, { backgroundColor: colors.border }]} />
          <Text style={[styles.dateText, { color: colors.textSecondary, backgroundColor: colors.bgPrimary }]} maxFontSizeMultiplier={1.2}>
            {dateLabel}
          </Text>
          <View style={[styles.dateLine, { backgroundColor: colors.border }]} />
        </View>
      ) : null}
      <MessageBubble
        message={item}
        isGrouped={isGrouped}
        onLongPress={onLongPress}
        onReplyPress={onReplyPress}
        onImagePress={onImagePress}
        onReactionPress={onReactionPress}
        onReactionLongPress={onReactionLongPress}
        onSwipeReply={onSwipeReply}
        onSwipeReact={onSwipeReact}
        onAvatarPress={onAvatarPress}
        members={members}
        isOwn={isOwn}
        isHighlighted={isHighlighted}
        onTogglePreview={onTogglePreview}
        blockedDomains={blockedDomains}
        onLinkLongPress={onLinkLongPress}
        channels={channels}
        onChannelPress={onChannelPress}
      />
      {showRepliesInline && item._count?.replies > 0 && (
        <View style={[styles.inlineReplies, { borderLeftColor: colors.border }]}>
          {inlineReplies === undefined ? (
            <Text style={{ color: colors.textSecondary, fontSize: 12 }} maxFontSizeMultiplier={1.5}>Loading replies…</Text>
          ) : (
            inlineReplies.map(reply => (
              <View key={reply.id} style={styles.inlineReplyRow}>
                <View style={[styles.inlineReplyAvatar, { backgroundColor: colors.primary }]}>
                  {reply.author?.avatarUrl ? (
                    <Image source={{ uri: reply.author.avatarUrl }} style={styles.inlineReplyAvatarImg} />
                  ) : (
                    <Text style={styles.inlineReplyAvatarText}>
                      {(reply.author?.displayName || reply.removedUserName || 'D').charAt(0).toUpperCase()}
                    </Text>
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
                    <Text style={[styles.inlineReplyName, { color: colors.textPrimary }]} numberOfLines={1} maxFontSizeMultiplier={1.4}>
                      {reply.author?.displayName || reply.removedUserName || 'Deleted User'}
                    </Text>
                    <Text style={[styles.inlineReplyTime, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.4}>
                      {format(new Date(reply.createdAt), 'h:mm a')}
                    </Text>
                  </View>
                  <Text style={[styles.inlineReplyContent, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>
                    {reply.content}
                  </Text>
                </View>
              </View>
            ))
          )}
          <TouchableOpacity onPress={() => onReplyPress?.(item)} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }} accessibilityRole="button" accessibilityLabel="Reply in thread">
            <Text style={[styles.inlineReplyMore, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.4}>Reply in thread →</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
});

export default function ChannelScreen({ navigation, route }) {
  const { channel, workspaceId, _splitPane: splitPane = false, openThreadId = null, highlightMessageId = null } = route.params;
  const { user } = useAuth();
  const { colors } = useTheme();
  const { socket, joinChannel, startTyping, stopTyping } = useSocket();
  const toast = useToast();
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  const { isTablet, contentMaxWidth } = useLayout();

  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [retryCount, setRetryCount] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState(null);
  // Set while the loaded list is an anchored window around a deep-linked
  // older message that doesn't reach the present yet. Mirrored in refs for
  // the socket handlers. While set: newer pages load as the user scrolls
  // down, live messages are held back (appending them would sit after a
  // silent gap) and merged in once caught up, and "Jump to latest" shows.
  const [hasNewer, setHasNewerState] = useState(false);
  const hasNewerRef = useRef(false);
  const newerCursorRef = useRef(null);
  const heldNewMessagesRef = useRef([]);
  const loadingNewerRef = useRef(false);
  const [loadingNewer, setLoadingNewer] = useState(false);
  // Bumped whenever the list is replaced wholesale, so an in-flight page
  // fetch for the previous list is dropped instead of spliced in.
  const listGenerationRef = useRef(0);
  // Which highlightMessageId the currently-loaded list was fetched for --
  // the highlight effect waits on this so it can't resolve against the
  // PREVIOUS list when this screen is re-targeted while already open.
  const listLoadedForHighlightRef = useRef(undefined);
  const setWindowEdge = useCallback((more, cursor = null) => {
    hasNewerRef.current = !!more;
    newerCursorRef.current = more ? cursor : null;
    if (!more) heldNewMessagesRef.current = [];
    setHasNewerState(!!more);
  }, []);
  const [highlightedMessageId, setHighlightedMessageId] = useState(null);
  const [highlightTargetMissing, setHighlightTargetMissing] = useState(false);

  // "Expand replies inline" — a per-user display preference. When on,
  // threaded messages also render their replies indented right in the
  // channel feed (in addition to, not instead of, the thread screen).
  const showRepliesInline = useUserPreference('messages.showRepliesInline', false);
  const [repliesByParentId, setRepliesByParentId] = useState({});

  // Lazily fetch replies for every currently-loaded threaded message once
  // inline expansion is on, and cache them by parent id. In-flight/fetched
  // parent ids live in a ref rather than being derived from
  // repliesByParentId in the deps -- otherwise every resolved fetch re-runs
  // the effect and cancels + re-issues all the others (O(N^2) requests).
  const requestedRepliesRef = useRef(new Set());
  const repliesUnmountedRef = useRef(false);
  useEffect(() => () => { repliesUnmountedRef.current = true; }, []);
  useEffect(() => {
    if (!showRepliesInline) {
      requestedRepliesRef.current = new Set();
      setRepliesByParentId(prev => (Object.keys(prev).length ? {} : prev));
      return;
    }
    const requested = requestedRepliesRef.current;
    messages.forEach(m => {
      if (!(m._count?.replies > 0) || requested.has(m.id)) return;
      requested.add(m.id);
      api.getReplies(m.id).then(data => {
        if (repliesUnmountedRef.current || requestedRepliesRef.current !== requested) return;
        const visible = (data.replies || []).filter(r => !blockedIdsRef.current.has(r.author?.id));
        setRepliesByParentId(prev => ({ ...prev, [m.id]: visible }));
      }).catch(() => {
        if (repliesUnmountedRef.current || requestedRepliesRef.current !== requested) return;
        setRepliesByParentId(prev => ({ ...prev, [m.id]: [] }));
      });
    });
  }, [showRepliesInline, messages]);

  // Keep already-expanded inline threads live.
  useEffect(() => {
    if (!socket || !showRepliesInline) return;
    const handleReply = ({ parentId, message: reply }) => {
      if (blockedIdsRef.current.has(reply?.author?.id)) return;
      setRepliesByParentId(prev => {
        if (!(parentId in prev)) return prev; // not expanded/fetched — the fetch effect picks it up fresh
        if (prev[parentId].some(r => r.id === reply.id)) return prev;
        return { ...prev, [parentId]: [...prev[parentId], reply] };
      });
    };
    socket.on('message:reply', handleReply);
    return () => socket.off('message:reply', handleReply);
  }, [socket, showRepliesInline]);
  // IDs of messages this client just sent (API response confirmed). The server
  // broadcasts message:new to all channel members INCLUDING the sender's
  // socket, so without this we'd race the API swap against the echo. The Set
  // is bounded by sendMessage clearing entries 30s after add.
  const recentSentIdsRef = useRef(new Set());

  // Auto-open thread when arriving from a thread-reply notification
  // (App.js passes openThreadId from the push URL's &thread= param) or a
  // search result for a reply. Waits for messages to load so we can resolve
  // the parent message object, then pushes ThreadScreen onto the stack.
  // Keyed on the specific openThreadId rather than a plain boolean latch:
  // navigation.navigate('Channel', ...) to a screen already on the stack
  // reuses this instance and just merges in new params, so a boolean would
  // silently swallow every search-triggered navigation after the first one
  // in the same channel.
  const threadAutoOpenedForRef = useRef(null);
  useEffect(() => {
    if (!openThreadId || threadAutoOpenedForRef.current === openThreadId || loading) return;

    const loadedParent = messages.find(m => m.id === openThreadId);
    if (loadedParent) {
      threadAutoOpenedForRef.current = openThreadId;
      navigation.navigate('Thread', { parentMessage: loadedParent, channelId: channel.id, workspaceId, highlightMessageId });
      return;
    }

    // Fallback: an older thread whose parent isn't in the loaded page (the
    // channel message list only paginates top-level messages, and this used
    // to just silently give up here). Fetch the parent directly by id.
    let cancelled = false;
    api.getReplies(openThreadId).then(data => {
      if (cancelled || threadAutoOpenedForRef.current === openThreadId) return;
      if (data?.parent) {
        threadAutoOpenedForRef.current = openThreadId;
        navigation.navigate('Thread', { parentMessage: data.parent, channelId: channel.id, workspaceId, highlightMessageId });
      } else {
        threadAutoOpenedForRef.current = openThreadId;
        toast.info('That thread could not be opened — the message may have been deleted.');
      }
    }).catch(() => {
      if (cancelled || threadAutoOpenedForRef.current === openThreadId) return;
      threadAutoOpenedForRef.current = openThreadId;
      toast.info('That thread could not be opened — the message may have been deleted.');
    });
    return () => { cancelled = true; };
  }, [openThreadId, messages, loading, navigation, channel.id, workspaceId, highlightMessageId, toast]);
  const [typingUsers, setTypingUsers] = useState([]);
  const [pinnedSetlist, setPinnedSetlist] = useState(channel.pinnedSetlist || null);
  const [setlistExpanded, setSetlistExpanded] = useState(false);
  const [setlistSongs, setSetlistSongs] = useState(null);
  const [setlistLoadError, setSetlistLoadError] = useState(false);
  const [showSetlistPicker, setShowSetlistPicker] = useState(false);
  const [setlistPickerList, setSetlistPickerList] = useState([]);

  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [showHeaderMenu, setShowHeaderMenu] = useState(false);

  const [seenByCount, setSeenByCount] = useState(null);
  const [lastOwnMessageId, setLastOwnMessageId] = useState(null);
  const [workspaceMembers, setWorkspaceMembers] = useState([]);
  const [pinnedMessageIds, setPinnedMessageIds] = useState(new Set());
  const [savedMessageIds, setSavedMessageIds] = useState(new Set());
  const [uploadProgress, setUploadProgress] = useState(null);
  const [lastReadAt, setLastReadAt] = useState(null);
  const [workspaceChannels, setWorkspaceChannels] = useState([]);
  const channelIdRef = useRef(channel.id);
  const userIdRef = useRef(user?.id);
  const flatListRef = useRef(null);
  const scrollOffsetRef = useRef(0);
  // Re-armed by the load effect on each channel open; the initial-scroll
  // effect below flips it true once it has positioned the list, so streaming
  // socket messages don't re-trigger a jump.
  const initialUnreadScrollDone = useRef(false);
  const loadingMoreRef = useRef(false);
  const blockedIdsRef = useRef(new Set());
  const messagesRef = useRef(messages);
  useEffect(() => { messagesRef.current = messages; }, [messages]);

  // Android: track whether the keyboard is up, to drop the nav-bar spacer
  // under the composer and keep the list pinned to the newest message.
  // Keyboard avoidance itself is react-native-keyboard-controller's
  // KeyboardAvoidingView (edge-to-edge means the window no longer resizes);
  // this used to pad by the RN-reported height by hand, which excludes the
  // nav bar and left the composer's toolbar under the keyboard.
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const showSub = Keyboard.addListener('keyboardDidShow', (e) => {
      setKeyboardHeight(e.endCoordinates.height);
      if (flatListRef.current && scrollOffsetRef.current < 100) {
        flatListRef.current.scrollToOffset({ offset: 0, animated: true });
      }
    });
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboardHeight(0);
    });
    return () => { showSub.remove(); hideSub.remove(); };
  }, []);

  const findMessage = useCallback((id) => messagesRef.current.find(m => m.id === id), []);

  // Extra actions specific to ChannelScreen (reply, pin, bookmark, report)
  const extraActions = useMemo(() => ({
    reply: (msg) => navigation.navigate('Thread', { parentMessage: msg, channelId: channel.id, workspaceId }),
    pin: (msg) => {
      (async () => {
        try {
          // Update local state from the API result too, not only from the
          // socket echo — if the socket is mid-reconnect the toggle and the
          // header pin badge would otherwise stay stale.
          if (pinnedMessageIds.has(msg.id)) {
            await api.unpinMessage(msg.id);
            setPinnedMessageIds(prev => { const next = new Set(prev); next.delete(msg.id); return next; });
            selectionFeedback();
            toast.success('Unpinned');
          } else {
            await api.pinMessage(msg.id);
            setPinnedMessageIds(prev => new Set([...prev, msg.id]));
            successNotification();
            toast.success('Pinned to channel');
          }
        } catch (err) {
          errorNotification();
          Alert.alert('Error', err.message || 'Failed to pin/unpin message');
        }
      })();
    },
    bookmark: (msg) => {
      (async () => {
        const wasSaved = savedMessageIds.has(msg.id);
        try {
          if (wasSaved) {
            await api.unsaveMessage(msg.id);
            setSavedMessageIds(prev => { const next = new Set(prev); next.delete(msg.id); return next; });
            selectionFeedback();
            toast.success('Removed from Saved Messages');
          } else {
            await api.saveMessage(msg.id);
            setSavedMessageIds(prev => new Set([...prev, msg.id]));
            successNotification();
            toast.success('Saved');
          }
        } catch (err) {
          errorNotification();
          Alert.alert('Error', err.message || 'Failed to save/unsave message');
        }
      })();
    },
    report: () => { setReportReason(''); setShowReportModal(true); },
  }), [navigation, channel.id, workspaceId, pinnedMessageIds, savedMessageIds, toast]);

  const {
    actionMessage, showActions, showEmojiPicker, editingMessage, viewingImage,
    blockedDomains, linkActionUrl, reactionUsers,
    setShowActions, setShowEmojiPicker, setViewingImage, setLinkActionUrl, setActionMessage,
    handleLongPress, handleAction, handleAddReaction, handleSendEdit,
    handleCancelEdit, handleReactionPress, handleReactionLongPress, closeReactionUsers,
    handleImagePress, handleTogglePreview, handleLinkLongPress, toggleBlockedDomain,
  } = useMessageActions({ findMessage, extraActions, workspaceId, channelId: channel.id });

  useEffect(() => {
    channelIdRef.current = channel.id;
    userIdRef.current = user?.id;
  }, [channel.id, user?.id]);

  // Manage push notifications: suppress foreground alerts for this channel, clear badge & dismiss
  useEffect(() => {
    notificationService.setActiveChannel(channel.id);
    notificationService.clearBadge();
    notificationService.dismissChannelNotifications(channel.id);
    return () => notificationService.clearActiveChannel();
  }, [channel.id]);

  // Re-assert on every focus. Screens pushed above this one (a thread, or a
  // second Channel from search) clear the active channel when they unmount,
  // and the effect above only runs when channel.id changes — so after coming
  // back from a thread, messages in the channel on screen raised banners.
  useEffect(() => {
    const unsubscribe = navigation?.addListener?.('focus', () => {
      notificationService.setActiveChannel(channel.id);
    });
    return unsubscribe;
  }, [navigation, channel.id]);

  // NOTE: We intentionally do NOT persist/restore a per-channel scroll
  // position. Opening a channel should always land on either the first unread
  // message or the most recent one (see the initial-scroll effect below the
  // message-derived memos) — never a stale mid-history position from a
  // previous visit.

  const handleOpenChannelSearch = useCallback(() => {
    navigation.navigate('Search', { workspaceId, channelId: channel.id, channelName: channel.name });
  }, [navigation, workspaceId, channel.id, channel.name]);

  const pinnedCount = pinnedMessageIds.size;
  const handleOpenPinned = useCallback(() => {
    navigation.navigate('PinnedMessages', { channelId: channel.id });
  }, [navigation, channel.id]);

  // Header pin indicator: only shown when the channel has pins (parity with
  // the web header's pin-count badge). Tapping goes straight to the list.
  const renderPinIndicator = useCallback((color, style) => (pinnedCount > 0 ? (
    <TouchableOpacity
      onPress={handleOpenPinned}
      hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
      accessibilityRole="button"
      accessibilityLabel={`${pinnedCount} pinned message${pinnedCount !== 1 ? 's' : ''}`}
      accessibilityHint="Opens pinned messages"
      style={style}
    >
      <View>
        <Ionicons name="pin" size={20} color={color} />
        {/* Ring in the header colour so the badge stays legible on themes whose header is the primary colour */}
        <View style={[styles.pinBadge, { backgroundColor: colors.primary, borderColor: colors.headerBg }]}>
          <Text style={[styles.pinBadgeText, { color: colors.primaryText }]} maxFontSizeMultiplier={1.2}>
            {pinnedCount > 99 ? '99+' : pinnedCount}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  ) : null), [pinnedCount, handleOpenPinned, colors.primary, colors.headerBg]);

  // Header: pin indicator + search + "..." menu buttons (hidden for DMs)
  useLayoutEffect(() => {
    if (channel.isDM) return;
    // In iPad split mode, the parent ChannelListScreen owns the stack header
    // and the proxy navigation no-ops setOptions — these are rendered
    // inline below (`splitPane` branch in the return) instead.
    if (splitPane) return;
    navigation.setOptions({
      headerRight: () => (
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          {renderPinIndicator(colors.headerText, { paddingHorizontal: 8 })}
          <TouchableOpacity
            onPress={handleOpenChannelSearch}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel="Search this channel"
            style={{ paddingHorizontal: 8 }}
          >
            <Ionicons name="search" size={20} color={colors.headerText} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setShowHeaderMenu(true)}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel="More options"
            accessibilityHint="Channel options"
            style={{ paddingHorizontal: 8 }}
          >
            <Ionicons name="ellipsis-horizontal" size={22} color={colors.headerText} />
          </TouchableOpacity>
        </View>
      ),
    });
  }, [navigation, channel, splitPane, handleOpenChannelSearch, renderPinIndicator, colors.headerText]);

  // Load blocked user IDs for socket filtering
  useEffect(() => {
    api.getBlockedUsers().then(blocks => {
      blockedIdsRef.current = new Set(blocks.map(b => b.blockedUserId));
    }).catch(() => {});
  }, []);

  // Load workspace members for @mention highlighting and channels for #channel references
  useEffect(() => {
    if (workspaceId) {
      api.getWorkspace(workspaceId).then(ws => {
        setWorkspaceMembers(ws.members || []);
      }).catch(() => {});
      api.getChannels(workspaceId).then(ch => {
        setWorkspaceChannels(ch);
      }).catch(() => {});
    }
  }, [workspaceId]);

  // Load pinned message IDs
  useEffect(() => {
    api.getPinnedMessages(channel.id).then(pins => {
      setPinnedMessageIds(new Set(pins.map(p => p.messageId)));
    }).catch(() => {});
  }, [channel.id]);

  // Load saved message IDs
  useEffect(() => {
    api.getSavedMessages(workspaceId).then(saved => {
      setSavedMessageIds(new Set(saved.map(s => s.messageId)));
    }).catch(() => {});
  }, [workspaceId]);

  // Load messages → mark read → join socket (exact order from web)
  useEffect(() => {
    let cancelled = false;

    // Capture lastRead before marking channel as read (for "New messages" divider)
    setLastReadAt(channel.lastRead || null);
    // Re-arm the one-shot initial scroll so this channel open positions the
    // list fresh (first unread, else most recent).
    initialUnreadScrollDone.current = false;

    const init = async () => {
      setLoading(true);
      setMessages([]);
      setTypingUsers([]);
      listLoadedForHighlightRef.current = undefined;
      setWindowEdge(false);

      // Pre-load from SQLite for instant display. Skipped for a deep link to
      // a specific message — the cache only ever holds the latest page, so
      // showing it first would just flash the wrong messages before the
      // anchored fetch below replaces them.
      if (!highlightMessageId) {
        try {
          const cached = await getLocalMessages(channel.id, 50);
          if (!cancelled && cached.length > 0) {
            setMessages(cached);
            setLoading(false);
          }
        } catch (e) {
          console.error('Failed to load cached messages from SQLite:', e);
        }
      }

      try {
        // A deep link (search result, thread-reply notification, in-message
        // link) may point at a message far older than the latest page. Try
        // to load a window anchored around it first; fall back to the
        // normal latest-page load if it's not found (e.g. deleted, or the
        // link is stale) so the channel still opens.
        let data = null;
        if (highlightMessageId) {
          try {
            const around = await api.getMessagesAround(channel.id, highlightMessageId);
            data = {
              messages: around.messages,
              hasMore: around.hasMoreBefore,
              nextCursor: around.beforeCursor,
              hasNewer: around.hasMoreAfter,
              newerCursor: around.afterCursor,
            };
          } catch {
            // Fall through to the normal load below.
          }
        }
        if (!data) {
          data = await api.getMessages(channel.id);
        }
        if (cancelled) return;
        listGenerationRef.current++;
        listLoadedForHighlightRef.current = highlightMessageId;
        setMessages(data.messages);
        setHasMore(data.hasMore);
        setNextCursor(data.nextCursor);
        setWindowEdge(!!data.hasNewer, data.newerCursor);

        // Persist to SQLite
        upsertMessages(data.messages).catch(() => {});

        // Join first, and don't let a failed read-receipt masquerade as a
        // failed load (it used to skip the join and show the error screen
        // over messages that had loaded fine).
        if (!cancelled) joinChannel(channel.id);
        api.markChannelRead(channel.id).catch(() => {});
      } catch (err) {
        if (!cancelled) setLoadError('Could not load messages');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    init();

    return () => {
      cancelled = true;
      // Deliberately no leaveChannel() here. The server joins every channel
      // room on connect, and message:new / message:reply are emitted only to
      // those rooms — leaving on unmount made the channel list (unread
      // badges), All Messages and Activity deaf to every channel visited in
      // the session until the next reconnect.
    };
  }, [channel.id, joinChannel, retryCount, highlightMessageId, setWindowEdge]);

  // Socket event handlers
  useEffect(() => {
    if (!socket) return;

    const handleNewMessage = (message) => {
      if (message.channelId !== channelIdRef.current) return;
      // Ignore replies (they go to threads)
      if (message.parentId) return;
      // Filter blocked users
      if (blockedIdsRef.current.has(message.author?.id)) return;
      if (hasNewerRef.current) {
        // Anchored older window: hold it until forward pagination reaches
        // the present instead of appending it after a gap.
        if (!heldNewMessagesRef.current.some(m => m.id === message.id)) {
          heldNewMessagesRef.current.push(message);
        }
        return;
      }

      setMessages(prev => {
        if (prev.some(m => m.id === message.id)) return prev;
        // We just sent this — the API response already swapped the optimistic
        // entry to the real message. The socket echo would otherwise race
        // ahead of the swap (rare but possible under load) and append a
        // duplicate.
        if (recentSentIdsRef.current.has(message.id)) return prev;

        const optimisticIdx = prev.findIndex(
          m => m.pending && m.author?.id === message.author?.id && m.content === message.content
        );
        if (optimisticIdx !== -1) {
          const updated = [...prev];
          updated[optimisticIdx] = message;
          return updated;
        }

        return [...prev, message];
      });

      if (message.author?.id !== userIdRef.current) {
        const chId = channelIdRef.current;
        api.markChannelRead(chId).catch(() => {
          setTimeout(() => api.markChannelRead(chId).catch(() => {}), 2000);
        });
      }
    };

    const handleUpdatedMessage = (message) => {
      if (message.channelId !== channelIdRef.current) return;
      setMessages(prev => prev.map(m => m.id === message.id ? message : m));
    };

    const handleDeletedMessage = ({ messageId, channelId }) => {
      if (channelId !== channelIdRef.current) return;
      setMessages(prev => prev.filter(m => m.id !== messageId));
    };

    const typingTimers = {};
    const handleTypingStart = ({ channelId, user: typingUser }) => {
      if (channelId !== channelIdRef.current) return;
      if (typingUser.id === userIdRef.current) return;
      setTypingUsers(prev => {
        if (prev.find(u => u.id === typingUser.id)) return prev;
        return [...prev, typingUser];
      });
      // Auto-clear after 5 seconds if no typing:stop received
      clearTimeout(typingTimers[typingUser.id]);
      typingTimers[typingUser.id] = setTimeout(() => {
        setTypingUsers(prev => prev.filter(u => u.id !== typingUser.id));
        delete typingTimers[typingUser.id];
      }, 5000);
    };

    const handleTypingStop = ({ channelId, userId }) => {
      if (channelId !== channelIdRef.current) return;
      clearTimeout(typingTimers[userId]);
      delete typingTimers[userId];
      setTypingUsers(prev => prev.filter(u => u.id !== userId));
    };

    const handleReactionAdded = ({ messageId, reaction, channelId }) => {
      if (channelId !== channelIdRef.current) return;
      setMessages(prev => prev.map(m => {
        if (m.id !== messageId) return m;
        // Dedupe by (emoji, userId): the reactor's own client made the HTTP
        // POST AND receives the socket echo. Without this check both fire and
        // the reactor sees their reaction with count: 2.
        const exists = (m.reactions || []).some(
          r => r.emoji === reaction.emoji && (r.user?.id || r.userId) === (reaction.user?.id || reaction.userId)
        );
        if (exists) return m;
        return { ...m, reactions: [...(m.reactions || []), reaction] };
      }));
    };

    const handleReactionRemoved = ({ messageId, emoji, userId, channelId }) => {
      if (channelId !== channelIdRef.current) return;
      setMessages(prev => prev.map(m => {
        if (m.id !== messageId) return m;
        const reactions = (m.reactions || []).filter(
          r => !(r.emoji === emoji && r.userId === userId)
        );
        return { ...m, reactions };
      }));
    };

    const handleReply = ({ parentId, message: reply }) => {
      if (reply.channelId !== channelIdRef.current) return;
      // Update reply count on parent message AND persist to SQLite so the
      // badge survives an app restart. Without the SQLite update, the next
      // session's pre-load shows the parent message with stale `_count`
      // (replies: 0). If the parent has since rolled off the API's latest
      // 50 (i.e. user has to scroll up to find it), the stale cache version
      // is what the user sees and the "N replies" badge is missing.
      let updatedCount = null;
      setMessages(prev => prev.map(m => {
        if (m.id !== parentId) return m;
        updatedCount = { ...m._count, replies: (m._count?.replies || 0) + 1 };
        return { ...m, _count: updatedCount };
      }));
      if (updatedCount) {
        updateLocalMessage(parentId, { _count: updatedCount }).catch(() => {});
      }
    };

    const handleReconnect = async () => {
      const chId = channelIdRef.current;
      joinChannel(chId);
      // In an anchored older window, merging the latest page would splice
      // it on after a gap -- forward pagination / Jump to latest covers it.
      if (!hasNewerRef.current) api.getMessages(chId).then(data => {
        if (chId !== channelIdRef.current) return;
        // Merge fresh latest-50 with the existing list instead of replacing.
        // A bare setMessages(data.messages) would silently wipe any older
        // messages the user had paged in — after a transient blip they'd be
        // teleported back to "latest" mid-scroll. Dedupe by id, keep the
        // freshest copy of any overlap (server has newer reactions/edits).
        setMessages(prev => {
          const byId = new Map();
          for (const m of prev) byId.set(m.id, m);
          for (const m of data.messages) byId.set(m.id, m);
          // A message queued while offline may already have been delivered
          // by the sync queue (which flushes on this same reconnect). Its
          // real copy is in the fetched page, so drop the placeholder.
          for (const m of prev) {
            if (!m.queued) continue;
            const delivered = data.messages.some(d =>
              d.author?.id === m.author?.id && d.content === m.content &&
              new Date(d.createdAt) >= new Date(m.createdAt)
            );
            if (delivered) byId.delete(m.id);
          }
          return Array.from(byId.values()).sort(
            (a, b) => new Date(a.createdAt) - new Date(b.createdAt)
          );
        });
        // Only update pagination state if we don't already have older messages
        // loaded. If we paged back, the existing cursor is still authoritative.
        setHasMore(prevHasMore => prevHasMore || data.hasMore);
        setNextCursor(prev => prev || data.nextCursor);
      }).catch(() => {});
      // Mark channel as read after reconnect (was missing — caused stale unread badges)
      api.markChannelRead(chId).catch(() => {
        // Retry once after 2s if first attempt fails
        setTimeout(() => api.markChannelRead(chId).catch(() => {}), 2000);
      });

      // Messages queued while offline are sent by the sync queue
      // (services/syncQueue.js), which SocketContext flushes on every
      // connect. This handler used to send them as well, from a second
      // AsyncStorage queue — so every offline message was posted twice.
    };

    const handleMessagePinned = (data) => {
      if (data.channelId === channelIdRef.current) {
        setPinnedMessageIds(prev => new Set([...prev, data.messageId]));
      }
    };
    const handleMessageUnpinned = (data) => {
      if (data.channelId === channelIdRef.current) {
        setPinnedMessageIds(prev => {
          const next = new Set(prev);
          next.delete(data.messageId);
          return next;
        });
      }
    };

    socket.on('message:new', handleNewMessage);
    socket.on('message:updated', handleUpdatedMessage);
    socket.on('message:deleted', handleDeletedMessage);
    socket.on('typing:start', handleTypingStart);
    socket.on('typing:stop', handleTypingStop);
    socket.on('reaction:added', handleReactionAdded);
    socket.on('reaction:removed', handleReactionRemoved);
    socket.on('message:reply', handleReply);
    socket.on('message:pinned', handleMessagePinned);
    socket.on('message:unpinned', handleMessageUnpinned);
    socket.on('connect', handleReconnect);

    return () => {
      socket.off('message:new', handleNewMessage);
      socket.off('message:updated', handleUpdatedMessage);
      socket.off('message:deleted', handleDeletedMessage);
      socket.off('typing:start', handleTypingStart);
      socket.off('typing:stop', handleTypingStop);
      socket.off('reaction:added', handleReactionAdded);
      socket.off('reaction:removed', handleReactionRemoved);
      socket.off('message:reply', handleReply);
      socket.off('message:pinned', handleMessagePinned);
      socket.off('message:unpinned', handleMessageUnpinned);
      socket.off('connect', handleReconnect);
      Object.values(typingTimers).forEach(clearTimeout);
    };
  }, [socket, joinChannel]);

  // Re-mark channel as read when app returns from background
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && channelIdRef.current) {
        api.markChannelRead(channelIdRef.current).catch(() => {});
      }
    });
    return () => sub.remove();
  }, []);

  const lastOwnMsgId = useMemo(() => {
    if (!messages.length || !user?.id) return null;
    const lastOwn = [...messages].reverse().find(m => m.author?.id === user.id && !m.pending);
    return lastOwn?.id || null;
  }, [messages, user?.id]);

  useEffect(() => {
    if (!lastOwnMsgId) return;
    setLastOwnMessageId(lastOwnMsgId);
    api.getMessageSeenBy(lastOwnMsgId)
      .then(data => setSeenByCount(data.count ?? data.length ?? 0))
      .catch(() => setSeenByCount(null));
  }, [lastOwnMsgId]);

  // Load older messages (pagination)
  const loadMore = useCallback(async () => {
    if (!hasMore || loadingMoreRef.current || !nextCursor) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    const generation = listGenerationRef.current;
    try {
      const data = await api.getMessages(channel.id, nextCursor);
      if (generation !== listGenerationRef.current) return;
      setMessages(prev => [...data.messages, ...prev]);
      setHasMore(data.hasMore);
      setNextCursor(data.nextCursor);
      // Persist the paginated batch to SQLite so older messages get fresh
      // _count/reactions/etc. instead of the stale version that may have
      // been cached when the message was newer (e.g. before replies existed).
      upsertMessages(data.messages).catch(() => {});
    } catch (err) {
      // silently fail
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [hasMore, nextCursor, channel.id]);

  // Forward pagination from an anchored window toward the present.
  const loadNewer = useCallback(async () => {
    if (!hasNewerRef.current || !newerCursorRef.current || loadingNewerRef.current) return;
    loadingNewerRef.current = true;
    setLoadingNewer(true);
    const generation = listGenerationRef.current;
    const chId = channel.id;
    try {
      const data = await api.getMessagesAround(chId, newerCursorRef.current, 50, { side: 'after' });
      if (generation !== listGenerationRef.current || chId !== channelIdRef.current) return;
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
      upsertMessages(data.messages).catch(() => {});
    } catch {
      // "Jump to latest" stays visible as the recovery path.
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
      upsertMessages(data.messages).catch(() => {});
      requestAnimationFrame(() => flatListRef.current?.scrollToOffset({ offset: 0, animated: false }));
    } catch {
      toast.error('Could not load the latest messages');
    }
  }, [channel.id, setWindowEdge, toast]);

  // Send message with optimistic update + optional attachment
  const handleSend = useCallback(async (content, attachmentOrArray) => {
    // Sending from an anchored older window: return to the present first so
    // the message lands after the real latest message, not after a gap.
    if (hasNewerRef.current) {
      await jumpToLatest();
      if (hasNewerRef.current) setWindowEdge(false);
    }
    // Normalize to array
    const fileList = !attachmentOrArray ? [] :
      Array.isArray(attachmentOrArray) ? attachmentOrArray :
      [attachmentOrArray];
    const hasFiles = fileList.length > 0;

    const tempId = `temp-${Date.now()}`;
    const optimisticMessage = {
      id: tempId,
      content: content || '',
      author: { id: user.id, displayName: user.displayName, avatarUrl: user.avatarUrl },
      channelId: channel.id,
      createdAt: new Date().toISOString(),
      reactions: [],
      attachments: fileList.map((att, i) => ({
        id: `temp-att-${Date.now()}-${i}`,
        type: att.isVideo ? 'VIDEO' : att.isAudio ? 'AUDIO' : 'IMAGE',
        url: att.uri,
        pending: true,
      })),
      _count: { replies: 0 },
      pending: true,
    };

    setMessages(prev => [...prev, optimisticMessage]);
    upsertLocalMessage(optimisticMessage).catch(() => {});

    try {
      let uploadedAttachments = null;
      if (hasFiles) {
        setUploadProgress(0);
        const uploads = [];
        for (let i = 0; i < fileList.length; i++) {
          const att = fileList[i];
          const uploaded = await api.uploadFileWithProgress(
            att.uri, att.filename, att.mimeType,
            (progress) => setUploadProgress((i + progress) / fileList.length),
            workspaceId
          );
          uploads.push(uploaded);
        }
        setUploadProgress(null);
        uploadedAttachments = uploads;
      }
      const savedMessage = await api.sendMessage(channel.id, content || '', null, uploadedAttachments);
      // Register the confirmed id so the socket echo (which fires for the
      // sender too) doesn't duplicate. 30s is generous — the echo usually
      // arrives within ~100ms.
      recentSentIdsRef.current.add(savedMessage.id);
      setTimeout(() => recentSentIdsRef.current.delete(savedMessage.id), 30000);
      setMessages(prev => prev.map(m =>
        m.id === optimisticMessage.id ? savedMessage : m
      ));
      upsertLocalMessage(savedMessage).catch(() => {});
    } catch (err) {
      setUploadProgress(null);
      // Queue for later only when the request never reached the server.
      // A 4xx/5xx (blocked, rate-limited, too long...) would fail again on
      // every retry, and a timeout may already have been delivered.
      if (!hasFiles && content && err?.type === 'NETWORK') {
        // Exactly one queue (see handleReconnect). The bubble stays `pending`
        // so it renders as not-yet-sent, can't be long-pressed with a temp
        // id, and is swapped for the real message by the socket echo.
        setMessages(prev => prev.map(m =>
          m.id === tempId ? { ...m, queued: true, pending: true } : m
        ));
        enqueueSync('create', 'message', tempId, { channelId: channel.id, content }, workspaceId).catch(() => {});
        toast.info?.('No connection — message will send when you\'re back online');
      } else {
        setMessages(prev => prev.filter(m => m.id !== optimisticMessage.id));
        toast.error(err.message || 'Failed to send message');
      }
    }
  }, [user, channel.id, workspaceId, jumpToLatest, setWindowEdge, toast]);

  // Send voice message
  const handleSendVoice = useCallback(async (uri) => {
    const filename = `voice-${Date.now()}.m4a`;
    const optimisticMessage = {
      id: `temp-${Date.now()}`,
      content: '',
      author: { id: user.id, displayName: user.displayName, avatarUrl: user.avatarUrl },
      channelId: channel.id,
      createdAt: new Date().toISOString(),
      reactions: [],
      attachments: [{ id: `temp-att-${Date.now()}`, type: 'AUDIO', url: uri, filename, pending: true }],
      _count: { replies: 0 },
      pending: true,
    };

    // Same rule as handleSend: never append after an anchored older window.
    if (hasNewerRef.current) {
      await jumpToLatest();
      if (hasNewerRef.current) setWindowEdge(false);
    }
    setMessages(prev => [...prev, optimisticMessage]);

    try {
      const uploaded = await api.uploadFile(uri, filename, 'audio/mp4', workspaceId);
      const savedMessage = await api.sendMessage(channel.id, '', null, [uploaded]);
      recentSentIdsRef.current.add(savedMessage.id);
      setTimeout(() => recentSentIdsRef.current.delete(savedMessage.id), 30000);
      setMessages(prev => prev.map(m =>
        m.id === optimisticMessage.id ? savedMessage : m
      ));
    } catch (err) {
      setMessages(prev => prev.filter(m => m.id !== optimisticMessage.id));
      toast.error(err.message || 'Failed to send voice message');
    }
  }, [user, channel.id, workspaceId, jumpToLatest, setWindowEdge, toast]);

  // Typing handler
  const handleTyping = useCallback((isTyping) => {
    if (isTyping) {
      startTyping(channel.id);
    } else {
      stopTyping(channel.id);
    }
  }, [channel.id, startTyping, stopTyping]);

  // Avatar tap → member profile
  const handleAvatarPress = useCallback((author) => {
    if (author?.id) {
      navigation.navigate('MemberProfile', {
        workspaceId,
        userId: author.id,
        displayName: author.displayName,
      });
    }
  }, [navigation, workspaceId]);

  // Channel reference tap → navigate to that channel
  const handleChannelRefPress = useCallback((ch) => {
    if (ch?.id) {
      // push, not navigate: from a focused Channel, navigate() swaps params on
      // this same instance — per-channel state (pinned setlist banner, load
      // error) stayed from the previous channel, and Back skipped it.
      if (ch.id === channel.id) return;
      if (!splitPane && navigation.push) navigation.push('Channel', { channel: ch, workspaceId });
      else navigation.navigate('Channel', { channel: ch, workspaceId });
    }
  }, [navigation, workspaceId, channel.id, splitPane]);

  const pinnedSetlistId = pinnedSetlist?.id;
  const loadPinnedSetlistSongs = useCallback(async () => {
    if (!pinnedSetlistId) return;
    setSetlistLoadError(false);
    try {
      const data = await api.getSetlist(pinnedSetlistId);
      setSetlistSongs(data.songs || []);
    } catch (e) {
      console.error('Failed to load pinned setlist songs:', e);
      setSetlistLoadError(true);
    }
  }, [pinnedSetlistId]);

  // Submit report
  const handleSubmitReport = useCallback(async () => {
    // The Report button is disabled until a reason is typed, so there is no
    // empty-reason Alert stacked on top of the modal any more.
    if (!reportReason.trim() || !actionMessage) return;
    setReportSubmitting(true);
    try {
      await api.reportMessage(actionMessage.id, reportReason.trim());
      setShowReportModal(false);
      setActionMessage(null);
      Alert.alert('Report Submitted', "We'll review it shortly. Thank you.");
    } catch (err) {
      if (err.message?.includes('already reported')) {
        Alert.alert('Already Reported', "You've already reported this message.");
        setShowReportModal(false);
      } else {
        Alert.alert('Error', 'Failed to submit report. Please try again.');
      }
    } finally {
      setReportSubmitting(false);
    }
  }, [actionMessage, reportReason]);

  // Tap reply count → thread screen
  const handleReplyPress = useCallback((message) => {
    navigation.navigate('Thread', { parentMessage: message, channelId: channel.id, workspaceId });
  }, [navigation, channel.id, workspaceId]);

  // Compute first unread message index (in original message order)
  const firstUnreadId = useMemo(() => {
    if (!lastReadAt) return null;
    const lastReadTime = new Date(lastReadAt).getTime();
    const msg = messages.find(m =>
      m.author?.id !== user?.id &&
      new Date(m.createdAt).getTime() > lastReadTime
    );
    return msg?.id || null;
  }, [messages, lastReadAt, user?.id]);

  // Prepare data for inverted FlatList with precomputed grouping, date labels, and decorators
  const invertedMessages = useMemo(() => {
    const reversed = [...messages].reverse();
    return reversed.map((msg, i) => {
      const olderMsg = reversed[i + 1];
      let grouped = false;
      if (olderMsg && msg.author && olderMsg.author) {
        const sameAuthor = olderMsg.author.id === msg.author.id;
        const sameDay = isSameDay(new Date(msg.createdAt), new Date(olderMsg.createdAt));
        const timeDiff = Math.abs(new Date(msg.createdAt) - new Date(olderMsg.createdAt));
        grouped = sameAuthor && sameDay && timeDiff < GROUP_THRESHOLD_MS;
      }
      const showDate = !olderMsg || !isSameDay(new Date(msg.createdAt), new Date(olderMsg.createdAt));
      const dateLabel = showDate ? format(new Date(msg.createdAt), 'EEEE, MMMM d') : null;
      const isOwn = msg.author?.id === user?.id;
      const isLastOwn = msg.id === lastOwnMessageId;
      const seenByText = isLastOwn && seenByCount > 0 ? `Seen by ${seenByCount}` : null;
      const showUnreadDivider = msg.id === firstUnreadId;
      return { ...msg, _grouped: grouped, _showDate: showDate, _dateLabel: dateLabel, _isOwn: isOwn, _seenByText: seenByText, _showUnreadDivider: showUnreadDivider };
    });
  }, [messages, user?.id, lastOwnMessageId, seenByCount, firstUnreadId]);

  // Initial positioning for a freshly-opened channel: if there are unread
  // messages, jump to the first one (which carries the "New messages"
  // divider); otherwise the inverted list already sits at offset 0 = the most
  // recent message, so we leave it. Runs once per channel open — the ref is
  // re-armed in the load effect and set here after we position, so socket
  // messages streaming in afterward don't yank the view.
  useEffect(() => {
    if (initialUnreadScrollDone.current) return;
    if (loading || invertedMessages.length === 0) return;
    // A deep link to a specific message (search result, thread-reply
    // notification) takes priority over the unread jump — wait for the
    // highlightMessageId effect below to resolve first. But if it can't find
    // the target (e.g. outside the initially-loaded page), fall through here
    // instead of leaving the user stranded with no scroll at all.
    if (highlightMessageId && !highlightTargetMissing) return;
    if (!firstUnreadId) {
      initialUnreadScrollDone.current = true; // caught up — stay at newest
      return;
    }
    const index = invertedMessages.findIndex(m => m.id === firstUnreadId);
    if (index < 0) {
      initialUnreadScrollDone.current = true;
      return;
    }
    initialUnreadScrollDone.current = true;
    // Defer a frame so the list has items laid out before we jump.
    requestAnimationFrame(() => {
      try {
        flatListRef.current?.scrollToIndex({ index, animated: false, viewPosition: 0.5 });
      } catch {
        // onScrollToIndexFailed (below) handles the not-yet-measured case.
      }
    });
  }, [loading, invertedMessages, firstUnreadId, highlightMessageId, highlightTargetMissing]);

  // Scroll to and briefly highlight a specific message when arriving from a
  // search result. If the match is a thread reply, openThreadId is also set
  // and the auto-open-thread effect above forwards highlightMessageId to
  // ThreadScreen instead — the reply never appears in this top-level list,
  // so we skip straight past it here.
  //
  // Keyed on the specific highlightMessageId (not a boolean latch) for the
  // same reason as threadAutoOpenedForRef above — this screen instance is
  // reused across repeated "Search this channel" navigations.
  const highlightResolvedForRef = useRef(null);
  const highlightClearTimerRef = useRef(null);
  useEffect(() => {
    if (!highlightMessageId || openThreadId) return;
    if (highlightResolvedForRef.current === highlightMessageId) return;
    if (loading || invertedMessages.length === 0) return;
    // Re-targeted while already open: init has started reloading but this
    // render may still hold the previous list -- wait for the new one.
    if (listLoadedForHighlightRef.current !== highlightMessageId) return;
    const index = invertedMessages.findIndex(m => m.id === highlightMessageId);
    highlightResolvedForRef.current = highlightMessageId;
    if (index < 0) {
      setHighlightTargetMissing(true);
      return;
    }
    setHighlightTargetMissing(false);
    requestAnimationFrame(() => {
      try {
        flatListRef.current?.scrollToIndex({ index, animated: false, viewPosition: 0.5 });
      } catch {
        // onScrollToIndexFailed (below) handles the not-yet-measured case.
      }
    });
    setHighlightedMessageId(highlightMessageId);
    if (highlightClearTimerRef.current) clearTimeout(highlightClearTimerRef.current);
    highlightClearTimerRef.current = setTimeout(() => setHighlightedMessageId(null), 2500);
  }, [highlightMessageId, openThreadId, loading, invertedMessages]);

  // Cancel a pending highlight-clear timer if the screen unmounts first.
  useEffect(() => () => {
    if (highlightClearTimerRef.current) clearTimeout(highlightClearTimerRef.current);
  }, []);

  // scrollToIndex can fail when the target row hasn't been measured yet
  // (variable-height rows, no getItemLayout). Approximate with an offset
  // scroll to bring it into range, then retry precisely. Worst case we're left
  // near the first unread — never at a stale mid-history position.
  const onScrollToIndexFailed = useCallback((info) => {
    const offset = (info.averageItemLength || 80) * info.index;
    flatListRef.current?.scrollToOffset({ offset, animated: false });
    setTimeout(() => {
      try {
        flatListRef.current?.scrollToIndex({ index: info.index, animated: false, viewPosition: 0.5 });
      } catch { /* leave at the approximate offset */ }
    }, 150);
  }, []);

  const renderItem = useCallback(({ item }) => (
    <MessageRow
      item={item}
      isGrouped={item._grouped}
      showDate={item._showDate}
      dateLabel={item._dateLabel}
      showUnreadDivider={item._showUnreadDivider}
      seenByText={item._seenByText}
      isOwn={item._isOwn}
      isHighlighted={item.id === highlightedMessageId}
      onLongPress={handleLongPress}
      onReplyPress={handleReplyPress}
      onImagePress={handleImagePress}
      onReactionPress={handleReactionPress}
      onReactionLongPress={handleReactionLongPress}
      onSwipeReply={handleReplyPress}
      onSwipeReact={handleReactionPress}
      onAvatarPress={handleAvatarPress}
      members={workspaceMembers}
      onTogglePreview={handleTogglePreview}
      blockedDomains={blockedDomains}
      onLinkLongPress={handleLinkLongPress}
      channels={workspaceChannels}
      onChannelPress={handleChannelRefPress}
      colors={colors}
      showRepliesInline={showRepliesInline}
      inlineReplies={showRepliesInline ? repliesByParentId[item.id] : undefined}
    />
  ), [colors, handleLongPress, handleReplyPress, handleImagePress, handleReactionPress, handleReactionLongPress, handleAvatarPress, handleTogglePreview, workspaceMembers, blockedDomains, handleLinkLongPress, workspaceChannels, handleChannelRefPress, highlightedMessageId, showRepliesInline, repliesByParentId]);

  const renderFooter = useCallback(() => {
    if (!loadingMore) return null;
    return (
      <View style={styles.loadingMore}>
        <ActivityIndicator size="small" color={colors.primary} />
      </View>
    );
  }, [loadingMore, colors]);

  const typingText = useMemo(() => {
    if (typingUsers.length === 0) return null;
    if (typingUsers.length === 1) return `${typingUsers[0].displayName} is typing...`;
    if (typingUsers.length === 2) return `${typingUsers[0].displayName} and ${typingUsers[1].displayName} are typing...`;
    return 'Several people are typing...';
  }, [typingUsers]);

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: colors.bgPrimary }]}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </View>
    );
  }

  if (loadError && messages.length === 0) {
    return (
      <View style={[styles.container, { backgroundColor: colors.bgPrimary }]}>
        <ErrorState iconName="chatbubble-outline" title="Couldn't load messages" message={loadError} onRetry={() => { setLoadError(null); setRetryCount(c => c + 1); }} />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: colors.bgPrimary }, isTablet && styles.tabletContainer]}
      behavior="padding"
      keyboardVerticalOffset={splitPane ? 0 : headerHeight}
    >
      <View style={[styles.chatContainer, isTablet && { maxWidth: contentMaxWidth }]}>
      {/* Split-mode inline header bar — only rendered on iPad landscape,
          where the native stack header belongs to ChannelListScreen and the
          proxy navigation drops setOptions(). Gives split-mode users access
          to the channel-options menu (pinned messages, pin setlist, etc). */}
      {splitPane && (
        <View style={[styles.splitHeader, { backgroundColor: colors.headerBg, borderBottomColor: colors.border }]}>
          <View style={styles.splitHeaderTitleRow}>
            {!channel.isDM && channel.isPrivate && <Ionicons name="lock-closed" size={14} color={colors.headerText} style={{ marginRight: 6 }} />}
            <Text style={[styles.splitHeaderTitle, { color: colors.headerText }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>
              {channel.isDM
                ? (channel.displayName || 'Direct Message')
                : (channel.isPrivate ? channel.name : `#${channel.name}`)}
            </Text>
          </View>
          {!channel.isDM && (
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              {renderPinIndicator(colors.headerText, styles.splitHeaderMenuButton)}
              <TouchableOpacity
                onPress={handleOpenChannelSearch}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                style={styles.splitHeaderMenuButton}
                accessibilityRole="button"
                accessibilityLabel="Search this channel"
              >
                <Ionicons name="search" size={20} color={colors.headerText} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setShowHeaderMenu(true)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                style={styles.splitHeaderMenuButton}
                accessibilityRole="button"
                accessibilityLabel="More options"
                accessibilityHint="Channel options"
              >
                <Ionicons name="ellipsis-horizontal" size={22} color={colors.headerText} />
              </TouchableOpacity>
            </View>
          )}
        </View>
      )}
      {/* Pinned Setlist Banner */}
      {pinnedSetlist && (
        <View style={[styles.setlistBanner, { backgroundColor: colors.bgTertiary, borderBottomColor: colors.border }]}>
          <TouchableOpacity
            style={styles.setlistHeader}
            onPress={async () => {
              if (!setlistExpanded && !setlistSongs) await loadPinnedSetlistSongs();
              setSetlistExpanded(prev => !prev);
            }}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Toggle pinned setlist"
          >
            <Ionicons name={setlistExpanded ? 'chevron-down' : 'chevron-forward'} size={12} color={colors.textSecondary} style={{ marginRight: 4 }} />
            <Ionicons name="list-outline" size={14} color={colors.textSecondary} />
            <Text style={[styles.setlistName, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.5}>{pinnedSetlist.name}</Text>
            <Text style={[styles.setlistCount, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.2}>{pinnedSetlist._count?.songs || 0} {pinnedSetlist._count?.songs === 1 ? 'song' : 'songs'}</Text>
          </TouchableOpacity>
          {setlistExpanded && (
            <ScrollView style={styles.setlistScroll}>
              {setlistLoadError && !setlistSongs ? (
                // Used to sit on "Loading..." forever when the fetch failed.
                <TouchableOpacity
                  onPress={loadPinnedSetlistSongs}
                  style={{ minHeight: MIN_TOUCH_TARGET, justifyContent: 'center' }}
                  accessibilityRole="button"
                  accessibilityLabel="Couldn't load songs. Retry"
                >
                  <Text style={[styles.setlistMsg, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>
                    Couldn't load songs. <Text style={{ color: colors.primary, fontWeight: '600' }}>Tap to retry</Text>
                  </Text>
                </TouchableOpacity>
              ) : !setlistSongs ? (
                <Text style={[styles.setlistMsg, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>Loading...</Text>
              ) : setlistSongs.length === 0 ? (
                <Text style={[styles.setlistMsg, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>No songs in this setlist</Text>
              ) : (
                (() => {
                  let setNumber = 1;
                  let songIndex = 0;
                  const hasSetBreaks = setlistSongs.some(ss => ss.type === 'SET_BREAK');
                  return setlistSongs.map((ss) => {
                    if (ss.type === 'SET_BREAK') {
                      setNumber++;
                      songIndex = 0;
                      return (
                        <View key={ss.id} style={[styles.setlistBreak, { borderTopColor: colors.border }]} />
                      );
                    }
                    // The encore divider is not an entry: no number, and the
                    // songs after it carry on counting.
                    if (isEncoreMarker(ss)) {
                      return (
                        <Text key={ss.id} style={[styles.setlistMcText, styles.setlistEncoreText, { color: colors.badgeMc }]} maxFontSizeMultiplier={1.2}>{ENCORE_DISPLAY}</Text>
                      );
                    }
                    songIndex++;
                    const showSetHeader = hasSetBreaks && songIndex === 1;
                    return (
                      <View key={ss.id}>
                        {showSetHeader && (
                          <View style={styles.setlistSetHeader}>
                            <Text style={[styles.setlistSetLabel, { color: colors.badgeSet }]} maxFontSizeMultiplier={1.2}>Set {setNumber}</Text>
                          </View>
                        )}
                        <View style={styles.setlistSongRow}>
                          <Text style={[styles.setlistSongIndex, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>{songIndex}</Text>
                          {ss.type === 'MC' ? (
                            <Text style={[styles.setlistMcText, { color: colors.badgeMc }]} maxFontSizeMultiplier={1.2}>{ss.label || 'MC Break'}</Text>
                          ) : ss.song ? (
                            <View style={styles.setlistSongInfo}>
                              <Text style={[styles.setlistSongTitle, { color: colors.textPrimary }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>{ss.song.shortName || ss.song.title}</Text>
                              {ss.song.key ? <Text style={[styles.setlistKeyText, { color: colors.badgeKey }]} maxFontSizeMultiplier={1.2}>{ss.song.key}</Text> : null}
                              {ss.song.bpm ? <Text style={[styles.setlistBpmText, { color: colors.badgeBpm }]} maxFontSizeMultiplier={1.2}>{ss.song.bpm}</Text> : null}
                            </View>
                          ) : (
                            <Text style={[styles.setlistUnknown, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>{ss.label || 'Unknown'}</Text>
                          )}
                        </View>
                      </View>
                    );
                  });
                })()
              )}
            </ScrollView>
          )}
        </View>
      )}
      {!loading && messages.length === 0 ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 }}>
          <Ionicons name="chatbubble-outline" size={40} color={colors.textSecondary} style={{ marginBottom: 8 }} />
          <Text style={{ color: colors.textSecondary, fontSize: 16, textAlign: 'center' }} maxFontSizeMultiplier={1.5}>No messages yet. Say something!</Text>
        </View>
      ) : (
      <FlatList
        ref={flatListRef}
        data={invertedMessages}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        extraData={[highlightedMessageId, showRepliesInline, repliesByParentId]}
        inverted
        onEndReached={loadMore}
        onEndReachedThreshold={0.3}
        // Inverted list: the "start" is the visual bottom (newest edge).
        onStartReached={hasNewer ? loadNewer : undefined}
        onStartReachedThreshold={0.3}
        // Keep the reader's place when a newer page is inserted at index 0
        // (the bottom) of an anchored window; off otherwise so normal chat
        // behaviour at the live edge is unchanged.
        maintainVisibleContentPosition={hasNewer ? { minIndexForVisible: 0 } : undefined}
        onScrollToIndexFailed={onScrollToIndexFailed}
        onScroll={(e) => { scrollOffsetRef.current = e.nativeEvent.contentOffset.y; }}
        scrollEventThrottle={100}
        ListFooterComponent={renderFooter}
        contentContainerStyle={styles.messageList}
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        keyboardShouldPersistTaps="handled"
        // Performance optimizations
        maxToRenderPerBatch={10}
        updateCellsBatchingPeriod={50}
        windowSize={10}
        removeClippedSubviews={false} // Disabled — inverted FlatList + removeClippedSubviews causes rendering bugs on Android
        initialNumToRender={15}
        getItemLayout={undefined} // Can't use with variable height items
      />
      )}
      {hasNewer && (
        <View style={styles.jumpLatestWrap} pointerEvents="box-none">
          <View style={styles.jumpLatestFloat} pointerEvents="box-none">
          <Pressable
            onPress={() => { selectionFeedback(); jumpToLatest(); }}
            style={({ pressed }) => [styles.jumpLatestButton, { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 }]}
            accessibilityRole="button"
            accessibilityLabel="Jump to latest messages"
          >
            {loadingNewer
              ? <ActivityIndicator size="small" color={colors.primaryText} />
              : <Ionicons name="arrow-down" size={16} color={colors.primaryText} />}
            <Text style={[styles.jumpLatestText, { color: colors.primaryText }]} maxFontSizeMultiplier={1.3}>
              Jump to latest
            </Text>
          </Pressable>
          </View>
        </View>
      )}
      {uploadProgress !== null && (
        <View style={[styles.uploadBar, { backgroundColor: colors.bgSecondary }]}>
          <View style={[styles.uploadProgress, { backgroundColor: colors.primary, width: `${Math.round(uploadProgress * 100)}%` }]} />
          <Text style={[styles.uploadText, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>
            Uploading... {Math.round(uploadProgress * 100)}%
          </Text>
        </View>
      )}
      {typingText && (
        <View style={[styles.typingBar, { backgroundColor: colors.bgSecondary }]}>
          <Text style={[styles.typingText, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>
            {typingText}
          </Text>
        </View>
      )}
      <MessageInput
        onSend={handleSend}
        onSendVoice={handleSendVoice}
        onTyping={handleTyping}
        editingMessage={editingMessage}
        onCancelEdit={handleCancelEdit}
        onSendEdit={handleSendEdit}
        members={workspaceMembers}
        channels={workspaceChannels}
      />
      {insets.bottom > 0 && keyboardHeight === 0 && <View style={{ height: insets.bottom }} />}
      </View>

      {/* Action Sheet */}
      <MessageActionSheet
        visible={showActions}
        onClose={() => setShowActions(false)}
        onAction={handleAction}
        onQuickReaction={handleAddReaction}
        isOwnMessage={actionMessage?.author?.id === user?.id}
        isPinned={actionMessage ? pinnedMessageIds.has(actionMessage.id) : false}
        isBookmarked={actionMessage ? savedMessageIds.has(actionMessage.id) : false}
        hasImageAttachment={actionMessage?.attachments?.some(a => a.type === 'IMAGE')}
        hasVideoAttachment={actionMessage?.attachments?.some(a => a.type === 'VIDEO')}
      />

      {/* Emoji Picker */}
      <EmojiPicker
        visible={showEmojiPicker}
        onClose={() => setShowEmojiPicker(false)}
        onSelect={handleAddReaction}
      />

      {/* Image Viewer */}
      <ImageViewer
        visible={!!viewingImage}
        imageUrl={viewingImage}
        onClose={() => setViewingImage(null)}
      />

      {/* Reaction Users Sheet */}
      <ReactionUsersSheet
        visible={reactionUsers.visible}
        reactions={reactionUsers.reactions}
        selectedEmoji={reactionUsers.emoji}
        onClose={closeReactionUsers}
      />

      {/* Header Menu ActionSheet */}
      <ActionSheet
        visible={showHeaderMenu}
        onClose={() => setShowHeaderMenu(false)}
        title={channel.name}
        actions={[
          {
            label: pinnedCount > 0 ? `Pinned Messages (${pinnedCount})` : 'Pinned Messages',
            onPress: () => {
              setShowHeaderMenu(false);
              handleOpenPinned();
            },
          },
          {
            label: pinnedSetlist ? 'Change Pinned Setlist' : 'Pin a Setlist',
            onPress: async () => {
              setShowHeaderMenu(false);
              try {
                const data = await api.getSetlists(workspaceId);
                setSetlistPickerList(data);
                setShowSetlistPicker(true);
              } catch (e) {
                console.error('Failed to load setlists for picker:', e);
              }
            },
          },
          ...(pinnedSetlist ? [{
            label: 'Unpin Setlist',
            destructive: true,
            onPress: async () => {
              setShowHeaderMenu(false);
              try {
                await api.unpinSetlist(channel.id);
                setPinnedSetlist(null);
                setSetlistExpanded(false);
                setSetlistSongs(null);
              } catch (err) {
                Alert.alert('Error', err.message || 'Failed to unpin setlist');
              }
            },
          }] : []),
          {
            label: 'Channel Settings',
            onPress: () => {
              setShowHeaderMenu(false);
              navigation.navigate('ChannelSettings', { channel, workspaceId });
            },
          },
        ]}
      />

      {/* Setlist Picker ActionSheet */}
      <ActionSheet
        visible={showSetlistPicker}
        onClose={() => setShowSetlistPicker(false)}
        title="Pin a Setlist"
        actions={setlistPickerList.map(s => ({
          label: s.name + (pinnedSetlist?.id === s.id ? ' (pinned)' : ''),
          onPress: async () => {
            setShowSetlistPicker(false);
            try {
              await api.pinSetlist(channel.id, s.id);
              // `songs` is the SetlistSong relation, which also holds MC
              // sections and set breaks — count only real songs.
              setPinnedSetlist({
                id: s.id,
                name: s.name,
                _count: { songs: s._count?.songs ?? (s.songs || []).filter(isSongItem).length },
              });
              setSetlistExpanded(false);
              setSetlistSongs(null);
            } catch (err) {
              Alert.alert('Error', err.message || 'Failed to pin setlist');
            }
          },
        }))}
      />

      {/* Link Preview Domain Block ActionSheet */}
      <ActionSheet
        visible={!!linkActionUrl}
        onClose={() => setLinkActionUrl(null)}
        title={linkActionUrl ? (() => { try { return new URL(linkActionUrl).hostname; } catch { return linkActionUrl; } })() : ''}
        actions={(() => {
          if (!linkActionUrl) return [];
          let domain;
          try { domain = new URL(linkActionUrl).hostname; } catch { return []; }
          const isBlocked = blockedDomains.has(domain);
          return [{
            label: isBlocked ? `Show previews from ${domain}` : `Block previews from ${domain}`,
            onPress: () => toggleBlockedDomain(linkActionUrl),
          }];
        })()}
      />

      {/* Report Message Modal */}
      <Modal
        visible={showReportModal}
        transparent
        statusBarTranslucent
        animationType="fade"
        onRequestClose={() => setShowReportModal(false)}
      >
        <KeyboardAvoidingView style={styles.modalOverlay} behavior="padding">
          <View style={[styles.modalContent, { backgroundColor: colors.modalBg || colors.bgSecondary }]} accessibilityViewIsModal>
            <Text style={[styles.modalTitle, { color: colors.textPrimary }]} accessibilityRole="header" maxFontSizeMultiplier={1.6}>Report Message</Text>
            <Text style={[styles.modalSubtitle, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.6}>
              Why are you reporting this message?
            </Text>
            <TextInput
              style={[styles.reportInput, { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.bgTertiary }]}
              placeholder="Reason for reporting..."
              placeholderTextColor={colors.textSecondary}
              value={reportReason}
              onChangeText={setReportReason}
              multiline
              maxLength={500}
              autoFocus={Platform.OS === 'ios'}
              accessibilityLabel="Reason for reporting"
            />
            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: colors.bgTertiary }]}
                onPress={() => { setShowReportModal(false); setActionMessage(null); }}
                accessibilityRole="button"
                accessibilityLabel="Cancel report"
              >
                <Text style={{ color: colors.textPrimary }} maxFontSizeMultiplier={1.5}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: colors.error || '#dc2626', opacity: (reportSubmitting || !reportReason.trim()) ? 0.5 : 1 }]}
                onPress={handleSubmitReport}
                disabled={reportSubmitting || !reportReason.trim()}
                accessibilityState={{ disabled: reportSubmitting || !reportReason.trim() }}
                accessibilityRole="button"
                accessibilityLabel={reportSubmitting ? 'Submitting report' : 'Submit report'}
              >
                <Text style={{ color: colors.errorText || '#fff', fontWeight: '600' }} maxFontSizeMultiplier={1.5}>
                  {reportSubmitting ? 'Submitting...' : 'Report'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  tabletContainer: {
    alignItems: 'center',
  },
  chatContainer: {
    flex: 1,
    width: '100%',
  },
  splitHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: MIN_TOUCH_TARGET,
  },
  splitHeaderTitleRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  splitHeaderTitle: {
    fontSize: 17,
    fontWeight: '600',
    flexShrink: 1,
  },
  splitHeaderMenuButton: {
    minWidth: MIN_TOUCH_TARGET,
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  pinBadge: {
    position: 'absolute',
    top: -6,
    right: -9,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinBadgeText: { color: '#ffffff', fontSize: 10, fontWeight: '700' },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  messageList: {
    paddingVertical: 8,
  },
  inlineReplies: {
    marginLeft: 44,
    marginTop: 4,
    marginBottom: 6,
    paddingLeft: 10,
    borderLeftWidth: 2,
    gap: 8,
  },
  inlineReplyRow: {
    flexDirection: 'row',
    gap: 8,
  },
  inlineReplyAvatar: {
    width: 20,
    height: 20,
    borderRadius: 4,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    flexShrink: 0,
  },
  inlineReplyAvatarImg: {
    width: '100%',
    height: '100%',
  },
  inlineReplyAvatarText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '600',
  },
  inlineReplyName: {
    fontSize: 13,
    fontWeight: '600',
  },
  inlineReplyTime: {
    fontSize: 11,
  },
  inlineReplyContent: {
    fontSize: 13,
  },
  inlineReplyMore: {
    fontSize: 12,
  },
  loadingMore: {
    paddingVertical: 16,
    alignItems: 'center',
  },
  unreadDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginVertical: 8,
  },
  unreadLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#ef4444',
  },
  unreadText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#ef4444',
    paddingHorizontal: 12,
  },
  dateSeparator: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  dateLine: {
    flex: 1,
    height: 1,
  },
  dateText: {
    fontSize: 12,
    fontWeight: '600',
    paddingHorizontal: 12,
  },
  seenByText: {
    fontSize: 12,
    paddingHorizontal: 16,
    paddingTop: 2,
    paddingBottom: 4,
    textAlign: 'right',
  },
  // Zero-height anchor sitting between the list and whatever is below it
  // (upload/typing bars, input) -- the pill floats just above that edge
  // regardless of the input's current height.
  jumpLatestWrap: {
    height: 0,
    overflow: 'visible',
    alignItems: 'center',
    zIndex: 10,
  },
  jumpLatestFloat: {
    position: 'absolute',
    bottom: 12,
  },
  jumpLatestButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: 16,
    borderRadius: MIN_TOUCH_TARGET / 2,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  jumpLatestText: {
    fontSize: 15,
    fontWeight: '600',
  },
  uploadBar: {
    paddingHorizontal: 16,
    paddingVertical: 6,
    position: 'relative',
    overflow: 'hidden',
  },
  uploadProgress: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    opacity: 0.15,
  },
  uploadText: {
    fontSize: 12,
    fontWeight: '500',
  },
  typingBar: {
    paddingHorizontal: 16,
    paddingVertical: 4,
  },
  typingText: {
    fontSize: 13,
    fontStyle: 'italic',
  },
  setlistBanner: {
    borderBottomWidth: 1,
  },
  setlistHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
  },
  setlistChevron: {
    fontSize: 10,
  },
  setlistIcon: {
    fontSize: 14,
  },
  setlistName: {
    fontWeight: '600',
    fontSize: 14,
    flex: 1,
  },
  setlistCount: {
    fontSize: 12,
  },
  setlistScroll: {
    maxHeight: 250,
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  setlistMsg: {
    fontSize: 13,
    paddingVertical: 4,
  },
  setlistBreak: {
    marginVertical: 8,
    borderTopWidth: 1,
  },
  setlistSetHeader: {
    paddingVertical: 4,
  },
  setlistSetLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  setlistSongRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 5,
    gap: 8,
  },
  setlistSongIndex: {
    fontSize: 11,
    width: 20,
    textAlign: 'right',
  },
  setlistEncoreText: { textAlign: 'center', paddingVertical: 4 },
  setlistMcText: {
    fontStyle: 'italic',
    fontSize: 13,
  },
  setlistSongInfo: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  setlistSongTitle: {
    fontSize: 13,
    flex: 1,
  },
  setlistKeyText: {
    fontSize: 11,
  },
  setlistBpmText: {
    fontSize: 11,
  },
  setlistUnknown: {
    fontStyle: 'italic',
    fontSize: 13,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalContent: {
    width: '100%',
    maxWidth: 500,
    borderRadius: 12,
    padding: 20,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 4,
  },
  modalSubtitle: {
    fontSize: 14,
    marginBottom: 12,
  },
  reportInput: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    fontSize: 15,
    minHeight: 80,
    textAlignVertical: 'top',
    marginBottom: 16,
  },
  modalButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  modalButton: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
});
