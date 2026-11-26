import { createContext, useContext, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Platform, AppState, Alert } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import Constants from 'expo-constants';
import Purchases from 'react-native-purchases';
import api from '../services/api';
import storage, {
  getUiString, setUiString, removeUiState,
  clearOfflineQueue, isFreshInstall, markInstallSeen,
} from '../services/storage';
import userPreferences from '../services/userPreferences';
import { notificationService } from '../services/notifications';
import { clearLinkPreviewCache } from '../components/LinkPreview';
import { updateWidgetGigData, clearWidgetData } from '../services/widgetService';
import { deleteDatabase } from '../services/database';

const AuthContext = createContext(null);

const BIOMETRIC_ENABLED_KEY = 'biometricEnabled';
const BIOMETRIC_PROMPT_SHOWN_KEY = 'biometricPromptShown';
const BACKGROUND_LOCK_DELAY_MS = 5 * 60 * 1000; // 5 minutes
// Id of the last account signed in on this device. Lets the purge below find
// that account's database when the session dies before `user` is ever set in
// this launch (the usual way a session expires: cold start, refresh rejected).
const LAST_USER_ID_KEY = 'lastUserId';

/**
 * Remove everything the signed-out account left on this device. Called from
 * logout (which account deletion goes through) and from session expiry.
 *
 *  - the per-user SQLite database (cached messages/channels/songs/gigs/members
 *    and the pending sync queue) — closed, then deleted
 *  - the offline text-message queue (also scoped per user in storage.js, so a
 *    leftover could never be sent under another account anyway)
 *  - the "last workspace" shortcut keys used by the app-icon quick actions
 *  - the iOS widget's next-gig payload
 *  - delivered notifications and the badge
 *  - the in-memory link-preview cache
 *
 * Deliberate trade-off: messages typed offline and not yet sent are discarded
 * along with the rest. Every step is best-effort and never throws.
 */
async function purgeLocalUserData(userId) {
  clearWidgetData();
  clearLinkPreviewCache();
  const id = userId || await getUiString(LAST_USER_ID_KEY);
  await Promise.allSettled([
    deleteDatabase(id),
    clearOfflineQueue(id),
    removeUiState('lastWorkspaceId'),
    removeUiState('lastWorkspaceName'),
    removeUiState(LAST_USER_ID_KEY),
    notificationService.dismissAllDelivered(),
  ]);
}

const configureRevenueCat = async (userId) => {
  try {
    const apiKey = Platform.OS === 'ios'
      ? Constants.expoConfig?.extra?.revenueCatApiKeyIos
      : Constants.expoConfig?.extra?.revenueCatApiKeyAndroid;
    if (!apiKey) return;
    Purchases.configure({ apiKey, appUserID: userId });
  } catch (err) {
    console.warn('RevenueCat configure failed:', err.message);
  }
};

