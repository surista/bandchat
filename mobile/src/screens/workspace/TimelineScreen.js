import { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
  RefreshControl,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { useSocket } from '../../context/SocketContext';
import api from '../../services/api';
import { format, isToday, isYesterday } from 'date-fns';
import { useLayout } from '../../hooks/useLayout';
import ErrorState from '../../components/ErrorState';

function formatMessageDate(date) {
  const d = new Date(date);
  if (isToday(d)) return format(d, "'Today at' h:mm a");
  if (isYesterday(d)) return format(d, "'Yesterday at' h:mm a");
  return format(d, 'EEE, MMM d, h:mm a');
}

export default function TimelineScreen({ navigation, route }) {
  const { workspaceId } = route.params;
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { isTablet, contentMaxWidth } = useLayout();
  const { socket } = useSocket();
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState(null);
  const messagesRef = useRef(messages);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    // Title only — the stack's themed header applies. Overriding it with
    // bgPrimary/textPrimary put a white large title and white status-bar
    // icons on a white header in light mode.
    navigation.setOptions({ title: 'All Messages' });
  }, [navigation]);

  const loadTimeline = useCallback(async (cursor = null, isRefresh = false) => {
    try {
      const data = await api.getMessagesTimeline(workspaceId, cursor);
      const msgs = data?.messages || [];
      if (isRefresh || !cursor) {
        setMessages(msgs);
      } else {
        setMessages(prev => [...prev, ...msgs]);
      }
      setHasMore(data?.hasMore || false);
      setNextCursor(data?.nextCursor || null);
      setLoadError(false);
    } catch (err) {
      console.error('Failed to load timeline:', err);
      // Only matters when there's nothing on screen — see the render below.
      setLoadError(true);
    } finally {
      setLoading(false);
      setLoadingMore(false);
      setRefreshing(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    loadTimeline();
  }, [loadTimeline]);

  // Refresh when the screen regains focus so messages sent in other screens appear
  useFocusEffect(
    useCallback(() => {
      loadTimeline(null, true);
    }, [loadTimeline])
  );

  // Listen for new messages across all channels (socket auto-joins all accessible channel rooms)
  useEffect(() => {
    if (!socket) return;

    const handleNewMessage = (message) => {
      if (!message?.id) return;
      setMessages(prev => {
        if (prev.some(m => m.id === message.id)) return prev;
        return [message, ...prev];
      });
    };

    const handleMessageUpdated = (message) => {
      if (!message?.id) return;
      setMessages(prev => prev.map(m => (m.id === message.id ? { ...m, ...message } : m)));
    };

    const handleMessageDeleted = ({ messageId }) => {
      if (!messageId) return;
      setMessages(prev => prev.filter(m => m.id !== messageId));
    };

    socket.on('message:new', handleNewMessage);
    socket.on('message:updated', handleMessageUpdated);
    socket.on('message:deleted', handleMessageDeleted);
    return () => {
      socket.off('message:new', handleNewMessage);
      socket.off('message:updated', handleMessageUpdated);
      socket.off('message:deleted', handleMessageDeleted);
    };
  }, [socket]);

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    loadTimeline(null, true);
  }, [loadTimeline]);

  const loadMore = useCallback(() => {
    if (loadingMore || !hasMore || !nextCursor) return;
    setLoadingMore(true);
    loadTimeline(nextCursor);
  }, [loadingMore, hasMore, nextCursor, loadTimeline]);

  const navigateToChannel = useCallback((msg) => {
    if (!msg.channel) return;
    // If this is a thread reply, pass openThreadId so ChannelScreen pushes
    // ThreadScreen on top once messages load (same plumbing as the v1.07.05
    // thread-reply push deep-link). Without this, tapping a reply would land
    // the user on the channel with no way to reach the thread — particularly
    // bad when the parent's "N replies" badge is stale and the user can't
    // find the thread entry point.
    navigation.navigate('Channel', {
      channel: {
        id: msg.channel.id,
        name: msg.channel.name,
        isDM: msg.channel.isDirect,
      },
      workspaceId,
      // Jump to this message (ChannelScreen forwards it to the thread for a
      // reply) instead of landing at the bottom of the channel.
      highlightMessageId: msg.id,
      ...(msg.parentId && { openThreadId: msg.parentId }),
    });
  }, [navigation, workspaceId]);

  const renderItem = useCallback(({ item: msg }) => {
    const channelName = msg.channel?.isDirect
      ? `DM with ${msg.author?.displayName || 'User'}`
      : `#${msg.channel?.name || 'unknown'}`;
    const isThreadReply = !!msg.parentId;
    const channelLabel = isThreadReply && msg.parent
      ? `replied to ${msg.parent.author?.displayName || 'someone'} in ${channelName}`
      : channelName;

    return (
      <TouchableOpacity
        style={[styles.card, { backgroundColor: colors.bgSecondary, borderColor: colors.border }]}
        onPress={() => navigateToChannel(msg)}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`Message from ${msg.author?.displayName || 'Unknown'} in ${channelName}`}
      >
        <View style={styles.header}>
          <View style={styles.authorRow}>
            {msg.author?.avatarUrl ? (
              <Image source={{ uri: msg.author.avatarUrl }} style={styles.avatar} accessible={false} />
            ) : (
              <View style={[styles.avatarFallback, { backgroundColor: '#16a34a' }]}>
                <Text style={styles.avatarText}>{msg.author?.displayName?.[0] || '?'}</Text>
              </View>
            )}
            <View style={styles.authorInfo}>
              <Text style={[styles.authorName, { color: colors.textPrimary }]}>
                {msg.author?.displayName || 'Unknown'}
              </Text>
              <Text style={[styles.meta, { color: colors.textSecondary }]}>
                {formatMessageDate(msg.createdAt)}
              </Text>
            </View>
          </View>
          <View style={[styles.channelBadge, { backgroundColor: colors.bgTertiary }]}>
            <Text style={[styles.channelBadgeText, { color: colors.textSecondary }]} numberOfLines={1}>
              {channelLabel}
            </Text>
          </View>
        </View>
        {isThreadReply && msg.parent?.content ? (
          <View style={[styles.threadParent, { borderLeftColor: colors.border }]}>
            <Text style={[styles.threadParentText, { color: colors.textSecondary }]} numberOfLines={1}>
              {msg.parent.content}
            </Text>
          </View>
        ) : null}
        {msg.content ? (
          <Text style={[styles.content, { color: colors.textPrimary }]} numberOfLines={3}>
            {msg.content}
          </Text>
        ) : null}
        {msg.attachments?.length > 0 && (
          <View style={styles.attachments}>
            {msg.attachments.slice(0, 2).map((att) => (
              att.type === 'IMAGE' ? (
                <Image
                  key={att.id}
                  source={{ uri: att.thumbnailUrl || att.url }}
                  style={styles.attachmentImage}
                  contentFit="cover"
                  accessible={false}
                />
              ) : (
                <Text key={att.id} style={[styles.attachmentFile, { color: colors.textSecondary }]}>
                  <Ionicons name="attach" size={13} color={colors.textSecondary} /> {att.filename}
                </Text>
              )
            ))}
            {msg.attachments.length > 2 && (
              <Text style={[styles.moreAttachments, { color: colors.textSecondary }]}>
                +{msg.attachments.length - 2} more
              </Text>
            )}
          </View>
        )}
        {!isThreadReply && msg._count?.replies > 0 && (
          <Text style={[styles.replyCount, { color: colors.primary }]}>
            {msg._count.replies} {msg._count.replies === 1 ? 'reply' : 'replies'}
          </Text>
        )}
      </TouchableOpacity>
    );
  }, [colors, navigateToChannel]);

  const renderFooter = useCallback(() => {
    if (!loadingMore) return null;
    return (
      <View style={styles.footer}>
        <ActivityIndicator size="small" color={colors.primary} />
      </View>
    );
  }, [loadingMore, colors]);

  if (loading) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: colors.bgPrimary }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  // A failed load with nothing to show is an error, not "No messages yet".
  // (With messages already on screen a failed refresh just keeps them.)
  if (loadError && messages.length === 0) {
    return (
      <View style={[styles.container, { backgroundColor: colors.bgPrimary }]}>
        <ErrorState
          iconName="cloud-offline-outline"
          title="Couldn't load messages"
          message="Check your connection and try again."
          onRetry={() => { setLoading(true); loadTimeline(null, true); }}
        />
      </View>
    );
  }

  if (messages.length === 0) {
    return (
      <View style={[styles.emptyContainer, { backgroundColor: colors.bgPrimary }]}>
        <Ionicons name="time-outline" size={48} color={colors.textSecondary} style={{ marginBottom: 12 }} />
        <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>No messages yet</Text>
        <Text style={[styles.emptyDescription, { color: colors.textSecondary }]}>
          Messages from all your channels and DMs will appear here in chronological order.
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.bgPrimary }, isTablet && styles.tabletContainer]}>
      <FlatList
        data={messages}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={[styles.list, Platform.OS === 'android' && { paddingBottom: insets.bottom + 12 }]}
        onEndReached={loadMore}
        onEndReachedThreshold={0.3}
        ListFooterComponent={renderFooter}
        contentInsetAdjustmentBehavior={Platform.OS === 'ios' ? 'automatic' : 'never'}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
            progressBackgroundColor={colors.bgSecondary}
          />
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  tabletContainer: { maxWidth: 700, width: '100%', alignSelf: 'center' },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  emptyIcon: {
    fontSize: 48,
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 8,
  },
  emptyDescription: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  list: {
    padding: 12,
  },
  card: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    marginBottom: 10,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
  },
  avatarFallback: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  authorInfo: {
    marginLeft: 8,
    flex: 1,
  },
  authorName: {
    fontSize: 14,
    fontWeight: '600',
  },
  meta: {
    fontSize: 12,
    marginTop: 1,
  },
  channelBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    maxWidth: 120,
  },
  channelBadgeText: {
    fontSize: 11,
    fontWeight: '500',
  },
  content: {
    fontSize: 14,
    lineHeight: 20,
    marginTop: 8,
  },
  attachments: {
    marginTop: 8,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  attachmentImage: {
    width: 60,
    height: 60,
    borderRadius: 6,
  },
  attachmentFile: {
    fontSize: 12,
  },
  moreAttachments: {
    fontSize: 12,
    alignSelf: 'center',
  },
  replyCount: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 8,
  },
  threadParent: {
    borderLeftWidth: 2,
    paddingLeft: 8,
    marginBottom: 4,
    marginTop: 2,
  },
  threadParentText: {
    fontSize: 12,
    fontStyle: 'italic',
  },
  footer: {
    paddingVertical: 16,
    alignItems: 'center',
  },
});
