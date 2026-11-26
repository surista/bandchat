import { useState, useEffect, useCallback, useLayoutEffect, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  Modal,
  ScrollView,
  Alert,
  ActivityIndicator,
  RefreshControl,
  Platform,
  StyleSheet,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatDistanceToNow, parseISO } from 'date-fns';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { SkeletonList } from '../../components/SkeletonLoader';
import { successNotification } from '../../utils/haptics';
import { Ionicons } from '@expo/vector-icons';
import ErrorState from '../../components/ErrorState';
import PressableRow from '../../components/PressableRow';
import ActionSheet from '../../components/ActionSheet';
import api from '../../services/api';
import { useLayout } from '../../hooks/useLayout';
import useModalDiscardGuard from '../../hooks/useModalDiscardGuard';

function timeAgo(dateStr) {
  try {
    return formatDistanceToNow(parseISO(dateStr), { addSuffix: true });
  } catch {
    return '';
  }
}

export default function PollsScreen({ navigation, route }) {
  const { workspaceId } = route.params;
  const { colors } = useTheme();
  const { isTablet, contentMaxWidth } = useLayout();
  const { user } = useAuth();

  const [polls, setPolls] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [showClosed, setShowClosed] = useState(false);

  // Per-poll vote selections (keyed by poll id)
  const [selections, setSelections] = useState({});
  const [voting, setVoting] = useState({});

  // Create modal
  const [showCreate, setShowCreate] = useState(false);
  const [question, setQuestion] = useState('');
  const [description, setDescription] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [creating, setCreating] = useState(false);
  const requestCloseForm = useModalDiscardGuard(showCreate, [question, description, options, allowMultiple, isAnonymous], () => setShowCreate(false));

  // Action sheet
  const [selectedPoll, setSelectedPoll] = useState(null);

  // Closing/deleting a poll is limited to its creator or a workspace admin on
  // the server — only offer the actions to people who can use them.
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    let cancelled = false;
    api.getWorkspace(workspaceId).then(ws => {
      const membership = ws.members?.find(m => m.userId === user?.id);
      if (!cancelled) setIsAdmin(membership?.role === 'ADMIN');
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [workspaceId, user?.id]);
  const [showActions, setShowActions] = useState(false);

  const loadingRef = useRef(loading);
  useEffect(() => { loadingRef.current = loading; }, [loading]);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <TouchableOpacity
          onPress={() => openCreateModal()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityRole="button"
          accessibilityLabel="Create poll"
        >
          <Ionicons name="add" size={28} color={colors.primary} />
        </TouchableOpacity>
      ),
    });
  }, [navigation, colors.primary]);

  const loadPolls = useCallback(async () => {
    setLoadError(null);
    try {
      const data = await api.getPolls(workspaceId, { includeCompleted: showClosed });
      setPolls(data);
    } catch (err) {
      setLoadError('Could not load polls');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [workspaceId, showClosed]);

  useEffect(() => {
    loadPolls();
  }, [loadPolls]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', () => {
      if (!loadingRef.current) loadPolls();
    });
    return unsubscribe;
  }, [navigation, loadPolls]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadPolls();
  }, [loadPolls]);

  const openCreateModal = useCallback(() => {
    setQuestion('');
    setDescription('');
    setOptions(['', '']);
    setAllowMultiple(false);
    setIsAnonymous(false);
    setShowCreate(true);
  }, []);

  const updateOption = useCallback((index, text) => {
    setOptions(prev => {
      const next = [...prev];
      next[index] = text;
      return next;
    });
  }, []);

  const addOption = useCallback(() => {
    setOptions(prev => {
      if (prev.length >= 10) return prev;
      return [...prev, ''];
    });
  }, []);

  const removeOption = useCallback((index) => {
    setOptions(prev => {
      if (prev.length <= 2) return prev;
      return prev.filter((_, i) => i !== index);
    });
  }, []);

  const handleCreate = useCallback(async () => {
    if (!question.trim()) {
      Alert.alert('Required', 'Question is required');
      return;
    }
    const validOptions = options.map(o => o.trim()).filter(Boolean);
    if (validOptions.length < 2) {
      Alert.alert('Required', 'At least 2 options are required');
      return;
    }
    setCreating(true);
    try {
      await api.createPoll(workspaceId, {
        question: question.trim(),
        description: description.trim() || null,
        options: validOptions,
        allowMultiple,
        isAnonymous,
      });
      successNotification();
      setShowCreate(false);
      loadPolls();
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to create poll');
    } finally {
      setCreating(false);
    }
  }, [question, description, options, allowMultiple, isAnonymous, workspaceId, loadPolls]);

  const toggleSelection = useCallback((pollId, optionId, isMultiple) => {
    setSelections(prev => {
      const current = prev[pollId] || [];
      if (isMultiple) {
        const next = current.includes(optionId)
          ? current.filter(id => id !== optionId)
          : [...current, optionId];
        return { ...prev, [pollId]: next };
      }
      return { ...prev, [pollId]: [optionId] };
    });
  }, []);

  const handleVote = useCallback(async (pollId) => {
    const selected = selections[pollId];
    if (!selected?.length) return;
    setVoting(prev => ({ ...prev, [pollId]: true }));
    try {
      await api.votePoll(pollId, selected);
      loadPolls();
      setSelections(prev => {
        const next = { ...prev };
        delete next[pollId];
        return next;
      });
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to vote');
    } finally {
      setVoting(prev => ({ ...prev, [pollId]: false }));
    }
  }, [selections, loadPolls]);

  const handleClosePoll = useCallback(() => {
    if (!selectedPoll) return;
    // Closing is irreversible and workspace-wide (locks results for
    // everyone), same stakes as delete just below — confirm the same way.
    Alert.alert('Close Poll', 'Close voting on this poll? This can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Close Poll',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.closePoll(selectedPoll.id);
            loadPolls();
          } catch (err) {
            Alert.alert('Error', 'Failed to close poll');
          }
          setShowActions(false);
          setSelectedPoll(null);
        },
      },
    ]);
  }, [selectedPoll, loadPolls]);

  const handleDeletePoll = useCallback(() => {
    if (!selectedPoll) return;
    Alert.alert('Delete Poll', 'Delete this poll?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.deletePoll(selectedPoll.id);
            setPolls(prev => prev.filter(p => p.id !== selectedPoll.id));
            successNotification();
          } catch (err) {
            Alert.alert('Error', 'Failed to delete poll');
          }
          setShowActions(false);
          setSelectedPoll(null);
        },
      },
    ]);
  }, [selectedPoll]);

  const renderPoll = useCallback(({ item: poll }) => {
    const hasVoted = poll.userVotes?.length > 0;
    const showResults = hasVoted || poll.isClosed;
    const canManage = isAdmin || poll.createdBy?.id === user?.id;
    const pollSelections = selections[poll.id] || [];
    const isVoting = voting[poll.id];

    return (
      <PressableRow
        style={[styles.pollCard, { backgroundColor: colors.bgSecondary }, poll.isClosed && styles.closedCard]}
        onLongPress={canManage ? () => { setSelectedPoll(poll); setShowActions(true); } : undefined}
        delayLongPress={400}
        accessibilityRole={canManage ? 'button' : undefined}
        accessibilityLabel={`Poll: ${poll.question}${canManage ? '. Long press for options' : ''}`}
      >
        <View style={styles.pollHeader}>
          <Text style={[styles.pollQuestion, { color: colors.textPrimary }]}>{poll.question}</Text>
          {poll.isClosed && (
            <View style={[styles.closedBadge, { backgroundColor: 'rgba(107,114,128,0.2)' }]}>
              <Text style={styles.closedBadgeText}>Closed</Text>
            </View>
          )}
        </View>

        {poll.description ? (
          <Text style={[styles.pollDescription, { color: colors.textSecondary }]}>{poll.description}</Text>
        ) : null}

        <Text style={[styles.pollMeta, { color: colors.textSecondary }]}>
          By {poll.createdBy?.displayName || poll.removedCreatorName || 'Deleted User'} {'\u00B7'} {timeAgo(poll.createdAt)}
          {poll.allowMultiple ? ' \u00B7 Multi-select' : ''}
        </Text>

        {/* Options */}
        <View style={styles.optionsContainer}>
          {poll.options?.map(opt => {
            const isSelected = pollSelections.includes(opt.id);
            const isVoted = poll.userVotes?.includes(opt.id);

            if (showResults) {
              // Results view
              return (
                <View key={opt.id} style={styles.resultRow}>
                  <View style={styles.resultInfo}>
                    <Text style={[styles.resultText, { color: colors.textPrimary }]}>
                      {opt.text}
                      {isVoted ? ' (Your vote)' : ''}
                    </Text>
                    <Text style={[styles.resultPercent, { color: colors.textSecondary }]}>
                      {opt.percentage}% ({opt.voteCount})
                    </Text>
                  </View>
                  <View style={[styles.resultBarBg, { backgroundColor: colors.bgTertiary }]}>
                    <View
                      style={[
                        styles.resultBarFill,
                        {
                          width: `${opt.percentage}%`,
                          backgroundColor: isVoted ? colors.primary : colors.primary + '60',
                        },
                      ]}
                    />
                  </View>
                  {!poll.isAnonymous && opt.voters?.length > 0 && (
                    <Text style={[styles.voterNames, { color: colors.textSecondary }]}>
                      {opt.voters.map(v => v.displayName).join(', ')}
                    </Text>
                  )}
                </View>
              );
            }

            // Voting view
            return (
              <PressableRow
                key={opt.id}
                style={[
                  styles.voteOption,
                  { backgroundColor: colors.bgTertiary },
                  isSelected && { borderColor: colors.primary, borderWidth: 1 },
                ]}
                onPress={() => toggleSelection(poll.id, opt.id, poll.allowMultiple)}
                accessibilityRole="button"
                accessibilityLabel={`${opt.text}${isSelected ? ", selected" : ""}`}
              >
                <View style={[styles.voteIndicator, isSelected && { backgroundColor: colors.primary }]}>
                  {isSelected && <Text style={[styles.voteCheck, { color: colors.primaryText }]}>{'\u2713'}</Text>}
                </View>
                <Text style={[styles.voteText, { color: colors.textPrimary }]}>{opt.text}</Text>
              </PressableRow>
            );
          })}
        </View>

        {/* Vote button */}
        {!showResults && !poll.isClosed && pollSelections.length > 0 && (
          <TouchableOpacity
            style={[styles.voteButton, { backgroundColor: colors.primary }]}
            onPress={() => handleVote(poll.id)}
            disabled={isVoting}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Submit vote"
          >
            {isVoting ? (
              <ActivityIndicator color={colors.primaryText} size="small" />
            ) : (
              <Text style={[styles.voteButtonText, { color: colors.primaryText }]}>Submit Vote</Text>
            )}
          </TouchableOpacity>
        )}

        {/* Total votes */}
        {showResults && (
          <Text style={[styles.totalVotes, { color: colors.textSecondary }]}>
            {poll.totalVotes} total {poll.totalVotes === 1 ? 'vote' : 'votes'}
          </Text>
        )}
      </PressableRow>
    );
  }, [colors, user?.id, isAdmin, selections, voting, toggleSelection, handleVote]);

  if (loading) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.bgPrimary }, isTablet && styles.tabletContainer]} edges={['bottom']}>
        <SkeletonList count={4} lines={3} />
      </SafeAreaView>
    );
  }

  if (loadError && polls.length === 0) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.bgPrimary }, isTablet && styles.tabletContainer]} edges={['bottom']}>
        <ErrorState
          iconName="checkbox-outline"
          title="Couldn't load polls"
          message={loadError}
          onRetry={() => { setLoadError(null); loadPolls(); }}
        />
      </SafeAreaView>
    );
  }


  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.bgPrimary }, isTablet && styles.tabletContainer]} edges={['bottom']}>
      {/* Show closed toggle */}
      <PressableRow
        style={[styles.toggleRow, { backgroundColor: colors.bgSecondary }]}
        onPress={() => setShowClosed(prev => !prev)}
        accessibilityRole="button"
        accessibilityLabel={`Show closed polls, ${showClosed ? "checked" : "unchecked"}`}
      >
        <View style={[styles.toggleCheck, { borderColor: colors.border }, showClosed && { backgroundColor: colors.primary, borderColor: colors.primary }]}>
          {showClosed && <Text style={[styles.toggleCheckmark, { color: colors.primaryText }]}>{'\u2713'}</Text>}
        </View>
        <Text style={[styles.toggleLabel, { color: colors.textPrimary }]}>Show closed polls</Text>
      </PressableRow>

      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        data={polls}
        keyExtractor={(item) => item.id}
        renderItem={renderPoll}
        removeClippedSubviews={Platform.OS === 'android'}
        windowSize={10}
        contentContainerStyle={[styles.listContent, isTablet && { maxWidth: contentMaxWidth, alignSelf: 'center', width: '100%' }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
        ListEmptyComponent={
          <View style={styles.centered}>
            <Ionicons name="checkbox-outline" size={48} color={colors.textSecondary} style={{ marginBottom: 12 }} />
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>No polls yet</Text>
            <Text style={[styles.emptyHint, { color: colors.textSecondary }]}>
              Create a poll to get the band's input
            </Text>
          </View>
        }
      />

      {/* Create Modal */}
      <Modal visible={showCreate} transparent animationType="fade" statusBarTranslucent onRequestClose={requestCloseForm}>
        <KeyboardAvoidingView style={styles.modalOverlay} behavior="padding">
          <View style={[styles.modalContent, { backgroundColor: colors.modalBg }]} accessibilityViewIsModal>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}>
              <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>Create Poll</Text>

              <Text style={[styles.modalLabel, { color: colors.textSecondary }]}>Question *</Text>
              <TextInput
                style={[styles.modalInput, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]}
                value={question}
                onChangeText={setQuestion}
                placeholder="What would you like to ask?"
                placeholderTextColor={colors.textSecondary}
                autoFocus
                accessibilityLabel="Poll question"
              />

              <Text style={[styles.modalLabel, { color: colors.textSecondary }]}>Description</Text>
              <TextInput
                style={[styles.modalInput, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]}
                value={description}
                onChangeText={setDescription}
                placeholder="Optional description"
                placeholderTextColor={colors.textSecondary}
                accessibilityLabel="Poll description"
              />

              <Text style={[styles.modalLabel, { color: colors.textSecondary }]}>Options</Text>
              {options.map((opt, i) => (
                <View key={i} style={styles.optionInputRow}>
                  <TextInput
                    style={[styles.optionInput, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]}
                    value={opt}
                    onChangeText={(text) => updateOption(i, text)}
                    placeholder={`Option ${i + 1}`}
                    placeholderTextColor={colors.textSecondary}
                    accessibilityLabel={`Option ${i + 1}`}
                  />
                  {options.length > 2 && (
                    <TouchableOpacity style={styles.removeOption} onPress={() => removeOption(i)} accessibilityRole="button" accessibilityLabel={`Remove option ${i + 1}`}>
                      <Text style={{ color: '#ef4444', fontSize: 18, fontWeight: '700' }}>{'\u00D7'}</Text>
                    </TouchableOpacity>
                  )}
                </View>
              ))}
              {options.length < 10 && (
                <TouchableOpacity style={styles.addOptionBtn} onPress={addOption} accessibilityRole="button" accessibilityLabel="Add option">
                  <Text style={[styles.addOptionText, { color: colors.primary }]}>+ Add option</Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={styles.checkboxRow}
                onPress={() => setAllowMultiple(prev => !prev)}
                activeOpacity={0.6}
                accessibilityRole="button"
                accessibilityLabel={`Allow multiple selections, ${allowMultiple ? "checked" : "unchecked"}`}
              >
                <View style={[styles.checkbox, { borderColor: colors.border }, allowMultiple && { backgroundColor: colors.primary, borderColor: colors.primary }]}>
                  {allowMultiple && <Text style={[styles.checkmark, { color: colors.primaryText }]}>{'\u2713'}</Text>}
                </View>
                <Text style={[styles.checkboxLabel, { color: colors.textPrimary }]}>Allow multiple selections</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.checkboxRow}
                onPress={() => setIsAnonymous(prev => !prev)}
                activeOpacity={0.6}
                accessibilityRole="button"
                accessibilityLabel={`Anonymous voting, ${isAnonymous ? "checked" : "unchecked"}`}
              >
                <View style={[styles.checkbox, { borderColor: colors.border }, isAnonymous && { backgroundColor: colors.primary, borderColor: colors.primary }]}>
                  {isAnonymous && <Text style={[styles.checkmark, { color: colors.primaryText }]}>{'\u2713'}</Text>}
                </View>
                <Text style={[styles.checkboxLabel, { color: colors.textPrimary }]}>Anonymous voting</Text>
              </TouchableOpacity>
            </ScrollView>

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: colors.bgTertiary }]}
                onPress={() => setShowCreate(false)}
                disabled={creating}
                accessibilityRole="button"
                accessibilityLabel="Cancel"
              >
                <Text style={[styles.modalButtonText, { color: colors.textPrimary }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: colors.primary }]}
                onPress={handleCreate}
                disabled={creating || !question.trim()}
                accessibilityRole="button"
                accessibilityLabel="Create poll"
              >
                {creating ? (
                  <ActivityIndicator color={colors.primaryText} size="small" />
                ) : (
                  <Text style={[styles.modalButtonTextWhite, { color: colors.primaryText }]}>Create</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <ActionSheet
        visible={showActions}
        title={selectedPoll?.question}
        actions={[
          ...(selectedPoll && !selectedPoll.isClosed ? [{ label: 'Close Poll', onPress: handleClosePoll }] : []),
          { label: 'Delete', destructive: true, onPress: handleDeletePoll },
        ]}
        onClose={() => { setShowActions(false); setSelectedPoll(null); }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  tabletContainer: { maxWidth: 700, width: '100%', alignSelf: 'center' },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 40 },
  emptyIcon: { fontSize: 40, marginBottom: 12 },
  emptyText: { fontSize: 15 },
  emptyHint: { fontSize: 13, marginTop: 6, textAlign: 'center', opacity: 0.7 },
  // Toggle
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  toggleCheck: {
    width: 20,
    height: 20,
    borderRadius: 4,
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  toggleCheckmark: { fontSize: 12, fontWeight: '700' },
  toggleLabel: { fontSize: 14 },
  // List
  listContent: { paddingHorizontal: 12, paddingBottom: 20 },
  // Poll card
  pollCard: {
    borderRadius: 10,
    padding: 14,
    marginBottom: 10,
  },
  closedCard: { opacity: 0.7 },
  pollHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 4,
  },
  pollQuestion: { fontSize: 16, fontWeight: '700', flex: 1, marginRight: 8 },
  closedBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  closedBadgeText: { color: '#6b7280', fontSize: 11, fontWeight: '600' },
  pollDescription: { fontSize: 14, marginBottom: 4 },
  pollMeta: { fontSize: 12, marginBottom: 10 },
  optionsContainer: { gap: 6 },
  // Vote options
  voteOption: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 8,
    padding: 12,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  voteIndicator: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  voteCheck: { fontSize: 12, fontWeight: '700' },
  voteText: { fontSize: 15, flex: 1 },
  // Results
  resultRow: { marginBottom: 4 },
  resultInfo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  resultText: { fontSize: 14, flex: 1, marginRight: 8 },
  resultPercent: { fontSize: 13, fontWeight: '600' },
  resultBarBg: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  resultBarFill: {
    height: '100%',
    borderRadius: 4,
  },
  voterNames: { fontSize: 11, marginTop: 2 },
  totalVotes: { fontSize: 13, marginTop: 8 },
  // Vote button
  voteButton: {
    marginTop: 12,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  voteButtonText: { color: '#ffffff', fontSize: 15, fontWeight: '600' },
  // Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    padding: 24,
  },
  modalContent: {
    borderRadius: 12,
    padding: 24,
    maxHeight: '85%',
    maxWidth: 500,
    width: '100%',
  },
  modalTitle: { fontSize: 20, fontWeight: '700', marginBottom: 20 },
  modalLabel: { fontSize: 14, fontWeight: '500', marginBottom: 6 },
  modalInput: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    marginBottom: 16,
  },
  optionInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  optionInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 16,
  },
  removeOption: {
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  addOptionBtn: { marginBottom: 16 },
  addOptionText: { fontSize: 15, fontWeight: '600' },
  checkboxRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 4,
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  checkmark: { fontSize: 14, fontWeight: '700' },
  checkboxLabel: { fontSize: 15 },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 8 },
  modalButton: { flex: 1, paddingVertical: 12, borderRadius: 8, alignItems: 'center' },
  modalButtonText: { fontSize: 15, fontWeight: '600' },
  modalButtonTextWhite: { fontSize: 15, fontWeight: '600', color: '#ffffff' },
});
