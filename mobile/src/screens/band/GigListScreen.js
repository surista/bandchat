import { useState, useEffect, useCallback, useMemo, useLayoutEffect, useRef } from 'react';
import {
  View,
  Text,
  SectionList,
  ScrollView,
  TouchableOpacity,
  Modal,
  Alert,
  ActivityIndicator,
  RefreshControl,
  StyleSheet,
  Linking,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { SafeAreaView } from 'react-native-safe-area-context';
import { format, parseISO } from 'date-fns';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { mediumImpact, successNotification, warningNotification } from '../../utils/haptics';
import { SkeletonList } from '../../components/SkeletonLoader';
import api from '../../services/api';
import { getLocalGigs, upsertGigs, deleteLocalGig } from '../../services/database';
import { Ionicons } from '@expo/vector-icons';
import ErrorState from '../../components/ErrorState';
import PressableRow from '../../components/PressableRow';
import { useLayout } from '../../hooks/useLayout';
import getCurrencySymbol from '../../utils/getCurrencySymbol';
import { TYPE_COLORS, STATUS_COLORS } from '../../utils/constants';
import { badgeColors } from '../../utils/badgeColors';
import { isMultiDay, lastEventDay } from '../../utils/gigDates';

const TYPE_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'GIG', label: 'Gigs' },
  { key: 'REHEARSAL', label: 'Rehearsals' },
  { key: 'RECORDING', label: 'Recording' },
  { key: 'OTHER', label: 'Other' },
];

const AVAILABILITY_STATUS = {
  AVAILABLE: { label: 'Available', color: '#22c55e', iconName: 'checkmark-circle' },
  MAYBE: { label: 'Maybe', color: '#eab308', iconName: 'help-circle-outline' },
  UNAVAILABLE: { label: 'Unavailable', color: '#ef4444', iconName: 'close-circle-outline' },
};

function formatGigDate(dateStr, endDateStr) {
  try {
    const d = parseISO(dateStr);
    if (endDateStr) {
      const e = parseISO(endDateStr);
      if (isMultiDay(d, e)) {
        return `${format(d, 'dd-MMM')} \u2013 ${format(e, 'dd-MMM')}`;
      }
    }
    return format(d, 'EEEE, dd-MMM');
  } catch {
    return dateStr;
  }
}

function formatTimeRange(date, endDate) {
  // For multi-day events, don't show time range (dates shown separately)
  if (date && endDate) {
    try {
      if (isMultiDay(parseISO(date), parseISO(endDate))) {
        return '';
      }
    } catch {
      // Expected: date parsing may fail
    }
  }
  // Extract times from datetime fields (time is embedded in the date)
  const parts = [];
  if (date) {
    try {
      const time = format(parseISO(date), 'HH:mm');
      if (time !== '00:00') parts.push(time); // Skip midnight (no time set)
    } catch {
      // Expected: date parsing may fail for invalid gig date
    }
  }
  if (endDate) {
    try {
      parts.push(format(parseISO(endDate), 'HH:mm'));
    } catch {
      // Expected: date parsing may fail for invalid gig end date
    }
  }
  return parts.join(' \u2013 ');
}

