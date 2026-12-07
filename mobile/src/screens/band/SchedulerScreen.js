import { useState, useEffect, useCallback, useLayoutEffect, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  Pressable,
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
import { formatDistanceToNow, parseISO, addDays } from 'date-fns';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { SkeletonList } from '../../components/SkeletonLoader';
import ErrorState from '../../components/ErrorState';
import ActionSheet from '../../components/ActionSheet';
import OptionalDateField from '../../components/OptionalDateField';
import api from '../../services/api';
import { useLayout } from '../../hooks/useLayout';
import useModalDiscardGuard from '../../hooks/useModalDiscardGuard';
import { selectionFeedback, successNotification } from '../../utils/haptics';
import { MIN_TOUCH_TARGET } from '../../utils/touchTarget';
import {
  ANSWERS,
  ANSWER_META,
  formatPollDate,
  toDayString,
  myAnswer,
  groupResponses,
  countRespondents,
  bestOptionIds,
} from '../../utils/datePoll';

const MAX_DATES = 31;
const FONT_SCALE = 1.5;
const ANSWER_ICONS = { YES: 'ellipse-outline', MAYBE: 'triangle-outline', NO: 'close-outline' };

function timeAgo(dateStr) {
  try {
    return formatDistanceToNow(parseISO(dateStr), { addSuffix: true });
  } catch {
    return '';
  }
}

let rowKeySeq = 0;
const newRow = (date = null, extra = {}) => ({ key: `row-${++rowKeySeq}`, date, note: '', ...extra });

/**
 * Scheduler — propose an event with candidate dates; everyone answers
 * yes / maybe / no on each date. Web twin: client/.../band/Scheduler.jsx.
 */
export default function SchedulerScreen({ navigation, route }) {
  const { workspaceId } = route.params;
  const { colors } = useTheme();
  const { isTablet, contentMaxWidth } = useLayout();
  const { user } = useAuth();
  const { socket } = useSocket();

  const [polls, setPolls] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [showClosed, setShowClosed] = useState(false);

  // Create form
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [rows, setRows] = useState([]);
  const [creating, setCreating] = useState(false);
  // Set while the form is editing an existing item (null = proposing a new one).
  const [editingPoll, setEditingPoll] = useState(null);
  const requestCloseForm = useModalDiscardGuard(
    showCreate,
    [title, description, rows.map(r => [r.date ? toDayString(r.date) : null, r.note])],
    () => setShowCreate(false),
  );

  // Manage sheets. `sheet` is { type: 'manage' | 'pick', poll } or null.
  const [sheet, setSheet] = useState(null);

  // Closing/deleting is limited to the proposer or a workspace admin on the
  // server — only offer the actions to people who can use them.
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    let cancelled = false;
    api.getWorkspace(workspaceId).then(ws => {
      const membership = ws.members?.find(m => m.userId === user?.id);
      if (!cancelled) setIsAdmin(membership?.role === 'ADMIN');
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [workspaceId, user?.id]);

  const loadingRef = useRef(loading);
  useEffect(() => { loadingRef.current = loading; }, [loading]);

  const openEditModal = useCallback((poll) => {
    setEditingPoll(poll);
    setTitle(poll.title);
    setDescription(poll.description || '');
    // Rows keep the option id so the server keeps the answers on that date.
    setRows(poll.options.map(o => newRow(parseISO(o.date), { id: o.id, note: o.note || '' })));
    setShowCreate(true);
  }, []);

  const openCreateModal = useCallback(() => {
    setEditingPoll(null);
    setTitle('');
    setDescription('');
    setRows([newRow(new Date())]);
    setShowCreate(true);
  }, []);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <TouchableOpacity
          onPress={openCreateModal}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityRole="button"
          accessibilityLabel="Propose dates"
        >
          <Ionicons name="add" size={28} color={colors.primary} />
        </TouchableOpacity>
      ),
    });
  }, [navigation, colors.primary, openCreateModal]);

  const loadPolls = useCallback(async () => {
    setLoadError(null);
    try {
      setPolls(await api.getDatePolls(workspaceId, { includeClosed: showClosed }));
    } catch (err) {
      setLoadError(err.message || 'Check your connection and try again');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [workspaceId, showClosed]);

  useEffect(() => { loadPolls(); }, [loadPolls]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', () => {
      if (!loadingRef.current) loadPolls();
    });
    return unsubscribe;
  }, [navigation, loadPolls]);

  // Live updates: other people's answers appear as they come in.
  useEffect(() => {
    if (!socket) return;
    const handleCreated = (poll) => {
      if (poll.workspaceId !== workspaceId) return;
      setPolls(prev => prev.some(p => p.id === poll.id) ? prev : [poll, ...prev]);
    };
    const handleUpdated = (poll) => {
      setPolls(prev => prev.map(p => p.id === poll.id ? poll : p));
    };
    const handleDeleted = ({ pollId }) => {
      setPolls(prev => prev.filter(p => p.id !== pollId));
    };
    socket.on('datePoll:created', handleCreated);
    socket.on('datePoll:updated', handleUpdated);
    socket.on('datePoll:deleted', handleDeleted);
    return () => {
      socket.off('datePoll:created', handleCreated);
      socket.off('datePoll:updated', handleUpdated);
      socket.off('datePoll:deleted', handleDeleted);
    };
  }, [socket, workspaceId]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadPolls();
  }, [loadPolls]);

  const replacePoll = useCallback((poll) => {
    setPolls(prev => prev.map(p => p.id === poll.id ? poll : p));
  }, []);

  // ---- Create form ----

  const updateRow = useCallback((key, patch) => {
    setRows(prev => prev.map(r => r.key === key ? { ...r, ...patch } : r));
  }, []);

  const removeRow = useCallback((key) => {
    setRows(prev => prev.length <= 1 ? prev : prev.filter(r => r.key !== key));
  }, []);

  const addRow = useCallback(() => {
    setRows(prev => {
      if (prev.length >= MAX_DATES) return prev;
      // Default the new row to the day after the last date entered.
      const last = [...prev].reverse().find(r => r.date);
      return [...prev, newRow(last ? addDays(last.date, 1) : new Date())];
    });
  }, []);

  const handleCreate = useCallback(async () => {
    if (!title.trim()) {
      Alert.alert('Required', 'Say what the dates are for');
      return;
    }
    const options = rows.filter(r => r.date).map(r => ({ ...(r.id ? { id: r.id } : {}), date: toDayString(r.date), note: r.note.trim() || null }));
    if (options.length === 0) {
      Alert.alert('Required', 'Add at least one date');
      return;
    }
    setCreating(true);
    try {
      const data = { title: title.trim(), description: description.trim() || null, options };
      if (editingPoll) {
        const updated = await api.updateDatePoll(editingPoll.id, data);
        setPolls(prev => prev.map(p => p.id === updated.id ? updated : p));
      } else {
        const created = await api.createDatePoll(workspaceId, data);
        setPolls(prev => prev.some(p => p.id === created.id) ? prev : [created, ...prev]);
      }
      successNotification();
      setShowCreate(false);
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to save');
    } finally {
      setCreating(false);
    }
  }, [title, description, rows, workspaceId, editingPoll]);

  // Editing: answers are lost on a date that was removed, emptied or moved.
  const answersAtRisk = !!editingPoll && editingPoll.options.some(o => {
    if (o.responses.length === 0) return false;
    const row = rows.find(r => r.id === o.id);
    return !row || !row.date || toDayString(row.date) !== o.date;
  });

  // ---- Answers ----

  const handleAnswer = useCallback(async (poll, option, answer) => {
    if (!user) return;
    selectionFeedback();
    // Tapping your current answer again clears it.
    const next = myAnswer(option, user.id) === answer ? null : answer;
    // Optimistic: show it immediately, reconcile with the server's copy.
    setPolls(prev => prev.map(p => p.id !== poll.id ? p : {
      ...p,
      options: p.options.map(o => o.id !== option.id ? o : {
        ...o,
        responses: [
          ...o.responses.filter(r => r.userId !== user.id),
          ...(next ? [{ userId: user.id, displayName: user.displayName, answer: next }] : []),
        ],
      }),
    }));
    try {
      replacePoll(await api.respondDatePoll(poll.id, { [option.id]: next }));
    } catch (err) {
      Alert.alert('Error', err.message || 'Could not save your answer');
      loadPolls();
    }
  }, [user, replacePoll, loadPolls]);

  // ---- Manage ----

  const closePoll = useCallback(async (poll, chosenOptionId = null) => {
    try {
      replacePoll(await api.closeDatePoll(poll.id, chosenOptionId));
      successNotification();
    } catch (err) {
      Alert.alert('Error', err.message || 'Could not close it');
      return;
    }
    // A date was picked: offer to put it on the calendar. Opens the normal
    // new-event form part-filled rather than creating anything silently —
    // the Scheduler doesn't know the event type, time or venue.
    const option = chosenOptionId ? poll.options.find(o => o.id === chosenOptionId) : null;
    if (!option) return;
    Alert.alert(
      'Add to the calendar?',
      `${formatPollDate(option.date)} is picked for "${poll.title}". Create a calendar event for it now?`,
      [
        { text: 'Not Now', style: 'cancel' },
        {
          text: 'Create Event',
          onPress: () => navigation.navigate('GigDetail', {
            workspaceId,
            prefill: { title: poll.title, date: option.date, notes: option.note || '' },
          }),
        },
      ],
    );
  }, [replacePoll, navigation, workspaceId]);

  // Picking closes the item, so confirm first — the button sits right under
  // the answer buttons and is easy to hit by accident.
  const confirmPick = useCallback((poll, option) => {
    Alert.alert(
      'Pick this date?',
      `${formatPollDate(option.date)}${option.note ? ` · ${option.note}` : ''}\n\nThis closes "${poll.title}" and marks the date as picked. You can then add it to the calendar.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Pick Date', onPress: () => closePoll(poll, option.id) },
      ],
    );
  }, [closePoll]);

  const reopenPoll = useCallback(async (poll) => {
    try {
      replacePoll(await api.reopenDatePoll(poll.id));
    } catch (err) {
      Alert.alert('Error', err.message || 'Could not reopen it');
    }
  }, [replacePoll]);

  const confirmDelete = useCallback((poll) => {
    Alert.alert('Delete', "Delete this and everyone's answers?", [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.deleteDatePoll(poll.id);
            setPolls(prev => prev.filter(p => p.id !== poll.id));
          } catch (err) {
            Alert.alert('Error', err.message || 'Could not delete it');
          }
        },
      },
    ]);
  }, []);

  // <ActionSheet> calls onClose (which clears `sheet`) before the action's
  // onPress, so every action works from the poll captured here, never from
  // `sheet` state.
  const sheetPoll = sheet?.poll;
  const manageActions = sheetPoll ? (
    sheetPoll.isClosed
      ? [
          { label: 'Reopen', onPress: () => reopenPoll(sheetPoll) },
          { label: 'Delete', destructive: true, onPress: () => confirmDelete(sheetPoll) },
        ]
      : [
          // Let the sheet finish dismissing before the form / second sheet opens.
          { label: 'Edit', onPress: () => setTimeout(() => openEditModal(sheetPoll), 350) },
          { label: 'Pick a Date…', onPress: () => setTimeout(() => setSheet({ type: 'pick', poll: sheetPoll }), 350) },
          { label: 'Close Without Picking', onPress: () => closePoll(sheetPoll) },
          { label: 'Delete', destructive: true, onPress: () => confirmDelete(sheetPoll) },
        ]
  ) : [];
  const pickActions = sheetPoll ? sheetPoll.options.map(option => ({
    label: `${formatPollDate(option.date)}${option.note ? ` · ${option.note}` : ''}`,
    onPress: () => closePoll(sheetPoll, option.id),
  })) : [];

  const renderPoll = useCallback(({ item: poll }) => {
    const canManage = isAdmin || poll.createdBy?.id === user?.id;
    const best = poll.isClosed ? [] : bestOptionIds(poll);
    const respondents = countRespondents(poll);
    const proposer = poll.createdBy?.displayName || poll.removedCreatorName || 'Deleted User';

    return (
      <View style={[styles.card, { backgroundColor: colors.bgSecondary }]}>
        <View style={styles.cardHeader}>
          <Text style={[styles.cardTitle, { color: colors.textPrimary }]} maxFontSizeMultiplier={FONT_SCALE} accessibilityRole="header">
            {poll.title}
          </Text>
          {poll.isClosed && (
            <View style={[styles.closedBadge, { backgroundColor: colors.bgTertiary }]}>
              <Text style={[styles.closedBadgeText, { color: colors.textSecondary }]} maxFontSizeMultiplier={FONT_SCALE}>Closed</Text>
            </View>
          )}
          {canManage && (
            <Pressable
              onPress={() => setSheet({ type: 'manage', poll })}
              style={({ pressed }) => [styles.moreButton, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={`Options for ${poll.title}`}
            >
              <Ionicons name="ellipsis-horizontal" size={20} color={colors.textSecondary} />
            </Pressable>
          )}
        </View>

        {poll.description ? (
          <Text style={[styles.cardDescription, { color: colors.textSecondary }]} maxFontSizeMultiplier={FONT_SCALE}>{poll.description}</Text>
        ) : null}

        <Text style={[styles.cardMeta, { color: colors.textSecondary }]} maxFontSizeMultiplier={FONT_SCALE}>
          Proposed by {proposer} {'·'} {timeAgo(poll.createdAt)} {'·'} {respondents} answered
        </Text>

        {poll.options.map(option => {
          const mine = myAnswer(option, user?.id);
          const groups = groupResponses(option);
          const isChosen = poll.chosenOptionId === option.id;
          const isBest = best.includes(option.id);
          const dateLabel = formatPollDate(option.date);
          return (
            <View
              key={option.id}
              style={[
                styles.optionRow,
                { borderTopColor: colors.border },
                isChosen && { backgroundColor: 'rgba(22,163,74,0.12)' },
              ]}
            >
              <View style={styles.optionHeader}>
                <Text style={[styles.optionDate, { color: colors.textPrimary }]} maxFontSizeMultiplier={FONT_SCALE}>
                  {dateLabel}
                  {option.note ? <Text style={[styles.optionNote, { color: colors.textSecondary }]}>{`  ${option.note}`}</Text> : null}
                </Text>
                {isChosen && (
                  <View style={styles.tag}>
                    <Ionicons name="checkmark-circle" size={14} color="#16a34a" />
                    <Text style={[styles.tagText, { color: '#16a34a' }]} maxFontSizeMultiplier={FONT_SCALE}>Picked</Text>
                  </View>
                )}
                {isBest && (
                  <View style={styles.tag}>
                    <Ionicons name="star" size={13} color="#d97706" />
                    <Text style={[styles.tagText, { color: '#d97706' }]} maxFontSizeMultiplier={FONT_SCALE}>Best so far</Text>
                  </View>
                )}
              </View>

              <View style={styles.answerRow}>
                {ANSWERS.map(answer => {
                  const meta = ANSWER_META[answer];
                  const selected = mine === answer;
                  const fg = selected ? '#ffffff' : colors.textSecondary;
                  return (
                    <Pressable
                      key={answer}
                      onPress={() => handleAnswer(poll, option, answer)}
                      disabled={poll.isClosed}
                      style={({ pressed }) => [
                        styles.answerButton,
                        { backgroundColor: colors.bgTertiary, borderColor: colors.border },
                        selected && { backgroundColor: meta.color, borderColor: meta.color },
                        pressed && styles.pressed,
                      ]}
                      accessibilityRole="button"
                      accessibilityState={{ selected, disabled: poll.isClosed }}
                      accessibilityLabel={`${meta.label} for ${dateLabel}, ${groups[answer].length} so far${selected ? ', your answer' : ''}`}
                    >
                      <Ionicons name={ANSWER_ICONS[answer]} size={16} color={fg} />
                      <Text style={[styles.answerLabel, { color: fg }]} maxFontSizeMultiplier={1.3} numberOfLines={1}>
                        {meta.label} {groups[answer].length}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {ANSWERS.filter(a => groups[a].length > 0).map(a => (
                <View key={a} style={styles.namesRow} accessible accessibilityLabel={`${ANSWER_META[a].label}: ${groups[a].join(', ')}`}>
                  <Ionicons name={ANSWER_ICONS[a]} size={12} color={colors.textSecondary} style={styles.namesIcon} />
                  <Text style={[styles.namesText, { color: colors.textSecondary }]} maxFontSizeMultiplier={FONT_SCALE}>
                    {groups[a].join(', ')}
                  </Text>
                </View>
              ))}

              {canManage && !poll.isClosed && (
                <Pressable
                  onPress={() => confirmPick(poll, option)}
                  style={({ pressed }) => [styles.pickButton, pressed && styles.pressed]}
                  accessibilityRole="button"
                  accessibilityLabel={`Pick ${dateLabel}`}
                  accessibilityHint="Closes this item and marks the date as picked"
                >
                  <Ionicons name="checkmark-circle-outline" size={16} color={colors.primary} />
                  <Text style={[styles.pickButtonText, { color: colors.primary }]} maxFontSizeMultiplier={FONT_SCALE}>
                    Pick this date
                  </Text>
                </Pressable>
              )}
            </View>
          );
        })}
      </View>
    );
  }, [colors, user?.id, isAdmin, handleAnswer, confirmPick]);

  const containerStyle = [styles.container, { backgroundColor: colors.bgPrimary }, isTablet && styles.tabletContainer];

  if (loading) {
    return (
      <SafeAreaView style={containerStyle} edges={['bottom']}>
        <SkeletonList count={4} lines={3} />
      </SafeAreaView>
    );
  }

  if (loadError && polls.length === 0) {
    return (
      <SafeAreaView style={containerStyle} edges={['bottom']}>
        <ErrorState
          iconName="calendar-number-outline"
          title="Couldn't load the scheduler"
          message={loadError}
          onRetry={() => { setLoading(true); loadPolls(); }}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={containerStyle} edges={['bottom']}>
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        data={polls}
        keyExtractor={(item) => item.id}
        renderItem={renderPoll}
        contentContainerStyle={[styles.listContent, isTablet && { maxWidth: contentMaxWidth, alignSelf: 'center', width: '100%' }]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} />
        }
        ListHeaderComponent={
          <Pressable
            style={({ pressed }) => [styles.toggleRow, pressed && styles.pressed]}
            onPress={() => { selectionFeedback(); setShowClosed(prev => !prev); }}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: showClosed }}
            accessibilityLabel="Show closed"
          >
            <Ionicons name={showClosed ? 'checkbox' : 'square-outline'} size={22} color={showClosed ? colors.primary : colors.textSecondary} />
            <Text style={[styles.toggleLabel, { color: colors.textPrimary }]} maxFontSizeMultiplier={FONT_SCALE}>Show closed</Text>
          </Pressable>
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="calendar-number-outline" size={48} color={colors.textSecondary} style={{ marginBottom: 12 }} />
            <Text style={[styles.emptyTitle, { color: colors.textPrimary }]} maxFontSizeMultiplier={FONT_SCALE}>Nothing to schedule yet</Text>
            <Text style={[styles.emptyHint, { color: colors.textSecondary }]} maxFontSizeMultiplier={FONT_SCALE}>
              Find a date that works for everyone. Propose a few possible dates and each member answers yes, maybe or no.
            </Text>
            <TouchableOpacity
              style={[styles.emptyButton, { backgroundColor: colors.primary }]}
              onPress={openCreateModal}
              accessibilityRole="button"
              accessibilityLabel="Propose dates"
            >
              <Text style={[styles.emptyButtonText, { color: colors.primaryText }]} maxFontSizeMultiplier={FONT_SCALE}>Propose Dates</Text>
            </TouchableOpacity>
          </View>
        }
      />

      {/* Create form */}
      <Modal visible={showCreate} transparent animationType="fade" statusBarTranslucent onRequestClose={requestCloseForm}>
        <KeyboardAvoidingView style={styles.modalOverlay} behavior="padding">
          <View style={[styles.modalContent, { backgroundColor: colors.modalBg }]} accessibilityViewIsModal>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}>
              <Text style={[styles.modalTitle, { color: colors.textPrimary }]} maxFontSizeMultiplier={FONT_SCALE}>{editingPoll ? 'Edit' : 'Propose Dates'}</Text>

              <Text style={[styles.modalLabel, { color: colors.textSecondary }]} maxFontSizeMultiplier={FONT_SCALE}>What is it? *</Text>
              <TextInput
                style={[styles.modalInput, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]}
                value={title}
                onChangeText={setTitle}
                placeholder="e.g. Extra rehearsal"
                placeholderTextColor={colors.textSecondary}
                maxLength={200}
                maxFontSizeMultiplier={FONT_SCALE}
                accessibilityLabel="What the dates are for"
              />

              <Text style={[styles.modalLabel, { color: colors.textSecondary }]} maxFontSizeMultiplier={FONT_SCALE}>Details</Text>
              <TextInput
                style={[styles.modalInput, styles.modalInputMultiline, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]}
                value={description}
                onChangeText={setDescription}
                placeholder="Optional: where, how long…"
                placeholderTextColor={colors.textSecondary}
                maxLength={500}
                multiline
                maxFontSizeMultiplier={FONT_SCALE}
                accessibilityLabel="Details"
              />

              <Text style={[styles.modalLabel, { color: colors.textSecondary }]} maxFontSizeMultiplier={FONT_SCALE}>Possible dates</Text>
              {rows.map((row, i) => (
                <View key={row.key} style={[styles.dateRow, { borderColor: colors.border }]}>
                  <View style={styles.dateRowTop}>
                    <OptionalDateField
                      value={row.date}
                      label={`Date ${i + 1}`}
                      // The field's own clear button removes the row (or just
                      // empties it when it is the only one).
                      onChange={(date) => (date || rows.length <= 1 ? updateRow(row.key, { date }) : removeRow(row.key))}
                    />
                  </View>
                  <TextInput
                    style={[styles.noteInput, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]}
                    value={row.note}
                    onChangeText={(text) => updateRow(row.key, { note: text })}
                    placeholder="Time / note (optional)"
                    placeholderTextColor={colors.textSecondary}
                    maxLength={60}
                    maxFontSizeMultiplier={FONT_SCALE}
                    accessibilityLabel={`Time or note for date ${i + 1}`}
                  />
                </View>
              ))}
              {rows.length < MAX_DATES && (
                <TouchableOpacity style={styles.addDateBtn} onPress={addRow} accessibilityRole="button" accessibilityLabel="Add another date">
                  <Ionicons name="add-circle-outline" size={20} color={colors.primary} />
                  <Text style={[styles.addDateText, { color: colors.primary }]} maxFontSizeMultiplier={FONT_SCALE}>Add another date</Text>
                </TouchableOpacity>
              )}
              {answersAtRisk && (
                <Text style={styles.riskText} maxFontSizeMultiplier={FONT_SCALE} accessibilityRole="alert">
                  Answers already given for a date you changed or removed will be cleared.
                </Text>
              )}
            </ScrollView>

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: colors.bgTertiary }]}
                onPress={() => setShowCreate(false)}
                disabled={creating}
                accessibilityRole="button"
                accessibilityLabel="Cancel"
              >
                <Text style={[styles.modalButtonText, { color: colors.textPrimary }]} maxFontSizeMultiplier={FONT_SCALE}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: colors.primary }, (creating || !title.trim()) && styles.disabled]}
                onPress={handleCreate}
                disabled={creating || !title.trim()}
                accessibilityRole="button"
                accessibilityLabel={editingPoll ? 'Save' : 'Propose'}
              >
                {creating ? (
                  <ActivityIndicator color={colors.primaryText} size="small" />
                ) : (
                  <Text style={[styles.modalButtonText, { color: colors.primaryText }]} maxFontSizeMultiplier={FONT_SCALE}>{editingPoll ? 'Save' : 'Propose'}</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <ActionSheet
        visible={sheet?.type === 'manage'}
        title={sheetPoll?.title}
        actions={sheet?.type === 'manage' ? manageActions : []}
        onClose={() => setSheet(null)}
      />
      <ActionSheet
        visible={sheet?.type === 'pick'}
        title="Which date is it?"
        message="This closes it and marks the date as picked."
        actions={sheet?.type === 'pick' ? pickActions : []}
        onClose={() => setSheet(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  tabletContainer: { maxWidth: 700, width: '100%', alignSelf: 'center' },
  pressed: { opacity: 0.6 },
  disabled: { opacity: 0.5 },
  listContent: { paddingHorizontal: 12, paddingBottom: 24, flexGrow: 1 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: MIN_TOUCH_TARGET, paddingHorizontal: 4 },
  toggleLabel: { fontSize: 15 },
  // Empty
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  emptyTitle: { fontSize: 17, fontWeight: '600', marginBottom: 6 },
  emptyHint: { fontSize: 14, textAlign: 'center', marginBottom: 16 },
  emptyButton: { minHeight: MIN_TOUCH_TARGET, paddingHorizontal: 20, borderRadius: 10, justifyContent: 'center' },
  emptyButtonText: { fontSize: 15, fontWeight: '600' },
  // Card
  card: { borderRadius: 12, paddingHorizontal: 14, paddingTop: 8, paddingBottom: 4, marginBottom: 12 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: MIN_TOUCH_TARGET },
  cardTitle: { fontSize: 17, fontWeight: '700', flex: 1 },
  closedBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  closedBadgeText: { fontSize: 11, fontWeight: '600' },
  moreButton: { width: MIN_TOUCH_TARGET, height: MIN_TOUCH_TARGET, alignItems: 'center', justifyContent: 'center', marginRight: -10 },
  cardDescription: { fontSize: 14, marginBottom: 4 },
  cardMeta: { fontSize: 12, marginBottom: 10 },
  // Option
  optionRow: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 10, marginHorizontal: -14, paddingHorizontal: 14 },
  optionHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10, rowGap: 2, marginBottom: 8 },
  optionDate: { fontSize: 15, fontWeight: '600' },
  optionNote: { fontSize: 14, fontWeight: '400' },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  tagText: { fontSize: 12, fontWeight: '600' },
  answerRow: { flexDirection: 'row', gap: 8 },
  pickButton: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 5, minHeight: MIN_TOUCH_TARGET, marginTop: 2, marginBottom: -8 },
  pickButtonText: { fontSize: 14, fontWeight: '600' },
  answerButton: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 4,
  },
  answerLabel: { fontSize: 14, fontWeight: '600' },
  namesRow: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 6 },
  namesIcon: { marginTop: 2, marginRight: 6 },
  namesText: { fontSize: 12, flex: 1 },
  // Modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 24 },
  modalContent: { borderRadius: 12, padding: 24, maxHeight: '85%', maxWidth: 500, width: '100%', alignSelf: 'center' },
  modalTitle: { fontSize: 20, fontWeight: '700', marginBottom: 20 },
  modalLabel: { fontSize: 14, fontWeight: '500', marginBottom: 6 },
  modalInput: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, marginBottom: 16 },
  modalInputMultiline: { minHeight: 64, textAlignVertical: 'top' },
  dateRow: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, padding: 10, marginBottom: 8 },
  dateRowTop: { marginBottom: 6 },
  noteInput: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
  addDateBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: MIN_TOUCH_TARGET, alignSelf: 'flex-start', marginBottom: 8 },
  addDateText: { fontSize: 15, fontWeight: '600' },
  riskText: { fontSize: 13, color: '#d97706', marginBottom: 8 },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 12 },
  modalButton: { flex: 1, minHeight: MIN_TOUCH_TARGET, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  modalButtonText: { fontSize: 15, fontWeight: '600' },
});
