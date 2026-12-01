import 'react-native-gesture-handler';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Text, TextInput, Platform, UIManager } from 'react-native';
import * as ScreenOrientation from 'expo-screen-orientation';
import { isLargeScreenDevice } from './src/utils/isLargeScreenDevice';

// Enable LayoutAnimation on Android
if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

// Lock phones to portrait at runtime; let tablets and foldables rotate.
// We can't do this via app.config.js `orientation` because:
//   (1) it's not per-device-type, and
//   (2) Android 16 force-ignores manifest-level screenOrientation on large
//       screens regardless of what we set, and Google Play flags it as a
//       recommended action.
//
// Screens that want rotation on phones too (e.g. the full-screen image
// viewer, ImageViewer.js) temporarily lift this lock while they're open and
// restore it on close — see isLargeScreenDevice.js for the shared heuristic.
//
// Fire-and-forget — lockAsync resolves quickly and any failure (e.g. no
// permission on a managed environment) is logged but never blocks startup.
(() => {
  if (isLargeScreenDevice()) return;
  ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch((err) => {
    if (__DEV__) console.warn('Failed to lock orientation:', err?.message);
  });
})();

// Support Dynamic Type / Android font scaling up to 2.0× to cover Android's
// highest accessibility levels (Pixel/Samsung) and iOS AX3/AX5 sizes.
if (Text.defaultProps == null) Text.defaultProps = {};
Text.defaultProps.maxFontSizeMultiplier = 2.0;
if (TextInput.defaultProps == null) TextInput.defaultProps = {};
TextInput.defaultProps.maxFontSizeMultiplier = 2.0;
import { getUiString, getUiState } from './src/services/storage';
import { StatusBar } from 'expo-status-bar';
import * as NavigationBar from 'expo-navigation-bar';
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import * as QuickActions from 'expo-quick-actions';
import { ShareIntentProvider, useShareIntent } from 'expo-share-intent';
import { ThemeProvider, useTheme } from './src/context/ThemeContext';
import { AuthProvider } from './src/context/AuthContext';
import { DatabaseProvider } from './src/context/DatabaseContext';
import { SocketProvider } from './src/context/SocketContext';
import { ToastProvider } from './src/context/ToastContext';
import RootNavigator from './src/navigation/RootNavigator';
import ErrorBoundary from './src/components/ErrorBoundary';
import OfflineBanner from './src/components/OfflineBanner';
import WhatsNewModal from './src/components/WhatsNewModal';
import userPreferences from './src/services/userPreferences';
import { useAuth } from './src/context/AuthContext';
import { useSocket } from './src/context/SocketContext';
import notificationService from './src/services/notifications';
import api from './src/services/api';
import { updateWidgetGigData } from './src/services/widgetService';

// Routes rendered with headerShown: false (AuthStack + AppStack). Live Mode and
// Lyrics hide the status bar themselves (Lyrics is listed so the style is
// still right during its fade transition).
const HEADERLESS_ROUTES = new Set([
  'Login', 'Signup', 'ForgotPassword',
  'WorkspaceList', 'OnboardingWizard', 'ShareReceive', 'Lyrics',
]);

// Validate UUID format (v4 UUIDs used by the app)
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isValidUUID = (str) => str && UUID_REGEX.test(str);

// Invite codes are 10-char base64url strings (e.g. RJ4IQFLS0A)
const INVITE_CODE_REGEX = /^[A-Z0-9_-]{4,20}$/i;
const isValidInviteCode = (str) => str && INVITE_CODE_REGEX.test(str);

// Prepare channel data for navigation (resolve DM display names)
async function prepareChannelForNav(channel) {
  if (!channel.isDirect) return channel;
  // Get current user ID from stored auth data. getUiState parses JSON and
  // swallows storage errors — falls back to null and the DM-name resolution
  // below handles that gracefully.
  const userData = await getUiState('user');
  const userId = userData?.id || null;
  const otherMembers = (channel.members || [])
    .filter(m => m.user?.id !== userId)
    .map(m => m.user);
  const displayName = otherMembers.length > 0
    ? otherMembers.map(m => m?.displayName || 'Unknown').join(', ')
    : 'Direct Message';
  return { ...channel, isDM: true, displayName, otherMembers };
}

