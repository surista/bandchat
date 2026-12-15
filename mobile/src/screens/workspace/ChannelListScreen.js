import { useState, useEffect, useCallback, useRef, useMemo, useLayoutEffect } from 'react';
import {
  View,
  Text,
  SectionList,
  FlatList,
  TextInput,
  Modal,
  AppState,
  ActivityIndicator,
  RefreshControl,
  TouchableOpacity,
  StyleSheet,
  Alert,
  Platform,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { Image } from 'expo-image';
import { successNotification, warningNotification, selectionFeedback } from '../../utils/haptics';
import { MIN_TOUCH_TARGET } from '../../utils/touchTarget';
import { getAllGroupSorts, setGroupSort, sortChannels, SORT_LABELS } from '../../utils/channelGroupSort';
import userPreferences from '../../services/userPreferences';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { getUiState, setUiState, setUiString } from '../../services/storage';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useSocket } from '../../context/SocketContext';
import api from '../../services/api';
import { getLocalChannels, upsertChannels, upsertMembers } from '../../services/database';
import ChannelItem from '../../components/ChannelItem';
import ErrorState from '../../components/ErrorState';
import ActionSheet from '../../components/ActionSheet';
import WorkspaceSwitcher from '../../components/WorkspaceSwitcher';
import WaitingForYouBanner from '../../components/WaitingForYouBanner';
import useWaitingItems from '../../hooks/useWaitingItems';
import SplitLayout from '../../components/split/SplitLayout';
import ChannelPaneHost from '../../components/split/ChannelPaneHost';
import { useLayout } from '../../hooks/useLayout';

const BAND_CATEGORIES = [
  {
    key: 'band-music', label: 'Music', icon: 'musical-notes-outline',
    items: [
      { id: 'band-songs', key: 'songs', label: 'Songs', icon: 'musical-notes-outline' },
      { id: 'band-setlists', key: 'setlists', label: 'Setlists', icon: 'list-outline' },
      { id: 'band-medleys', key: 'medleys', label: 'Medleys', icon: 'layers-outline' },
      { id: 'band-recordings', key: 'recordings', label: 'Recordings', icon: 'mic-outline' },
      { id: 'band-practice', key: 'practice', label: 'Practice', icon: 'stopwatch-outline' },
      { id: 'band-scheduler', key: 'scheduler', label: 'Scheduler', icon: 'calendar-number-outline' },
      { id: 'band-intelligence', key: 'intelligence', label: 'Song Intelligence', icon: 'bulb-outline' },
    ],
  },
  {
    key: 'band-gigs', label: 'Gigs', icon: 'calendar-outline',
    items: [
      { id: 'band-calendar', key: 'calendar', label: 'Calendar', icon: 'calendar-outline' },
      { id: 'band-stage-plots', key: 'stageplots', label: 'Stage Plots', icon: 'map-outline' },
      { id: 'band-archive', key: 'archive', label: 'Gig Archive', icon: 'images-outline' },
      { id: 'band-stats', key: 'stats', label: 'Stats', icon: 'stats-chart-outline' },
      { id: 'band-venues', key: 'venues', label: 'Venues', icon: 'location-outline' },
    ],
  },
  {
    key: 'band-people', label: 'People', icon: 'people-outline',
    items: [
      { id: 'band-members', key: 'members', label: 'Members', icon: 'people-outline' },
      { id: 'band-contacts', key: 'contacts', label: 'Contacts', icon: 'book-outline' },
      { id: 'band-achievements', key: 'achievements', label: 'Achievements', icon: 'trophy-outline' },
      { id: 'band-timeline', key: 'timeline', label: 'Timeline', icon: 'time-outline' },
    ],
  },
  {
    key: 'band-community', label: 'Community', icon: 'megaphone-outline',
    items: [
      { id: 'band-announcements', key: 'announcements', label: 'Announcements', icon: 'megaphone-outline' },
      { id: 'band-polls', key: 'polls', label: 'Polls', icon: 'checkbox-outline' },
      { id: 'band-kitty', key: 'kitty', label: 'Band Kitty', icon: 'wallet-outline' },
    ],
  },
];

