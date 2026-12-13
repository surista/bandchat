import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  StyleSheet,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import {
  format,
  parseISO,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  addMonths,
  subDays,
  addDays,
  isSameMonth,
  isSameDay,
} from 'date-fns';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { useToast } from '../../context/ToastContext';
import ErrorState from '../../components/ErrorState';
import PressableRow from '../../components/PressableRow';
import api from '../../services/api';
import { useLayout } from '../../hooks/useLayout';
import { selectionFeedback, errorNotification } from '../../utils/haptics';
import { MIN_TOUCH_TARGET } from '../../utils/touchTarget';

const FONT_SCALE = 1.5;
const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// Icon shape differs per status, so the meaning never rests on colour alone.
const STATUS = {
  AVAILABLE: { label: 'Available', color: '#22c55e', icon: 'checkmark-circle' },
  MAYBE: { label: 'Maybe', color: '#eab308', icon: 'help-circle' },
  UNAVAILABLE: { label: 'Unavailable', color: '#ef4444', icon: 'close-circle' },
};
const STATUS_ORDER = ['AVAILABLE', 'MAYBE', 'UNAVAILABLE'];

const dayKey = (date) => format(date, 'yyyy-MM-dd');
// Availability dates are stored as UTC midnight of the chosen day. Read the
// day straight off the string: converting to local time would move it to the
// previous day anywhere west of UTC.
const recordKey = (record) => (typeof record?.date === 'string' ? record.date.slice(0, 10) : null);

/**
 * Availability — mark any date as available / maybe / unavailable and see what
 * the rest of the band has said for it. The Calendar list only offers this on
 * dates that already have an event.
 */