// Every supported link is validated and routed here — NavigationContainer is
// deliberately given no `linking` prop (see AppContent). `canNavigate` is
// re-checked before the delayed second navigation so it can't land after the
// app has locked or signed out in the meantime.
const INVITE_LINK_RE = /^(bandchat:\/\/\/?|https:\/\/bandchat\.vercel\.app\/)(invite|join)\/[^/?#]+/;

function handleDeepLink(url, navigationRef, canNavigate = () => true) {
  if (!url || !navigationRef.current) return;
  try {
    const parsed = new URL(url);
    // Accept our custom protocol or HTTPS from our web domain
    const isCustomScheme = parsed.protocol === 'bandchat:';
    const isWebLink = parsed.protocol === 'https:' && parsed.hostname === 'bandchat.vercel.app';
    if (!isCustomScheme && !isWebLink) return;

    // Sanitize and split path
    const parts = parsed.pathname.replace(/^\/+/, '').split('/').filter(Boolean);
    // Limit path depth to prevent abuse
    if (parts.length > 4) return;

    if (parts[0] === 'workspace' && parts[1]) {
      // Validate workspace ID is a proper UUID
      if (!isValidUUID(parts[1])) {
        console.warn('Invalid workspace ID in deep link:', parts[1]);
        return;
      }

      if (parts[2] === 'channel' && parts[3]) {
        // Validate channel ID is a proper UUID
        if (!isValidUUID(parts[3])) {
          console.warn('Invalid channel ID in deep link:', parts[3]);
          return;
        }
        // workspace/:wid/channel/:cid
        navigationRef.current.navigate('Workspace', { id: parts[1] });
        api.getChannel(parts[3]).then(async (channel) => {
          const channelData = await prepareChannelForNav(channel);
          setTimeout(() => {
            if (!canNavigate()) return;
            navigationRef.current.navigate('Channel', { channel: channelData, workspaceId: parts[1] });
          }, Platform.OS === 'android' ? 500 : 300);
        }).catch(() => {});
      } else {
        // workspace/:id
        navigationRef.current.navigate('Workspace', { id: parts[1] });
      }
    } else if (parts[0] === 'gig' && parts[1]) {
      // gig/:gigId?ws=:workspaceId (from widget deep links)
      if (!isValidUUID(parts[1])) return;
      const workspaceId = parsed.searchParams?.get('ws');
      if (workspaceId && isValidUUID(workspaceId)) {
        navigationRef.current.navigate('Workspace', { id: workspaceId });
        setTimeout(() => {
          if (!canNavigate()) return;
          navigationRef.current.navigate('GigDetail', { gigId: parts[1], workspaceId });
        }, Platform.OS === 'android' ? 500 : 300);
      }
    } else if ((parts[0] === 'invite' || parts[0] === 'join') && parts[1]) {
      // Validate invite code format
      if (!isValidInviteCode(parts[1])) {
        console.warn('Invalid invite code in deep link:', parts[1]);
        return;
      }
      // invite/:code or join/:code (web uses /join/, custom scheme uses /invite/)
      navigationRef.current.navigate('WorkspaceList', { inviteCode: parts[1] });
    }
  } catch (error) {
    console.warn('Failed to parse deep link:', error.message);
  }
}

// Run a queued/gated navigation action. Actions may be async; a failure in
// one must neither surface as an unhandled rejection nor stop the others.
function runGatedAction(action) {
  try {
    const result = action();
    if (result && typeof result.catch === 'function') result.catch(() => {});
  } catch {
    // Navigation is best-effort
  }
}

/**
 * Loads user preferences from the server when the user becomes authenticated
 * and applies remote patches arriving on the socket. Renders nothing —
 * mounts next to RootNavigator so it sits inside Auth + Socket providers.
 *
 * Legacy migration: when the server returns an empty prefs blob (first
 * launch of the sync feature), this gathers the user's pre-existing local
 * storage values into a single patch and PUTs them up. Workspace-scoped
 * legacy values (sidebar collapse, channel sort) are migrated lazily in
 * their respective consumers — they're keyed by workspaceId and we don't
 * always know which workspaces the user has at this point.
 */
function PreferencesSync() {
  const { user } = useAuth();
  const { socket } = useSocket();

  useEffect(() => {
    if (!user) {
      userPreferences.clear();
      return;
    }
    const legacyMigrate = async () => {
      // mode/theme/density/biometricPromptShown were written with setUiString
      // (raw strings, e.g. "dark") — read them with getUiString. workspaceThemes
      // and blockedDomains were written with setUiState (JSON-encoded objects/
      // arrays) — read those with getUiState. Mixing these up means
      // JSON.parse('dark') throws and the value silently comes back null.
      const [mode, theme, density, workspaceThemes, blockedDomains, biometricPromptShown] = await Promise.all([
        getUiString('bandchat-mode').catch(() => null),
        getUiString('bandchat-theme').catch(() => null),
        getUiString('bandchat-density').catch(() => null),
        getUiState('bandchat-workspace-themes').catch(() => null),
        getUiState('bandchat_blocked_preview_domains').catch(() => null),
        getUiString('biometricPromptShown').catch(() => null),
      ]);
      const patch = {};
      const themePatch = {};
      if (typeof mode === 'string') themePatch.mode = mode;
      if (typeof theme === 'string') themePatch.global = theme;
      if (typeof density === 'string') themePatch.density = density;
      if (workspaceThemes && typeof workspaceThemes === 'object' && !Array.isArray(workspaceThemes)) {
        themePatch.workspaceThemes = workspaceThemes;
      }
      if (Object.keys(themePatch).length > 0) patch.theme = themePatch;
      if (Array.isArray(blockedDomains)) {
        patch.messages = { blockedPreviewDomains: blockedDomains };
      }
      if (biometricPromptShown === 'true') {
        patch.auth = { biometricPromptShown: true };
      }
      return patch;
    };
    userPreferences.load(legacyMigrate);
  }, [user]);

  // Real-time sync: when another device PUTs a patch the server broadcasts
  // it to all of this user's sockets. We dedupe self-sent patches inside
  // applyRemotePatch so we don't bounce our own writes.
  useEffect(() => {
    if (!socket) return;
    const handler = ({ patch }) => userPreferences.applyRemotePatch(patch);
    socket.on('preferences:updated', handler);
    return () => socket.off('preferences:updated', handler);
  }, [socket]);

  return null;
}

function AppContent() {
  const navigationRef = useRef(null);
  const { mode, colors } = useTheme();
  const { hasShareIntent, shareIntent } = useShareIntent();

  const { isLocked, loading: authLoading, isAuthenticated, user } = useAuth();
  const userId = user?.id || null;

  // ── Lock gate ──────────────────────────────────────────────────────────
  // Nothing from outside the app (share intent, deep link, notification tap,
  // app-icon quick action) may navigate while the biometric lock is up or
  // while auth is still being restored on a cold start — otherwise someone
  // holding the locked phone could share a photo into it and land on the
  // ShareReceive screen (workspaces, channels, send) without unlocking.
  // Blocked actions are queued and replayed once the gate opens; they are
  // dropped if it opens to a signed-out app.
  const navBlocked = authLoading || isLocked;
  const gateRef = useRef({ blocked: true, authed: false });
  gateRef.current = { blocked: navBlocked, authed: isAuthenticated };
  const pendingActionsRef = useRef([]);
  // An invite link opened while signed out. Everything else from outside is
  // dropped when the gate opens to a signed-out app, but an invite is very
  // often tapped by someone who has only just installed — it has to survive
  // login / signup or they land in an empty app with the code gone.
  const pendingInviteUrlRef = useRef(null);

  useEffect(() => {
    if (navBlocked || !isAuthenticated || !pendingInviteUrlRef.current) return undefined;
    const url = pendingInviteUrlRef.current;
    pendingInviteUrlRef.current = null;
    const timer = setTimeout(() => {
      if (gateRef.current.blocked || !gateRef.current.authed) return;
      handleDeepLink(url, navigationRef);
    }, 150);
    return () => clearTimeout(timer);
  }, [navBlocked, isAuthenticated]);

  const canNavigate = useCallback(() => (
    !gateRef.current.blocked && gateRef.current.authed && !!navigationRef.current
  ), []);

  const runWhenUnlocked = useCallback((action) => {
    if (gateRef.current.blocked) {
      // Keep only the most recent few — replaying a long backlog of
      // navigations would just thrash the stack.
      pendingActionsRef.current = [...pendingActionsRef.current, action].slice(-3);
      return;
    }
    if (!gateRef.current.authed) return;
    runGatedAction(action);
  }, []);

  useEffect(() => {
    if (navBlocked) return undefined;
    const actions = pendingActionsRef.current;
    pendingActionsRef.current = [];
    if (!isAuthenticated || actions.length === 0) return undefined;
    // Short delay so the navigator is mounted (cold start) and the lock
    // overlay is gone before navigating.
    let ran = false;
    const timer = setTimeout(() => {
      ran = true;
      if (gateRef.current.blocked) {
        // Locked again in the meantime — keep them for the next unlock.
        pendingActionsRef.current = [...actions, ...pendingActionsRef.current].slice(-3);
        return;
      }
      if (!gateRef.current.authed) return;
      actions.forEach(runGatedAction);
    }, 150);
    return () => {
      if (ran) return;
      clearTimeout(timer);
      pendingActionsRef.current = [...actions, ...pendingActionsRef.current].slice(-3);
    };
  }, [navBlocked, isAuthenticated]);
  // Screens with no navigation header draw their own bgPrimary behind the
  // status bar, so the icon style must follow the page background there —
  // following the (sidebar-coloured) header gave white-on-white icons on
  // light themes.
  const [headerlessRoute, setHeaderlessRoute] = useState(true);
  const syncHeaderlessRoute = () => {
    const name = navigationRef.current?.getCurrentRoute?.()?.name;
    setHeaderlessRoute(!name || HEADERLESS_ROUTES.has(name));
  };
  // The signed-out screens (Login / Signup / Forgot Password) are headerless
  // too, but their page background is the theme's sidebar colour, not the
  // light/dark page background — so they follow the header rule. Treating
  // them like other headerless routes put dark icons on a dark page in light
  // mode.
  const statusBarStyle = (isAuthenticated && (headerlessRoute || isLocked))
    ? (mode === 'dark' ? 'light' : 'dark')
    : (colors.isLightHeader ? 'dark' : 'light');

  // Android navigation bar icons follow the theme. (Its background colour
  // can't be set under edge-to-edge — the app draws behind it.)
  useEffect(() => {
    if (Platform.OS === 'android') {
      NavigationBar.setButtonStyleAsync(mode === 'dark' ? 'light' : 'dark').catch(() => {});
    }
  }, [mode]);

  // Handle share intent - navigate to ShareReceive screen. Gated on the lock:
  // the effect re-runs when the gate opens (unlock / auth restored / sign-in),
  // which is what replays a share that arrived while locked. The ref stops a
  // later lock→unlock cycle from opening ShareReceive a second time for the
  // same intent.
  const handledShareIntentRef = useRef(null);
  useEffect(() => {
    if (!hasShareIntent || !(shareIntent?.files?.length > 0)) return undefined;
    if (navBlocked || !isAuthenticated) return undefined;
    if (handledShareIntentRef.current === shareIntent) return undefined;
    // Small delay to ensure navigation is ready
    const timer = setTimeout(() => {
      if (!canNavigate()) return;
      handledShareIntentRef.current = shareIntent;
      navigationRef.current.navigate('ShareReceive');
    }, 100);
    return () => clearTimeout(timer);
  }, [hasShareIntent, shareIntent, navBlocked, isAuthenticated, canNavigate]);

  // Push registration: once per successful sign-in (user id null → value),
  // which also covers a session restored on cold start and logout → login as
  // someone else. It used to run once at mount — before login, so the Android
  // 13 permission prompt appeared over the Login screen, the token POST went
  // out unauthenticated, and a user who then signed in got no pushes until
  // the next cold start.
  //
  // History (v1.06.75 → v1.06.81): registering on auth change *plus* on every
  // foreground caused severe UI lag on devices and was reverted. This version
  // stays clear of that: it keys on the id (a primitive — updateUser() and
  // retryAuth() don't re-trigger it), is fire-and-forget (no auth call awaits
  // it), waits a beat so it doesn't compete with the post-login transition,
  // there is no foreground/AppState trigger, and register() itself returns
  // the in-flight promise instead of starting a second run.
  useEffect(() => {
    if (!userId) return undefined;
    const timer = setTimeout(() => {
      notificationService.register(userId);
    }, 1000);
    return () => clearTimeout(timer);
  }, [userId]);

  useEffect(() => {
    // Android notification channels are created at launch, independent of
    // sign-in and of the permission prompt.
    notificationService.ensureAndroidChannels();
    notificationService.listen((data) => runWhenUnlocked(async () => {
      // Handle notification tap — navigate to workspace/channel if data provided
      if (data?.workspaceId && data?.channelId && navigationRef.current) {
        // Sync badge with server after tapping notification (iOS HIG: badge = actual unread)
        notificationService.syncBadgeWithServer();

        // Thread-reply notifications include &thread=<parentId> in the URL
        // so we can deep-link the user into the thread view, not just the
        // channel. Without this, tapping a thread-reply notification lands
        // the user in the channel and they can't see the reply (which lives
        // nested in a thread). Parse it out and pass through to ChannelScreen
        // which auto-opens the thread on mount.
        let openThreadId = null;
        if (data.url) {
          try {
            const u = new URL(data.url, 'https://placeholder');
            openThreadId = u.searchParams.get('thread') || null;
          } catch { /* malformed url, no-op */ }
        }

        navigationRef.current.navigate('Workspace', { id: data.workspaceId, name: data.workspaceName || 'Workspace' });
        try {
          const channel = await api.getChannel(data.channelId);
          const channelData = await prepareChannelForNav(channel);
          setTimeout(() => {
            if (!canNavigate()) return;
            navigationRef.current.navigate('Channel', { channel: channelData, workspaceId: data.workspaceId, openThreadId });
          }, 300);
        } catch {
          // Fallback: stay on workspace screen
        }
      } else if (data?.workspaceId && navigationRef.current) {
        // Workspace-level pushes (new gig, announcement, poll) carry no
        // channelId — just `url: /workspace/<id>?view=calendar|announcements|polls|scheduler`.
        // They used to match nothing above, so tapping them did nothing.
        let view = null;
        if (data.url) {
          try {
            view = new URL(data.url, 'https://placeholder').searchParams.get('view');
          } catch { /* malformed url, no-op */ }
        }
        const target = { calendar: 'GigList', announcements: 'Announcements', polls: 'Polls', scheduler: 'Scheduler' }[view];
        navigationRef.current.navigate('Workspace', { id: data.workspaceId, name: data.workspaceName || 'Workspace' });
        if (target) {
          setTimeout(() => {
            if (!canNavigate()) return;
            navigationRef.current.navigate(target, { workspaceId: data.workspaceId });
          }, 300);
        }
      }
    }));

    // Sync badge with server and refresh widget when app comes to foreground
    // iOS HIG: Badge should always reflect actual server state, not just clear to 0
    // (NOTE: v1.06.75 added a notificationService.register() call here as a
    // self-healing measure for failed registrations. It was reverted in v1.06.81
    // because — in combination with a register-on-auth-change effect — it
    // produced severe UI lag on real devices. Registration is now once per
    // sign-in (effect above). Don't add a per-foreground call here without
    // first proving on-device that repeated register() calls don't block.)
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        notificationService.syncBadgeWithServer();
        updateWidgetGigData();
      }
    });

    return () => {
      notificationService.cleanup();
      subscription?.remove();
    };
  }, [runWhenUnlocked, canNavigate]);

  // Quick actions (3D Touch / long press app icon)
  useEffect(() => {
    QuickActions.setItems([
      {
        id: 'next_gig',
        title: 'Next Gig',
        icon: Platform.OS === 'ios' ? 'symbol:calendar' : 'shortcut_next_gig',
      },
      {
        id: 'new_message',
        title: 'New Message',
        icon: Platform.OS === 'ios' ? 'symbol:message' : 'shortcut_new_message',
      },
      {
        id: 'calendar',
        title: 'Calendar',
        icon: Platform.OS === 'ios' ? 'symbol:calendar.badge.clock' : 'shortcut_calendar',
      },
    ]).catch(() => {});

    const sub = QuickActions.addListener((action) => runWhenUnlocked(async () => {
      if (!navigationRef.current) return;

      const wsId = await getUiString('lastWorkspaceId');
      const wsName = await getUiString('lastWorkspaceName');
      if (!canNavigate()) return;

      if (!wsId) {
        navigationRef.current.navigate('WorkspaceList');
        return;
      }

      navigationRef.current.navigate('Workspace', { id: wsId, name: wsName || 'Workspace' });

      if (action.id === 'next_gig' || action.id === 'calendar') {
        setTimeout(() => {
          if (!canNavigate()) return;
          navigationRef.current.navigate('GigList', { workspaceId: wsId });
        }, 300);
      }
      // 'new_message' lands on workspace channel list
    }));

    return () => sub.remove();
  }, [runWhenUnlocked, canNavigate]);

  // Deep linking
  useEffect(() => {
    const open = (url) => {
      if (!url) return;
      if (!gateRef.current.authed && INVITE_LINK_RE.test(url)) {
        pendingInviteUrlRef.current = url;
        return;
      }
      runWhenUnlocked(() => handleDeepLink(url, navigationRef, canNavigate));
    };

    // Handle initial URL (app opened via deep link)
    Linking.getInitialURL().then(open).catch(() => {});

    // Handle subsequent deep links while app is open
    const sub = Linking.addEventListener('url', ({ url }) => open(url));
    return () => sub.remove();
  }, [runWhenUnlocked, canNavigate]);

  // No `linking` prop on purpose. With prefixes but no `config`, React
  // Navigation maps any `bandchat://<RouteName>?params` URL straight onto the
  // screen of that name (bandchat://ShareReceive, bandchat://Channel with no
  // params → crash), skipping both the validation in handleDeepLink and the
  // lock gate above. It never resolved a real link either — none of the
  // supported shapes (workspace/:id, gig/:id, invite/:code, …) is a route
  // name. handleDeepLink is the only deep-link entry point.
  return (
    <NavigationContainer ref={navigationRef} onReady={syncHeaderlessRoute} onStateChange={syncHeaderlessRoute}>
      {/* PreferencesSync sits outside ToastProvider — it never raises toasts,
          so re-renders of the toast tree shouldn't cause it to unmount. */}
      <PreferencesSync />
      <ToastProvider>
        <OfflineBanner />
        <RootNavigator />
        {/* Self-guards on isAuthenticated, so this is a no-op while the user
            is still on Login / Signup / BiometricLock. */}
        <WhatsNewModal />
        <StatusBar style={statusBarStyle} />
      </ToastProvider>
    </NavigationContainer>
  );
}

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      {/* Keyboard avoidance for every KeyboardAvoidingView in the app. Needed
          on Android because edge-to-edge (forced on Android 15+) stops the
          window resizing for the keyboard, including inside Modals. */}
      <KeyboardProvider>
      <ShareIntentProvider>
        <ErrorBoundary>
          <SafeAreaProvider>
            <ThemeProvider>
              <AuthProvider>
                <DatabaseProvider>
                  <SocketProvider>
                    <AppContent />
                  </SocketProvider>
                </DatabaseProvider>
              </AuthProvider>
            </ThemeProvider>
          </SafeAreaProvider>
        </ErrorBoundary>
      </ShareIntentProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}