export default function ChannelListScreen({ navigation, route }) {
  const { id: workspaceId, name: workspaceName } = route.params;
  const { user } = useAuth();
  const { colors, setActiveWorkspaceId } = useTheme();
  const { socket, joinWorkspace } = useSocket();
  // Things still waiting on this user, and how many sit behind each menu entry.
  const waiting = useWaitingItems(workspaceId);
  const waitingAnnouncements = waiting.counts.announcements;
  const waitingPolls = waiting.counts.polls;
  const waitingDatePolls = waiting.counts.datePolls;
  const waitingByKey = useMemo(() => ({
    announcements: waitingAnnouncements,
    polls: waitingPolls,
    scheduler: waitingDatePolls,
  }), [waitingAnnouncements, waitingPolls, waitingDatePolls]);
  const { isTablet, contentMaxWidth, isSplitView, sidebarWidth } = useLayout();
  // Split-mode active channel (only relevant when isSplitView === true).
  // On iPhone and Android this state exists but is never read — the split
  // render path is gated below and `handleChannelPress` still calls
  // `navigation.navigate('Channel', ...)` on phones exactly as before.
  const [splitActiveChannel, setSplitActiveChannel] = useState(null);
  const prevIsSplitViewRef = useRef(isSplitView);

  // Rotation handling: when iPad goes landscape → portrait while viewing a
  // channel in the split pane, push that channel onto the real stack so the
  // user isn't yanked back to the channel list. No-op on phones (isSplitView
  // is permanently false, so the transition never fires).
  useEffect(() => {
    const wasSplit = prevIsSplitViewRef.current;
    prevIsSplitViewRef.current = isSplitView;
    if (wasSplit && !isSplitView && splitActiveChannel) {
      navigation.navigate('Channel', { channel: splitActiveChannel, workspaceId });
      setSplitActiveChannel(null);
    }
  }, [isSplitView, splitActiveChannel, navigation, workspaceId]);

  const [workspace, setWorkspace] = useState(null);
  const [channels, setChannels] = useState([]);
  const [channelGroups, setChannelGroups] = useState([]);
  const [directMessages, setDirectMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState({});
  const [collapsedBand, setCollapsedBand] = useState(false);
  const [collapsedBandCats, setCollapsedBandCats] = useState({});
  const [collapsedDMs, setCollapsedDMs] = useState(false);
  const [collapsedQuickLinks, setCollapsedQuickLinks] = useState(false);
  // Declared up here (not next to the other channel-action state below) because
  // the persist-effect at line ~161 reads `collapsedStarred` in its dep array.
  // Putting the useState below the effect throws a TDZ ReferenceError on render.
  const [collapsedStarred, setCollapsedStarred] = useState(false);
  // Becomes true after the first successful hydration. Persist effects check
  // this so they don't fire with initial-state defaults before the server
  // values have loaded (which would overwrite remote state with false/{}). Reset
  // to false on workspaceId change (see hydrate effect below).
  const collapseHydrated = useRef(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [nextGig, setNextGig] = useState(null);
  const [allWorkspaces, setAllWorkspaces] = useState([]);
  const [showWorkspaceSwitcher, setShowWorkspaceSwitcher] = useState(false);

  // Per-group sort modes (ASC | DESC | CUSTOM). Stored per-device — see
  // mobile/src/utils/channelGroupSort.js. Loaded async on workspace mount.
  const [groupSorts, setGroupSorts] = useState({});
  // Group whose sort-mode picker (ActionSheet) is currently open.
  const [sortPickerGroup, setSortPickerGroup] = useState(null);

  // Channel group management (admin)
  const [showGroupActions, setShowGroupActions] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [editingGroup, setEditingGroup] = useState(null);
  const [savingGroup, setSavingGroup] = useState(false);

  // Load persisted collapse state from synced preferences (with legacy
  // per-device storage as a fallback for pre-migration installs). Subscribe
  // only to this workspace's sidebar branch so remote patches from other
  // devices apply live without re-running on unrelated emits.
  useEffect(() => {
    collapseHydrated.current = false; // Reset on workspace change so persist effects don't fire with stale defaults
    let cancelled = false;
    const apply = (collapse) => {
      if (cancelled) return;
      if (collapse.groups && typeof collapse.groups === 'object') setCollapsedGroups(collapse.groups);
      if (typeof collapse.band === 'boolean') setCollapsedBand(collapse.band);
      if (collapse.bandCats && typeof collapse.bandCats === 'object') setCollapsedBandCats(collapse.bandCats);
      if (typeof collapse.dms === 'boolean') setCollapsedDMs(collapse.dms);
      if (typeof collapse.quickLinks === 'boolean') setCollapsedQuickLinks(collapse.quickLinks);
      if (typeof collapse.starred === 'boolean') setCollapsedStarred(collapse.starred);
      collapseHydrated.current = true;
    };
    const hydrate = async () => {
      const fromPrefs = userPreferences.get(`sidebar.${workspaceId}.collapse`) || {};
      const safe = (p) => p.catch(() => null);
      const [legGroups, legBand, legBandCats, legDMs, legQuickLinks, legStarred] = await Promise.all([
        safe(getUiState(`collapsedGroups:${workspaceId}`)),
        safe(getUiState(`collapsedBand:${workspaceId}`)),
        safe(getUiState(`collapsedBandCats:${workspaceId}`)),
        safe(getUiState(`collapsedDMs:${workspaceId}`)),
        safe(getUiState(`collapsedQuickLinks:${workspaceId}`)),
        safe(getUiState(`collapsedStarred:${workspaceId}`)),
      ]);
      apply({
        groups: fromPrefs.groups ?? legGroups ?? undefined,
        band: fromPrefs.band ?? (typeof legBand === 'boolean' ? legBand : undefined),
        bandCats: fromPrefs.bandCats ?? legBandCats ?? undefined,
        dms: fromPrefs.dms ?? (typeof legDMs === 'boolean' ? legDMs : undefined),
        quickLinks: fromPrefs.quickLinks ?? (typeof legQuickLinks === 'boolean' ? legQuickLinks : undefined),
        starred: fromPrefs.starred ?? (typeof legStarred === 'boolean' ? legStarred : undefined),
      });
    };
    hydrate();
    const unsub = userPreferences.subscribe(() => {
      const fromPrefs = userPreferences.get(`sidebar.${workspaceId}.collapse`);
      if (fromPrefs && typeof fromPrefs === 'object') apply(fromPrefs);
    }, `sidebar.${workspaceId}.collapse`);
    return () => { cancelled = true; unsub(); };
  }, [workspaceId]);

  // Fetch all workspaces for workspace switcher (refresh when opened)
  useEffect(() => {
    api.getWorkspaces().then(setAllWorkspaces).catch(console.error);
  }, [showWorkspaceSwitcher]);

  // Persist collapse state on change. Dual-write: legacy AsyncStorage (for
  // pre-migration installs) + synced prefs (cross-device). The collapseHydrated
  // guard prevents mount-time default values from being written to the server
  // before hydration resolves, which would overwrite a remote true with false.
  //
  // Legacy writes: one effect per field so only the changed key hits AsyncStorage.
  // This restores the pre-v1.07.28 behaviour where a single toggle caused 1 write,
  // not 6. The prefs writes stay consolidated because userPreferences.set has a
  // value-equality guard that no-ops unchanged fields.
  useEffect(() => { if (collapseHydrated.current) setUiState(`collapsedGroups:${workspaceId}`, collapsedGroups); }, [collapsedGroups, workspaceId]);
  useEffect(() => { if (collapseHydrated.current) setUiState(`collapsedBand:${workspaceId}`, collapsedBand); }, [collapsedBand, workspaceId]);
  useEffect(() => { if (collapseHydrated.current) setUiState(`collapsedBandCats:${workspaceId}`, collapsedBandCats); }, [collapsedBandCats, workspaceId]);
  useEffect(() => { if (collapseHydrated.current) setUiState(`collapsedDMs:${workspaceId}`, collapsedDMs); }, [collapsedDMs, workspaceId]);
  useEffect(() => { if (collapseHydrated.current) setUiState(`collapsedQuickLinks:${workspaceId}`, collapsedQuickLinks); }, [collapsedQuickLinks, workspaceId]);
  useEffect(() => { if (collapseHydrated.current) setUiState(`collapsedStarred:${workspaceId}`, collapsedStarred); }, [collapsedStarred, workspaceId]);
  useEffect(() => {
    if (!collapseHydrated.current) return;
    userPreferences.set(`sidebar.${workspaceId}.collapse.groups`, collapsedGroups);
    userPreferences.set(`sidebar.${workspaceId}.collapse.band`, collapsedBand);
    userPreferences.set(`sidebar.${workspaceId}.collapse.bandCats`, collapsedBandCats);
    userPreferences.set(`sidebar.${workspaceId}.collapse.dms`, collapsedDMs);
    userPreferences.set(`sidebar.${workspaceId}.collapse.quickLinks`, collapsedQuickLinks);
    userPreferences.set(`sidebar.${workspaceId}.collapse.starred`, collapsedStarred);
  }, [collapsedGroups, collapsedBand, collapsedBandCats, collapsedDMs, collapsedQuickLinks, collapsedStarred, workspaceId]);

  // Create channel modal
  const [showCreateChannel, setShowCreateChannel] = useState(false);
  const [newChannelName, setNewChannelName] = useState('');
  const [newChannelPrivate, setNewChannelPrivate] = useState(false);
  const [creating, setCreating] = useState(false);

  // New DM modal
  const [showNewDM, setShowNewDM] = useState(false);
  const [members, setMembers] = useState([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [selectedMemberIds, setSelectedMemberIds] = useState([]);

  const activeChannelRef = useRef(null);

  const [showChannelActions, setShowChannelActions] = useState(false);
  const [selectedChannel, setSelectedChannel] = useState(null);


  useLayoutEffect(() => {
    navigation.setOptions({
      headerTitle: () => (
        <TouchableOpacity
          onPress={() => {
            // Selection haptic: opening a picker, not a state-changing confirm.
            selectionFeedback();
            setShowWorkspaceSwitcher(true);
          }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityLabel="Switch workspace"
          accessibilityRole="button"
        >
          <View style={{
            width: 28,
            height: 28,
            borderRadius: 6,
            backgroundColor: colors.primary,
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
          }}>
            {workspace?.avatarUrl ? (
              <Image source={{ uri: workspace.avatarUrl }} style={{ width: '100%', height: '100%' }} accessible={false} />
            ) : (
              <Text style={{ color: colors.primaryText, fontWeight: '700', fontSize: 14 }} maxFontSizeMultiplier={1.5}>
                {workspaceName?.charAt(0).toUpperCase() || '?'}
              </Text>
            )}
          </View>
          <Text style={{ color: colors.headerText, fontWeight: '600', fontSize: 17 }} numberOfLines={1} maxFontSizeMultiplier={1.5}>
            {workspaceName}
          </Text>
          <Ionicons name="chevron-down" size={16} color={colors.headerText} style={{ opacity: 0.7 }} />
        </TouchableOpacity>
      ),
      headerLeft: () => null,
      headerRight: () => (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
          <TouchableOpacity
            onPress={() => navigation.navigate('Search', { workspaceId })}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel="Search messages"
          >
            <Ionicons name="search-outline" size={22} color={colors.primary} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => navigation.navigate('Settings', { workspaceId })}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel="Workspace settings"
          >
            <Ionicons name="settings-outline" size={22} color={colors.primary} />
          </TouchableOpacity>
        </View>
      ),
    });
  }, [navigation, workspaceId, workspaceName, workspace?.avatarUrl, colors]);

  // Hydrate per-group sort modes on workspace change AND when the synced
  // preferences cache updates (remote patch from another device, server
  // load completes). Path-prefix filter so we don't re-render on every
  // unrelated emit (theme changes, blocked domains, etc.).
  useEffect(() => {
    let cancelled = false;
    const refresh = () => {
      getAllGroupSorts(workspaceId).then((map) => {
        if (!cancelled) setGroupSorts(map);
      }).catch(() => {});
    };
    refresh();
    const unsub = userPreferences.subscribe(refresh, `sidebar.${workspaceId}.groupSorts`);
    return () => { cancelled = true; unsub(); };
  }, [workspaceId]);

  // Pre-load channels from SQLite for instant display
  useEffect(() => {
    getLocalChannels(workspaceId).then(cached => {
      if (cached.length > 0) {
        setChannels(cached.filter(c => !c.isDirect && !c.isDM));
        setDirectMessages(cached.filter(c => c.isDirect || c.isDM));
        setLoading(false);
      }
    }).catch(() => {});
  }, [workspaceId]);

  // Set active workspace for per-band theme
  useEffect(() => {
    setActiveWorkspaceId(workspaceId);
  }, [workspaceId, setActiveWorkspaceId]);

  // Clear when leaving workspace entirely
  useEffect(() => {
    return () => setActiveWorkspaceId(null);
  }, [setActiveWorkspaceId]);

  // Guard against overlapping loadData() calls. Focus events can fire quickly
  // (tap-in → tap-back), and the socket-driven `channel:read`/`workspace:read`
  // events already keep unread counts accurate in-place — the focus refetch is
  // a backup, not the primary path, so skip when another load is in flight.
  const loadInFlightRef = useRef(false);
  const loadData = useCallback(async () => {
    if (loadInFlightRef.current) return;
    loadInFlightRef.current = true;
    try {
      const [ws, ch, groups, dms, gig] = await Promise.all([
        api.getWorkspace(workspaceId),
        api.getChannels(workspaceId),
        api.getChannelGroups(workspaceId),
        api.getDMs(workspaceId),
        api.getNextGig(workspaceId).catch(() => null),
      ]);
      setWorkspace(ws);
      setChannels(ch);
      setChannelGroups(groups);
      setDirectMessages(dms);
      setNextGig(gig);
      // Check admin status
      const membership = ws.members?.find(m => m.userId === user?.id);
      setIsAdmin(membership?.role === 'ADMIN');
      // Persist to SQLite for offline access
      upsertChannels([...ch, ...dms], workspaceId).catch(() => {});
      if (ws.members) upsertMembers(ws.members, workspaceId).catch(() => {});
      setLoadError(null);
    } catch (err) {
      if (channels.length === 0) setLoadError('Could not load channels');
    } finally {
      loadInFlightRef.current = false;
      setLoading(false);
      setRefreshing(false);
    }
  }, [workspaceId, user?.id]);

  useEffect(() => {
    loadData();
    joinWorkspace(workspaceId);
    // Persist last workspace for quick actions
    setUiString('lastWorkspaceId', workspaceId);
    if (workspaceName) setUiString('lastWorkspaceName', workspaceName);
  }, [loadData, joinWorkspace, workspaceId, workspaceName]);

  // Refresh data when app returns to foreground
  useEffect(() => {
    const lastRefresh = { current: Date.now() };
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && Date.now() - lastRefresh.current > 30000) {
        lastRefresh.current = Date.now();
        loadData();
      }
    });
    return () => subscription.remove();
  }, [loadData]);

  // Socket event handlers
  useEffect(() => {
    if (!socket) return;

    const handleChannelCreated = (channel) => {
      if (channel.workspaceId === workspaceId) {
        setChannels(prev => {
          if (prev.some(c => c.id === channel.id)) return prev;
          return [...prev, channel];
        });
      }
    };

    const handleChannelDeleted = ({ channelId }) => {
      setChannels(prev => prev.filter(c => c.id !== channelId));
    };

    const handleDMCreated = (dm) => {
      setDirectMessages(prev => {
        if (prev.some(d => d.id === dm.id)) return prev;
        return [...prev, dm];
      });
    };

    const handleMemberJoined = ({ userId, workspaceId: wsId }) => {
      if (wsId === workspaceId) loadData();
    };

    const handleMemberRemoved = ({ userId: removedId, workspaceId: wsId }) => {
      if (wsId === workspaceId && removedId === user?.id) {
        navigation.goBack();
      }
    };

    const handleNewMessage = (message) => {
      if (message.author?.id === user?.id) return;
      if (message.channelId === activeChannelRef.current) return;

      setChannels(prev =>
        prev.map(c =>
          c.id === message.channelId ? { ...c, unreadCount: (c.unreadCount || 0) + 1 } : c
        )
      );
      setDirectMessages(prev =>
        prev.map(dm =>
          dm.id === message.channelId ? { ...dm, unreadCount: (dm.unreadCount || 0) + 1 } : dm
        )
      );
    };

    const handleReplyMessage = ({ parentId, message: reply }) => {
      if (reply.author?.id === user?.id) return;
      if (reply.channelId === activeChannelRef.current) return;

      setChannels(prev =>
        prev.map(c =>
          c.id === reply.channelId ? { ...c, unreadCount: (c.unreadCount || 0) + 1 } : c
        )
      );
      setDirectMessages(prev =>
        prev.map(dm =>
          dm.id === reply.channelId ? { ...dm, unreadCount: (dm.unreadCount || 0) + 1 } : dm
        )
      );
    };

    const handleReconnect = () => {
      joinWorkspace(workspaceId);
      loadData();
    };

    const handlePlanUpdated = (data) => {
      setWorkspace(prev => prev ? { ...prev, effectivePlan: data.effectivePlan, plan: data.plan, planLimits: data.planLimits } : prev);
    };

    // Cross-device read sync: when the user reads a channel on another device
    // (or the same device's ChannelScreen triggers mark-read), zero out the
    // sidebar unread count here so the badge disappears immediately.
    const handleChannelRead = ({ channelId }) => {
      setChannels(prev => prev.map(c => c.id === channelId ? { ...c, unreadCount: 0 } : c));
      setDirectMessages(prev => prev.map(dm => dm.id === channelId ? { ...dm, unreadCount: 0 } : dm));
    };

    const handleWorkspaceRead = ({ workspaceId: wsId }) => {
      if (wsId !== workspaceId) return;
      setChannels(prev => prev.map(c => ({ ...c, unreadCount: 0 })));
      setDirectMessages(prev => prev.map(dm => ({ ...dm, unreadCount: 0 })));
    };

    socket.on('channel:created', handleChannelCreated);
    socket.on('channel:deleted', handleChannelDeleted);
    socket.on('dm:created', handleDMCreated);
    socket.on('member:joined', handleMemberJoined);
    socket.on('member:removed', handleMemberRemoved);
    socket.on('channel:read', handleChannelRead);
    socket.on('workspace:read', handleWorkspaceRead);
    socket.on('message:new', handleNewMessage);
    socket.on('message:reply', handleReplyMessage);
    socket.on('connect', handleReconnect);
    socket.on('plan:updated', handlePlanUpdated);

    return () => {
      socket.off('channel:created', handleChannelCreated);
      socket.off('channel:deleted', handleChannelDeleted);
      socket.off('dm:created', handleDMCreated);
      socket.off('member:joined', handleMemberJoined);
      socket.off('member:removed', handleMemberRemoved);
      socket.off('message:new', handleNewMessage);
      socket.off('message:reply', handleReplyMessage);
      socket.off('connect', handleReconnect);
      socket.off('plan:updated', handlePlanUpdated);
      socket.off('channel:read', handleChannelRead);
      socket.off('workspace:read', handleWorkspaceRead);
    };
  }, [socket, workspaceId, user?.id, loadData, joinWorkspace, navigation]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const getDMDisplayName = useCallback((dm) => {
    // Server sends otherMembers (mapped user objects) and members (raw ChannelMember with nested user)
    if (dm.otherMembers?.length > 0) {
      return dm.otherMembers.map(m => m.displayName || 'Unknown').join(', ');
    }
    if (!dm.members) return 'Direct Message';
    const otherMembers = dm.members.filter(m => m.userId !== user?.id);
    if (otherMembers.length === 0) {
      return dm.members[0]?.user?.displayName || 'You';
    }
    return otherMembers.map(m => m.user?.displayName || 'Unknown').join(', ');
  }, [user?.id]);

  const handleChannelPress = useCallback((channel, isDM) => {
    activeChannelRef.current = channel.id;
    // Don't optimistically clear unreadCount - let server be source of truth.
    // ChannelScreen calls mark-as-read API → server emits badge:update → useFocusEffect refetches.
    const channelData = isDM
      ? { ...channel, displayName: getDMDisplayName(channel), isDM: true }
      : channel;
    // iPad landscape: swap the right pane instead of pushing a new screen.
    // Gated on isSplitView which is false on iPhone / Android / iPad portrait.
    if (isSplitView) {
      setSplitActiveChannel(channelData);
      return;
    }
    navigation.navigate('Channel', { channel: channelData, workspaceId });
  }, [navigation, workspaceId, getDMDisplayName, isSplitView]);

  // Track last successful refetch timestamp to debounce focus refetches —
  // tapping into a channel and back used to trigger 5 parallel API calls on
  // EVERY back-tap. Socket events keep unread counts and lastMessageAt
  // accurate in-place, so the focus refetch is now a safety net that only
  // runs if the last successful load was more than `FOCUS_REFETCH_MS` ago.
  const lastFocusLoadRef = useRef(Date.now());
  const FOCUS_REFETCH_MS = 30_000;
  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', () => {
      activeChannelRef.current = null;
      const sinceLast = Date.now() - lastFocusLoadRef.current;
      if (sinceLast < FOCUS_REFETCH_MS) return;
      lastFocusLoadRef.current = Date.now();
      loadData();
    });
    return unsubscribe;
  }, [navigation, loadData]);

  const toggleGroup = useCallback((groupId) => {
    setCollapsedGroups(prev => ({ ...prev, [groupId]: !prev[groupId] }));
  }, []);

  // Create channel
  const handleCreateChannel = useCallback(async () => {
    const name = newChannelName.trim().toLowerCase().replace(/\s+/g, '-');
    if (!name) return;
    setCreating(true);
    try {
      const channel = await api.createChannel(workspaceId, { name, isPrivate: newChannelPrivate });
      setShowCreateChannel(false);
      setNewChannelName('');
      setNewChannelPrivate(false);
      handleChannelPress(channel, false);
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to create channel');
    } finally {
      setCreating(false);
    }
  }, [newChannelName, newChannelPrivate, workspaceId, handleChannelPress]);

  // New DM
  const openNewDM = useCallback(async () => {
    setShowNewDM(true);
    setSelectedMemberIds([]);
    setMembersLoading(true);
    try {
      const ws = await api.getWorkspace(workspaceId);
      setMembers((ws.members || []).filter(m => m.userId !== user?.id));
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to load members');
    } finally {
      // Without this the list's empty state was a spinner that never stopped
      // when the load failed or there was simply nobody else to message.
      setMembersLoading(false);
    }
  }, [workspaceId, user?.id]);

  const handleCreateDM = useCallback(async () => {
    if (selectedMemberIds.length === 0) return;
    setCreating(true);
    try {
      const dm = await api.createOrGetDM(workspaceId, selectedMemberIds);
      setShowNewDM(false);
      setSelectedMemberIds([]);
      handleChannelPress(dm, true);
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to create conversation');
    } finally {
      setCreating(false);
    }
  }, [selectedMemberIds, workspaceId, handleChannelPress]);

  const toggleMember = useCallback((userId) => {
    setSelectedMemberIds(prev =>
      prev.includes(userId) ? prev.filter(id => id !== userId) : [...prev, userId]
    );
  }, []);

  // Channel Group CRUD handlers
  const handleCreateGroup = useCallback(async () => {
    const name = groupName.trim();
    if (!name) return;
    setSavingGroup(true);
    try {
      await api.createChannelGroup(workspaceId, name);
      successNotification();
      setShowGroupModal(false);
      setGroupName('');
      loadData();
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to create section');
    } finally {
      setSavingGroup(false);
    }
  }, [groupName, workspaceId, loadData]);

  const handleRenameGroup = useCallback(async () => {
    const name = groupName.trim();
    if (!name || !editingGroup) return;
    setSavingGroup(true);
    try {
      await api.updateChannelGroup(editingGroup.id, { name });
      successNotification();
      setShowGroupModal(false);
      setGroupName('');
      setEditingGroup(null);
      loadData();
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to rename section');
    } finally {
      setSavingGroup(false);
    }
  }, [groupName, editingGroup, loadData]);

  const handleDeleteGroup = useCallback(async () => {
    if (!selectedGroup) return;
    warningNotification();
    Alert.alert(
      'Delete Section',
      `Delete "${selectedGroup.name}"? Channels in this section will become ungrouped.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.deleteChannelGroup(selectedGroup.id);
              successNotification();
              loadData();
            } catch (err) {
              Alert.alert('Error', err.message || 'Failed to delete section');
            }
            setShowGroupActions(false);
            setSelectedGroup(null);
          },
        },
      ]
    );
  }, [selectedGroup, loadData]);

  const openGroupRenameModal = useCallback(() => {
    if (!selectedGroup) return;
    setEditingGroup(selectedGroup);
    setGroupName(selectedGroup.name);
    setShowGroupActions(false);
    setShowGroupModal(true);
  }, [selectedGroup]);

  const openNewGroupModal = useCallback(() => {
    setEditingGroup(null);
    setGroupName('');
    setShowGroupModal(true);
  }, []);

  // Channel long-press → show action sheet. Selection haptic per HIG:
  // long-press to open a menu is a selection gesture, not a confirm.
  const handleChannelLongPress = useCallback((channel) => {
    selectionFeedback();
    setSelectedChannel(channel);
    setShowChannelActions(true);
  }, []);

  // Star/unstar channel
  const handleToggleStar = useCallback(async () => {
    if (!selectedChannel) return;
    const newStarred = !selectedChannel.starred;
    try {
      await api.starChannel(selectedChannel.id, newStarred);
      setChannels(prev => prev.map(c => c.id === selectedChannel.id ? { ...c, starred: newStarred } : c));
      successNotification();
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to update star');
    }
    setShowChannelActions(false);
    setSelectedChannel(null);
  }, [selectedChannel]);

  const PRO_ONLY_FEATURES = ['kitty', 'stats', 'intelligence', 'practice', 'timeline', 'achievements', 'archive'];

  const handleBandItemPress = useCallback((key) => {
    // Gate pro-only features
    if (PRO_ONLY_FEATURES.includes(key) && workspace?.effectivePlan !== 'PRO') {
      navigation.navigate('Upgrade', { workspaceId });
      return;
    }

    const screenMap = {
      songs: 'SongList',
      setlists: 'SetlistList',
      calendar: 'GigList',
      stats: 'Stats',
      members: 'BandMembers',
      contacts: 'Contacts',
      announcements: 'Announcements',
      polls: 'Polls',
      scheduler: 'Scheduler',
      medleys: 'MedleyList',
      recordings: 'RecordingList',
      timeline: 'Timeline',
      achievements: 'Achievements',
      kitty: 'Kitty',
      intelligence: 'SongIntelligence',
      practice: 'PracticeDashboard',
      stageplots: 'StagePlotList',
      venues: 'Venues',
      archive: 'GigArchive',
    };
    const params = { workspaceId };
    if (key === 'songs') params.workspaceName = workspace?.name;
    if (key === 'archive') {
      params.workspaceName = workspace?.name;
      params.currency = workspace?.currency;
      params.effectivePlan = workspace?.effectivePlan;
    }
    navigation.navigate(screenMap[key], params);
  }, [navigation, workspaceId, workspace?.effectivePlan, workspace?.name, workspace?.currency]);

  // Organize channels into groups
  const sections = useMemo(() => {
    const sortedGroups = [...channelGroups].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
    const channelSections = [];

    for (const group of sortedGroups) {
      const groupChannels = sortChannels(
        channels.filter(c => c.groupId === group.id),
        groupSorts[group.id] || 'ASC'
      );
      if (groupChannels.length > 0) {
        channelSections.push({
          title: group.name,
          groupId: group.id,
          isGroup: true,
          data: collapsedGroups[group.id] ? [] : groupChannels.map(c => ({ ...c, _type: 'channel' })),
        });
      }
    }

    const ungrouped = channels
      .filter(c => !c.groupId)
      .sort((a, b) => a.name.localeCompare(b.name));

    // Always show "Channels" section with create button (even if all channels are in groups)
    channelSections.unshift({
      title: 'Channels',
      showCreate: true,
      data: ungrouped.map(c => ({ ...c, _type: 'channel' })),
    });

    const dmSection = {
      title: 'Direct Messages',
      showNewDM: true,
      isDM: true,
      data: collapsedDMs ? [] : directMessages.map(dm => ({ ...dm, _type: 'dm' })),
    };

    // Build band items: category headers + their items (if not collapsed)
    const bandData = [];
    if (!collapsedBand) {
      for (const cat of BAND_CATEGORIES) {
        bandData.push({ id: cat.key, _type: 'band-category', label: cat.label, icon: cat.icon, catKey: cat.key });
        if (!collapsedBandCats[cat.key]) {
          for (const item of cat.items) {
            bandData.push({ ...item, _type: 'band' });
          }
        }
      }
    }

    const bandSection = {
      title: 'Band',
      isBand: true,
      data: bandData,
    };

    // Unread section — DMs first, then channels
    const unreadDMs = directMessages.filter(dm => (dm.unreadCount || 0) > 0).map(dm => ({ ...dm, _type: 'dm' }));
    const unreadChannels = channels.filter(c => !c.starred && !c.muted && (c.unreadCount || 0) > 0).map(c => ({ ...c, _type: 'channel' }));
    const unreadItems = [...unreadDMs, ...unreadChannels];
    const unreadSection = unreadItems.length > 0 ? [{
      title: 'Unread',
      isUnread: true,
      data: unreadItems,
    }] : [];

    // Starred channels section
    const starredChannels = channels.filter(c => c.starred);
    const starredSection = starredChannels.length > 0 ? [{
      title: 'Starred',
      isStarred: true,
      data: collapsedStarred ? [] : starredChannels.map(c => ({ ...c, _type: 'channel' })),
    }] : [];

    return [...unreadSection, ...starredSection, ...channelSections, dmSection, bandSection];
  }, [channels, channelGroups, directMessages, collapsedGroups, collapsedBand, collapsedBandCats, collapsedDMs, collapsedStarred, groupSorts]);

  const toggleBandCat = useCallback((catKey) => {
    setCollapsedBandCats(prev => ({ ...prev, [catKey]: !prev[catKey] }));
  }, []);

  const renderItem = useCallback(({ item }) => {
    if (item._type === 'band-category') {
      const isCollapsed = collapsedBandCats[item.catKey];
      const categoryWaiting = (BAND_CATEGORIES.find(c => c.key === item.catKey)?.items || [])
        .reduce((sum, entry) => sum + (waitingByKey[entry.key] || 0), 0);
      return (
        <TouchableOpacity
          style={styles.bandCategoryHeader}
          onPress={() => toggleBandCat(item.catKey)}
          activeOpacity={0.6}
          accessibilityRole="button"
          accessibilityLabel={`${item.label}, ${isCollapsed ? 'collapsed' : 'expanded'}${isCollapsed && categoryWaiting > 0 ? `, ${categoryWaiting} waiting for you` : ''}`}
          accessibilityHint="Open section"
        >
          <Ionicons name={item.icon} size={18} color={colors.channelListText} style={styles.bandCategoryIcon} />
          <Text style={[styles.bandCategoryLabel, { color: colors.channelListText }]} maxFontSizeMultiplier={1.5}>{item.label}</Text>
          {/* Collapsed: carry the items' badges up so they aren't hidden */}
          {isCollapsed && categoryWaiting > 0 && (
            <View style={styles.waitingBadge}>
              <Text style={styles.waitingBadgeText} maxFontSizeMultiplier={1.3}>{categoryWaiting}</Text>
            </View>
          )}
          <Ionicons name={isCollapsed ? 'chevron-forward' : 'chevron-down'} size={14} color={colors.channelListText} style={styles.bandCategoryArrow} />
        </TouchableOpacity>
      );
    }
    if (item._type === 'band') {
      const waitingCount = waitingByKey[item.key] || 0;
      return (
        <TouchableOpacity
          style={styles.bandItem}
          onPress={() => handleBandItemPress(item.key)}
          activeOpacity={0.6}
          accessibilityRole="button"
          accessibilityLabel={waitingCount > 0 ? `${item.label}, ${waitingCount} waiting for you` : item.label}
          accessibilityHint="Open section"
        >
          <Ionicons name={item.icon} size={16} color={colors.channelListTextBold} style={styles.bandItemIcon} />
          <Text style={[styles.bandItemLabel, { color: colors.channelListTextBold }, waitingCount > 0 && styles.bandItemLabelWaiting]} maxFontSizeMultiplier={1.5}>{item.label}</Text>
          {waitingCount > 0 && (
            <View style={styles.waitingBadge}>
              <Text style={styles.waitingBadgeText} maxFontSizeMultiplier={1.3}>{waitingCount}</Text>
            </View>
          )}
          {PRO_ONLY_FEATURES.includes(item.key) && workspace?.effectivePlan !== 'PRO' && (
            <Text style={[styles.bandItemArrow, { color: colors.channelListText, marginRight: 4 }]} maxFontSizeMultiplier={1.2}>PRO</Text>
          )}
          <Text style={[styles.bandItemArrow, { color: colors.channelListText }]} maxFontSizeMultiplier={1.2}>{'\u203A'}</Text>
        </TouchableOpacity>
      );
    }
    const isDM = item._type === 'dm';
    return (
      <ChannelItem
        channel={item}
        isDM={isDM}
        dmMembers={isDM ? getDMDisplayName(item) : null}
        onPress={() => handleChannelPress(item, isDM)}
        onLongPress={!isDM ? handleChannelLongPress : undefined}
        unreadCount={item.unreadCount || 0}
      />
    );
  }, [getDMDisplayName, handleChannelPress, handleChannelLongPress, handleBandItemPress, colors, collapsedBandCats, toggleBandCat, waitingByKey]);

  const renderSectionHeader = useCallback(({ section }) => {
    const isCollapsible = section.isGroup || section.isBand || section.isDM || section.isStarred;
    const isCollapsed = section.isGroup ? collapsedGroups[section.groupId] : section.isBand ? collapsedBand : section.isDM ? collapsedDMs : section.isStarred ? collapsedStarred : false;
    const handlePress = section.isGroup
      ? () => toggleGroup(section.groupId)
      : section.isBand
        ? () => setCollapsedBand(prev => !prev)
        : section.isDM
          ? () => setCollapsedDMs(prev => !prev)
          : section.isStarred
            ? () => setCollapsedStarred(prev => !prev)
            : undefined;
    const handleLongPress = section.isGroup && isAdmin
      ? () => {
          // Light impact: long-press opens an action sheet (a "this is now
          // selected" gesture). Apple HIG reserves medium for state-changing
          // confirmations like dropping a dragged item.
          selectionFeedback();
          setSelectedGroup({ id: section.groupId, name: section.title });
          setShowGroupActions(true);
        }
      : undefined;
    const groupSortMode = section.isGroup ? (groupSorts[section.groupId] || 'ASC') : null;
    const sortIconName = groupSortMode === 'DESC' ? 'arrow-down' : groupSortMode === 'CUSTOM' ? 'swap-vertical' : 'arrow-up';
    return (
      <View style={styles.sectionHeaderRow}>
        <TouchableOpacity
          style={styles.sectionHeader}
          onPress={handlePress}
          onLongPress={handleLongPress}
          delayLongPress={400}
          activeOpacity={isCollapsible ? 0.6 : 1}
          disabled={!isCollapsible}
        >
          {isCollapsible && (
            <Ionicons
              name={isCollapsed ? 'chevron-forward' : 'chevron-down'}
              size={14}
              color={colors.channelListText}
              style={styles.collapseIcon}
            />
          )}
          <Text style={[styles.sectionTitle, { color: colors.channelListText }]} accessibilityRole="header" maxFontSizeMultiplier={1.6}>
            {section.title}
          </Text>
        </TouchableOpacity>
        {section.isGroup && (
          <TouchableOpacity
            style={styles.headerButton}
            onPress={() => setSortPickerGroup({ id: section.groupId, name: section.title })}
            accessibilityRole="button"
            accessibilityLabel={`Sort ${section.title} channels, currently ${SORT_LABELS[groupSortMode]}`}
          >
            <Ionicons name={sortIconName} size={18} color={colors.channelListText} />
          </TouchableOpacity>
        )}
        {section.showCreate && (
          <View style={styles.headerButtons}>
            {isAdmin && (
              <TouchableOpacity
                style={styles.headerButton}
                onPress={openNewGroupModal}
                accessibilityRole="button"
                accessibilityLabel="Create section"
              >
                <Ionicons name="folder-outline" size={20} color={colors.channelListText} />
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={styles.headerButton}
              onPress={() => setShowCreateChannel(true)}
              accessibilityRole="button"
              accessibilityLabel="Create channel"
            >
              <Ionicons name="add" size={22} color={colors.channelListText} />
            </TouchableOpacity>
          </View>
        )}
        {section.showNewDM && !isCollapsed && (
          <TouchableOpacity
            style={styles.headerButton}
            onPress={openNewDM}
            accessibilityRole="button"
            accessibilityLabel="New direct message"
          >
            <Ionicons name="add" size={22} color={colors.channelListText} />
          </TouchableOpacity>
        )}
      </View>
    );
  }, [collapsedGroups, collapsedBand, collapsedDMs, collapsedStarred, toggleGroup, colors, openNewDM, isAdmin, openNewGroupModal, groupSorts]);

  if (loading) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.channelListBg }]} edges={['bottom']}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </SafeAreaView>
    );
  }

  if (loadError && channels.length === 0) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.channelListBg }]} edges={['bottom']}>
        <ErrorState iconName="chatbubbles-outline" title="Couldn't load channels" message={loadError} onRetry={loadData} />
      </SafeAreaView>
    );
  }

  // Shared channel-list JSX. Rendered as the full screen on phones,
  // or as the LEFT pane inside SplitLayout on iPad landscape.
  const channelListContent = (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.channelListBg }, isTablet && styles.tabletContainer]} edges={['bottom']}>
      {/* Collapsible: Next upcoming event banner + Calendar + Saved Messages */}
      <View style={[styles.stickyHeader, { backgroundColor: colors.channelListBg, borderBottomColor: colors.border }, isTablet && { maxWidth: contentMaxWidth, alignSelf: 'center', width: '100%' }]}>
        {/* Announcements, polls and Scheduler items waiting on this user —
            outside the collapsible sections so it can't be hidden by accident. */}
        <WaitingForYouBanner items={waiting.items} onOpen={(route) => navigation.navigate(route, { workspaceId })} />
        <TouchableOpacity
          style={styles.quickLinksToggle}
          onPress={() => setCollapsedQuickLinks(prev => !prev)}
          activeOpacity={0.6}
          accessibilityRole="button"
          accessibilityLabel={`Quick links, ${collapsedQuickLinks ? 'collapsed' : 'expanded'}`}
        >
          <Text style={[styles.collapseIcon, { color: colors.channelListText }]} maxFontSizeMultiplier={1.2}>
            {collapsedQuickLinks ? '\u25B6' : '\u25BC'}
          </Text>
          <Text style={[styles.sectionTitle, { color: colors.channelListText }]} accessibilityRole="header" maxFontSizeMultiplier={1.6}>Quick Links</Text>
        </TouchableOpacity>
        {!collapsedQuickLinks && (
          <>
            {nextGig && (
              <TouchableOpacity
                style={[
                  styles.nextGigBanner,
                  {
                    backgroundColor: nextGig.type === 'GIG' ? 'rgba(34,197,94,0.15)' : nextGig.type === 'REHEARSAL' ? 'rgba(59,130,246,0.15)' : 'rgba(168,85,247,0.15)',
                    borderColor: nextGig.type === 'GIG' ? 'rgba(34,197,94,0.3)' : nextGig.type === 'REHEARSAL' ? 'rgba(59,130,246,0.3)' : 'rgba(168,85,247,0.3)',
                  },
                ]}
                onPress={() => navigation.navigate('GigDetail', { workspaceId, gigId: nextGig.id })}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={`Next event: ${nextGig.title}`}
              >
                <View style={styles.nextGigRow}>
                  <Ionicons
                    name={nextGig.type === 'GIG' ? 'musical-notes' : nextGig.type === 'REHEARSAL' ? 'musical-notes' : 'calendar'}
                    size={14}
                    color={nextGig.type === 'GIG' ? '#22c55e' : nextGig.type === 'REHEARSAL' ? '#3b82f6' : '#a855f7'}
                  />
                  <Text style={[styles.nextGigTitle, { color: colors.textPrimary }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>
                    {nextGig.title}
                  </Text>
                </View>
                <View style={styles.nextGigRow}>
                  <Text style={[styles.nextGigMeta, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>
                    {new Date(nextGig.date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}
                    {(() => {
                      const gigDate = new Date(nextGig.date);
                      const displayTime = nextGig.performanceStartTime || nextGig.eventStartTime ||
                        (gigDate.getHours() !== 0 || gigDate.getMinutes() !== 0
                          ? gigDate.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
                          : null);
                      return displayTime ? ` · ${displayTime}` : '';
                    })()}
                    {nextGig.venue ? ` · ${nextGig.venue}` : ''}
                    {nextGig._count?.comments > 0 ? ` · 💬 ${nextGig._count.comments}` : ''}
                  </Text>
                </View>
                {nextGig.notes ? (
                  <Text style={[styles.nextGigNotes, { color: colors.textSecondary }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>
                    {nextGig.notes}
                  </Text>
                ) : null}
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={styles.calendarShortcut}
              onPress={() => navigation.navigate('GigList', { workspaceId })}
              activeOpacity={0.6}
              accessibilityRole="button"
              accessibilityLabel="Calendar"
            >
              <Ionicons name="calendar-outline" size={16} color={colors.channelListTextBold} />
              <Text style={[styles.calendarShortcutLabel, { color: colors.channelListTextBold }]} maxFontSizeMultiplier={1.5}>Calendar</Text>
              <Text style={[styles.bandItemArrow, { color: colors.channelListText }]} maxFontSizeMultiplier={1.2}>{'\u203A'}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.calendarShortcut}
              onPress={() => navigation.navigate('SavedMessages', { workspaceId })}
              activeOpacity={0.6}
              accessibilityRole="button"
              accessibilityLabel="Saved Messages"
            >
              <Ionicons name="bookmark-outline" size={16} color={colors.channelListTextBold} />
              <Text style={[styles.calendarShortcutLabel, { color: colors.channelListTextBold }]} maxFontSizeMultiplier={1.5}>Saved Messages</Text>
              <Text style={[styles.bandItemArrow, { color: colors.channelListText }]} maxFontSizeMultiplier={1.2}>{'\u203A'}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.calendarShortcut}
              onPress={() => navigation.navigate('MessagesTimeline', { workspaceId })}
              activeOpacity={0.6}
              accessibilityRole="button"
              accessibilityLabel="All Messages"
            >
              <Ionicons name="chatbubbles-outline" size={16} color={colors.channelListTextBold} />
              <Text style={[styles.calendarShortcutLabel, { color: colors.channelListTextBold }]} maxFontSizeMultiplier={1.5}>All Messages</Text>
              <Text style={[styles.bandItemArrow, { color: colors.channelListText }]} maxFontSizeMultiplier={1.2}>{'\u203A'}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.calendarShortcut}
              onPress={() => navigation.navigate('Activity', { workspaceId })}
              activeOpacity={0.6}
              accessibilityRole="button"
              accessibilityLabel="Activity"
            >
              <Ionicons name="notifications-outline" size={16} color={colors.channelListTextBold} />
              <Text style={[styles.calendarShortcutLabel, { color: colors.channelListTextBold }]} maxFontSizeMultiplier={1.5}>Activity</Text>
              <Text style={[styles.bandItemArrow, { color: colors.channelListText }]} maxFontSizeMultiplier={1.2}>{'\u203A'}</Text>
            </TouchableOpacity>
          </>
        )}
      </View>

      <SectionList
        sections={sections}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        renderSectionHeader={renderSectionHeader}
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
      />

      {/* Create Channel Modal */}
      <Modal visible={showCreateChannel} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setShowCreateChannel(false)}>
        <KeyboardAvoidingView style={styles.modalOverlay} behavior="padding">
          <View style={[styles.modalContent, { backgroundColor: colors.modalBg }]} accessibilityViewIsModal>
            <Text style={[styles.modalTitle, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.6}>Create Channel</Text>
            <Text style={[styles.modalLabel, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>Channel Name</Text>
            <TextInput
              style={[styles.modalInput, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]}
              placeholder="e.g., gig-planning"
              placeholderTextColor={colors.textSecondary}
              value={newChannelName}
              onChangeText={setNewChannelName}
              autoFocus
              autoCapitalize="none"
              editable={!creating}
            />
            <TouchableOpacity
              style={styles.checkboxRow}
              onPress={() => setNewChannelPrivate(prev => !prev)}
              activeOpacity={0.6}
            >
              <View style={[styles.checkbox, { borderColor: colors.border }, newChannelPrivate && { backgroundColor: colors.primary, borderColor: colors.primary }]}>
                {newChannelPrivate && <Text style={[styles.checkmark, { color: colors.primaryText }]} maxFontSizeMultiplier={1.2}>{'\u2713'}</Text>}
              </View>
              <Text style={[styles.checkboxLabel, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.5}>Private channel</Text>
            </TouchableOpacity>
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: colors.bgTertiary }]}
                onPress={() => { setShowCreateChannel(false); setNewChannelName(''); }}
                disabled={creating}
              >
                <Text style={[styles.modalButtonText, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.5}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: colors.primary }]}
                onPress={handleCreateChannel}
                disabled={creating || !newChannelName.trim()}
              >
                {creating ? (
                  <ActivityIndicator color={colors.primaryText} size="small" />
                ) : (
                  <Text style={[styles.modalButtonTextWhite, { color: colors.primaryText }]} maxFontSizeMultiplier={1.5}>Create</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* New DM Modal */}
      <Modal visible={showNewDM} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setShowNewDM(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: colors.modalBg }]} accessibilityViewIsModal>
            <Text style={[styles.modalTitle, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.6}>New Message</Text>
            <Text style={[styles.modalLabel, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>Select members</Text>
            <FlatList
              data={members}
              keyExtractor={(item) => item.userId}
              style={styles.memberList}
              renderItem={({ item }) => {
                const selected = selectedMemberIds.includes(item.userId);
                return (
                  <TouchableOpacity
                    style={[styles.memberRow, selected && { backgroundColor: colors.bgTertiary }]}
                    onPress={() => toggleMember(item.userId)}
                    activeOpacity={0.6}
                  >
                    <View style={[styles.memberAvatar, { backgroundColor: colors.primary }]}>
                      <Text style={[styles.memberAvatarText, { color: colors.primaryText }]} maxFontSizeMultiplier={1.2}>
                        {(item.user?.displayName || '?').charAt(0).toUpperCase()}
                      </Text>
                    </View>
                    <Text style={[styles.memberName, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.5}>
                      {item.user?.displayName || 'Unknown'}
                    </Text>
                    {selected && (
                      <Text style={[styles.selectedCheck, { color: colors.primary }]} maxFontSizeMultiplier={1.2}>{'\u2713'}</Text>
                    )}
                  </TouchableOpacity>
                );
              }}
              ListEmptyComponent={membersLoading ? (
                <ActivityIndicator style={{ padding: 20 }} color={colors.primary} />
              ) : (
                <View style={{ padding: 20, alignItems: 'center' }}>
                  <Ionicons name="people-outline" size={32} color={colors.textSecondary} style={{ marginBottom: 8 }} />
                  <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '600', marginBottom: 4 }} maxFontSizeMultiplier={1.5}>No other members yet</Text>
                  <Text style={{ color: colors.textSecondary, fontSize: 13, textAlign: 'center', marginBottom: 12 }} maxFontSizeMultiplier={1.5}>
                    Invite your bandmates to start a conversation.
                  </Text>
                  <TouchableOpacity
                    onPress={() => { setShowNewDM(false); setSelectedMemberIds([]); navigation.navigate('Invite', { workspaceId }); }}
                    style={{ minHeight: MIN_TOUCH_TARGET, justifyContent: 'center', paddingHorizontal: 16 }}
                    accessibilityRole="button"
                    accessibilityLabel="Invite people"
                  >
                    <Text style={{ color: colors.primary, fontSize: 15, fontWeight: '600' }} maxFontSizeMultiplier={1.5}>Invite People</Text>
                  </TouchableOpacity>
                </View>
              )}
            />
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: colors.bgTertiary }]}
                onPress={() => { setShowNewDM(false); setSelectedMemberIds([]); }}
                disabled={creating}
              >
                <Text style={[styles.modalButtonText, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.5}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: colors.primary }]}
                onPress={handleCreateDM}
                disabled={creating || selectedMemberIds.length === 0}
              >
                {creating ? (
                  <ActivityIndicator color={colors.primaryText} size="small" />
                ) : (
                  <Text style={[styles.modalButtonTextWhite, { color: colors.primaryText }]} maxFontSizeMultiplier={1.5}>Start</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <ActionSheet
        visible={showChannelActions}
        title={selectedChannel ? `#${selectedChannel.name}` : undefined}
        actions={[
          {
            label: selectedChannel?.starred ? 'Unstar Channel' : 'Star Channel',
            onPress: handleToggleStar,
          },
        ]}
        onClose={() => { setShowChannelActions(false); setSelectedChannel(null); }}
      />

      <ActionSheet
        visible={showGroupActions}
        title={selectedGroup?.name}
        actions={[
          { label: 'Rename Section', onPress: openGroupRenameModal },
          { label: 'Delete Section', destructive: true, onPress: handleDeleteGroup },
        ]}
        onClose={() => { setShowGroupActions(false); setSelectedGroup(null); }}
      />

      {/* Per-group sort-mode picker. Prefixes the current selection with a
          checkmark (U+2713) so it's visible inside the native iOS UIAlertController
          where we can't pass icons. Fires a selection haptic on pick. */}
      <ActionSheet
        visible={!!sortPickerGroup}
        title={sortPickerGroup ? `Sort ${sortPickerGroup.name}` : ''}
        actions={['ASC', 'DESC', 'CUSTOM'].map((mode) => {
          const current = sortPickerGroup ? (groupSorts[sortPickerGroup.id] || 'ASC') : null;
          const isCurrent = current === mode;
          return {
            label: isCurrent ? `✓  ${SORT_LABELS[mode]}` : `   ${SORT_LABELS[mode]}`,
            onPress: () => {
              if (!sortPickerGroup) return;
              if (!isCurrent) selectionFeedback();
              setGroupSort(workspaceId, sortPickerGroup.id, mode);
              setGroupSorts((prev) => ({ ...prev, [sortPickerGroup.id]: mode }));
            },
          };
        })}
        onClose={() => setSortPickerGroup(null)}
      />

      {/* Group Create/Edit Modal */}
      <Modal visible={showGroupModal} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setShowGroupModal(false)}>
        <KeyboardAvoidingView style={styles.modalOverlay} behavior="padding">
          <View style={[styles.modalContent, { backgroundColor: colors.modalBg }]} accessibilityViewIsModal>
            <Text style={[styles.modalTitle, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.6}>
              {editingGroup ? 'Rename Section' : 'New Section'}
            </Text>
            <Text style={[styles.modalLabel, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>Section Name</Text>
            <TextInput
              style={[styles.modalInput, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]}
              placeholder="e.g., Projects"
              placeholderTextColor={colors.textSecondary}
              value={groupName}
              onChangeText={setGroupName}
              autoFocus
              autoCapitalize="words"
              editable={!savingGroup}
            />
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: colors.bgTertiary }]}
                onPress={() => { setShowGroupModal(false); setGroupName(''); setEditingGroup(null); }}
                disabled={savingGroup}
              >
                <Text style={[styles.modalButtonText, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.5}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: colors.primary }]}
                onPress={editingGroup ? handleRenameGroup : handleCreateGroup}
                disabled={savingGroup || !groupName.trim()}
              >
                {savingGroup ? (
                  <ActivityIndicator color={colors.primaryText} size="small" />
                ) : (
                  <Text style={[styles.modalButtonTextWhite, { color: colors.primaryText }]} maxFontSizeMultiplier={1.5}>{editingGroup ? 'Save' : 'Create'}</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Workspace Switcher */}
      <WorkspaceSwitcher
        visible={showWorkspaceSwitcher}
        currentWorkspace={workspace || { id: workspaceId, name: workspaceName }}
        workspaces={allWorkspaces}
        onSelect={(ws) => {
          setShowWorkspaceSwitcher(false);
          // Use replace to create fresh screen instance with new workspace
          navigation.replace('Workspace', { id: ws.id, name: ws.name });
        }}
        onManageAll={() => {
          setShowWorkspaceSwitcher(false);
          // popTo, not navigate: navigate pushed a second workspace list on
          // top of the stack, so Back from it returned to this workspace.
          navigation.popTo('WorkspaceList', { showList: true });
        }}
        onClose={() => setShowWorkspaceSwitcher(false)}
      />

    </SafeAreaView>
  );

  // ──────────────────────────────────────────────────────────────────
  // iPad landscape: master/detail split layout.
  // Phone / Android / iPad portrait fall through to the default return
  // below and see the same `channelListContent` they always have.
  // ──────────────────────────────────────────────────────────────────
  if (isSplitView) {
    return (
      <SplitLayout
        sidebarWidth={sidebarWidth || 380}
        left={channelListContent}
        right={(
          <ChannelPaneHost
            channel={splitActiveChannel}
            workspaceId={workspaceId}
            parentNavigation={navigation}
            onSwitchChannel={setSplitActiveChannel}
          />
        )}
      />
    );
  }

  return channelListContent;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  tabletContainer: {
    alignItems: 'center',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  listContent: {
    paddingBottom: 20,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingRight: 20,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 6,
  },
  collapseIcon: {
    marginRight: 6,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  // HIG 44pt / Material 48dp minimum. Replaces the old `addButton` which
  // was a single-glyph touchable with only hitSlop padding (effective
  // ~22pt tap target — below spec on both platforms).
  headerButton: {
    minWidth: MIN_TOUCH_TARGET,
    minHeight: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  // Modal styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    padding: 24,
  },
  modalContent: {
    borderRadius: 12,
    padding: 24,
    maxHeight: '70%',
    maxWidth: 500,
    width: '100%',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 20,
  },
  modalLabel: {
    fontSize: 14,
    fontWeight: '500',
    marginBottom: 6,
  },
  modalInput: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    marginBottom: 16,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 4,
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  checkmark: {
    fontSize: 14,
    fontWeight: '700',
  },
  checkboxLabel: {
    fontSize: 15,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
  },
  modalButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  modalButtonText: {
    fontSize: 15,
    fontWeight: '600',
  },
  modalButtonTextWhite: {
    fontSize: 15,
    fontWeight: '600',
    color: '#ffffff',
  },
  memberList: {
    maxHeight: 250,
    marginBottom: 16,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 8,
  },
  memberAvatar: {
    width: 32,
    height: 32,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  memberAvatarText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  memberName: {
    fontSize: 15,
    flex: 1,
  },
  selectedCheck: {
    fontSize: 18,
    fontWeight: '700',
  },
  // Band categories
  bandCategoryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    marginTop: 4,
  },
  bandCategoryIcon: {
    fontSize: 14,
    width: 24,
    textAlign: 'center',
  },
  bandCategoryLabel: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    flex: 1,
  },
  bandCategoryArrow: {
    fontSize: 10,
  },
  // Band items
  bandItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 28,
    minHeight: 48,
  },
  bandItemIcon: {
    fontSize: 16,
    width: 28,
    textAlign: 'center',
  },
  bandItemLabel: {
    fontSize: 15,
    flex: 1,
  },
  bandItemArrow: {
    fontSize: 22,
    fontWeight: '300',
  },
  bandItemLabelWaiting: {
    fontWeight: '700',
  },
  waitingBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    marginRight: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ef4444',
  },
  waitingBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#fff',
  },
  stickyHeader: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingBottom: 4,
  },
  quickLinksToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 4,
  },
  nextGigBanner: {
    marginHorizontal: 12,
    marginTop: 12,
    marginBottom: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  nextGigRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  nextGigIcon: {
    fontSize: 14,
  },
  nextGigTitle: {
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  nextGigMeta: {
    fontSize: 12,
    marginTop: 2,
    marginLeft: 20,
  },
  nextGigNotes: {
    fontSize: 11,
    marginTop: 3,
    marginLeft: 20,
    fontStyle: 'italic',
    opacity: 0.8,
  },
  calendarShortcut: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    gap: 8,
    minHeight: 48,
  },
  calendarShortcutIcon: {
    fontSize: 16,
  },
  calendarShortcutLabel: {
    fontSize: 15,
    fontWeight: '600',
    flex: 1,
  },
});
