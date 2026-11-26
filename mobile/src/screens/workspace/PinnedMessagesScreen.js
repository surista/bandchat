import { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  RefreshControl,
  StyleSheet,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { useSocket } from '../../context/SocketContext';
import ErrorState from '../../components/ErrorState';
import api from '../../services/api';
import { format } from 'date-fns';
import { useLayout } from '../../hooks/useLayout';

export default function PinnedMessagesScreen({ navigation, route }) {
  const { channelId } = route.params;
  const { colors } = useTheme();
  const { isTablet, contentMaxWidth } = useLayout();
  const { socket } = useSocket();

  // Ensure back button is always visible
  useEffect(() => {
    navigation.setOptions({
      headerLeft: () => (
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          style={{ marginRight: 8 }}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={22} color={colors.primary} />
        </TouchableOpacity>
      ),
    });
  }, [navigation, colors]);

  const [pins, setPins] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const loadPins = useCallback(async () => {
    try {
      setError(null);
      const data = await api.getPinnedMessages(channelId);
      setPins(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message || 'Failed to load pinned messages');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [channelId]);

  // Refetch on every focus, not just first mount, so returning from a thread
  // or another screen never shows a stale list.
  useFocusEffect(
    useCallback(() => {
      loadPins();
    }, [loadPins])
  );

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    loadPins();
  }, [loadPins]);

  // Listen for pin/unpin events
  useEffect(() => {
    if (!socket) return;

    const handlePinned = (data) => {
      if (data.channelId === channelId) {
        // Pinning is an upsert server-side, so re-pinning re-emits the same row.
        setPins(prev => (prev.some(p => p.id === data.id) ? prev : [data, ...prev]));
      }
    };

    const handleUnpinned = (data) => {
      if (data.channelId === channelId) {
        setPins(prev => prev.filter(p => p.messageId !== data.messageId));
      }
    };

    socket.on('message:pinned', handlePinned);
    socket.on('message:unpinned', handleUnpinned);

    return () => {
      socket.off('message:pinned', handlePinned);
      socket.off('message:unpinned', handleUnpinned);
    };
  }, [socket, channelId]);

  const handleUnpin = useCallback(async (messageId) => {
    try {
      await api.unpinMessage(messageId);
      // Don't wait for the socket echo — it never arrives if the socket is
      // down, and the row would sit there looking un-unpinned.
      setPins(prev => prev.filter(p => p.messageId !== messageId));
    } catch (err) {
      Alert.alert('Error', 'Failed to unpin message');
    }
  }, []);

  const renderPin = useCallback(({ item }) => {
    const msg = item.message;
    if (!msg) return null;

    return (
      <View style={[styles.pinCard, { backgroundColor: colors.bgSecondary, borderColor: colors.border }]}>
        <View style={styles.pinHeader}>
          {msg.author?.avatarUrl ? (
            <Image source={{ uri: msg.author.avatarUrl }} style={styles.avatar} accessibilityLabel={`${msg.author.displayName || 'User'} avatar`} />
          ) : (
            <View style={[styles.avatarFallback, { backgroundColor: colors.primary }]}>
              <Text style={styles.avatarInitial}>
                {(msg.author?.displayName || '?')[0].toUpperCase()}
              </Text>
            </View>
          )}
          <Text style={[styles.authorName, { color: colors.textPrimary }]} numberOfLines={1}>
            {msg.author?.displayName || msg.removedUserName || 'Deleted User'}
          </Text>
          <Text style={[styles.pinDate, { color: colors.textSecondary }]}>
            {item.createdAt ? format(new Date(item.createdAt), 'dd-MMM-yyyy h:mm a') : ''}
          </Text>
        </View>
        {msg.content ? (
          <Text style={[styles.messageContent, { color: colors.textPrimary }]} numberOfLines={4}>
            {msg.content}
          </Text>
        ) : null}
        {msg.attachments?.length > 0 && (
          <Text style={[styles.attachmentHint, { color: colors.textSecondary }]}>
            {msg.attachments.length} attachment{msg.attachments.length > 1 ? 's' : ''}
          </Text>
        )}
        <View style={styles.pinFooter}>
          {item.pinnedBy && (
            <Text style={[styles.pinnedBy, { color: colors.textSecondary }]}>
              Pinned by {item.pinnedBy.displayName}
            </Text>
          )}
          <TouchableOpacity onPress={() => handleUnpin(item.messageId)} hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }} accessibilityRole="button" accessibilityLabel="Unpin message">
            <Text style={[styles.unpinButton, { color: colors.primary }]}>Unpin</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }, [colors, handleUnpin]);

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: colors.bgPrimary }, isTablet && styles.tabletContainer]}>
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </View>
    );
  }

  // A failed refresh shouldn't replace pins that are already on screen.
  if (error && pins.length === 0) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.bgPrimary }, isTablet && styles.tabletContainer]} edges={['bottom']}>
        <ErrorState message={error} onRetry={loadPins} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.bgPrimary }, isTablet && styles.tabletContainer]} edges={['bottom']}>
      <FlatList
        data={pins}
        keyExtractor={(item) => item.id || item.messageId}
        renderItem={renderPin}
        // The large-title header is translucent on iOS; without this the
        // first pinned cards render underneath it and look missing.
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={pins.length === 0 ? styles.centered : styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.primary} colors={[colors.primary]} />}
        ListHeaderComponent={pins.length > 0 ? (
          <Text style={[styles.count, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>
            {pins.length} pinned message{pins.length !== 1 ? 's' : ''}
          </Text>
        ) : null}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Ionicons name="pin-outline" size={48} color={colors.textSecondary} style={{ marginBottom: 12 }} />
            <Text style={[styles.emptyTitle, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.5}>No pinned messages</Text>
            <Text style={[styles.emptyHint, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>
              Long press a message and tap Pin to save it here
            </Text>
          </View>
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  tabletContainer: { maxWidth: 700, width: '100%', alignSelf: 'center' },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 40 },
  listContent: { padding: 12, gap: 10 },
  count: { fontSize: 13, paddingHorizontal: 4 },
  pinCard: {
    borderRadius: 10,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  pinHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  avatar: { width: 28, height: 28, borderRadius: 14, marginRight: 8 },
  avatarFallback: { width: 28, height: 28, borderRadius: 14, marginRight: 8, justifyContent: 'center', alignItems: 'center' },
  avatarInitial: { color: '#fff', fontSize: 13, fontWeight: '700' },
  authorName: { fontSize: 14, fontWeight: '700', flex: 1 },
  pinDate: { fontSize: 12, marginLeft: 8 },
  messageContent: { fontSize: 15, lineHeight: 21 },
  attachmentHint: { fontSize: 13, marginTop: 4, fontStyle: 'italic' },
  pinFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
  pinnedBy: { fontSize: 12 },
  unpinButton: { fontSize: 13, fontWeight: '600' },
  emptyContainer: { alignItems: 'center' },
  emptyIcon: { fontSize: 48, marginBottom: 12 },
  emptyTitle: { fontSize: 18, fontWeight: '700', marginBottom: 6 },
  emptyHint: { fontSize: 14, textAlign: 'center', maxWidth: 280, lineHeight: 20 },
});
