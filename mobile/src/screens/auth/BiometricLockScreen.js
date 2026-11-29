import { useState, useEffect, useCallback } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Image, ActivityIndicator, Keyboard, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as LocalAuthentication from 'expo-local-authentication';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useLayout } from '../../hooks/useLayout';

export default function BiometricLockScreen() {
  const { unlockApp, logout } = useAuth()
  const { isTablet } = useLayout();
  const { colors } = useTheme();
  const [authenticating, setAuthenticating] = useState(false);
  const [failed, setFailed] = useState(false);

  const authenticate = useCallback(async () => {
    setAuthenticating(true);
    setFailed(false);
    try {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Unlock BandChat',
        // Device fallback on: when Face ID / fingerprint fails or is
        // unavailable, the system offers the phone's own passcode / PIN /
        // pattern, as it does for the lock screen. Without it the only way
        // past a failed scan was signing out.
        fallbackLabel: 'Use Passcode',
        disableDeviceFallback: false,
        cancelLabel: 'Cancel',
      });
      if (result.success) {
        unlockApp();
      } else {
        setFailed(true);
      }
    } catch {
      setFailed(true);
    } finally {
      setAuthenticating(false);
    }
  }, [unlockApp]);

  // The keyboard lives in its own window above the app — if the user was
  // mid-message when the app locked, it would stay up over the lock screen.
  useEffect(() => {
    Keyboard.dismiss();
  }, []);

  // "Sign In with Password" is a sign-out (there is no in-place password unlock), and
  // signing out clears this device's offline data — so say so and confirm.
  const confirmUsePassword = useCallback(() => {
    Alert.alert(
      'Sign out to use your password?',
      'You will be signed out of BandChat on this device and will need to sign in again with your password.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Sign Out', style: 'destructive', onPress: logout },
      ],
    );
  }, [logout]);

  useEffect(() => {
    // Small delay so the screen renders before the biometric prompt
    const timer = setTimeout(authenticate, 300);
    return () => clearTimeout(timer);
  }, [authenticate]);

  return (
    // The overlay must always cover the whole window — it's what hides the app
    // while locked. Only the inner content is width-capped on tablets (capping
    // the absolute-filled container itself pinned it to the left at 500dp and
    // left the rest of the app visible and tappable).
    <SafeAreaView style={[styles.container, { backgroundColor: colors.bgPrimary }]} accessibilityViewIsModal>
      <View style={[styles.content, isTablet && styles.tabletContent]}>
        <Image
          source={require('../../../assets/icon.png')}
          style={styles.icon}
          accessibilityLabel="BandChat icon"
        />
        <Text
          style={[styles.title, { color: colors.textPrimary }]}
          accessibilityRole="header"
          maxFontSizeMultiplier={1.5}
        >
          Unlock BandChat
        </Text>
        <Text
          style={[styles.subtitle, { color: colors.textSecondary }]}
          accessibilityLiveRegion={failed ? 'assertive' : 'polite'}
          maxFontSizeMultiplier={1.6}
        >
          {authenticating ? 'Authenticating...' : failed ? 'Authentication failed' : 'Tap below to unlock'}
        </Text>

        {authenticating && (
          <ActivityIndicator size="large" color={colors.primary} style={styles.spinner} />
        )}

        {failed && (
          <TouchableOpacity
            style={[styles.retryButton, { backgroundColor: colors.primary }]}
            onPress={authenticate}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Try again"
          >
            <Text style={[styles.retryButtonText, { color: colors.primaryText }]} maxFontSizeMultiplier={1.4}>Try Again</Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          style={[styles.fallbackButton, { borderColor: colors.border }]}
          onPress={confirmUsePassword}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Sign out and use your BandChat password instead"
        >
          <Text
            style={[styles.fallbackButtonText, { color: colors.textSecondary }]}
            maxFontSizeMultiplier={1.4}
          >
            Sign In with Password
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 9999,
  },
  tabletContent: { maxWidth: 500, width: '100%' },
  content: {
    alignItems: 'center',
    paddingHorizontal: 40,
  },
  icon: {
    width: 80,
    height: 80,
    borderRadius: 18,
    marginBottom: 24,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 15,
    marginBottom: 32,
  },
  spinner: {
    marginBottom: 24,
  },
  retryButton: {
    paddingVertical: 14,
    paddingHorizontal: 48,
    borderRadius: 10,
    marginBottom: 16,
  },
  retryButtonText: {
    fontSize: 16,
    fontWeight: '600',
  },
  fallbackButton: {
    paddingVertical: 12,
    paddingHorizontal: 32,
    borderRadius: 10,
    borderWidth: 1,
    marginTop: 8,
  },
  fallbackButtonText: {
    fontSize: 15,
    fontWeight: '500',
  },
});