export default function AvailabilityScreen({ navigation, route }) {
  const { workspaceId } = route.params;
  const { colors } = useTheme();
  const { user } = useAuth();
  const { socket } = useSocket();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { isTablet, contentMaxWidth } = useLayout();

  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [selected, setSelected] = useState(() => new Date());
  const [records, setRecords] = useState([]);
  const [members, setMembers] = useState([]);
  const [gigs, setGigs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [monthLoading, setMonthLoading] = useState(false);
  const [savingKey, setSavingKey] = useState(null);

  // Only the latest month request may write its result.
  const requestSeq = useRef(0);
  const hasLoadedRef = useRef(false);

  const loadMonth = useCallback(async (forMonth) => {
    const seq = ++requestSeq.current;
    setMonthLoading(true);
    try {
      const start = dayKey(subDays(startOfMonth(forMonth), 7));
      const end = dayKey(addDays(endOfMonth(forMonth), 7));
      const data = await api.getAvailability(workspaceId, start, end);
      if (seq !== requestSeq.current) return;
      setRecords(Array.isArray(data) ? data : []);
      setLoadError(false);
      hasLoadedRef.current = true;
    } catch (err) {
      if (seq !== requestSeq.current) return;
      if (hasLoadedRef.current) toast.error('Could not load availability');
      else setLoadError(true);
    } finally {
      if (seq === requestSeq.current) {
        setMonthLoading(false);
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [workspaceId, toast]);

  useEffect(() => {
    loadMonth(month);
  }, [month, loadMonth]);

  // Members and events are context, not the point of the screen: if either
  // fails, availability still works without them.
  const loadContext = useCallback(() => {
    api.getWorkspace(workspaceId)
      .then(ws => setMembers((ws.members || []).filter(m => m.user)))
      .catch(() => {});
    api.getGigs(workspaceId)
      .then(data => setGigs(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, [workspaceId]);

  useFocusEffect(useCallback(() => {
    loadContext();
  }, [loadContext]));

  const monthRef = useRef(month);
  useEffect(() => { monthRef.current = month; }, [month]);

  // Someone else (or this user on another device) changed their availability.
  useEffect(() => {
    if (!socket) return undefined;
    const refetch = () => loadMonth(monthRef.current);
    socket.on('availability:updated', refetch);
    socket.on('availability:bulkUpdated', refetch);
    socket.on('availability:cleared', refetch);
    return () => {
      socket.off('availability:updated', refetch);
      socket.off('availability:bulkUpdated', refetch);
      socket.off('availability:cleared', refetch);
    };
  }, [socket, loadMonth]);

  // { 'yyyy-MM-dd': { [userId]: status } }
  const byDate = useMemo(() => {
    const map = {};
    for (const r of records) {
      const key = recordKey(r);
      if (!key || !r.userId) continue;
      if (!map[key]) map[key] = {};
      map[key][r.userId] = r.status;
    }
    return map;
  }, [records]);

  const gigsByDate = useMemo(() => {
    const map = {};
    for (const g of gigs) {
      if (!g?.date || g.status === 'CANCELLED') continue;
      try {
        const key = dayKey(parseISO(g.date));
        if (!map[key]) map[key] = [];
        map[key].push(g);
      } catch {
        // Unparseable date: leave the event off the grid.
      }
    }
    return map;
  }, [gigs]);

  const weeks = useMemo(() => {
    const first = startOfMonth(month);
    const last = endOfMonth(month);
    const days = eachDayOfInterval({
      start: subDays(first, first.getDay()),
      end: addDays(last, 6 - last.getDay()),
    });
    const rows = [];
    for (let i = 0; i < days.length; i += 7) rows.push(days.slice(i, i + 7));
    return rows;
  }, [month]);

  const today = useMemo(() => new Date(), []);
  const selectedKey = dayKey(selected);
  const myStatus = byDate[selectedKey]?.[user?.id] || null;

  const changeMonth = useCallback((delta) => {
    selectionFeedback();
    setMonth(prev => {
      const next = addMonths(prev, delta);
      // Keep a day selected in the month on screen.
      setSelected(isSameMonth(next, new Date()) ? new Date() : next);
      return next;
    });
  }, []);

  const goToToday = useCallback(() => {
    selectionFeedback();
    setMonth(startOfMonth(new Date()));
    setSelected(new Date());
  }, []);

  const handleSelectDay = useCallback((day) => {
    selectionFeedback();
    setSelected(day);
    if (!isSameMonth(day, monthRef.current)) setMonth(startOfMonth(day));
  }, []);

  // Tapping the status that is already set clears it.
  const handleSetStatus = useCallback(async (status) => {
    if (!user?.id || savingKey) return;
    const key = selectedKey;
    const previous = byDate[key]?.[user.id] || null;
    const next = previous === status ? null : status;

    selectionFeedback();
    setSavingKey(key);
    // Optimistic: swap this user's record for the date.
    const withoutMine = (list) => list.filter(r => !(r.userId === user.id && recordKey(r) === key));
    setRecords(prev => (
      next
        ? [...withoutMine(prev), { userId: user.id, date: `${key}T00:00:00.000Z`, status: next }]
        : withoutMine(prev)
    ));
    try {
      if (next) await api.setAvailability(workspaceId, key, next);
      else await api.clearAvailability(workspaceId, key);
    } catch (err) {
      errorNotification();
      setRecords(prev => (
        previous
          ? [...withoutMine(prev), { userId: user.id, date: `${key}T00:00:00.000Z`, status: previous }]
          : withoutMine(prev)
      ));
      toast.error(err.message || 'Could not save your availability');
    } finally {
      setSavingKey(null);
    }
  }, [user?.id, savingKey, selectedKey, byDate, workspaceId, toast]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadContext();
    loadMonth(monthRef.current);
  }, [loadContext, loadMonth]);

  if (loading) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.bgPrimary }]} edges={['bottom']}>
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </SafeAreaView>
    );
  }

  if (loadError) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.bgPrimary }]} edges={['bottom']}>
        <ErrorState
          iconName="cloud-offline-outline"
          title="Couldn't load availability"
          message="Check your connection and try again."
          onRetry={() => { setLoading(true); loadMonth(month); }}
        />
      </SafeAreaView>
    );
  }

  const showingCurrentMonth = isSameMonth(month, today);
  const dayStatuses = byDate[selectedKey] || {};
  const dayGigs = gigsByDate[selectedKey] || [];
  const answered = members.filter(m => dayStatuses[m.userId]).length;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.bgPrimary }]} edges={['bottom']}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: 24 + insets.bottom },
          isTablet && { maxWidth: contentMaxWidth, alignSelf: 'center', width: '100%' },
        ]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} />
        }
      >
        {/* Month switcher */}
        <View style={styles.monthRow}>
          <TouchableOpacity
            style={styles.monthArrow}
            onPress={() => changeMonth(-1)}
            accessibilityRole="button"
            accessibilityLabel="Previous month"
          >
            <Ionicons name="chevron-back" size={22} color={colors.primary} />
          </TouchableOpacity>
          <View style={styles.monthTitleWrap}>
            <Text style={[styles.monthTitle, { color: colors.textPrimary }]} accessibilityRole="header" maxFontSizeMultiplier={FONT_SCALE}>
              {format(month, 'MMMM yyyy')}
            </Text>
            {monthLoading && <ActivityIndicator size="small" color={colors.textSecondary} style={styles.monthSpinner} />}
          </View>
          <TouchableOpacity
            style={styles.monthArrow}
            onPress={() => changeMonth(1)}
            accessibilityRole="button"
            accessibilityLabel="Next month"
          >
            <Ionicons name="chevron-forward" size={22} color={colors.primary} />
          </TouchableOpacity>
        </View>

        {/* Grid */}
        <View style={[styles.grid, { backgroundColor: colors.bgSecondary }]}>
          <View style={styles.weekRow} accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            {WEEKDAYS.map((d, i) => (
              <Text key={WEEKDAY_NAMES[i]} style={[styles.weekday, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.2}>{d}</Text>
            ))}
          </View>
          {weeks.map((week) => (
            <View key={dayKey(week[0])} style={styles.weekRow}>
              {week.map((day) => {
                const key = dayKey(day);
                const inMonth = isSameMonth(day, month);
                const isSelected = key === selectedKey;
                const isToday = isSameDay(day, today);
                const mine = byDate[key]?.[user?.id];
                const info = mine ? STATUS[mine] : null;
                const eventCount = gigsByDate[key]?.length || 0;
                return (
                  <TouchableOpacity
                    key={key}
                    style={[
                      styles.dayCell,
                      isSelected && { backgroundColor: colors.primary + '26', borderColor: colors.primary },
                    ]}
                    onPress={() => handleSelectDay(day)}
                    activeOpacity={0.6}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    accessibilityLabel={`${format(day, 'EEEE, d MMMM')}. ${info ? info.label : 'Not set'}${eventCount ? `. ${eventCount} event${eventCount === 1 ? '' : 's'}` : ''}`}
                  >
                    <Text
                      style={[
                        styles.dayNumber,
                        { color: inMonth ? colors.textPrimary : colors.textSecondary },
                        !inMonth && styles.dayNumberOutside,
                        isToday && { color: colors.primary, fontWeight: '800' },
                      ]}
                      maxFontSizeMultiplier={1.2}
                    >
                      {format(day, 'd')}
                    </Text>
                    <View style={styles.dayMarks}>
                      {info ? (
                        <Ionicons name={info.icon} size={15} color={info.color} />
                      ) : (
                        <View style={styles.dayMarkSpacer} />
                      )}
                    </View>
                    <View style={[styles.eventDot, eventCount > 0 && { backgroundColor: colors.primary }]} />
                  </TouchableOpacity>
                );
              })}
            </View>
          ))}
        </View>

        <View style={styles.legendRow}>
          <View style={styles.legendItem}>
            <View style={[styles.eventDot, { backgroundColor: colors.primary }]} />
            <Text style={[styles.legendText, { color: colors.textSecondary }]} maxFontSizeMultiplier={FONT_SCALE}>Event that day</Text>
          </View>
          {!showingCurrentMonth && (
            <TouchableOpacity onPress={goToToday} style={styles.todayButton} accessibilityRole="button" accessibilityLabel="Go to today">
              <Text style={[styles.todayText, { color: colors.primary }]} maxFontSizeMultiplier={FONT_SCALE}>Today</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Selected day */}
        <Text style={[styles.dayTitle, { color: colors.textPrimary }]} accessibilityRole="header" maxFontSizeMultiplier={FONT_SCALE}>
          {format(selected, 'EEEE, dd-MMM-yyyy')}
        </Text>

        {dayGigs.map(g => (
          <PressableRow
            key={g.id}
            style={[styles.eventRow, { backgroundColor: colors.bgSecondary }]}
            onPress={() => navigation.navigate('GigDetail', { gigId: g.id, workspaceId })}
            accessibilityRole="button"
            accessibilityLabel={`Event: ${g.title}`}
          >
            <Ionicons name="calendar-outline" size={18} color={colors.primary} />
            <Text style={[styles.eventTitle, { color: colors.textPrimary }]} numberOfLines={1} maxFontSizeMultiplier={FONT_SCALE}>{g.title}</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
          </PressableRow>
        ))}

        <Text style={[styles.sectionLabel, { color: colors.textSecondary }]} maxFontSizeMultiplier={FONT_SCALE}>Your availability</Text>
        <View style={styles.statusRow}>
          {STATUS_ORDER.map((s) => {
            const info = STATUS[s];
            const active = myStatus === s;
            return (
              <TouchableOpacity
                key={s}
                style={[
                  styles.statusButton,
                  { borderColor: active ? info.color : colors.border, backgroundColor: active ? info.color + '2E' : colors.bgSecondary },
                ]}
                onPress={() => handleSetStatus(s)}
                disabled={!!savingKey}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityState={{ selected: active, disabled: !!savingKey }}
                accessibilityLabel={info.label}
                accessibilityHint={active ? 'Tap to clear' : `Mark yourself ${info.label.toLowerCase()} on this date`}
              >
                <Ionicons name={active ? info.icon : `${info.icon}-outline`} size={22} color={active ? info.color : colors.textSecondary} />
                <Text
                  style={[styles.statusButtonText, { color: active ? colors.textPrimary : colors.textSecondary }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  maxFontSizeMultiplier={1.3}
                >
                  {info.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <Text style={[styles.hint, { color: colors.textSecondary }]} maxFontSizeMultiplier={FONT_SCALE}>
          {myStatus ? 'Tap your answer again to clear it.' : 'Not set for this date.'}
        </Text>

        {members.length > 0 && (
          <>
            <Text style={[styles.sectionLabel, { color: colors.textSecondary }]} maxFontSizeMultiplier={FONT_SCALE}>
              Band ({answered} of {members.length} answered)
            </Text>
            <View style={[styles.card, { backgroundColor: colors.bgSecondary }]}>
              {members.map((m, index) => {
                const info = STATUS[dayStatuses[m.userId]];
                const name = m.user?.displayName || 'Unknown';
                return (
                  <View
                    key={m.userId}
                    style={[styles.memberRow, index === members.length - 1 && styles.lastRow]}
                    accessible
                    accessibilityLabel={`${name}${m.userId === user?.id ? ' (you)' : ''}: ${info ? info.label : 'Not set'}`}
                  >
                    <Text style={[styles.memberName, { color: colors.textPrimary }]} numberOfLines={1} maxFontSizeMultiplier={FONT_SCALE}>
                      {name}{m.userId === user?.id ? ' (you)' : ''}
                    </Text>
                    {info ? (
                      <View style={styles.memberStatus}>
                        <Ionicons name={info.icon} size={16} color={info.color} />
                        <Text style={[styles.memberStatusText, { color: colors.textPrimary }]} maxFontSizeMultiplier={FONT_SCALE}>{info.label}</Text>
                      </View>
                    ) : (
                      <Text style={[styles.memberStatusText, { color: colors.textSecondary }]} maxFontSizeMultiplier={FONT_SCALE}>Not set</Text>
                    )}
                  </View>
                );
              })}
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  content: { padding: 16 },
  monthRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  monthArrow: { width: MIN_TOUCH_TARGET, height: MIN_TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  monthTitleWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  monthTitle: { fontSize: 18, fontWeight: '700' },
  monthSpinner: { marginLeft: 8 },
  grid: { borderRadius: 12, paddingVertical: 8, paddingHorizontal: 4 },
  weekRow: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '700', paddingVertical: 4 },
  dayCell: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET + 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'transparent',
    margin: 1,
    paddingVertical: 4,
  },
  dayNumber: { fontSize: 15, fontWeight: '600' },
  dayNumberOutside: { opacity: 0.5 },
  dayMarks: { height: 16, justifyContent: 'center', marginTop: 1 },
  dayMarkSpacer: { width: 15, height: 15 },
  eventDot: { width: 5, height: 5, borderRadius: 2.5, marginTop: 2, backgroundColor: 'transparent' },
  legendRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: MIN_TOUCH_TARGET, paddingHorizontal: 4 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendText: { fontSize: 12 },
  todayButton: { minHeight: MIN_TOUCH_TARGET, justifyContent: 'center', paddingHorizontal: 8 },
  todayText: { fontSize: 15, fontWeight: '600' },
  dayTitle: { fontSize: 17, fontWeight: '700', marginTop: 4, marginBottom: 8, paddingHorizontal: 4 },
  eventRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: 14,
    borderRadius: 10,
    marginBottom: 6,
  },
  eventTitle: { flex: 1, fontSize: 15, fontWeight: '600' },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: 16,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  statusRow: { flexDirection: 'row', gap: 8 },
  statusButton: {
    flex: 1,
    minHeight: 64,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    paddingVertical: 8,
    gap: 4,
  },
  statusButtonText: { fontSize: 13, fontWeight: '600' },
  hint: { fontSize: 13, marginTop: 8, paddingHorizontal: 4 },
  card: { borderRadius: 12, overflow: 'hidden' },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(128,128,128,0.15)',
  },
  lastRow: { borderBottomWidth: 0 },
  memberName: { flex: 1, fontSize: 15, marginRight: 12 },
  memberStatus: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  memberStatusText: { fontSize: 14 },
});
