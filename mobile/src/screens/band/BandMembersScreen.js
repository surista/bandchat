import { useState, useEffect, useCallback, useMemo, useLayoutEffect, useRef } from 'react';
import {
  View,
  Text,
  SectionList,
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
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { format, parseISO } from 'date-fns';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import useDebounce from '../../hooks/useDebounce';
import { Ionicons } from '@expo/vector-icons';
import ErrorState from '../../components/ErrorState';
import PressableRow from '../../components/PressableRow';
import ActionSheet from '../../components/ActionSheet';
import { SkeletonList } from '../../components/SkeletonLoader';
import getInitial from '../../utils/getInitial';
import api from '../../services/api';
import { useLayout } from '../../hooks/useLayout';
import useModalDiscardGuard from '../../hooks/useModalDiscardGuard';
import { MIN_TOUCH_TARGET } from '../../utils/touchTarget';
import { selectionFeedback } from '../../utils/haptics';
import OptionalDateField from '../../components/OptionalDateField';

const INSTRUMENT_OPTIONS = [
  'Guitar', 'Bass', 'Drums', 'Vocals', 'Keys',
  'Saxophone', 'Trumpet', 'Violin', 'Cello', 'Harmonica',
  'Percussion', 'DJ', 'Other',
];

const INSTRUMENT_COLORS = {
  Guitar: '#3b82f6',
  Bass: '#ef4444',
  Drums: '#f97316',
  Vocals: '#a855f7',
  Keys: '#22c55e',
  Saxophone: '#eab308',
  Trumpet: '#ec4899',
  Violin: '#06b6d4',
  Cello: '#8b5cf6',
  Harmonica: '#14b8a6',
  Percussion: '#f59e0b',
  DJ: '#6366f1',
  Other: '#6b7280',
};

function getInstruments(member) {
  if (member.stints?.length > 0) {
    const latest = member.stints[member.stints.length - 1];
    return latest.instruments || [];
  }
  return [];
}

// Stint dates are date-only values stored at UTC midnight. Go through the
// yyyy-MM-dd part in both directions so a local-timezone Date never shifts
// the day.
function stintDateToLocal(iso) {
  if (!iso) return null;
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  return y && m && d ? new Date(y, m - 1, d) : null;
}

function localToStintDate(date) {
  return date ? format(date, 'yyyy-MM-dd') : null;
}

function getDateRange(member) {
  if (member.isGuest) return 'Guest';
  if (member.stints?.length > 0) {
    const first = member.stints[0];
    const last = member.stints[member.stints.length - 1];
    const start = first.startDate ? format(parseISO(first.startDate), 'yyyy') : '?';
    const end = last.endDate ? format(parseISO(last.endDate), 'yyyy') : 'present';
    return `${start}\u2013${end}`;
  }
  return '';
}

export default function BandMembersScreen({ navigation, route }) {
  const { workspaceId } = route.params;
  const { colors } = useTheme();
  const { isTablet, contentMaxWidth } = useLayout();
  const { user } = useAuth();

  const [members, setMembers] = useState({ current: [], former: [], guests: [] });
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');
  const [segment, setSegment] = useState('all');
  const debouncedSearch = useDebounce(search, 300);

  const SEGMENTS = [
    { key: 'all', label: 'All' },
    { key: 'current', label: 'Current' },
    { key: 'former', label: 'Former' },
    { key: 'guests', label: 'Guests' },
  ];

  // Create/Edit modal
  const [showModal, setShowModal] = useState(false);
  const [editingMember, setEditingMember] = useState(null);
  const [name, setName] = useState('');
  const [selectedInstruments, setSelectedInstruments] = useState([]);
  const [isGuest, setIsGuest] = useState(false);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  // Link to a workspace user account (same field as the web form): a linked
  // member opens that user's profile and badges when tapped.
  const [workspaceMembers, setWorkspaceMembers] = useState([]);
  const [linkedUserId, setLinkedUserId] = useState(null);
  const [showLinkPicker, setShowLinkPicker] = useState(false);
  // The server stores instruments as dated "stints". This form edits the
  // latest one (instruments + From/To); earlier stints are sent back
  // untouched, because the API replaces the whole list on save.
  const [stintStart, setStintStart] = useState(null);
  const [stintEnd, setStintEnd] = useState(null);
  const requestCloseForm = useModalDiscardGuard(showModal, [name, selectedInstruments, isGuest, notes, linkedUserId, stintStart, stintEnd], () => setShowModal(false));

  // Action sheet
  const [selectedMember, setSelectedMember] = useState(null);
  const [showActions, setShowActions] = useState(false);

  const loadingRef = useRef(loading);
  useEffect(() => { loadingRef.current = loading; }, [loading]);
  const hasDataRef = useRef(false);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => isAdmin ? (
        <TouchableOpacity
          onPress={() => openCreateModal()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityRole="button"
          accessibilityLabel="Add member"
        >
          <Ionicons name="add" size={28} color={colors.primary} />
        </TouchableOpacity>
      ) : null,
      ...(Platform.OS === 'ios' ? {
        headerSearchBarOptions: {
          placeholder: 'Search members',
          hideWhenScrolling: false,
          onChangeText: (e) => setSearch(e.nativeEvent.text),
          onCancelButtonPress: () => setSearch(''),
        },
      } : {}),
    });
  }, [navigation, colors.primary, isAdmin]);

  const loadMembers = useCallback(async () => {
    setError(null);
    try {
      const data = await api.getBandMembers(workspaceId);
      setMembers(data);
      hasDataRef.current = !!(data.current?.length || data.former?.length || data.guests?.length);
    } catch (err) {
      // hasDataRef (not `members`) so a transient refresh failure after data
      // is already showing doesn't wipe the populated list — `members` isn't
      // a dep here, so that closure would otherwise stay bound to the
      // initial empty state forever.
      if (!hasDataRef.current) {
        setError(err.message || 'Failed to load members');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  // Check if current user is workspace admin
  useEffect(() => {
    api.getWorkspace(workspaceId).then(ws => {
      const membership = ws.members?.find(m => m.userId === user?.id);
      setIsAdmin(membership?.role === 'ADMIN');
      setWorkspaceMembers(
        (ws.members || [])
          .filter(m => m.user?.id)
          .sort((a, b) => (a.user.displayName || '').localeCompare(b.user.displayName || ''))
      );
    }).catch(() => {});
  }, [workspaceId, user?.id]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', () => {
      if (!loadingRef.current) loadMembers();
    });
    return unsubscribe;
  }, [navigation, loadMembers]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadMembers();
  }, [loadMembers]);

  const openCreateModal = useCallback(() => {
    setEditingMember(null);
    setName('');
    setSelectedInstruments([]);
    setIsGuest(false);
    setNotes('');
    setLinkedUserId(null);
    setShowLinkPicker(false);
    setStintStart(null);
    setStintEnd(null);
    setShowModal(true);
  }, []);

  const openEditModal = useCallback((member) => {
    setEditingMember(member);
    setName(member.name || '');
    setSelectedInstruments(getInstruments(member));
    setIsGuest(member.isGuest || false);
    setNotes(member.notes || '');
    setLinkedUserId(member.linkedUserId || null);
    setShowLinkPicker(false);
    const latest = member.stints?.length ? member.stints[member.stints.length - 1] : null;
    setStintStart(stintDateToLocal(latest?.startDate));
    setStintEnd(stintDateToLocal(latest?.endDate));
    setShowModal(true);
    setShowActions(false);
    setSelectedMember(null);
  }, []);

  const toggleInstrument = useCallback((inst) => {
    setSelectedInstruments(prev =>
      prev.includes(inst) ? prev.filter(i => i !== inst) : [...prev, inst]
    );
  }, []);

  const handleSave = useCallback(async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      Alert.alert('Required', 'Name is required');
      return;
    }
    let stints;
    if (isGuest) {
      // Same as web: a guest's instruments are optional and undated.
      stints = selectedInstruments.length > 0
        ? [{ instruments: selectedInstruments, startDate: localToStintDate(stintStart || new Date()), endDate: null }]
        : [];
    } else {
      if (selectedInstruments.length === 0) {
        Alert.alert('Required', 'Select at least one instrument');
        return;
      }
      if (!stintStart) {
        Alert.alert('Required', 'Add the date this member started');
        return;
      }
      if (stintEnd && stintEnd < stintStart) {
        Alert.alert('Check the dates', 'The end date is before the start date');
        return;
      }
      const earlier = (editingMember?.stints || []).slice(0, -1).map(st => ({
        instruments: st.instruments || (st.instrument ? [st.instrument] : []),
        startDate: String(st.startDate).slice(0, 10),
        endDate: st.endDate ? String(st.endDate).slice(0, 10) : null,
      }));
      stints = [...earlier, {
        instruments: selectedInstruments,
        startDate: localToStintDate(stintStart),
        endDate: localToStintDate(stintEnd),
      }];
    }
    setSaving(true);
    try {
      const data = {
        name: trimmed,
        stints,
        isGuest,
        notes: notes.trim() || null,
        linkedUserId: linkedUserId || null,
      };
      if (editingMember) {
        await api.updateBandMember(editingMember.id, data);
      } else {
        await api.createBandMember(workspaceId, data);
      }
      setShowModal(false);
      loadMembers();
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to save member');
    } finally {
      setSaving(false);
    }
  }, [name, selectedInstruments, isGuest, notes, linkedUserId, stintStart, stintEnd, editingMember, workspaceId, loadMembers]);

  const handleDelete = useCallback(() => {
    if (!selectedMember) return;
    Alert.alert('Delete Member', `Remove "${selectedMember.name}" from the roster?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.deleteBandMember(selectedMember.id);
            loadMembers();
          } catch (err) {
            Alert.alert('Error', 'Failed to delete member');
          }
          setShowActions(false);
          setSelectedMember(null);
        },
      },
    ]);
  }, [selectedMember, loadMembers]);

  const sections = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    const filterFn = (m) => !q || m.name?.toLowerCase().includes(q);

    const filteredCurrent = (members.current || []).filter(filterFn);
    const filteredFormer = (members.former || []).filter(filterFn);
    const filteredGuests = (members.guests || []).filter(filterFn);

    // Apply segment filter
    const showCurrent = segment === 'all' || segment === 'current';
    const showFormer = segment === 'all' || segment === 'former';
    const showGuests = segment === 'all' || segment === 'guests';

    const result = [];
    if (showCurrent && filteredCurrent.length > 0) {
      result.push({ title: 'Current Members', data: filteredCurrent });
    }
    if (showFormer && filteredFormer.length > 0) {
      result.push({ title: 'Former Members', data: filteredFormer });
    }
    if (showGuests && filteredGuests.length > 0) {
      result.push({ title: 'Guest Musicians', data: filteredGuests });
    }
    return result;
  }, [members, debouncedSearch, segment]);

  const handleMemberPress = useCallback((item) => {
    if (item.linkedUserId) {
      navigation.navigate('MemberProfile', {
        workspaceId,
        userId: item.linkedUserId,
        displayName: item.name,
      });
    }
  }, [navigation, workspaceId]);

  const renderMember = useCallback(({ item }) => {
    const instruments = getInstruments(item);
    const dateRange = getDateRange(item);
    return (
      <PressableRow
        style={[styles.memberCard, { backgroundColor: colors.bgSecondary }]}
        onPress={() => handleMemberPress(item)}
        onLongPress={isAdmin ? () => { setSelectedMember(item); setShowActions(true); } : undefined}
        delayLongPress={400}
        accessibilityRole="button"
        accessibilityLabel={`${item.name}${item.linkedUserId ? '. Tap to view profile' : ''}${isAdmin ? '. Long press for options' : ''}`}
      >
        <View style={[styles.avatar, { backgroundColor: colors.primary }]}>
          {(item.imageUrl || item.linkedUser?.avatarUrl) ? (
            <Image source={{ uri: item.imageUrl || item.linkedUser.avatarUrl }} style={styles.avatarImage} accessible={false} />
          ) : (
            <Text style={styles.avatarText}>{getInitial(item.name)}</Text>
          )}
        </View>
        <View style={styles.memberInfo}>
          <View style={styles.nameRow}>
            <Text style={[styles.memberName, { color: item.linkedUserId ? colors.primary : colors.textPrimary }]}>{item.name}</Text>
            {item.linkedUserId && <Ionicons name="link-outline" size={14} color={colors.primary} />}
          </View>
          {dateRange ? (
            <Text style={[styles.memberDate, { color: colors.textSecondary }]}>{dateRange}</Text>
          ) : null}
          {instruments.length > 0 && (
            <View style={styles.instrumentRow}>
              {instruments.map(inst => (
                <View key={inst} style={[styles.instrumentBadge, { backgroundColor: (INSTRUMENT_COLORS[inst] || '#6b7280') + '20' }]}>
                  <Text style={[styles.instrumentText, { color: INSTRUMENT_COLORS[inst] || '#6b7280' }]}>{inst}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      </PressableRow>
    );
  }, [colors, handleMemberPress, isAdmin]);

  const renderSectionHeader = useCallback(({ section }) => (
    <View style={styles.sectionHeader}>
      <Text style={[styles.sectionTitle, { color: colors.textSecondary }]} accessibilityRole="header">{section.title}</Text>
    </View>
  ), [colors]);

  if (loading) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.bgPrimary }, isTablet && styles.tabletContainer]} edges={['bottom']}>
        <SkeletonList count={5} />
      </SafeAreaView>
    );
  }

  if (error) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.bgPrimary }, isTablet && styles.tabletContainer]} edges={['bottom']}>
        <ErrorState
          iconName="people-outline"
          title="Couldn't load members"
          message={error}
          onRetry={() => { setLoading(true); loadMembers(); }}
        />
      </SafeAreaView>
    );
  }


  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.bgPrimary }, isTablet && styles.tabletContainer]} edges={['bottom']}>
      {Platform.OS !== 'ios' && (
        <View style={[styles.toolbar, { borderBottomColor: colors.border }]}>
          <TextInput
            style={[styles.searchInput, { backgroundColor: colors.bgTertiary, color: colors.textPrimary }]}
            value={search}
            onChangeText={setSearch}
            placeholder="Search members..."
            placeholderTextColor={colors.textSecondary}
            autoCorrect={false}
            accessibilityLabel="Search members"
          />
        </View>
      )}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.segmentRow}
        style={styles.segmentScroll}
      >
        {SEGMENTS.map(seg => (
          <TouchableOpacity
            key={seg.key}
            style={[styles.segmentChip, { backgroundColor: segment === seg.key ? colors.primary : colors.bgTertiary }]}
            onPress={() => setSegment(seg.key)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`${seg.label}${segment === seg.key ? ', selected' : ''}`}
          >
            <Text style={[styles.segmentChipText, { color: segment === seg.key ? colors.primaryText : colors.textSecondary }]}>
              {seg.label}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
      <SectionList
        sections={sections}
        keyExtractor={(item) => item.id}
        renderItem={renderMember}
        renderSectionHeader={renderSectionHeader}
        contentInsetAdjustmentBehavior="automatic"
        stickySectionHeadersEnabled={false}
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
            <Ionicons name="people-outline" size={48} color={colors.textSecondary} style={{ marginBottom: 12 }} />
            <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>{search ? 'No matching members' : 'No members yet'}</Text>
            {!search && (
              <Text style={[styles.emptyHint, { color: colors.textSecondary }]}>
                {isAdmin
                  ? 'Build your band roster. Tap + to add current, former, or guest musicians.'
                  : 'Your band roster will appear here once an admin adds members.'}
              </Text>
            )}
          </View>
        }
      />

      {/* Create/Edit Modal */}
      <Modal visible={showModal} transparent animationType="fade" statusBarTranslucent onRequestClose={requestCloseForm}>
        <KeyboardAvoidingView style={styles.modalOverlay} behavior="padding">
          <View style={[styles.modalContent, { backgroundColor: colors.modalBg }]} accessibilityViewIsModal>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}>
              <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
                {editingMember ? 'Edit Member' : 'Add Member'}
              </Text>

              <Text style={[styles.modalLabel, { color: colors.textSecondary }]}>Name *</Text>
              <TextInput
                style={[styles.modalInput, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]}
                value={name}
                onChangeText={setName}
                placeholder="Member name"
                placeholderTextColor={colors.textSecondary}
                autoFocus
                accessibilityLabel="Member name"
              />

              {workspaceMembers.length > 0 && (() => {
                const linked = workspaceMembers.find(m => m.user.id === linkedUserId);
                const linkedLabel = linked ? (linked.user.displayName || linked.user.email) : 'No linked account';
                const options = [{ id: null, title: 'No linked account' }, ...workspaceMembers.map(m => ({
                  id: m.user.id,
                  title: m.user.displayName || m.user.email,
                  subtitle: m.user.displayName ? m.user.email : null,
                }))];
                return (
                  <>
                    <Text style={[styles.modalLabel, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>Link to User Account</Text>
                    <View style={[styles.linkBox, { backgroundColor: colors.bgTertiary, borderColor: colors.border }]}>
                      <PressableRow
                        style={styles.linkRow}
                        onPress={() => { selectionFeedback(); setShowLinkPicker(prev => !prev); }}
                        accessibilityRole="button"
                        accessibilityLabel={`Link to user account, ${linkedLabel}`}
                        accessibilityState={{ expanded: showLinkPicker }}
                      >
                        <Text style={[styles.linkRowText, { color: linked ? colors.textPrimary : colors.textSecondary }]} numberOfLines={1} maxFontSizeMultiplier={1.5}>{linkedLabel}</Text>
                        <Ionicons name={showLinkPicker ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textSecondary} />
                      </PressableRow>
                      {showLinkPicker && options.map(opt => {
                        const selected = (opt.id || null) === (linkedUserId || null);
                        return (
                          <PressableRow
                            key={opt.id || 'none'}
                            style={[styles.linkRow, styles.linkOption, { borderTopColor: colors.border }]}
                            onPress={() => { selectionFeedback(); setLinkedUserId(opt.id); setShowLinkPicker(false); }}
                            accessibilityRole="radio"
                            accessibilityLabel={opt.subtitle ? `${opt.title}, ${opt.subtitle}` : opt.title}
                            accessibilityState={{ selected }}
                          >
                            <View style={{ flex: 1 }}>
                              <Text style={[styles.linkRowText, { color: colors.textPrimary }]} numberOfLines={1} maxFontSizeMultiplier={1.5}>{opt.title}</Text>
                              {opt.subtitle ? <Text style={[styles.linkRowSub, { color: colors.textSecondary }]} numberOfLines={1} maxFontSizeMultiplier={1.5}>{opt.subtitle}</Text> : null}
                            </View>
                            {selected && <Ionicons name="checkmark" size={20} color={colors.primary} />}
                          </PressableRow>
                        );
                      })}
                    </View>
                    <Text style={[styles.linkHint, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>
                      Link to a workspace member to show their profile and badges when tapped.
                    </Text>
                  </>
                );
              })()}

              <Text style={[styles.modalLabel, { color: colors.textSecondary }]}>{isGuest ? 'Instruments' : 'Instruments *'}</Text>
              <View style={styles.instrumentPicker}>
                {/* Web offers instruments this list doesn't (Lead Guitar, Piano…):
                    keep any the member already has visible and deselectable. */}
                {[...INSTRUMENT_OPTIONS, ...selectedInstruments.filter(i => !INSTRUMENT_OPTIONS.includes(i))].map(inst => {
                  const active = selectedInstruments.includes(inst);
                  const instColor = INSTRUMENT_COLORS[inst] || '#6b7280';
                  return (
                    <TouchableOpacity
                      key={inst}
                      style={[
                        styles.instrumentChip,
                        { backgroundColor: active ? instColor + '30' : colors.bgTertiary, borderColor: active ? instColor : 'transparent', borderWidth: 1 },
                      ]}
                      onPress={() => toggleInstrument(inst)}
                      activeOpacity={0.7}
                      accessibilityRole="button"
                      accessibilityLabel={`${inst}${active ? ', selected' : ''}`}
                    >
                      <Text style={[styles.instrumentChipText, { color: active ? instColor : colors.textSecondary }]}>{inst}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {!isGuest && (
                <>
                  <View style={styles.stintDates}>
                    <View style={styles.stintDateCol}>
                      <Text style={[styles.modalLabel, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>From *</Text>
                      <OptionalDateField value={stintStart} onChange={setStintStart} label="Start date" />
                    </View>
                    <View style={styles.stintDateCol}>
                      <Text style={[styles.modalLabel, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>To (empty = present)</Text>
                      <OptionalDateField value={stintEnd} onChange={setStintEnd} label="End date" />
                    </View>
                  </View>
                  {editingMember?.stints?.length > 1 && (
                    <Text style={[styles.linkHint, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>
                      This edits the most recent of {editingMember.stints.length} stints. Earlier ones are kept; manage them in the web app.
                    </Text>
                  )}
                </>
              )}

              <PressableRow
                style={styles.checkboxRow}
                onPress={() => setIsGuest(prev => !prev)}
                accessibilityRole="button"
                accessibilityLabel={`Guest musician, ${isGuest ? 'checked' : 'unchecked'}`}
              >
                <View style={[styles.checkbox, { borderColor: colors.border }, isGuest && { backgroundColor: colors.primary, borderColor: colors.primary }]}>
                  {isGuest && <Text style={[styles.checkmark, { color: colors.primaryText }]}>{'\u2713'}</Text>}
                </View>
                <Text style={[styles.checkboxLabel, { color: colors.textPrimary }]}>Guest musician</Text>
              </PressableRow>

              <Text style={[styles.modalLabel, { color: colors.textSecondary }]}>Notes</Text>
              <TextInput
                style={[styles.modalInput, styles.notesInput, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]}
                value={notes}
                onChangeText={setNotes}
                placeholder="Optional notes"
                placeholderTextColor={colors.textSecondary}
                multiline
                accessibilityLabel="Notes"
              />
            </ScrollView>

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: colors.bgTertiary }]}
                onPress={() => setShowModal(false)}
                disabled={saving}
                accessibilityRole="button"
                accessibilityLabel="Cancel"
              >
                <Text style={[styles.modalButtonText, { color: colors.textPrimary }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: colors.primary }, (!name.trim() || (!isGuest && (selectedInstruments.length === 0 || !stintStart))) && { opacity: 0.5 }]}
                onPress={handleSave}
                disabled={saving || !name.trim() || (!isGuest && (selectedInstruments.length === 0 || !stintStart))}
                accessibilityRole="button"
                accessibilityLabel={editingMember ? 'Save member' : 'Add member'}
              >
                {saving ? (
                  <ActivityIndicator color={colors.primaryText} size="small" />
                ) : (
                  <Text style={[styles.modalButtonTextWhite, { color: colors.primaryText }]}>{editingMember ? 'Save' : 'Add'}</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Action Sheet */}
      <ActionSheet
        visible={showActions}
        title={selectedMember?.name}
        actions={isAdmin ? [
          { label: 'Edit', onPress: () => openEditModal(selectedMember) },
          { label: 'Delete', destructive: true, onPress: handleDelete },
        ] : []}
        onClose={() => { setShowActions(false); setSelectedMember(null); }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  tabletContainer: { maxWidth: 700, width: '100%', alignSelf: 'center' },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 40 },
  emptyText: { fontSize: 15 },
  emptyIcon: { fontSize: 40, marginBottom: 12 },
  emptyTitle: { fontSize: 16, fontWeight: '600', marginBottom: 4 },
  emptyHint: { fontSize: 13, textAlign: 'center', opacity: 0.7, maxWidth: 280 },
  toolbar: { paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  searchInput: { borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
  segmentScroll: { flexGrow: 0 },
  segmentRow: { paddingHorizontal: 12, paddingVertical: 6, gap: 6, flexDirection: 'row' },
  segmentChip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16 },
  segmentChipText: { fontSize: 14, fontWeight: '600' },
  listContent: { padding: 12, paddingBottom: 20 },
  // Section header
  sectionHeader: { paddingVertical: 8, paddingHorizontal: 4 },
  sectionTitle: { fontSize: 14, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  // Member card
  memberCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  avatarText: { color: '#ffffff', fontSize: 18, fontWeight: '700' },
  avatarImage: { width: 44, height: 44, borderRadius: 22 },
  memberInfo: { flex: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  linkedIcon: { fontSize: 14 },
  memberName: { fontSize: 16, fontWeight: '700', marginBottom: 2 },
  memberDate: { fontSize: 13, marginBottom: 4 },
  instrumentRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  instrumentBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  instrumentText: { fontSize: 12, fontWeight: '600' },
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
    maxHeight: '80%',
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
  notesInput: { height: 80, textAlignVertical: 'top' },
  linkBox: { borderWidth: 1, borderRadius: 8, overflow: 'hidden' },
  linkRow: { flexDirection: 'row', alignItems: 'center', minHeight: MIN_TOUCH_TARGET, paddingHorizontal: 14, paddingVertical: 8, gap: 8 },
  linkOption: { borderTopWidth: StyleSheet.hairlineWidth },
  linkRowText: { flex: 1, fontSize: 16 },
  linkRowSub: { fontSize: 13, marginTop: 2 },
  stintDates: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, marginBottom: 12 },
  stintDateCol: { flexGrow: 1, minWidth: 130 },
  linkHint: { fontSize: 12, marginTop: 6, marginBottom: 16 },
  instrumentPicker: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 16 },
  instrumentChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14 },
  instrumentChipText: { fontSize: 13, fontWeight: '600' },
  checkboxRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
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
