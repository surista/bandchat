import { useState, useEffect, useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  Pressable,
  Modal,
  Alert,
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Platform,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useTheme } from '../../context/ThemeContext';
import api from '../../services/api';
import { formatDuration } from '../../utils/formatDuration';
import { computeSetlistDuration, formatSetlistDuration, MC_DEFAULT_DURATION_SECS, getEffectiveSetBreakCount, isEncoreMarker, ENCORE_LABEL, ENCORE_DISPLAY } from '../../utils/setlistDuration';
import { buildSetlistHTML } from '../../utils/buildSetlistHTML';
import ActionSheet from '../../components/ActionSheet';
import { successNotification, mediumImpact, selectionFeedback } from '../../utils/haptics';
import DraggableList from '../../components/DraggableList';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { useLayout } from '../../hooks/useLayout';
import { MIN_TOUCH_TARGET } from '../../utils/touchTarget';
import OptionalDateField from '../../components/OptionalDateField';
import VenueField from '../../components/VenueField';
import { formatDateOnly, parseDateOnly, toDateOnlyString } from '../../utils/formatDate';
import { Ionicons } from '@expo/vector-icons';
import ErrorState from '../../components/ErrorState';
import PressableRow from '../../components/PressableRow';
import { SkeletonList } from '../../components/SkeletonLoader';

// Stage banter runs in seconds, not the tens of minutes a set break does, so it
// gets its own scale. Mirrors MC_DURATION_OPTIONS in
// client/src/components/band/SetlistBuilder.jsx.
const MC_DURATION_OPTIONS = [
  { value: 15, label: '15 sec' },
  { value: 30, label: '30 sec' },
  { value: 45, label: '45 sec' },
  { value: 60, label: '1 min' },
  { value: 90, label: '1.5 min' },
  { value: 120, label: '2 min' },
  { value: 180, label: '3 min' },
  { value: 300, label: '5 min' },
];

function Badge({ label, color, bgColor }) {
  return (
    <View style={[styles.badge, { backgroundColor: bgColor }]}>
      <Text style={[styles.badgeText, { color }]} maxFontSizeMultiplier={1.2}>{label}</Text>
    </View>
  );
}