export default function GigListScreen({ navigation, route }) {
  const { workspaceId } = route.params;
  const { colors, mode } = useTheme();
  const insets = useSafeAreaInsets();
  const { isTablet, contentMaxWidth } = useLayout();
  const { user } = useAuth();
  const toast = useToast();

  const [gigs, setGigs] = useState([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [otherGigs, setOtherGigs] = useState([]);
  const [showAllBands, setShowAllBands] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [typeFilters, setTypeFilters] = useState(new Set()); // empty = all
  const [sortNewest, setSortNewest] = useState(true);

  // Action sheet
  const [selectedGig, setSelectedGig] = useState(null);
  const [showActions, setShowActions] = useState(false);

  // Calendar subscribe
  const [showCalendarModal, setShowCalendarModal] = useState(false);
  const [calendarUrl, setCalendarUrl] = useState('');
  const [calendarLoading, setCalendarLoading] = useState(false);

  // Currency
  const [currencySymbol, setCurrencySymbol] = useState('$');

  // Availability
  const [availability, setAvailability] = useState({});
  const [showAvailabilityModal, setShowAvailabilityModal] = useState(false);
  const [availabilityDate, setAvailabilityDate] = useState(null);

  const loadingRef = useRef(loading);
  useEffect(() => { loadingRef.current = loading; }, [loading]);

  // Pre-load gigs from SQLite for instant display
  useEffect(() => {
    getLocalGigs(workspaceId).then(cached => {
      if (cached.length > 0) {
        setGigs(cached);
        setLoading(false);
      }
    }).catch(() => {});
  }, [workspaceId]);

  // Load workspace currency and admin status
  useEffect(() => {
    api.getWorkspace(workspaceId).then(ws => {
      setCurrencySymbol(getCurrencySymbol(ws.currency || 'USD'));
      const membership = ws.members?.find(m => m.userId === user?.id);
      setIsAdmin(membership?.role === 'ADMIN');
    }).catch(() => {});
  }, [workspaceId, user?.id]);

  const handleSubscribeCalendar = useCallback(async () => {
    setCalendarLoading(true);
    try {
      // getCalendarToken returns 200 with { token: null } when the workspace
      // hasn't generated one yet — not an error, so the catch below never
      // fires for that case. Check the value explicitly instead of relying
      // on the request throwing, otherwise the subscribe URL ships with the
      // literal string "token=null" for every workspace's first use.
      let tokenData = await api.getCalendarToken(workspaceId);
      if (!tokenData?.token) {
        tokenData = await api.generateCalendarToken(workspaceId);
      }
      const token = tokenData.token;
      const Constants = require('expo-constants').default;
      const apiUrl = Constants.expoConfig?.extra?.apiUrl || 'http://localhost:3001/api';
      const baseUrl = apiUrl.replace(/\/api\/?$/, '');
      const icalUrl = `${baseUrl}/api/gigs/workspace/${workspaceId}/calendar.ics?token=${token}`;
      setCalendarUrl(icalUrl);
      setShowCalendarModal(true);
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to get calendar link');
    } finally {
      setCalendarLoading(false);
    }
  }, [workspaceId]);

  // Header buttons
  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
          <TouchableOpacity
            onPress={handleSubscribeCalendar}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel="Subscribe to calendar"
            disabled={calendarLoading}
          >
            {calendarLoading ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Ionicons name="calendar-outline" size={22} color={colors.primary} />
            )}
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => navigation.navigate('GigDetail', { workspaceId })}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel="Create event"
            accessibilityHint="Create a new event"
          >
            <Ionicons name="add" size={28} color={colors.primary} />
          </TouchableOpacity>
        </View>
      ),
    });
  }, [navigation, workspaceId, colors.primary, calendarLoading, handleSubscribeCalendar]);

  const loadGigs = useCallback(async () => {
    try {
      const filters = typeFilters.size > 0 ? { type: [...typeFilters].join(',') } : {};
      const [data, other, myAvail] = await Promise.all([
        api.getGigs(workspaceId, filters),
        showAllBands ? api.getGigsFromAllWorkspaces(workspaceId).catch(() => []) : Promise.resolve([]),
        api.getMyAvailability(workspaceId).catch(() => []),
      ]);
      setGigs(data);
      setOtherGigs(showAllBands ? other : []);
      setLoadError(null);
      // Persist to SQLite for offline access
      upsertGigs(data, workspaceId).catch(() => {});
      // Index availability by date
      const availMap = {};
      for (const a of myAvail) {
        if (a.date) availMap[a.date.split('T')[0]] = a.status;
      }
      setAvailability(availMap);
    } catch (err) {
      if (gigs.length === 0) setLoadError('Could not load events');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [workspaceId, typeFilters, showAllBands]);

  useEffect(() => {
    loadGigs();
  }, [loadGigs]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', () => {
      if (!loadingRef.current) loadGigs();
    });
    return unsubscribe;
  }, [navigation, loadGigs]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadGigs();
  }, [loadGigs]);

  // Split into UPCOMING (soonest first) and PAST (most recent first)
  const sections = useMemo(() => {
    const now = new Date();
    const allGigs = [
      ...gigs,
      ...otherGigs.map(g => ({ ...g, _otherWorkspace: true, _workspaceName: g.workspace?.name })),
    ];

    // An event stays UPCOMING until the end of its (last) local day. Comparing
    // the start instant to "now" filed today's untimed events (stored at local
    // midnight) under PAST from 00:00:01, and a gig the moment it started.
    const isOver = (g) => {
      const end = new Date(lastEventDay(g.date, g.endDate));
      if (isNaN(end.getTime())) return true;
      end.setHours(23, 59, 59, 999);
      return end < now;
    };

    const upcoming = allGigs
      .filter(g => g.date && !isOver(g) && g.status !== 'CANCELLED')
      .sort((a, b) => new Date(a.date) - new Date(b.date));

    const past = allGigs
      .filter(g => !g.date || isOver(g) || g.status === 'CANCELLED')
      .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

    const result = [];
    if (upcoming.length > 0) result.push({ title: 'UPCOMING', data: upcoming });
    if (past.length > 0) result.push({ title: 'PAST', data: past });
    if (result.length === 0) result.push({ title: 'UPCOMING', data: [] });
    return result;
  }, [gigs, otherGigs]);

  const handleDuplicate = useCallback(async () => {
    if (!selectedGig) return;
    try {
      await api.duplicateGig(selectedGig.id);
      loadGigs();
    } catch (err) {
      Alert.alert('Error', 'Failed to duplicate event');
    }
    setShowActions(false);
    setSelectedGig(null);
  }, [selectedGig, loadGigs]);

  const handleComplete = useCallback(() => {
    if (!selectedGig) return;
    Alert.alert('Mark Complete', `Mark "${selectedGig.title}" as completed?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Complete',
        onPress: async () => {
          try {
            await api.completeGig(selectedGig.id);
            successNotification();
            loadGigs();
          } catch (err) {
            Alert.alert('Error', 'Failed to mark event as complete');
          }
          setShowActions(false);
          setSelectedGig(null);
        },
      },
    ]);
  }, [selectedGig, loadGigs]);

  const handleDelete = useCallback(() => {
    if (!selectedGig) return;
    warningNotification();
    Alert.alert('Delete Event', `Delete "${selectedGig.title}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.deleteGig(selectedGig.id);
            setGigs(prev => prev.filter(g => g.id !== selectedGig.id));
            deleteLocalGig(selectedGig.id).catch(() => {});
          } catch (err) {
            Alert.alert('Error', 'Failed to delete event');
          }
          setShowActions(false);
          setSelectedGig(null);
        },
      },
    ]);
  }, [selectedGig]);

  const handleSetAvailability = useCallback(async (status) => {
    if (!availabilityDate) return;
    try {
      if (status === 'CLEAR') {
        await api.clearAvailability(workspaceId, availabilityDate);
        setAvailability(prev => {
          const next = { ...prev };
          delete next[availabilityDate];
          return next;
        });
      } else {
        await api.setAvailability(workspaceId, availabilityDate, status);
        setAvailability(prev => ({ ...prev, [availabilityDate]: status }));
      }
      successNotification();
    } catch (err) {
      Alert.alert('Error', 'Failed to set availability');
    }
    setShowAvailabilityModal(false);
    setAvailabilityDate(null);
  }, [workspaceId, availabilityDate]);

  // Cycle through: none → AVAILABLE → MAYBE → UNAVAILABLE → none
  const cycleAvailability = useCallback(async (dateKey) => {
    const current = availability[dateKey];
    const cycle = {
      undefined: 'AVAILABLE',
      'AVAILABLE': 'MAYBE',
      'MAYBE': 'UNAVAILABLE',
      'UNAVAILABLE': 'CLEAR',
    };
    const next = cycle[current] || 'AVAILABLE';

    try {
      if (next === 'CLEAR') {
        await api.clearAvailability(workspaceId, dateKey);
        setAvailability(prev => {
          const updated = { ...prev };
          delete updated[dateKey];
          return updated;
        });
      } else {
        await api.setAvailability(workspaceId, dateKey, next);
        setAvailability(prev => ({ ...prev, [dateKey]: next }));
      }
      mediumImpact();
    } catch (err) {
      Alert.alert('Error', 'Failed to set availability');
    }
  }, [workspaceId, availability]);

  const renderGig = useCallback(({ item }) => {
    const typeColor = TYPE_COLORS[item.type] || TYPE_COLORS.OTHER;
    const isCancelled = item.status === 'CANCELLED';
    const isCompleted = item.status === 'COMPLETED';
    const isPending = item.status === 'PENDING';
    // Use dedicated time fields (HH:mm strings) if available
    const displayTime = item.performanceStartTime || item.eventStartTime || formatTimeRange(item.date, item.endDate);
    const setlistNames = (item.setlists || []).map(gs => gs.setlist?.name).filter(Boolean);
    const isOther = item._otherWorkspace;
    // Local calendar day, not the UTC date of the instant — east of UTC an
    // untimed or morning event's UTC date is the previous day.
    const dateKey = item.date ? format(parseISO(item.date), 'yyyy-MM-dd') : null;
    const myStatus = dateKey ? availability[dateKey] : null;
    const statusInfo = myStatus ? AVAILABILITY_STATUS[myStatus] : null;

    return (
      <PressableRow
        style={[
          styles.gigCard,
          { backgroundColor: colors.bgSecondary },
          isCancelled && styles.cancelledCard,
          isOther && styles.otherWorkspaceCard,
        ]}
        onPress={() => {
          if (!isOther) navigation.navigate('GigDetail', { gigId: item.id, workspaceId });
        }}
        onLongPress={() => {
          if (!isOther) { mediumImpact(); setSelectedGig(item); setShowActions(true); }
        }}
        delayLongPress={400}
        accessibilityRole="button"
        accessibilityLabel={`${item.title}, ${item.date ? formatGigDate(item.date, item.endDate) : 'No date'}${item.venue ? `, at ${item.venue}` : ''}`}
        accessibilityHint="View event details"
      >
        {/* Color stripe */}
        <View style={[styles.typeStripe, { backgroundColor: typeColor }]} />
        <View style={styles.gigContent}>
          {isOther && item._workspaceName && (
            <View style={[styles.workspaceBadge, { backgroundColor: '#6366f120' }]}>
              <Text style={[styles.workspaceBadgeText, { color: '#6366f1' }]} maxFontSizeMultiplier={1.2}>{item._workspaceName}</Text>
            </View>
          )}
          <View style={styles.gigHeaderRow}>
            <Text
              style={[
                styles.gigTitle,
                { color: colors.textPrimary },
                isCancelled && styles.cancelledText,
              ]}
              numberOfLines={1}
            maxFontSizeMultiplier={1.6}>
              {item.isLocked && <><Ionicons name="lock-closed" size={12} color="#64748b" />{' '}</>}
              {item.title}
            </Text>
            {(() => {
              const bc = badgeColors(typeColor, mode);
              return (
                <View style={[styles.typeBadge, { backgroundColor: bc.bg }]}>
                  <Text style={[styles.typeBadgeText, { color: bc.fg }]} maxFontSizeMultiplier={1.2}>{item.type}</Text>
                </View>
              );
            })()}
          </View>

          <View style={styles.dateRow}>
            <Text style={[styles.gigDate, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>
              {item.date ? formatGigDate(item.date, item.endDate) : 'No date'}
              {displayTime ? ` \u00B7 ${displayTime}` : ''}
            </Text>
            {dateKey && (
              <TouchableOpacity
                onPress={() => cycleAvailability(dateKey)}
                style={[
                  styles.availabilityBadge,
                  { backgroundColor: statusInfo ? statusInfo.color + '20' : colors.bgTertiary }
                ]}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                accessibilityRole="button"
                accessibilityLabel={`Set availability: ${statusInfo?.label || 'Not set'}`}
                accessibilityHint="Tap to cycle availability status"
              >
                <Text style={[styles.availabilityText, { color: statusInfo?.color || colors.textSecondary }]} maxFontSizeMultiplier={1.5}>
                  {statusInfo ? <><Ionicons name={statusInfo.iconName} size={14} color={statusInfo.color} /> {statusInfo.label}</> : '+ Avail'}
                </Text>
              </TouchableOpacity>
            )}
          </View>

          {(isCompleted || isCancelled || isPending) && (() => {
            const bc = badgeColors(STATUS_COLORS[item.status] || '#6b7280', mode);
            return (
              <View style={[styles.statusBadge, { backgroundColor: bc.bg }]}>
                <Text style={[styles.statusText, { color: bc.fg }]} maxFontSizeMultiplier={1.5}>
                  {isCompleted ? 'Done' : isPending ? 'Tentative' : 'Cancelled'}
                </Text>
              </View>
            );
          })()}

          {item.venue ? (
            <Text style={[styles.gigVenue, { color: colors.textSecondary }]} numberOfLines={1} maxFontSizeMultiplier={1.5}>
              <Ionicons name="location-outline" size={13} color={colors.textSecondary} /> {item.venue}{item.address ? ` \u00B7 ${item.address}` : ''}
            </Text>
          ) : null}

          {Number(item.pay) > 0 ? (
            <Text style={styles.gigPay} maxFontSizeMultiplier={1.5}>{currencySymbol}{Number(item.pay).toLocaleString()}</Text>
          ) : null}

          {setlistNames.length > 0 ? (
            <Text style={[styles.gigSetlists, { color: colors.textSecondary }]} numberOfLines={1} maxFontSizeMultiplier={1.5}>
              <Ionicons name="musical-notes-outline" size={13} color={colors.textSecondary} /> {setlistNames.join(' \u2192 ')}
            </Text>
          ) : null}

          {item._count?.comments > 0 ? (
            <Text
              style={{ fontSize: 12, color: colors.textSecondary, marginTop: 4 }}
              accessibilityLabel={`${item._count.comments} comment${item._count.comments === 1 ? '' : 's'}`}
            maxFontSizeMultiplier={1.5}>
              <Ionicons name="chatbubble-outline" size={12} color={colors.textSecondary} /> {item._count.comments} {item._count.comments === 1 ? 'comment' : 'comments'}
            </Text>
          ) : null}

          {item.media?.length > 0 ? (
            <View style={styles.mediaIndicators}>
              {(() => {
                const types = {};
                item.media.forEach(m => { types[m.type] = (types[m.type] || 0) + 1; });
                const indicators = [];
                if (types.image) indicators.push({ icon: 'camera-outline', color: '#60a5fa', label: `${types.image} photo${types.image > 1 ? 's' : ''}` });
                if (types.youtube) indicators.push({ icon: 'logo-youtube', color: '#f87171', label: `${types.youtube} video${types.youtube > 1 ? 's' : ''}` });
                if (types.video) indicators.push({ icon: 'videocam-outline', color: '#60a5fa', label: `${types.video} video${types.video > 1 ? 's' : ''}` });
                if (types.audio) indicators.push({ icon: 'musical-note-outline', color: '#c084fc', label: `${types.audio} audio` });
                if (types.link) indicators.push({ icon: 'link-outline', color: '#22d3ee', label: `${types.link} link${types.link > 1 ? 's' : ''}` });
                return indicators.map(({ icon, color, label }) => (
                  <View key={label} style={[styles.mediaChip, { backgroundColor: color + '15' }]}>
                    <Ionicons name={icon} size={12} color={color} />
                    <Text style={[styles.mediaChipText, { color }]} maxFontSizeMultiplier={1.2}>{label}</Text>
                  </View>
                ));
              })()}
            </View>
          ) : null}
        </View>
      </PressableRow>
    );
  }, [colors, mode, currencySymbol, navigation, workspaceId, availability, cycleAvailability]);

  const renderSectionHeader = useCallback(({ section }) => (
    <View style={[styles.monthHeader, { borderBottomColor: colors.border }]}>
      <Text style={[styles.monthText, { color: section.title === 'PAST' ? colors.textSecondary : colors.primary }]} accessibilityRole="header" maxFontSizeMultiplier={1.6}>{section.title}</Text>
    </View>
  ), [colors]);

  if (loading) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.bgPrimary }, isTablet && styles.tabletContainer]} edges={['bottom']}>
        <SkeletonList count={6} lines={3} />
      </SafeAreaView>
    );
  }

  if (loadError && gigs.length === 0) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.bgPrimary }, isTablet && styles.tabletContainer]} edges={['bottom']}>
        <ErrorState iconName="calendar-outline" title="Couldn't load events" message={loadError} onRetry={loadGigs} />
      </SafeAreaView>
    );
  }

  // Filter chips as the SectionList header so the SectionList is the only
  // top-level scrollable. Keeps iOS large-title content-inset binding stable —
  // when filters lived in a sibling ScrollView, iOS's auto-inset attached to
  // the wrong view and the first row scrolled back under the nav bar on release.
  const ListHeader = (
    <View>
    {/* Availability for any date, including ones with no event yet. The
        per-event badge below only covers dates that already have one. */}
    <PressableRow
      style={[styles.availabilityEntry, { backgroundColor: colors.bgSecondary }]}
      onPress={() => navigation.navigate('Availability', { workspaceId })}
      accessibilityRole="button"
      accessibilityLabel="My availability"
      accessibilityHint="Mark the dates you can and can't make, and see the rest of the band"
    >
      <Ionicons name="checkmark-circle-outline" size={20} color={colors.primary} />
      <View style={styles.availabilityEntryText}>
        <Text style={[styles.availabilityEntryTitle, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.5}>My availability</Text>
        <Text style={[styles.availabilityEntrySub, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>Mark dates you can or can't make</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
    </PressableRow>
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.filterRow}
      style={styles.filterScroll}
    >
      {TYPE_FILTERS.map(f => {
        const active = f.key === 'all' ? typeFilters.size === 0 : typeFilters.has(f.key);
        return (
          <TouchableOpacity
            key={f.key}
            style={[
              styles.filterChip,
              { backgroundColor: active ? colors.primary : colors.bgTertiary },
            ]}
            onPress={() => {
              if (f.key === 'all') {
                setTypeFilters(new Set());
              } else {
                setTypeFilters(prev => {
                  const next = new Set(prev);
                  if (next.has(f.key)) next.delete(f.key);
                  else next.add(f.key);
                  return next;
                });
              }
            }}
            activeOpacity={0.7}
            hitSlop={FILTER_CHIP_HIT_SLOP}
            accessibilityRole="button"
            accessibilityLabel={`Filter: ${f.label}${active ? ', selected' : ''}`}
          >
            <Text style={[styles.filterChipText, { color: active ? colors.primaryText : colors.textSecondary }]} maxFontSizeMultiplier={1.2}>
              {f.label}
            </Text>
          </TouchableOpacity>
        );
      })}
      <View style={[styles.filterDivider, { backgroundColor: colors.border }]} />
      <TouchableOpacity
        style={[
          styles.filterChip,
          { backgroundColor: showAllBands ? '#6366f1' : colors.bgTertiary },
        ]}
        onPress={() => setShowAllBands(prev => !prev)}
        activeOpacity={0.7}
        hitSlop={FILTER_CHIP_HIT_SLOP}
        accessibilityRole="button"
        accessibilityLabel={`All Bands${showAllBands ? ', selected' : ''}`}
      >
        <Text style={[styles.filterChipText, { color: showAllBands ? colors.primaryText : colors.textSecondary }]} maxFontSizeMultiplier={1.2}>
          All Bands
        </Text>
      </TouchableOpacity>
    </ScrollView>
    </View>
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.bgPrimary }, isTablet && styles.tabletContainer]} edges={['bottom']}>
      <SectionList
        sections={sections}
        keyExtractor={(item) => item.id}
        renderItem={renderGig}
        renderSectionHeader={renderSectionHeader}
        stickySectionHeadersEnabled={false}
        removeClippedSubviews={Platform.OS === 'android'}
        windowSize={10}
        contentInsetAdjustmentBehavior="automatic"
        ListHeaderComponent={ListHeader}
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
            <Ionicons name="calendar-outline" size={48} color={colors.textSecondary} style={{ marginBottom: 12 }} />
            <Text style={[styles.emptyText, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>No events scheduled</Text>
            <Text style={[styles.emptyHint, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>
              Tap + to add a gig or rehearsal
            </Text>
            <TouchableOpacity
              style={[styles.emptyButton, { backgroundColor: colors.primary }]}
              onPress={() => navigation.navigate('GigDetail', { workspaceId })}
              accessibilityRole="button"
              accessibilityLabel="Create event"
            >
              <Text style={[styles.emptyButtonText, { color: colors.primaryText }]} maxFontSizeMultiplier={1.5}>+ Create Event</Text>
            </TouchableOpacity>
          </View>
        }
      />

      {/* Calendar Subscribe Modal */}
      <Modal visible={showCalendarModal} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setShowCalendarModal(false)}>
        <TouchableOpacity
          style={styles.actionOverlay}
          activeOpacity={1}
          onPress={() => setShowCalendarModal(false)}
          accessible={false}
          accessibilityRole="button"
          accessibilityLabel="Close calendar subscribe modal"
        >
          <View style={[styles.actionSheet, { backgroundColor: colors.modalBg, paddingBottom: Math.max(insets.bottom, 20) + 20 }]} accessibilityViewIsModal onAccessibilityEscape={() => setShowCalendarModal(false)}>
            <View style={[styles.actionHandle, { backgroundColor: colors.border }]} />
            <Text style={[styles.actionTitle, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.6}>Subscribe to Calendar</Text>
            <Text style={[styles.calendarDesc, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>
              Add this URL to your calendar app to stay in sync with all band events.
            </Text>
            <View style={[styles.calendarUrlBox, { backgroundColor: colors.bgTertiary, borderColor: colors.border }]}>
              <Text style={[styles.calendarUrlText, { color: colors.textPrimary }]} numberOfLines={2} selectable maxFontSizeMultiplier={1.5}>
                {calendarUrl}
              </Text>
            </View>
            <TouchableOpacity
              style={[styles.calendarActionButton, { backgroundColor: colors.primary }]}
              onPress={async () => {
                await Clipboard.setStringAsync(calendarUrl);
                mediumImpact();
                toast.success('Calendar URL copied');
              }}
              accessibilityRole="button"
              accessibilityLabel="Copy calendar URL"
            >
              <Text style={[styles.calendarActionButtonText, { color: colors.primaryText }]} maxFontSizeMultiplier={1.5}>Copy URL</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.calendarActionButton, { backgroundColor: colors.bgTertiary, marginTop: 8 }]}
              onPress={() => {
                const webcalUrl = calendarUrl.replace(/^https?:\/\//, 'webcal://');
                // Android has no system webcal:// handler (Google Calendar
                // doesn't register one), so this always failed there. Google
                // Calendar's subscribe-by-URL page does the same job.
                const target = Platform.OS === 'android'
                  ? `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcalUrl)}`
                  : webcalUrl;
                Linking.openURL(target).catch(() => {
                  Alert.alert('Error', 'Could not open calendar app');
                });
              }}
              accessibilityRole="button"
              accessibilityLabel="Open in calendar app"
            >
              <Text style={[styles.calendarActionButtonText, { color: colors.primary }]} maxFontSizeMultiplier={1.5}>Open in Calendar</Text>
            </TouchableOpacity>
            <PressableRow
              style={[styles.actionItem, styles.actionCancel, { borderTopColor: colors.border }]}
              onPress={() => setShowCalendarModal(false)}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <Text style={[styles.actionText, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>Close</Text>
            </PressableRow>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Action Sheet */}
      <Modal visible={showActions} transparent animationType="slide" statusBarTranslucent onRequestClose={() => setShowActions(false)}>
        <TouchableOpacity
          style={styles.actionOverlay}
          activeOpacity={1}
          onPress={() => { setShowActions(false); setSelectedGig(null); }}
          accessible={false}
          accessibilityRole="button"
          accessibilityLabel="Close action sheet"
        >
          <View style={[styles.actionSheet, { backgroundColor: colors.modalBg, paddingBottom: Math.max(insets.bottom, 20) + 20 }]} accessibilityViewIsModal onAccessibilityEscape={() => { setShowActions(false); setSelectedGig(null); }}>
            <View style={[styles.actionHandle, { backgroundColor: colors.border }]} />
            <Text style={[styles.actionTitle, { color: colors.textPrimary }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>
              {selectedGig?.isLocked && <><Ionicons name="lock-closed" size={14} color={colors.textSecondary} />{' '}</>}
              {selectedGig?.title}
            </Text>
            {/* Only show Edit/Delete if user is admin OR gig is not locked */}
            {(isAdmin || !selectedGig?.isLocked) && (
              <PressableRow
                style={styles.actionItem}
                onPress={() => {
                  setShowActions(false);
                  navigation.navigate('GigDetail', { gigId: selectedGig?.id, workspaceId, editing: true });
                  setSelectedGig(null);
                }}
                accessibilityRole="button"
                accessibilityLabel="Edit event"
              >
                <Text style={[styles.actionText, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.5}>Edit</Text>
              </PressableRow>
            )}
            <PressableRow style={styles.actionItem} onPress={handleDuplicate} accessibilityRole="button" accessibilityLabel="Duplicate event">
              <Text style={[styles.actionText, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.5}>Duplicate</Text>
            </PressableRow>
            {selectedGig?.date && (
              <PressableRow
                style={styles.actionItem}
                onPress={() => {
                  setShowActions(false);
                  setAvailabilityDate(format(parseISO(selectedGig.date), 'yyyy-MM-dd'));
                  setShowAvailabilityModal(true);
                  setSelectedGig(null);
                }}
                accessibilityRole="button"
                accessibilityLabel="Set availability for this date"
              >
                <Text style={[styles.actionText, { color: colors.primary }]} maxFontSizeMultiplier={1.5}>Set Availability</Text>
              </PressableRow>
            )}
            {selectedGig?.status === 'SCHEDULED' && (isAdmin || !selectedGig?.isLocked) && (
              <PressableRow style={styles.actionItem} onPress={handleComplete} accessibilityRole="button" accessibilityLabel="Mark event as complete">
                <Text style={[styles.actionText, { color: '#22c55e' }]} maxFontSizeMultiplier={1.5}><Ionicons name="checkmark-circle" size={16} color="#22c55e" /> Mark Complete</Text>
              </PressableRow>
            )}
            {(isAdmin || !selectedGig?.isLocked) && (
              <PressableRow style={styles.actionItem} onPress={handleDelete} accessibilityRole="button" accessibilityLabel="Delete event">
                <Text style={[styles.actionText, { color: '#ef4444' }]} maxFontSizeMultiplier={1.5}>Delete</Text>
              </PressableRow>
            )}
            {selectedGig?.isLocked && !isAdmin && (
              <View style={styles.actionItem}>
                <Text style={[styles.actionText, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>This event is locked by an admin</Text>
              </View>
            )}
            <PressableRow
              style={[styles.actionItem, styles.actionCancel, { borderTopColor: colors.border }]}
              onPress={() => { setShowActions(false); setSelectedGig(null); }}
              accessibilityRole="button"
              accessibilityLabel="Cancel"
            >
              <Text style={[styles.actionText, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>Cancel</Text>
            </PressableRow>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Availability Modal */}
      <Modal visible={showAvailabilityModal} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setShowAvailabilityModal(false)}>
        <TouchableOpacity
          style={styles.actionOverlay}
          activeOpacity={1}
          onPress={() => { setShowAvailabilityModal(false); setAvailabilityDate(null); }}
          accessible={false}
          accessibilityRole="button"
          accessibilityLabel="Close availability modal"
        >
          <View style={[styles.actionSheet, { backgroundColor: colors.modalBg, paddingBottom: Math.max(insets.bottom, 20) + 20 }]} accessibilityViewIsModal onAccessibilityEscape={() => { setShowAvailabilityModal(false); setAvailabilityDate(null); }}>
            <View style={[styles.actionHandle, { backgroundColor: colors.border }]} />
            <Text style={[styles.actionTitle, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.6}>Set Availability</Text>
            <Text style={[styles.availabilityDateLabel, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>
              {availabilityDate ? format(parseISO(availabilityDate), 'EEEE, dd-MMM-yyyy') : ''}
            </Text>
            <PressableRow
              style={[styles.availabilityOption, { backgroundColor: '#22c55e20' }]}
              onPress={() => handleSetAvailability('AVAILABLE')}
              accessibilityRole="button"
              accessibilityLabel="Set as available"
            >
              <Text style={[styles.availabilityOptionText, { color: '#22c55e' }]} maxFontSizeMultiplier={1.5}><Ionicons name="checkmark-circle" size={16} color="#22c55e" /> Available</Text>
            </PressableRow>
            <PressableRow
              style={[styles.availabilityOption, { backgroundColor: '#eab30820' }]}
              onPress={() => handleSetAvailability('MAYBE')}
              accessibilityRole="button"
              accessibilityLabel="Set as maybe"
            >
              <Text style={[styles.availabilityOptionText, { color: '#eab308' }]} maxFontSizeMultiplier={1.5}><Ionicons name="help-circle-outline" size={16} color="#eab308" /> Maybe</Text>
            </PressableRow>
            <PressableRow
              style={[styles.availabilityOption, { backgroundColor: '#ef444420' }]}
              onPress={() => handleSetAvailability('UNAVAILABLE')}
              accessibilityRole="button"
              accessibilityLabel="Set as unavailable"
            >
              <Text style={[styles.availabilityOptionText, { color: '#ef4444' }]} maxFontSizeMultiplier={1.5}><Ionicons name="close-circle-outline" size={16} color="#ef4444" /> Unavailable</Text>
            </PressableRow>
            {availability[availabilityDate] && (
              <PressableRow
                style={[styles.availabilityOption, { backgroundColor: colors.bgTertiary }]}
                onPress={() => handleSetAvailability('CLEAR')}
                accessibilityRole="button"
                accessibilityLabel="Clear availability"
              >
                <Text style={[styles.availabilityOptionText, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>Clear</Text>
              </PressableRow>
            )}
            <PressableRow
              style={[styles.actionItem, styles.actionCancel, { borderTopColor: colors.border }]}
              onPress={() => { setShowAvailabilityModal(false); setAvailabilityDate(null); }}
              accessibilityRole="button"
              accessibilityLabel="Cancel"
            >
              <Text style={[styles.actionText, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>Cancel</Text>
            </PressableRow>
          </View>
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
}

// Filter chips are ~39pt tall; the row's 8pt vertical padding leaves room for
// this slop (hitSlop never reaches past the parent's bounds).
const FILTER_CHIP_HIT_SLOP = { top: 6, bottom: 6 };

const styles = StyleSheet.create({
  container: { flex: 1 },
  tabletContainer: { maxWidth: 700, width: '100%', alignSelf: 'center' },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 40 },
  // Filters
  filterScroll: { flexGrow: 0 },
  availabilityEntry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    marginTop: 8,
    marginBottom: 4,
  },
  availabilityEntryText: { flex: 1 },
  availabilityEntryTitle: { fontSize: 15, fontWeight: '600' },
  availabilityEntrySub: { fontSize: 13, marginTop: 1 },
  filterRow: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
    flexDirection: 'row',
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
    minHeight: 36,
  },
  filterChipText: { fontSize: 14, fontWeight: '600' },
  // List
  listContent: { paddingHorizontal: 12, paddingBottom: 20 },
  monthHeader: { paddingVertical: 10, paddingHorizontal: 4, paddingTop: 16, borderBottomWidth: StyleSheet.hairlineWidth },
  monthText: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 1 },
  // Gig card
  gigCard: {
    flexDirection: 'row',
    borderRadius: 10,
    overflow: 'hidden',
    marginBottom: 8,
  },
  cancelledCard: { opacity: 0.6 },
  typeStripe: { width: 4 },
  gigContent: { flex: 1, padding: 12 },
  gigHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  gigTitle: { fontSize: 16, fontWeight: '700', flex: 1, marginRight: 8 },
  cancelledText: { textDecorationLine: 'line-through' },
  typeBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  typeBadgeText: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  gigDate: { fontSize: 14, marginBottom: 4 },
  statusBadge: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, marginBottom: 4 },
  statusText: { fontSize: 12, fontWeight: '600' },
  gigVenue: { fontSize: 13, marginBottom: 2 },
  gigPay: { color: '#22c55e', fontSize: 14, fontWeight: '600', marginBottom: 2 },
  gigSetlists: { fontSize: 13, marginTop: 2 },
  mediaIndicators: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  mediaChip: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 10 },
  mediaChipText: { fontSize: 11, fontWeight: '500' },
  emptyIcon: { fontSize: 40, marginBottom: 12 },
  emptyText: { fontSize: 15 },
  emptyHint: { fontSize: 13, marginTop: 6, textAlign: 'center', opacity: 0.7 },
  emptyButton: { backgroundColor: '#16a34a', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 8, marginTop: 16 },
  emptyButtonText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  // Action sheet
  actionOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  actionSheet: {
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingHorizontal: 16,
    paddingBottom: 40,
    paddingTop: 12,
  },
  actionHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 16,
  },
  actionTitle: { fontSize: 16, fontWeight: '700', marginBottom: 16, textAlign: 'center' },
  actionItem: { paddingVertical: 16, alignItems: 'center' },
  actionText: { fontSize: 17 },
  actionCancel: { marginTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.1)' },
  calendarDesc: { fontSize: 14, textAlign: 'center', marginBottom: 16, paddingHorizontal: 16 },
  calendarUrlBox: { borderWidth: 1, borderRadius: 8, padding: 12, marginHorizontal: 16, marginBottom: 16 },
  calendarUrlText: { fontSize: 12, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },
  calendarActionButton: { marginHorizontal: 16, paddingVertical: 14, borderRadius: 10, alignItems: 'center' },
  calendarActionButtonText: { color: '#ffffff', fontSize: 16, fontWeight: '600' },
  filterDivider: { width: 1, height: 20, alignSelf: 'center' },
  otherWorkspaceCard: { borderLeftWidth: 0, borderWidth: 1, borderColor: 'rgba(99,102,241,0.3)' },
  workspaceBadge: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, marginBottom: 4 },
  workspaceBadgeText: { fontSize: 11, fontWeight: '700' },
  desktopHint: { paddingHorizontal: 12, paddingVertical: 6 },
  desktopHintText: { fontSize: 12, textAlign: 'center' },
  // Availability
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' },
  availabilityBadge: { paddingHorizontal: 6, paddingVertical: 8, borderRadius: 4 },
  availabilityText: { fontSize: 11, fontWeight: '600' },
  availabilityDateLabel: { fontSize: 14, textAlign: 'center', marginBottom: 16 },
  availabilityOption: { paddingVertical: 16, borderRadius: 10, alignItems: 'center', marginBottom: 8, marginHorizontal: 16 },
  availabilityOptionText: { fontSize: 17, fontWeight: '600' },
});
