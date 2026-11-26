import { useEffect } from 'react';
import { View, ActivityIndicator, StyleSheet, Modal, Platform, AppState } from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import AuthStack from './AuthStack';
import AppStack from './AppStack';
import BiometricLockScreen from '../screens/auth/BiometricLockScreen';
import ErrorState from '../components/ErrorState';

export default function RootNavigator() {
  const { isAuthenticated, loading, isLocked, isOffline, retryAuth } = useAuth();
  const { colors } = useTheme();

  // Signed in, but the profile fetch failed on cold start (no network, server
  // down). The session is still valid, so this must not fall through to the
  // Login screen — that read as "you've been logged out" and offered no way
  // back in short of killing the app.
  const startedOffline = !isAuthenticated && isOffline;
  useEffect(() => {
    if (!startedOffline) return undefined;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') retryAuth();
    });
    return () => sub.remove();
  }, [startedOffline, retryAuth]);

  if (loading) {
    return (
      <View style={[styles.loading, { backgroundColor: colors.bgPrimary }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (startedOffline) {
    return (
      <View style={[styles.loading, { backgroundColor: colors.bgPrimary }]}>
        <ErrorState
          iconName="cloud-offline-outline"
          title="Can't reach BandChat"
          message="You're still signed in. Check your connection and try again."
          onRetry={retryAuth}
          retryLabel="Try Again"
        />
      </View>
    );
  }

  if (!isAuthenticated) return <AuthStack />;

  // Render AppStack always (preserves navigation state) with lock screen overlay
  return (
    <>
      <AppStack />
      {isLocked && (
        <LockOverlay>
          <BiometricLockScreen />
        </LockOverlay>
      )}
    </>
  );
}

const noop = () => {};

/**
 * Hosts the lock screen above everything else the app can present.
 *
 * A plain absolutely-filled sibling of AppStack (what this used to be) only
 * covers the navigator's own view. Native-stack modal / fullScreenModal
 * screens (ShareReceive, LiveMode, OnboardingWizard) and every RN <Modal> are
 * presented by the OS *above* that view, so they stayed visible and usable
 * while the app was "locked".
 *
 *  - iOS: FullWindowOverlay attaches its children to the window itself, over
 *    any presented view controller.
 *  - Android: native-stack screens live in the same view hierarchy (the old
 *    sibling did cover them), but RN Modals are separate Dialog windows. A
 *    Modal opened after them sits on top. Back is swallowed — the only ways
 *    out are unlocking or "Use Password".
 *
 * App.js additionally refuses to navigate (share intents, deep links,
 * notification taps, quick actions) while locked, and replays after unlock.
 */
function LockOverlay({ children }) {
  if (Platform.OS === 'ios') {
    return <FullWindowOverlay>{children}</FullWindowOverlay>;
  }
  return (
    <Modal
      visible
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={noop}
    >
      {children}
    </Modal>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