export default function SetlistDetailScreen({ navigation, route }) {
  const { setlistId, workspaceId, editing: startEditing, addSongs: startAddingSongs } = route.params;
  const { colors, mode } = useTheme();
  const { isTablet, contentMaxWidth } = useLayout();
  const insets = useSafeAreaInsets();

  const [setlist, setSetlist] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [editing, setEditing] = useState(startEditing || false);
  const [transitionPaddingSecs, setTransitionPaddingSecs] = useState(15);

  // Load workspace-level padding setting (15s default). Cached in ApiService
  // so a second visit doesn't re-hit the server.
  useEffect(() => {
    let cancelled = false;
    api.getWorkspace(workspaceId)
      .then(ws => { if (!cancelled && typeof ws?.transitionPaddingSecs === 'number') setTransitionPaddingSecs(ws.transitionPaddingSecs); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [workspaceId]);

  // Song picker
  const [showSongPicker, setShowSongPicker] = useState(false);
  const [allSongs, setAllSongs] = useState([]);
  const [songSearch, setSongSearch] = useState('');
  const [loadingSongs, setLoadingSongs] = useState(false);
  const [songsLoadError, setSongsLoadError] = useState(null);
  // The picker stays open while you add several songs. Songs already in the
  // setlist when it opened are hidden; songs added during this session stay
  // in place with a checkmark, so rows never shift under a rapid tap.
  const [pickerHiddenIds, setPickerHiddenIds] = useState(() => new Set());
  const [sessionAddedIds, setSessionAddedIds] = useState(() => new Set());
  // Adds run one at a time, in tap order: the server picks the next position
  // with a non-atomic max() lookup, so parallel adds could collide.
  const addQueueRef = useRef(Promise.resolve());
  const pendingAddsRef = useRef(0);
  const pendingSongIdsRef = useRef(new Set()); // queued but not yet saved

  // Edit details modal
  const [showEditDetails, setShowEditDetails] = useState(false);
  const [editName, setEditName] = useState('');
  const [editVenue, setEditVenue] = useState('');
  const [editDate, setEditDate] = useState(null); // local Date or null
  const [savingDetails, setSavingDetails] = useState(false);

  // Performers
  const [performers, setPerformers] = useState([]);
  const [bandMembers, setBandMembers] = useState([]);
  const [showPerformerPicker, setShowPerformerPicker] = useState(false);
  const [selectedPerformerIds, setSelectedPerformerIds] = useState([]);
  const [savingPerformers, setSavingPerformers] = useState(false);

  const loadSetlist = useCallback(async () => {
    setLoadError(null);
    try {
      const [data, perfs] = await Promise.all([
        api.getSetlist(setlistId),
        api.getSetlistPerformers(setlistId).catch(() => []),
      ]);
      setSetlist(data);
      setPerformers(perfs);
    } catch (err) {
      setLoadError(err.message || 'Failed to load setlist');
    } finally {
      setLoading(false);
    }
  }, [setlistId]);

  useEffect(() => {
    loadSetlist();
  }, [loadSetlist]);

  useLayoutEffect(() => {
    if (setlist) {
      navigation.setOptions({ title: setlist.name || 'Setlist' });
    }
  }, [navigation, setlist]);

  // Export PDF
  const handleExportPDF = useCallback(async () => {
    try {
      let venueLogoUrl = null;
      if (setlist?.venue) {
        try {
          const venues = await api.getVenues(workspaceId);
          const wanted = setlist.venue.trim().toLowerCase();
          const match = venues.find(v => v.name?.trim().toLowerCase() === wanted);
          if (match?.imageUrl) venueLogoUrl = match.imageUrl;
        } catch (e) {
          console.error('Failed to fetch venue logo for setlist print:', e);
        }
      }
      // Personal notes are per-user and non-essential to the export — a failure
      // here should never block the print.
      let notes = {};
      try {
        notes = (await api.getMySetlistNotes(setlist.id)) || {};
      } catch (e) {
        console.error('Failed to load setlist notes for export:', e);
      }
      const html = buildSetlistHTML(setlist?.name || 'Setlist', setlist?.songs || [], {
        venueLogoUrl,
        transitionPaddingSecs,
        useShortNames: setlist?.useShortNames || false,
        notes,
        // Header shows the performance date (as the web export does), not today.
        date: setlist?.performedAt ? formatDateOnly(setlist.performedAt, 'EEEE, dd-MMM-yyyy') : undefined,
      });
      const { uri } = await Print.printToFileAsync({ html });
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: 'Export Setlist' });
    } catch (err) {
      // Tolerant of whichever cancel phrasing the platform/SDK actually
      // throws — see SongListScreen.js's identical PDF-export catch for why.
      if (!/cancel|did not share/i.test(err.message || '')) {
        Alert.alert('Error', 'Failed to export PDF');
      }
    }
  }, [setlist, workspaceId, transitionPaddingSecs]);

  // Short/full song name toggle. Persisted on the Setlist itself (shared
  // across everyone viewing it, same as web's SetlistBuilder) rather than as
  // separate local state, so there's nothing to keep in sync — just derive
  // from setlist.useShortNames and update it via a normal optimistic write.
  const toggleShortNames = useCallback(async () => {
    const newValue = !setlist?.useShortNames;
    setSetlist(prev => (prev ? { ...prev, useShortNames: newValue } : prev));
    try {
      await api.updateSetlist(setlistId, { useShortNames: newValue });
    } catch (err) {
      console.error('Failed to save short-names preference:', err);
    }
  }, [setlist?.useShortNames, setlistId]);

  const getSongDisplayName = useCallback((song) => {
    if (setlist?.useShortNames && song?.shortName) return song.shortName;
    return song?.title || '';
  }, [setlist?.useShortNames]);

  // Header buttons
  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
          <TouchableOpacity
            onPress={handleExportPDF}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel="Export setlist as PDF"
          >
            <Ionicons name="download-outline" size={22} color={colors.primary} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={toggleShortNames}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel={setlist?.useShortNames ? 'Switch to full song titles' : 'Switch to short song names'}
          >
            <Text style={{ color: colors.primary, fontSize: 16, fontWeight: '600' }} maxFontSizeMultiplier={1.5}>
              {setlist?.useShortNames ? 'Full' : 'Short'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setEditing(prev => !prev)}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel={editing ? 'Done editing' : 'Edit setlist'}
          >
            <Text style={{ color: colors.primary, fontSize: 16, fontWeight: '600' }} maxFontSizeMultiplier={1.5}>
              {editing ? 'Done' : 'Edit'}
            </Text>
          </TouchableOpacity>
        </View>
      ),
    });
  }, [navigation, editing, colors.primary, handleExportPDF, toggleShortNames, setlist?.useShortNames]);

  const items = setlist?.songs || [];
  const songItems = items.filter(s => s.type === 'SONG' || (!s.type && s.song));
  const effectiveBreaks = getEffectiveSetBreakCount(items);
  const { actualSecs: totalActualSecs, paddedSecs: totalPaddedSecs, paddingSecs: totalPaddingSecs } = computeSetlistDuration(items, transitionPaddingSecs);
  const totalHasPadding = totalPaddingSecs > 0 && totalPaddedSecs !== totalActualSecs;

  // Drag-and-drop reorder
  const handleDragReorder = useCallback(async (newItems) => {
    setSetlist(prev => ({ ...prev, songs: newItems }));
    try {
      await api.reorderSetlistItems(setlistId, newItems.map(i => i.id));
    } catch (err) {
      loadSetlist(); // revert on error
    }
  }, [setlistId, loadSetlist]);

  // MC duration is editable now — an intro and a thank-the-venue slot are not
  // the same length, and the only alternative was to delete the MC and add it
  // back, which just handed you the default again.
  const [mcDurationItem, setMcDurationItem] = useState(null);

  const setMcDuration = useCallback(async (item, duration) => {
    selectionFeedback();
    setSetlist(prev => ({
      ...prev,
      songs: prev.songs.map(s => (s.id === item.id ? { ...s, duration } : s)),
    }));
    try {
      await api.updateSetlistItem(setlistId, item.id, { duration });
    } catch (err) {
      Alert.alert('Error', 'Failed to update MC duration');
      loadSetlist();
    }
  }, [setlistId, loadSetlist]);

  const mcDurationActions = useMemo(() => (
    mcDurationItem
      ? MC_DURATION_OPTIONS.map(opt => ({
          label: opt.label,
          onPress: () => setMcDuration(mcDurationItem, opt.value),
        }))
      : []
  ), [mcDurationItem, setMcDuration]);

  const removeItem = useCallback(async (item) => {
    mediumImpact();
    setSetlist(prev => ({
      ...prev,
      songs: prev.songs.filter(s => s.id !== item.id),
    }));
    try {
      await api.removeSetlistItem(setlistId, item.id);
    } catch (err) {
      Alert.alert('Error', 'Failed to remove item');
      loadSetlist();
    }
  }, [setlistId, loadSetlist]);

  // Same song again later in the night. The picker hides songs already in
  // the setlist, so a repeat is added from the song's own row; it lands at
  // the end and can be dragged into place.
  const duplicateSong = useCallback(async (item) => {
    const songId = item?.song?.id || item?.songId;
    if (!songId) return;
    selectionFeedback();
    try {
      await api.addSongToSetlist(setlistId, songId);
      loadSetlist();
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to add the song again');
    }
  }, [setlistId, loadSetlist]);

  // Add song
  const openSongPicker = useCallback(async () => {
    // Also hide adds still in flight from a previous session of the picker.
    setPickerHiddenIds(new Set([
      ...songItems.map(s => s.song?.id).filter(Boolean),
      ...pendingSongIdsRef.current,
    ]));
    setSessionAddedIds(new Set());
    setShowSongPicker(true);
    setSongSearch('');
    // Only show the spinner the first time; later opens show the cached list
    // immediately and refresh it in the background.
    if (allSongs.length === 0) setLoadingSongs(true);
    setSongsLoadError(null);
    try {
      const songs = await api.getSongs(workspaceId);
      setAllSongs(songs);
    } catch (err) {
      // Only surface the error when there's no cached list to fall back on.
      if (allSongs.length === 0) setSongsLoadError(err.message || "Couldn't load songs");
    } finally {
      setLoadingSongs(false);
    }
  }, [workspaceId, songItems, allSongs.length]);

  // Opened straight from "Create": jump into the song picker once the (empty)
  // setlist has loaded, since adding songs is the only thing to do next.
  const autoOpenedPickerRef = useRef(false);
  useEffect(() => {
    if (startAddingSongs && setlist && !autoOpenedPickerRef.current) {
      autoOpenedPickerRef.current = true;
      openSongPicker();
    }
  }, [startAddingSongs, setlist, openSongPicker]);

  const goToRepertoire = useCallback(() => {
    setShowSongPicker(false);
    navigation.navigate('SongList', { workspaceId });
  }, [navigation, workspaceId]);

  const closeSongPicker = useCallback(() => setShowSongPicker(false), []);

  const addSong = useCallback((song) => {
    // The ref also catches a double tap that lands before the re-render.
    if (sessionAddedIds.has(song.id) || pendingSongIdsRef.current.has(song.id)) return;
    selectionFeedback();
    setSessionAddedIds(prev => new Set(prev).add(song.id));
    pendingAddsRef.current += 1;
    pendingSongIdsRef.current.add(song.id);
    addQueueRef.current = addQueueRef.current.then(async () => {
      try {
        await api.addSongToSetlist(setlistId, song.id);
      } catch (err) {
        setSessionAddedIds(prev => { const next = new Set(prev); next.delete(song.id); return next; });
        Alert.alert('Error', `Couldn't add "${song.title}". ${err.message || ''}`.trim());
      } finally {
        pendingAddsRef.current -= 1;
        pendingSongIdsRef.current.delete(song.id);
        // Reload once the queue drains rather than after every single add.
        if (pendingAddsRef.current === 0) loadSetlist();
      }
    });
  }, [setlistId, loadSetlist, sessionAddedIds]);

  const addSetBreak = useCallback(async () => {
    try {
      await api.addSetBreakToSetlist(setlistId);
      loadSetlist();
    } catch (err) {
      Alert.alert('Error', 'Failed to add set break');
    }
  }, [setlistId, loadSetlist]);

  // The encore marker is an MC item labelled "Encore" (see isEncoreMarker):
  // a line at the end of the last set, not a set of its own.
  const addEncore = useCallback(async () => {
    try {
      await api.addMCToSetlist(setlistId, 0, ENCORE_LABEL);
      loadSetlist();
    } catch (err) {
      Alert.alert('Error', 'Failed to add encore');
    }
  }, [setlistId, loadSetlist]);

  const addMC = useCallback(async () => {
    try {
      await api.addMCToSetlist(setlistId);
      loadSetlist();
    } catch (err) {
      Alert.alert('Error', 'Failed to add MC');
    }
  }, [setlistId, loadSetlist]);

  // Edit details
  const openEditDetails = useCallback(() => {
    setEditName(setlist?.name || '');
    setEditVenue(setlist?.venue || '');
    setEditDate(parseDateOnly(setlist?.performedAt));
    setShowEditDetails(true);
  }, [setlist]);

  const saveDetails = useCallback(async () => {
    if (!editName.trim()) {
      Alert.alert('Required', 'Setlist name is required');
      return;
    }
    setSavingDetails(true);
    try {
      const updated = await api.updateSetlist(setlistId, {
        name: editName.trim(),
        venue: editVenue.trim() || null,
        performedAt: toDateOnlyString(editDate),
      });
      setSetlist(updated);
      successNotification();
      setShowEditDetails(false);
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to update setlist');
    } finally {
      setSavingDetails(false);
    }
  }, [setlistId, editName, editVenue, editDate]);

  // Performers
  const openPerformerPicker = useCallback(async () => {
    setSelectedPerformerIds(performers.map(p => p.bandMemberId || p.id));
    setShowPerformerPicker(true);
    try {
      const members = await api.getBandMembers(workspaceId);
      setBandMembers(members.filter(m => m.status === 'CURRENT'));
    } catch (err) {
      // silently fail
    }
  }, [performers, workspaceId]);

  const togglePerformer = useCallback((memberId) => {
    setSelectedPerformerIds(prev =>
      prev.includes(memberId) ? prev.filter(id => id !== memberId) : [...prev, memberId]
    );
  }, []);

  const savePerformers = useCallback(async () => {
    setSavingPerformers(true);
    try {
      await api.updateSetlistPerformers(setlistId, selectedPerformerIds);
      const perfs = await api.getSetlistPerformers(setlistId);
      setPerformers(perfs);
      setShowPerformerPicker(false);
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to update performers');
    } finally {
      setSavingPerformers(false);
    }
  }, [setlistId, selectedPerformerIds]);

  const filteredPickerSongs = useMemo(() => allSongs.filter(s => {
    if (pickerHiddenIds.has(s.id)) return false;
    if (!songSearch.trim()) return true;
    const q = songSearch.toLowerCase();
    return s.title?.toLowerCase().includes(q) || s.artist?.toLowerCase().includes(q);
  }), [allSongs, pickerHiddenIds, songSearch]);

  // Render function for standard FlatList (view mode) and draggable (edit mode)
  const renderSetlistItem = useCallback(({ item, index, isDragItem = false }) => {
    // Determine if we need a set header above this item
    let setHeader = null;
    if (item.type !== 'SET_BREAK') {
      // Count set breaks before this index to determine the set number
      // Skip leading breaks (before any content) — they don't separate sets
      let setNumber = 1;
      let hasContent = false;
      for (let i = 0; i < index; i++) {
        if (items[i].type !== 'SET_BREAK') hasContent = true;
        if (items[i].type === 'SET_BREAK' && hasContent) setNumber++;
      }
      // Show header if this is the first item, or the previous item was a set break
      const isFirstItem = index === 0;
      const prevIsBreak = index > 0 && items[index - 1].type === 'SET_BREAK';
      if (isFirstItem || prevIsBreak) {
        setHeader = (
          <View style={styles.setHeaderRow}>
            <View style={[styles.setHeaderLine, { backgroundColor: colors.border }]} />
            <Text style={[styles.setHeaderText, { color: colors.primary }]} maxFontSizeMultiplier={1.5}>Set {setNumber}</Text>
            <View style={[styles.setHeaderLine, { backgroundColor: colors.border }]} />
          </View>
        );
      }
    }

    if (item.type === 'SET_BREAK') {
      return (
        <View style={[styles.setBreakRow, { borderColor: colors.border }]}>
          <Text style={[styles.setBreakText, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>
            {item.label || 'Break'}
          </Text>
          {editing && (
            <TouchableOpacity onPress={() => removeItem(item)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityRole="button" accessibilityLabel={`Remove ${item.label || 'break'}`}>
              <Text style={styles.removeText} maxFontSizeMultiplier={1.5}>{'\u2715'}</Text>
            </TouchableOpacity>
          )}
        </View>
      );
    }

    if (isEncoreMarker(item)) {
      return (
        <>
          {!isDragItem && setHeader}
          <View style={[styles.itemRow, { backgroundColor: colors.bgSecondary }]} accessible={!editing} accessibilityLabel="Encore">
            <View style={styles.itemContent}>
              <Text style={[styles.encoreText, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>
                {ENCORE_DISPLAY}
              </Text>
            </View>
            {editing && (
              <TouchableOpacity onPress={() => removeItem(item)} style={styles.removeButton} hitSlop={REMOVE_HIT_SLOP} accessibilityRole="button" accessibilityLabel="Remove encore">
                <Text style={styles.removeText} maxFontSizeMultiplier={1.5}>{'\u2715'}</Text>
              </TouchableOpacity>
            )}
          </View>
        </>
      );
    }

    if (item.type === 'MC') {
      return (
        <>
          {!isDragItem && setHeader}
          <View style={[styles.itemRow, { backgroundColor: colors.bgSecondary }]}>
            <Ionicons name="mic-outline" size={16} color={colors.textSecondary} style={styles.mcIcon} />
            <View style={styles.itemContent}>
              <Text style={[styles.mcLabel, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>
                {item.label || 'MC'}
              </Text>
            </View>
            {/* Always shows a time: legacy and imported MC items have a null
                duration but still count as the default everywhere else. */}
            <TouchableOpacity
              onPress={() => setMcDurationItem(item)}
              // The label is ~18pt of text; 14pt of slop on each side brings
              // the tappable area up to the 44pt minimum.
              hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
              accessibilityRole="button"
              accessibilityLabel={`MC duration, ${formatDuration(item.duration || MC_DEFAULT_DURATION_SECS)}. Tap to change.`}
            >
              <Text style={[styles.itemDuration, { color: colors.primary }]} maxFontSizeMultiplier={1.2}>
                {formatDuration(item.duration || MC_DEFAULT_DURATION_SECS)}
              </Text>
            </TouchableOpacity>
            {editing && (
              <TouchableOpacity onPress={() => removeItem(item)} style={styles.removeButton} hitSlop={REMOVE_HIT_SLOP} accessibilityRole="button" accessibilityLabel="Remove MC">
                <Text style={styles.removeText} maxFontSizeMultiplier={1.5}>{'\u2715'}</Text>
              </TouchableOpacity>
            )}
          </View>
        </>
      );
    }

    // Song item
    // Calculate song number (count of SONG items up to this index)
    let songNumber = 0;
    for (let i = 0; i <= index; i++) {
      const s = items[i];
      if (s.type === 'SONG' || (!s.type && s.song)) songNumber++;
    }

    const songRow = (
      <View style={[styles.itemRow, { backgroundColor: colors.bgSecondary }]} accessible accessibilityLabel={`${songNumber}. ${item.song?.title || 'Unknown'}${item.song?.artist ? ` by ${item.song.artist}` : ''}`} accessibilityHint={editing ? 'Drag to reorder' : 'Tap to view song details'}
        // The row is one accessible element, which hides the Remove button
        // inside it from VoiceOver — offer it as a custom action instead.
        accessibilityActions={editing ? REMOVE_A11Y_ACTIONS : undefined}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'remove') removeItem(item);
          if (e.nativeEvent.actionName === 'duplicate') duplicateSong(item);
        }}
      >
        <Text style={[styles.songNumber, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>{songNumber}</Text>
        <View style={styles.itemContent}>
          <Text style={[styles.songTitle, { color: colors.textPrimary }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>
            {item.song ? getSongDisplayName(item.song) : 'Unknown'}
          </Text>
          {item.song?.artist ? (
            <Text style={[styles.songArtist, { color: colors.textSecondary }]} numberOfLines={1} maxFontSizeMultiplier={1.5}>
              {item.song.artist}
            </Text>
          ) : null}
        </View>
        {item.song?.key ? (
          <Badge label={item.song.key} color={colors.badgeKey} bgColor={colors.badgeKeyBg} />
        ) : null}
        {item.song?.duration ? (
          <Text style={[styles.itemDuration, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.2}>
            {formatDuration(item.song.duration)}
          </Text>
        ) : null}
        {editing ? (
          <>
            <TouchableOpacity onPress={() => duplicateSong(item)} style={styles.removeButton} hitSlop={DUPLICATE_HIT_SLOP} accessibilityRole="button" accessibilityLabel={`Add ${item.song?.title || 'song'} again`}>
              <Ionicons name="copy-outline" size={18} color={colors.textSecondary} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => removeItem(item)} style={styles.removeButton} hitSlop={REMOVE_HIT_SLOP} accessibilityRole="button" accessibilityLabel={`Remove ${item.song?.title || 'song'}`}>
              <Text style={styles.removeText} maxFontSizeMultiplier={1.5}>{'\u2715'}</Text>
            </TouchableOpacity>
          </>
        ) : (
          <Ionicons name="chevron-forward" size={14} color={colors.textSecondary} style={{ opacity: 0.4, marginLeft: 4 }} />
        )}
      </View>
    );

    return (
      <>
        {!isDragItem && setHeader}
        {editing ? songRow : (
          <PressableRow
            onPress={() => item.song?.id && navigation.navigate('SongDetail', { songId: item.song.id, workspaceId })}
          >
            {songRow}
          </PressableRow>
        )}
      </>
    );
  }, [colors, editing, items, removeItem, duplicateSong, getSongDisplayName, navigation, workspaceId]);

  const renderItem = useCallback(({ item, index }) => {
    return renderSetlistItem({ item, index });
  }, [renderSetlistItem]);

  const renderDraggableItem = useCallback(({ item, index }) => {
    return renderSetlistItem({ item, index, isDragItem: true });
  }, [renderSetlistItem]);

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: colors.bgPrimary }, isTablet && styles.tabletContainer]}>
        <SkeletonList count={3} lines={3} />
      </View>
    );
  }

  if (loadError) {
    return (
      <View style={[styles.container, { backgroundColor: colors.bgPrimary }, isTablet && styles.tabletContainer]}>
        <ErrorState iconName="list-outline" title="Couldn't load setlist" message={loadError} onRetry={loadSetlist} />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.bgPrimary }, isTablet && styles.tabletContainer]}>
      {/* Stats header */}
      <View style={styles.statsRow}>
        <Badge label={`${songItems.length} songs`} color={colors.badgeBpm} bgColor={colors.badgeBpmBg} />
        {effectiveBreaks > 0 && (
          <Badge label={`${effectiveBreaks + 1} sets`} color={colors.badgeKey} bgColor={colors.badgeKeyBg} />
        )}
        {totalActualSecs > 0 && (
          <>
            <Badge label={`${formatSetlistDuration(totalActualSecs)} songs`} color={colors.badgeDuration} bgColor={colors.badgeDurationBg} />
            {totalHasPadding && (
              <Badge label={`${formatSetlistDuration(totalPaddedSecs)} w/ ${totalPaddingSecs}s gaps`} color={colors.badgeDuration} bgColor={colors.badgeDurationBg} />
            )}
          </>
        )}
        {setlist?.performedAt && (
          <Badge label={formatDateOnly(setlist.performedAt)} color={colors.textSecondary} bgColor={colors.bgTertiary} />
        )}
        {setlist?.venue && (
          <Badge label={setlist.venue} color={colors.badgeVenue} bgColor="rgba(251,191,36,0.15)" />
        )}
        {editing && (
          <Pressable
            onPress={openEditDetails}
            android_ripple={{ color: 'rgba(128,128,128,0.2)', borderless: true }}
            style={({ pressed }) => [pressed && Platform.OS === 'ios' && { opacity: 0.7 }]}
            accessibilityRole="button"
            accessibilityLabel="Edit setlist details"
          >
            <Text style={{ color: colors.primary, fontSize: 13, fontWeight: '600' }} maxFontSizeMultiplier={1.5}>Edit Details</Text>
          </Pressable>
        )}
      </View>

      {/* Live Mode button */}
      {!editing && items.length > 0 && (
        <PressableRow
          style={styles.liveModeButton}
          onPress={() => navigation.navigate('LiveMode', { setlistItems: items, setlistName: setlist?.name || 'Setlist' })}
          accessibilityRole="button"
          accessibilityLabel="Start live mode"
        >
          <Text style={styles.liveModeButtonText} maxFontSizeMultiplier={1.5}>Live Mode</Text>
        </PressableRow>
      )}

      {/* Performers */}
      {(performers.length > 0 || editing) && (
        <View style={styles.performersSection}>
          <View style={styles.performersHeader}>
            <Text style={[styles.performersLabel, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>Performers</Text>
            {editing && (
              <Pressable
                onPress={openPerformerPicker}
                android_ripple={{ color: 'rgba(128,128,128,0.2)', borderless: true }}
                style={({ pressed }) => [pressed && Platform.OS === 'ios' && { opacity: 0.7 }]}
                accessibilityRole="button"
                accessibilityLabel={performers.length > 0 ? 'Edit performers' : 'Add performers'}
              >
                <Text style={{ color: colors.primary, fontSize: 13, fontWeight: '600' }} maxFontSizeMultiplier={1.5}>
                  {performers.length > 0 ? 'Edit' : '+ Add'}
                </Text>
              </Pressable>
            )}
          </View>
          {performers.length > 0 ? (
            <View style={styles.performerChips}>
              {performers.map(p => (
                <View key={p.bandMemberId || p.id} style={[styles.performerChip, { backgroundColor: colors.bgSecondary }]}>
                  <Text style={[styles.performerName, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.5}>
                    {p.bandMember?.name || p.name || 'Unknown'}
                  </Text>
                </View>
              ))}
            </View>
          ) : editing ? (
            <Text style={[styles.noPerformers, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>No performers assigned</Text>
          ) : null}
        </View>
      )}

      {/* Setlist items */}
      {editing ? (
        <ScrollView contentContainerStyle={[styles.listContent, isTablet && { maxWidth: contentMaxWidth, alignSelf: 'center', width: '100%' }]}>
          {items.length === 0 ? (
            <View style={styles.centered}>
              <Text style={[styles.emptyText, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>
                No songs in this setlist
              </Text>
            </View>
          ) : (
            <DraggableList
              items={items}
              keyExtractor={(item) => item.id}
              renderItem={renderDraggableItem}
              onReorder={handleDragReorder}
              itemHeight={56}
            />
          )}
        </ScrollView>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={[styles.listContent, isTablet && { maxWidth: contentMaxWidth, alignSelf: 'center', width: '100%' }]}
          ListEmptyComponent={
            <View style={styles.centered}>
              <Ionicons name="list-outline" size={48} color={colors.textSecondary} style={{ marginBottom: 12 }} />
              <Text style={[styles.emptyText, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>
                No songs in this setlist
              </Text>
              <Text style={[styles.emptyHint, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>
                Switch to edit mode to add songs
              </Text>
              <PressableRow
                style={[styles.emptyButton, { backgroundColor: colors.primary }]}
                onPress={() => { setEditing(true); openSongPicker(); }}
                accessibilityRole="button"
                accessibilityLabel="Add song to setlist"
              >
                <Text style={[styles.emptyButtonText, { color: colors.primaryText }]} maxFontSizeMultiplier={1.5}>+ Add Song</Text>
              </PressableRow>
            </View>
          }
        />
      )}

      {/* Edit mode toolbar */}
      {editing && (
        <View style={[styles.editToolbar, { backgroundColor: colors.bgSecondary, borderTopColor: colors.border, paddingBottom: insets.bottom + 10 }]}>
          <PressableRow style={[styles.toolbarButton, { backgroundColor: colors.primary }]} onPress={openSongPicker} accessibilityRole="button" accessibilityLabel="Add song" accessibilityHint="Add a song to this setlist">
            <Text style={[styles.toolbarButtonText, { color: colors.primaryText }]} maxFontSizeMultiplier={1.5} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>+ Song</Text>
          </PressableRow>
          <PressableRow style={[styles.toolbarButton, { backgroundColor: colors.bgTertiary }]} onPress={addSetBreak} accessibilityRole="button" accessibilityLabel="Add set break" accessibilityHint="Add a set break">
            <Text style={[styles.toolbarButtonTextDark, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.5} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>+ Set Break</Text>
          </PressableRow>
          <PressableRow style={[styles.toolbarButton, { backgroundColor: colors.bgTertiary }]} onPress={addEncore} accessibilityRole="button" accessibilityLabel="Add encore" accessibilityHint="Adds an encore line at the end of the setlist">
            <Text style={[styles.toolbarButtonTextDark, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.5} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>+ Encore</Text>
          </PressableRow>
          <PressableRow style={[styles.toolbarButton, { backgroundColor: colors.bgTertiary }]} onPress={addMC} accessibilityRole="button" accessibilityLabel="Add MC">
            <Text style={[styles.toolbarButtonTextDark, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.5} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>+ MC</Text>
          </PressableRow>
        </View>
      )}

      {/* Song Picker Modal */}
      <Modal visible={showSongPicker} animationType="slide" onRequestClose={closeSongPicker}>
        <SafeAreaView style={[styles.pickerContainer, { backgroundColor: colors.bgPrimary }]} accessibilityViewIsModal>
          {/* The modal paints the page background under the status bar, but
            the bar is still styled for the navigation header of the screen
            underneath (light icons on a light surface in light themes).
            Mounted only while the modal is open; expo-status-bar restores
            the previous style on unmount. */}
          <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
          <View style={[styles.pickerHeader, { backgroundColor: colors.bgSecondary }]}>
            <View style={styles.pickerHeaderSide} />
            <View style={styles.pickerHeaderCenter}>
              <Text style={[styles.pickerTitle, { color: colors.textPrimary }]} accessibilityRole="header" maxFontSizeMultiplier={1.6}>Add Songs</Text>
              {sessionAddedIds.size > 0 && (
                <Text style={[styles.pickerSubtitle, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.4} accessibilityLiveRegion="polite">
                  {sessionAddedIds.size} added
                </Text>
              )}
            </View>
            <Pressable
              onPress={closeSongPicker}
              hitSlop={10}
              android_ripple={{ color: 'rgba(128,128,128,0.2)', borderless: true }}
              style={({ pressed }) => [styles.pickerHeaderSide, styles.pickerDone, pressed && Platform.OS === 'ios' && { opacity: 0.7 }]}
              accessibilityRole="button"
              accessibilityLabel="Done adding songs"
            >
              <Text style={{ color: colors.primary, fontSize: 17, fontWeight: '600' }} maxFontSizeMultiplier={1.5}>Done</Text>
            </Pressable>
          </View>
          <TextInput
            style={[styles.pickerSearch, { backgroundColor: colors.bgTertiary, color: colors.textPrimary }]}
            placeholder="Search songs..."
            placeholderTextColor={colors.textSecondary}
            value={songSearch}
            onChangeText={setSongSearch}
            autoFocus
            accessibilityLabel="Search songs"
          />
          {loadingSongs ? (
            <ActivityIndicator style={{ marginTop: 40 }} size="large" color={colors.primary} />
          ) : songsLoadError ? (
            <ErrorState
              iconName="musical-notes-outline"
              title="Couldn't load songs"
              message={songsLoadError}
              onRetry={openSongPicker}
            />
          ) : allSongs.length === 0 ? (
            <ErrorState
              iconName="musical-notes-outline"
              title="No songs in your repertoire"
              message="Add songs to your band's repertoire first, then come back to build the setlist."
              retryLabel="Go to Songs"
              onRetry={goToRepertoire}
            />
          ) : (
            <FlatList
              data={filteredPickerSongs}
              keyExtractor={(item) => item.id}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              contentContainerStyle={{ paddingBottom: 120 }}
              maxToRenderPerBatch={15}
              windowSize={10}
              removeClippedSubviews={Platform.OS === 'android'}
              extraData={sessionAddedIds}
              renderItem={({ item }) => {
                const added = sessionAddedIds.has(item.id);
                return (
                <PressableRow
                  style={[styles.pickerItem, { borderBottomColor: colors.border }]}
                  onPress={() => addSong(item)}
                  disabled={added}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: added, selected: added }}
                  accessibilityLabel={`${added ? 'Added' : 'Add'} ${item.title}${item.artist ? ` by ${item.artist}` : ''}`}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.pickerSongTitle, { color: colors.textPrimary }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>
                      {item.title}
                    </Text>
                    {item.artist ? (
                      <Text style={[styles.pickerSongArtist, { color: colors.textSecondary }]} numberOfLines={1} maxFontSizeMultiplier={1.5}>
                        {item.artist}
                      </Text>
                    ) : null}
                  </View>
                  {item.key ? (
                    <Badge label={item.key} color={colors.badgeKey} bgColor={colors.badgeKeyBg} />
                  ) : null}
                  {item.duration ? (
                    <Text style={[styles.pickerDuration, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.2}>
                      {formatDuration(item.duration)}
                    </Text>
                  ) : null}
                  <Ionicons
                    name={added ? 'checkmark-circle' : 'add-circle-outline'}
                    size={24}
                    color={added ? colors.success : colors.primary}
                  />
                </PressableRow>
                );
              }}
              ListEmptyComponent={
                <Text style={[styles.emptyText, { color: colors.textSecondary, textAlign: 'center', marginTop: 40 }]} maxFontSizeMultiplier={1.5}>
                  {songSearch ? `No songs match "${songSearch.trim()}"` : 'Every song in your repertoire is already in this setlist'}
                </Text>
              }
            />
          )}
        </SafeAreaView>
      </Modal>

      {/* Performer Picker Modal */}
      <Modal visible={showPerformerPicker} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setShowPerformerPicker(false)}>
        <View style={styles.detailsOverlay}>
          <View style={[styles.detailsContent, { backgroundColor: colors.modalBg }]} accessibilityViewIsModal>
            <Text style={[styles.detailsTitle, { color: colors.textPrimary }]} accessibilityRole="header" maxFontSizeMultiplier={1.6}>Select Performers</Text>
            <ScrollView style={{ maxHeight: 300 }}>
              {bandMembers.map(member => {
                const selected = selectedPerformerIds.includes(member.id);
                return (
                  <PressableRow
                    key={member.id}
                    style={[styles.performerPickerRow, selected && { backgroundColor: colors.bgTertiary }]}
                    onPress={() => togglePerformer(member.id)}
                    accessibilityRole="button"
                    accessibilityLabel={`${member.name}${selected ? ', selected' : ''}`}
                  >
                    <View style={[styles.performerCheckbox, { borderColor: colors.border, backgroundColor: selected ? colors.primary : 'transparent' }]}>
                      {selected && <Text style={[styles.performerCheckmark, { color: colors.primaryText }]} maxFontSizeMultiplier={1.2}>{'\u2713'}</Text>}
                    </View>
                    <Text style={[styles.performerPickerName, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.5}>{member.name}</Text>
                    {member.instruments && member.instruments.length > 0 && (
                      <Text style={[styles.performerInstrument, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>
                        {member.instruments.join(', ')}
                      </Text>
                    )}
                  </PressableRow>
                );
              })}
              {bandMembers.length === 0 && (
                <Text style={[styles.noPerformers, { color: colors.textSecondary, textAlign: 'center', paddingVertical: 20 }]} maxFontSizeMultiplier={1.5}>
                  No band members found
                </Text>
              )}
            </ScrollView>
            <View style={styles.detailsActions}>
              <PressableRow
                style={[styles.detailsButton, { backgroundColor: colors.bgTertiary }]}
                onPress={() => setShowPerformerPicker(false)}
                accessibilityRole="button"
                accessibilityLabel="Cancel"
              >
                <Text style={[styles.detailsButtonText, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.5}>Cancel</Text>
              </PressableRow>
              <PressableRow
                style={[styles.detailsButton, { backgroundColor: colors.primary }, savingPerformers && { opacity: 0.5 }]}
                onPress={savePerformers}
                disabled={savingPerformers}
                accessibilityRole="button"
                accessibilityLabel="Save performers"
              >
                {savingPerformers ? (
                  <ActivityIndicator color={colors.primaryText} size="small" />
                ) : (
                  <Text style={[styles.detailsButtonTextWhite, { color: colors.primaryText }]} maxFontSizeMultiplier={1.5}>Save</Text>
                )}
              </PressableRow>
            </View>
          </View>
        </View>
      </Modal>

      {/* Edit Details Modal */}
      <Modal visible={showEditDetails} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setShowEditDetails(false)}>
        <View style={styles.detailsOverlay}>
          <KeyboardAvoidingView behavior="padding">
            <View style={[styles.detailsContent, { backgroundColor: colors.modalBg }]} accessibilityViewIsModal>
              <Text style={[styles.detailsTitle, { color: colors.textPrimary }]} accessibilityRole="header" maxFontSizeMultiplier={1.6}>Edit Details</Text>
              <Text style={[styles.detailsLabel, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>Name</Text>
              <TextInput
                style={[styles.detailsInput, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]}
                value={editName}
                onChangeText={setEditName}
                autoFocus
                maxLength={200}
                returnKeyType="done"
                accessibilityLabel="Setlist name"
              />
              <Text style={[styles.detailsLabel, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>Venue</Text>
              <VenueField
                workspaceId={workspaceId}
                value={editVenue}
                onChangeText={setEditVenue}
                inputStyle={[styles.detailsInput, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]}
              />
              <Text style={[styles.detailsLabel, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>Date</Text>
              <View style={styles.detailsDateField}>
                <OptionalDateField value={editDate} onChange={setEditDate} label="Performance date" />
              </View>
              <View style={styles.detailsActions}>
                <PressableRow
                  style={[styles.detailsButton, { backgroundColor: colors.bgTertiary }]}
                  onPress={() => setShowEditDetails(false)}
                  accessibilityRole="button"
                  accessibilityLabel="Cancel"
                >
                  <Text style={[styles.detailsButtonText, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.5}>Cancel</Text>
                </PressableRow>
                <PressableRow
                  style={[styles.detailsButton, { backgroundColor: colors.primary }, savingDetails && { opacity: 0.5 }]}
                  onPress={saveDetails}
                  disabled={savingDetails}
                  accessibilityRole="button"
                  accessibilityLabel="Save details"
                >
                  {savingDetails ? (
                    <ActivityIndicator color={colors.primaryText} size="small" />
                  ) : (
                    <Text style={[styles.detailsButtonTextWhite, { color: colors.primaryText }]} maxFontSizeMultiplier={1.5}>Save</Text>
                  )}
                </PressableRow>
              </View>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      {/* MC duration picker — native UIAlertController on iOS via ActionSheet. */}
      <ActionSheet
        visible={!!mcDurationItem}
        title="MC duration"
        actions={mcDurationActions}
        onClose={() => setMcDurationItem(null)}
      />
    </View>
  );
}

// The remove (x) is ~24pt; this slop brings its tappable area up to the
// platform minimum without moving it closer to the drag handle visually.
const REMOVE_SLOP = Math.max(0, (MIN_TOUCH_TARGET - 24) / 2);
const REMOVE_HIT_SLOP = { top: REMOVE_SLOP, bottom: REMOVE_SLOP, left: REMOVE_SLOP, right: REMOVE_SLOP };
// The duplicate button sits right beside Remove, so it gets vertical slop
// only — horizontal slop would overlap the neighbouring button's target.
const DUPLICATE_HIT_SLOP = { top: REMOVE_SLOP, bottom: REMOVE_SLOP, left: 6, right: 2 };
const REMOVE_A11Y_ACTIONS = [
  { name: 'remove', label: 'Remove from setlist' },
  { name: 'duplicate', label: 'Add to setlist again' },
];

const styles = StyleSheet.create({
  container: { flex: 1 },
  tabletContainer: { maxWidth: 700, width: '100%', alignSelf: 'center' },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 40 },
  statsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignItems: 'center',
  },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6 },
  badgeText: { fontSize: 13, fontWeight: '600' },
  liveModeButton: {
    marginHorizontal: 14,
    marginBottom: 8,
    backgroundColor: '#dc2626',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  liveModeButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  listContent: { paddingHorizontal: 8, paddingBottom: 80 },
  // Item rows
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    marginBottom: 2,
    borderRadius: 8,
    gap: 8,
  },
  songNumber: { width: 24, fontSize: 14, fontWeight: '600', textAlign: 'center' },
  itemContent: { flex: 1 },
  songTitle: { fontSize: 15, fontWeight: '600' },
  songArtist: { fontSize: 13, marginTop: 1 },
  itemDuration: { fontSize: 13, marginLeft: 8 },
  mcIcon: { fontSize: 16, width: 24, textAlign: 'center' },
  mcLabel: { fontSize: 14, fontStyle: 'italic' },
  // Set break
  setBreakRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    marginVertical: 4,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    gap: 12,
  },
  setBreakText: { fontSize: 13, fontWeight: '600' },
  // Set header
  setHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingTop: 12,
    paddingBottom: 6,
    gap: 10,
  },
  setHeaderLine: { flex: 1, height: 1 },
  setHeaderText: { fontSize: 14, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  // Reorder
  reorderButtons: { marginRight: 4 },
  reorderArrow: { fontSize: 12, padding: 4 },
  removeButton: { marginLeft: 4, padding: 4 },
  removeText: { color: '#ef4444', fontSize: 16, fontWeight: '700' },
  // Edit toolbar
  editToolbar: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  toolbarButton: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderRadius: 8,
    alignItems: 'center',
  },
  toolbarButtonText: { color: '#ffffff', fontSize: 14, fontWeight: '600' },
  toolbarButtonTextDark: { fontSize: 14, fontWeight: '600' },
  encoreText: { fontSize: 15, fontStyle: 'italic', fontWeight: '600', textAlign: 'center' },
  emptyIcon: { fontSize: 40, marginBottom: 12 },
  emptyText: { fontSize: 15 },
  emptyHint: { fontSize: 13, marginTop: 6, textAlign: 'center', opacity: 0.7 },
  emptyButton: { backgroundColor: '#16a34a', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 8, marginTop: 16 },
  emptyButtonText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  // Song picker
  pickerContainer: { flex: 1 },
  pickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
  },
  pickerTitle: { fontSize: 17, fontWeight: '700' },
  pickerSubtitle: { fontSize: 12, marginTop: 1 },
  pickerHeaderSide: { minWidth: 60 },
  pickerHeaderCenter: { flex: 1, alignItems: 'center' },
  pickerDone: { alignItems: 'flex-end', justifyContent: 'center', minHeight: MIN_TOUCH_TARGET },
  pickerSearch: {
    marginHorizontal: 12,
    marginBottom: 8,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  pickerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  pickerSongTitle: { fontSize: 15, fontWeight: '600' },
  pickerSongArtist: { fontSize: 13, marginTop: 1 },
  pickerDuration: { fontSize: 13, marginLeft: 8 },
  // Edit details modal
  detailsOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    padding: 24,
  },
  detailsContent: {
    borderRadius: 12,
    padding: 24,
  },
  detailsTitle: { fontSize: 20, fontWeight: '700', marginBottom: 20 },
  detailsLabel: { fontSize: 14, fontWeight: '500', marginBottom: 6 },
  detailsInput: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    marginBottom: 16,
  },
  detailsDateField: { marginBottom: 16 },
  detailsActions: { flexDirection: 'row', gap: 10, marginTop: 16 },
  detailsButton: { flex: 1, paddingVertical: 12, borderRadius: 8, alignItems: 'center' },
  detailsButtonText: { fontSize: 15, fontWeight: '600' },
  detailsButtonTextWhite: { fontSize: 15, fontWeight: '600', color: '#ffffff' },
  // Performers
  performersSection: { paddingHorizontal: 14, paddingBottom: 8 },
  performersHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  performersLabel: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  performerChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  performerChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6 },
  performerName: { fontSize: 13, fontWeight: '600' },
  noPerformers: { fontSize: 13 },
  performerPickerRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 8, borderRadius: 8, gap: 10 },
  performerCheckbox: { width: 22, height: 22, borderRadius: 4, borderWidth: 2, justifyContent: 'center', alignItems: 'center' },
  performerCheckmark: { fontSize: 14, fontWeight: '700' },
  performerPickerName: { fontSize: 15, fontWeight: '600', flex: 1 },
  performerInstrument: { fontSize: 13 },
});
