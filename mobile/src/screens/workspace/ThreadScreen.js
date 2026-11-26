import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  ActivityIndicator,
  Alert,
  Keyboard,
  Modal,
  Platform,
  StyleSheet,
  TextInput,
  TouchableOpacity,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useHeaderHeight } from '@react-navigation/elements';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useSocket } from '../../context/SocketContext';
import { useToast } from '../../context/ToastContext';
import api from '../../services/api';
import notificationService from '../../services/notifications';
import MessageBubble from '../../components/MessageBubble';
import MessageInput from '../../components/MessageInput';
import MessageActionSheet from '../../components/MessageActionSheet';
import EmojiPicker from '../../components/EmojiPicker';
import ImageViewer from '../../components/ImageViewer';
import ActionSheet from '../../components/ActionSheet';
import ReactionUsersSheet from '../../components/ReactionUsersSheet';
import ErrorState from '../../components/ErrorState';
import { useLayout } from '../../hooks/useLayout';
import useMessageActions from '../../hooks/useMessageActions';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { successNotification, errorNotification, selectionFeedback } from '../../utils/haptics';

export default function ThreadScreen({ navigation, route }) {
  const { parentMessage, channelId, workspaceId, highlightMessageId = null } = route.params;
  const { user } = useAuth();
  const { colors } = useTheme();
  const { socket, startTyping, stopTyping } = useSocket();
  const toast = useToast();
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  const { isTablet, contentMaxWidth } = useLayout();

  const [parent, setParent] = useState(parentMessage);
  const [replies, setReplies] = useState([]);
  const parentRef = useRef(parent);
  const repliesRef = useRef(replies);
  const flatListRef = useRef(null);
  useEffect(() => { parentRef.current = parent; }, [parent]);
  useEffect(() => { repliesRef.current = replies; }, [replies]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [workspaceMembers, setWorkspaceMembers] = useState([]);
  const [workspaceChannels, setWorkspaceChannels] = useState([]);
  const [highlightedMessageId, setHighlightedMessageId] = useState(null);

  const parentIdRef = useRef(parentMessage.id);

  // Android: track whether the keyboard is up (drops the nav-bar spacer).
  // Avoidance itself is keyboard-controller's KeyboardAvoidingView.
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const showSub = Keyboard.addListener('keyboardDidShow', (e) => {
      setKeyboardHeight(e.endCoordinates.height);
      setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: true });
      }, 100);
    });
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboardHeight(0);
    });
    return () => { showSub.remove(); hideSub.remove(); };
  }, []);

  // Suppress foreground notifications for this channel while viewing thread
  useEffect(() => {
    notificationService.setActiveChannel(channelId);
    notificationService.clearBadge();
    return () => notificationService.clearActiveChannel();
  }, [channelId]);

  const findMessage = useCallback((id) => {
    if (parentRef.current?.id === id) return parentRef.current;
    return repliesRef.current.find(m => m.id === id);
  }, []);

  // Saved (bookmarked) message ids, so the sheet can say Save vs Unsave.
  const [savedMessageIds, setSavedMessageIds] = useState(new Set());
  useEffect(() => {
    if (!workspaceId) return;
    api.getSavedMessages(workspaceId).then(saved => {
      setSavedMessageIds(new Set(saved.map(s => s.messageId)));
    }).catch(() => {});
  }, [workspaceId]);

  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);

  // The action sheet lists Save and Report for thread messages too, but this
  // screen never supplied handlers for them — they closed the sheet and did
  // nothing. Mirrors ChannelScreen's extraActions. Pinning is a channel-level
  // feature with no thread UI, so that row is hidden instead (hiddenActions
  // on the sheet below).
  const extraActions = useMemo(() => ({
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
  }), [savedMessageIds, toast]);

  const {
    actionMessage, showActions, showEmojiPicker, editingMessage, viewingImage,
    blockedDomains, linkActionUrl, reactionUsers,
    setShowActions, setShowEmojiPicker, setViewingImage, setLinkActionUrl, setActionMessage,
    handleLongPress, handleAction, handleAddReaction, handleSendEdit,
    handleCancelEdit, handleReactionPress, handleReactionLongPress, closeReactionUsers,
    handleImagePress, handleTogglePreview, handleLinkLongPress, toggleBlockedDomain,
  } = useMessageActions({ findMessage, extraActions, workspaceId, channelId });

  const handleSubmitReport = useCallback(async () => {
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
  }, [actionMessage, reportReason, setActionMessage]);

  useEffect(() => {
    let cancelled = false;

    const init = async () => {
      try {
        setLoadError(null);
        const data = await api.getReplies(parentMessage.id);
        if (cancelled) return;
        setReplies(data.replies || []);
        // Fire-and-forget, outside the load path: a failed read receipt must
        // not replace replies that loaded fine with "Couldn't load thread".
        api.markThreadRead(parentMessage.id).catch(() => {});
      } catch (err) {
        if (!cancelled) setLoadError('Failed to load replies');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    init();
    return () => { cancelled = true; };
  }, [parentMessage.id]);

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

  // Socket events for thread updates
  useEffect(() => {
    if (!socket) return;

    const handleReply = ({ parentId, message: reply }) => {
      if (parentId !== parentIdRef.current) return;
      setReplies(prev => {
        if (prev.some(r => r.id === reply.id)) return prev;
        // Replace optimistic message if matching
        const optimisticIdx = prev.findIndex(
          m => m.pending && m.author?.id === reply.author?.id && m.content === reply.content
        );
        if (optimisticIdx !== -1) {
          const updated = [...prev];
          updated[optimisticIdx] = reply;
          return updated;
        }
        return [...prev, reply];
      });
      api.markThreadRead(parentIdRef.current).catch(() => {});
      // The reply list isn't inverted, so a new reply lands off-screen with
      // no indication if the user has scrolled up in a long thread.
      requestAnimationFrame(() => flatListRef.current?.scrollToEnd({ animated: true }));
    };

    const handleUpdatedMessage = (message) => {
      if (message.id === parentIdRef.current) {
        setParent(message);
      }
      setReplies(prev => prev.map(r => r.id === message.id ? message : r));
    };

    const handleDeletedMessage = ({ messageId }) => {
      setReplies(prev => prev.filter(r => r.id !== messageId));
    };

    const handleReactionAdded = ({ messageId, reaction }) => {
      if (messageId === parentIdRef.current) {
        setParent(prev => ({ ...prev, reactions: [...(prev.reactions || []), reaction] }));
      }
      setReplies(prev => prev.map(r => {
        if (r.id !== messageId) return r;
        return { ...r, reactions: [...(r.reactions || []), reaction] };
      }));
    };

    const handleReactionRemoved = ({ messageId, emoji, userId }) => {
      const filterReactions = (reactions) =>
        (reactions || []).filter(r => !(r.emoji === emoji && r.userId === userId));

      if (messageId === parentIdRef.current) {
        setParent(prev => ({ ...prev, reactions: filterReactions(prev.reactions) }));
      }
      setReplies(prev => prev.map(r => {
        if (r.id !== messageId) return r;
        return { ...r, reactions: filterReactions(r.reactions) };
      }));
    };

    socket.on('message:reply', handleReply);
    socket.on('message:updated', handleUpdatedMessage);
    socket.on('message:deleted', handleDeletedMessage);
    socket.on('reaction:added', handleReactionAdded);
    socket.on('reaction:removed', handleReactionRemoved);

    return () => {
      socket.off('message:reply', handleReply);
      socket.off('message:updated', handleUpdatedMessage);
      socket.off('message:deleted', handleDeletedMessage);
      socket.off('reaction:added', handleReactionAdded);
      socket.off('reaction:removed', handleReactionRemoved);
    };
  }, [socket]);

  const handleSend = useCallback(async (content, attachmentOrArray) => {
    const fileList = !attachmentOrArray ? [] :
      Array.isArray(attachmentOrArray) ? attachmentOrArray :
      [attachmentOrArray];
    const hasFiles = fileList.length > 0;

    const optimisticReply = {
      id: `temp-${Date.now()}`,
      content: content || '',
      author: { id: user.id, displayName: user.displayName, avatarUrl: user.avatarUrl },
      channelId,
      parentId: parentMessage.id,
      createdAt: new Date().toISOString(),
      reactions: [],
      attachments: fileList.map((att, i) => ({
        id: `temp-att-${Date.now()}-${i}`,
        type: att.isVideo ? 'VIDEO' : att.isAudio ? 'AUDIO' : 'IMAGE',
        url: att.uri,
        pending: true,
      })),
      pending: true,
    };

    setReplies(prev => [...prev, optimisticReply]);
    requestAnimationFrame(() => flatListRef.current?.scrollToEnd({ animated: true }));

    try {
      let uploadedAttachments = null;
      if (hasFiles) {
        const uploads = [];
        for (const att of fileList) {
          const uploaded = await api.uploadFile(att.uri, att.filename, att.mimeType, workspaceId);
          uploads.push(uploaded);
        }
        uploadedAttachments = uploads;
      }
      const saved = await api.sendMessage(channelId, content || '', parentMessage.id, uploadedAttachments);
      setReplies(prev => prev.map(r =>
        r.id === optimisticReply.id ? saved : r
      ));
    } catch (err) {
      setReplies(prev => prev.filter(r => r.id !== optimisticReply.id));
      toast.error('Failed to send reply');
    }
  }, [user, channelId, parentMessage.id, workspaceId, toast]);

  const handleSendVoice = useCallback(async (uri) => {
    const filename = `voice-${Date.now()}.m4a`;
    const optimisticReply = {
      id: `temp-${Date.now()}`,
      content: '',
      author: { id: user.id, displayName: user.displayName, avatarUrl: user.avatarUrl },
      channelId,
      parentId: parentMessage.id,
      createdAt: new Date().toISOString(),
      reactions: [],
      attachments: [{ id: `temp-att-${Date.now()}`, type: 'AUDIO', url: uri, filename, pending: true }],
      pending: true,
    };

    setReplies(prev => [...prev, optimisticReply]);
    requestAnimationFrame(() => flatListRef.current?.scrollToEnd({ animated: true }));

    try {
      const uploaded = await api.uploadFile(uri, filename, 'audio/mp4', workspaceId);
      const saved = await api.sendMessage(channelId, '', parentMessage.id, [uploaded]);
      setReplies(prev => prev.map(r =>
        r.id === optimisticReply.id ? saved : r
      ));
    } catch (err) {
      setReplies(prev => prev.filter(r => r.id !== optimisticReply.id));
      toast.error('Failed to send voice message');
    }
  }, [user, channelId, parentMessage.id, workspaceId, toast]);

  const handleTyping = useCallback((isTyping) => {
    if (isTyping) startTyping(channelId);
    else stopTyping(channelId);
  }, [channelId, startTyping, stopTyping]);

  // Avatar press → profile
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
      navigation.navigate('Channel', { channel: ch, workspaceId });
    }
  }, [navigation, workspaceId]);

  // Build list: parent message + separator + replies
  const listData = useMemo(() => {
    const items = [
      { ...parent, _isParent: true, _itemType: 'parent' },
      { id: '__separator', _itemType: 'separator', replyCount: replies.length },
      ...replies.map(r => ({ ...r, _itemType: 'reply' })),
    ];
    return items;
  }, [parent, replies]);

  const renderItem = useCallback(({ item }) => {
    if (item._itemType === 'separator') {
      return (
        <View style={[styles.separator, { borderBottomColor: colors.border }]}>
          <Text style={[styles.separatorText, { color: colors.textSecondary }]} accessibilityRole="header" maxFontSizeMultiplier={1.5}>
            {item.replyCount} {item.replyCount === 1 ? 'reply' : 'replies'}
          </Text>
        </View>
      );
    }
    return (
      <MessageBubble
        message={item}
        isGrouped={false}
        onLongPress={handleLongPress}
        onImagePress={handleImagePress}
        onReactionPress={handleReactionPress}
        onReactionLongPress={handleReactionLongPress}
        onSwipeReact={handleReactionPress}
        onAvatarPress={handleAvatarPress}
        members={workspaceMembers}
        isOwn={item.author?.id === user?.id}
        isHighlighted={item.id === highlightedMessageId}
        onTogglePreview={handleTogglePreview}
        blockedDomains={blockedDomains}
        onLinkLongPress={handleLinkLongPress}
        channels={workspaceChannels}
        onChannelPress={handleChannelRefPress}
      />
    );
  }, [colors, handleLongPress, handleImagePress, handleReactionPress, handleReactionLongPress, handleAvatarPress, handleTogglePreview, workspaceMembers, user?.id, blockedDomains, handleLinkLongPress, workspaceChannels, handleChannelRefPress, highlightedMessageId]);

  // Scroll to and briefly highlight a specific reply (or the parent message)
  // when arriving from a search result or thread-reply notification. Keyed
  // on the specific highlightMessageId (not a boolean latch) in case this
  // screen instance is ever reused across repeated navigations, the same
  // reasoning as ChannelScreen's equivalent effect.
  const highlightResolvedForRef = useRef(null);
  const highlightClearTimerRef = useRef(null);
  useEffect(() => {
    if (!highlightMessageId || loading) return;
    if (highlightResolvedForRef.current === highlightMessageId) return;
    const index = listData.findIndex(item => item.id === highlightMessageId);
    if (index < 0) {
      highlightResolvedForRef.current = highlightMessageId;
      return;
    }
    highlightResolvedForRef.current = highlightMessageId;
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
  }, [highlightMessageId, loading, listData]);

  // Cancel a pending highlight-clear timer if the screen unmounts first.
  useEffect(() => () => {
    if (highlightClearTimerRef.current) clearTimeout(highlightClearTimerRef.current);
  }, []);

  const onScrollToIndexFailed = useCallback((info) => {
    const offset = (info.averageItemLength || 80) * info.index;
    flatListRef.current?.scrollToOffset({ offset, animated: false });
    setTimeout(() => {
      try {
        flatListRef.current?.scrollToIndex({ index: info.index, animated: false, viewPosition: 0.5 });
      } catch { /* leave at the approximate offset */ }
    }, 150);
  }, []);

  const handleRetry = useCallback(() => {
    setLoading(true);
    setLoadError(null);
    (async () => {
      try {
        const data = await api.getReplies(parentMessage.id);
        setReplies(data.replies || []);
        api.markThreadRead(parentMessage.id).catch(() => {});
      } catch (err) {
        setLoadError('Failed to load replies');
      } finally {
        setLoading(false);
      }
    })();
  }, [parentMessage.id]);

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: colors.bgPrimary }]}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </View>
    );
  }

  if (loadError) {
    return (
      <View style={[styles.container, { backgroundColor: colors.bgPrimary }]}>
        <ErrorState
          title="Couldn't load thread"
          message={loadError}
          onRetry={handleRetry}
        />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: colors.bgPrimary }, isTablet && styles.tabletContainer]}
      behavior="padding"
      keyboardVerticalOffset={headerHeight}
    >
      <View style={[styles.chatContainer, isTablet && { maxWidth: contentMaxWidth }]}>
      <FlatList
        ref={flatListRef}
        data={listData}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        extraData={highlightedMessageId}
        onScrollToIndexFailed={onScrollToIndexFailed}
        contentContainerStyle={styles.listContent}
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        keyboardShouldPersistTaps="handled"
        maxToRenderPerBatch={10}
        windowSize={10}
        initialNumToRender={15}
        removeClippedSubviews={Platform.OS === 'android'}
      />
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

      {/* Action Sheet */}
      <MessageActionSheet
        visible={showActions}
        onClose={() => setShowActions(false)}
        onAction={handleAction}
        onQuickReaction={handleAddReaction}
        isOwnMessage={actionMessage?.author?.id === user?.id}
        isBookmarked={actionMessage ? savedMessageIds.has(actionMessage.id) : false}
        hideReply
        hiddenActions={THREAD_HIDDEN_ACTIONS}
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
      </View>

      {/* Report Message Modal — same flow as ChannelScreen's */}
      <Modal
        visible={showReportModal}
        transparent
        statusBarTranslucent
        animationType="fade"
        onRequestClose={() => setShowReportModal(false)}
      >
        <KeyboardAvoidingView style={styles.modalOverlay} behavior="padding">
          <View
            style={[styles.modalContent, { backgroundColor: colors.modalBg || colors.bgSecondary }]}
            accessibilityViewIsModal
            onAccessibilityEscape={() => setShowReportModal(false)}
          >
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
                accessibilityRole="button"
                accessibilityState={{ disabled: reportSubmitting || !reportReason.trim() }}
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

// Actions the message sheet offers that have no meaning inside a thread.
const THREAD_HIDDEN_ACTIONS = ['pin'];

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalContent: { width: '100%', maxWidth: 500, borderRadius: 12, padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: '700', marginBottom: 4 },
  modalSubtitle: { fontSize: 14, marginBottom: 12 },
  reportInput: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    fontSize: 15,
    minHeight: 80,
    textAlignVertical: 'top',
    marginBottom: 16,
  },
  modalButtons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  modalButton: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 8, alignItems: 'center' },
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
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  listContent: {
    paddingVertical: 8,
  },
  separator: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginBottom: 4,
  },
  separatorText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