async function checkBiometricAvailable() {
  try {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    if (!hasHardware) return false;
    const isEnrolled = await LocalAuthentication.isEnrolledAsync();
    return isEnrolled;
  } catch {
    return false;
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isOffline, setIsOffline] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const [biometricEnabled, setBiometricEnabledState] = useState(false);
  const initAttempted = useRef(false);
  const backgroundTimestamp = useRef(null);
  const appState = useRef(AppState.currentState);
  // Current user id for the once-registered callbacks below (logout,
  // onSessionExpired), which can't see `user` through their closures.
  const userIdRef = useRef(null);
  userIdRef.current = user?.id || null;

  // Remember who is signed in so purgeLocalUserData() can find their local
  // database even when a later launch never gets as far as loading the user.
  useEffect(() => {
    if (user?.id) setUiString(LAST_USER_ID_KEY, user.id);
  }, [user?.id]);

  useEffect(() => {
    // Prevent double initialization
    if (initAttempted.current) return;
    initAttempted.current = true;

    const initAuth = async () => {
      setError(null);
      try {
        // iOS Keychain items survive an uninstall; AsyncStorage (where the
        // biometric-lock preference lives) doesn't. Without this, reinstalling
        // opened the app already signed in with the lock silently gone. On the
        // first launch of a new install, drop any tokens left in the Keychain
        // before loading them. isFreshInstall() must stay the first storage
        // call here: it tells a new install from an existing one upgrading to
        // this version by keys ThemeContext writes later in every launch, and
        // returns false on any doubt, so an upgrade is never signed out.
        const freshInstall = await isFreshInstall();
        if (freshInstall && Platform.OS === 'ios') {
          await storage.removeItem('accessToken');
          await storage.removeItem('refreshToken');
        }
        if (freshInstall) {
          // Stamp the "What's New" marker so a brand-new user isn't shown the
          // entire release history on top of onboarding. WhatsNewModal's own
          // heuristic (is `bandchat-theme` set?) can't tell: ThemeContext has
          // always written that key by the time the modal's effect runs.
          await setUiString('bandchat-last-seen-version', Constants.expoConfig?.version || '0.0.0');
        }
        markInstallSeen();

        await api.loadTokens();

        // Load biometric preference
        const bioEnabled = await getUiString(BIOMETRIC_ENABLED_KEY);
        const isBioEnabled = bioEnabled === 'true';
        setBiometricEnabledState(isBioEnabled);

        if (api.accessToken) {
          // If biometric is enabled, lock the app on cold start
          if (isBioEnabled) {
            const available = await checkBiometricAvailable();
            if (available) {
              setIsLocked(true);
            }
          }

          try {
            const userData = await api.getMe();
            setUser(userData);
            setIsOffline(false);
            await configureRevenueCat(userData.id);
            updateWidgetGigData();
          } catch (fetchError) {
            // Only wipe the session on a definitive AUTH rejection. Network,
            // timeout, or 5xx server errors must keep the tokens so the user
            // isn't kicked back to login just because the API is having a
            // bad moment — they'll retry automatically on next action.
            if (fetchError.type === 'AUTH') {
              await api.clearTokens();
              setIsLocked(false);
              setError(fetchError.message);
            } else {
              setIsOffline(true);
            }
          }
        }
      } catch (tokenError) {
        // Failed to load tokens from storage
        setError('Failed to load saved session');
      } finally {
        setLoading(false);
      }
    };

    api.onSessionExpired = () => {
      const expiredUserId = userIdRef.current;
      setUser(null);
      setError(null);
      setIsLocked(false);
      setIsOffline(false);
      api.clearTokens();
      purgeLocalUserData(expiredUserId).catch(() => {});
    };

    initAuth();
  }, []);

  // Retry auth when coming back online
  const retryAuth = useCallback(async () => {
    if (!api.accessToken) return;
    setError(null);
    setLoading(true);
    try {
      const userData = await api.getMe();
      setUser(userData);
      setIsOffline(false);
      await configureRevenueCat(userData.id);
    } catch (fetchError) {
      // Same rule as initAuth: only AUTH errors clear tokens.
      if (fetchError.type === 'AUTH') {
        await api.clearTokens();
        setIsOffline(false);
        setError(fetchError.message);
      } else {
        setIsOffline(true);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const signup = useCallback(async (email, password, displayName, turnstileToken) => {
    const data = await api.signup(email, password, displayName, turnstileToken);
    setUser(data.user);
    await configureRevenueCat(data.user.id);
    updateWidgetGigData();
    return data;
  }, []);

  /**
   * Show the biometric setup prompt.
   *
   * HIG-compliant flow (v1.07.28):
   * - Suppress only if THIS device's local flag is set — biometric
   *   enrollment is a per-device decision, so a "Not Now" recorded on
   *   another device must not silently suppress the prompt here. A new
   *   device install always gets its own chance.
   * - The "shown" flag is written ONLY from the button handlers (after the
   *   user actually answers), not before the Alert. A user who never sees
   *   or never answers the Alert (app killed mid-prompt) gets a re-prompt.
   * - Triggered only from the AppState listener below (foreground-after-idle
   *   detection: user has been backgrounded ≥5 minutes and returns), not
   *   from the login/signup flow — HIG says alerts should be tied to user
   *   intent, not app-launch heuristics.
   */
  const promptBiometricSetup = useCallback(async () => {
    try {
      const localAsked = await getUiString(BIOMETRIC_PROMPT_SHOWN_KEY);
      if (localAsked === 'true') return;

      const available = await checkBiometricAvailable();
      if (!available) return;

      const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
      const hasFaceId = types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION);
      const label = Platform.OS === 'ios'
        ? (hasFaceId ? 'Face ID' : 'Touch ID')
        : (hasFaceId ? 'Face Unlock' : 'Fingerprint');

      const markShown = async () => {
        await setUiString(BIOMETRIC_PROMPT_SHOWN_KEY, 'true');
        userPreferences.set('auth.biometricPromptShown', true);
      };

      Alert.alert(
        `Enable ${label}?`,
        `Use ${label} to quickly unlock BandChat when you return.`,
        [
          {
            text: 'Not Now',
            style: 'cancel',
            onPress: () => { markShown(); },
          },
          {
            text: 'Enable',
            onPress: async () => {
              await markShown();
              const result = await LocalAuthentication.authenticateAsync({
                promptMessage: `Confirm ${label}`,
                disableDeviceFallback: true,
                cancelLabel: 'Cancel',
              });
              if (result.success) {
                await setUiString(BIOMETRIC_ENABLED_KEY, 'true');
                setBiometricEnabledState(true);
              }
            },
          },
        ],
        { cancelable: true, onDismiss: () => { markShown(); } }
      );
    } catch {
      // Silently fail — not critical
    }
  }, []);

  // AppState listener for background → foreground: biometric lock + token
  // refresh + biometric-setup prompt. Declared after promptBiometricSetup so
  // it can be referenced in the dependency array below.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', async (nextAppState) => {
      // Record the transition synchronously. This used to be assigned at the
      // very end, after awaits (biometric check, token refresh) that can take
      // seconds on a bad network — backgrounding during one let the stale
      // 'active' overwrite 'background', and the next resume skipped the lock.
      const prevAppState = appState.current;
      appState.current = nextAppState;
      if (nextAppState === 'background') {
        if (!backgroundTimestamp.current) {
          backgroundTimestamp.current = Date.now();
        }
      } else if (nextAppState === 'active' && prevAppState === 'background') {
        // Biometric lock check
        if (user && backgroundTimestamp.current && biometricEnabled) {
          const elapsed = Date.now() - backgroundTimestamp.current;
          if (elapsed > BACKGROUND_LOCK_DELAY_MS) {
            // Lock first, verify after. The availability check is async, and
            // whatever brought the app back (a share intent, a notification
            // tap, a deep link) is handled in that same moment — locking only
            // after the await left a window where App.js saw the app as
            // unlocked and navigated. If biometrics turn out to be unavailable
            // (unenrolled since), release the lock again.
            setIsLocked(true);
            const available = await checkBiometricAvailable();
            if (!available) {
              setIsLocked(false);
            }
          }
        }
        // Biometric prompt (suggest setup): HIG says alerts should be tied
        // to user intent, not app-launch heuristics. Trigger ONLY when the
        // user has actually felt the friction — i.e. returns after being
        // backgrounded ≥5 min and biometric is NOT yet enabled.
        if (
          user &&
          !biometricEnabled &&
          backgroundTimestamp.current &&
          Date.now() - backgroundTimestamp.current > BACKGROUND_LOCK_DELAY_MS
        ) {
          promptBiometricSetup();
        }
        backgroundTimestamp.current = null;

        // Proactively refresh token when returning from background
        // This prevents stale-token 401s on the user's first action back
        if (api.accessToken && api.refreshToken) {
          try {
            if (api.isTokenExpiringSoon()) {
              await api.refreshAccessToken();
            }
          } catch {
            // Non-fatal: the normal request flow will also try to refresh
          }
        }
      }
    });

    return () => subscription.remove();
  }, [biometricEnabled, user, promptBiometricSetup]);

  // Push registration does NOT live here. A register-on-user-id-change
  // useEffect added to this provider in v1.06.75 (together with a
  // register-on-every-foreground call in App.js) caused severe device-level UI
  // lag — auth, workspace switch, and channel taps all stalled on spinners —
  // and was removed in v1.06.81. Registration now happens once per sign-in
  // from App.js (see the effect there): deferred until interactions settle,
  // never awaited by any auth call, and de-duplicated inside
  // notificationService.register(). Don't add a second trigger here, and
  // don't await register() from login/signup.

  const login = useCallback(async (email, password) => {
    const data = await api.login(email, password);
    setUser(data.user);
    await configureRevenueCat(data.user.id);
    updateWidgetGigData();
    return data;
  }, []);

  const googleLogin = useCallback(async (credential) => {
    const data = await api.googleAuth(credential);
    setUser(data.user);
    await configureRevenueCat(data.user.id);
    updateWidgetGigData();
    return data;
  }, []);

  const appleLogin = useCallback(async (identityToken, fullName) => {
    const data = await api.appleAuth(identityToken, fullName);
    setUser(data.user);
    await configureRevenueCat(data.user.id);
    return data;
  }, []);

  const logout = useCallback(async () => {
    const signedOutUserId = userIdRef.current;
    try {
      await notificationService.unregister();
      await api.logout();
      await Purchases.logOut();
    } catch (err) {
      // silently fail
    } finally {
      setUser(null);
      setIsLocked(false);
      // Also clears the link-preview cache. Awaited so callers (account
      // deletion) can rely on local data being gone when logout() resolves.
      await purgeLocalUserData(signedOutUserId);
    }
  }, []);

  const updateUser = useCallback((userData) => {
    setUser(prev => ({ ...prev, ...userData }));
  }, []);

  const unlockApp = useCallback(() => {
    setIsLocked(false);
  }, []);

  const setBiometricEnabled = useCallback(async (enabled) => {
    await setUiString(BIOMETRIC_ENABLED_KEY, enabled ? 'true' : 'false');
    setBiometricEnabledState(enabled);
  }, []);

  const clearError = useCallback(() => setError(null), []);

  const value = useMemo(() => ({
    user,
    loading,
    error,
    isOffline,
    isLocked,
    biometricEnabled,
    signup,
    login,
    googleLogin,
    appleLogin,
    logout,
    updateUser,
    retryAuth,
    clearError,
    unlockApp,
    setBiometricEnabled,
    isAuthenticated: !!user,
  }), [user, loading, error, isOffline, isLocked, biometricEnabled, signup, login, googleLogin, appleLogin, logout, updateUser, retryAuth, clearError, unlockApp, setBiometricEnabled]);

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

export default AuthContext;
