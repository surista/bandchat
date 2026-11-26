import { useState, useEffect, useRef } from 'react';
import {
  AccessibilityInfo,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Platform,
  ScrollView,
  ActivityIndicator,
  Linking,
  StyleSheet,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import * as AppleAuthentication from 'expo-apple-authentication';
import { GoogleSignin, statusCodes } from '@react-native-google-signin/google-signin';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { APP_BASE_URL } from '../../utils/constants';
import { useLayout } from '../../hooks/useLayout';
import { MIN_TOUCH_TARGET } from '../../utils/touchTarget';
import PressableRow from '../../components/PressableRow';
import TurnstileModal, { TURNSTILE_ENABLED } from '../../components/TurnstileModal';

// See LoginScreen — used to skip configure() and map the SDK's cryptic
// "GoogleService-Info.plist was not found" error to a clean user-facing
// message. The button is always shown; the build must set
// GOOGLE_IOS_CLIENT_ID / GOOGLE_CLIENT_ID for it to actually work.
const GOOGLE_SIGN_IN_AVAILABLE =
  (Platform.OS === 'ios' && !!Constants.expoConfig?.extra?.googleIosClientId) ||
  (Platform.OS === 'android' && !!Constants.expoConfig?.extra?.googleWebClientId);

export default function SignupScreen({ navigation }) {
  const { signup, googleLogin, appleLogin } = useAuth()
  const { isTablet, contentMaxWidth } = useLayout();
  const { colors } = useTheme();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState(null);
  const [showTurnstile, setShowTurnstile] = useState(false);
  const emailRef = useRef(null);
  const passwordRef = useRef(null);
  const confirmRef = useRef(null);
  // handleSubmit returns silently when these are empty, so the button must
  // not look tappable until they're filled.
  const canSubmit = !!displayName.trim() && !!email.trim() && !!password && agreedToTerms;

  // accessibilityLiveRegion is Android-only, so on iOS a new error was never
  // spoken. Announce it for VoiceOver (Android already reads the live region).
  useEffect(() => {
    if (error && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(error);
  }, [error]);

  useEffect(() => {
    if (!GOOGLE_SIGN_IN_AVAILABLE) return;
    GoogleSignin.configure({
      webClientId: Constants.expoConfig?.extra?.googleWebClientId,
      iosClientId: Constants.expoConfig?.extra?.googleIosClientId,
    });
  }, []);

  const handleGoogleSignIn = async () => {
    if (!GOOGLE_SIGN_IN_AVAILABLE) {
      setError('Google Sign-In isn\'t configured in this build. Please use email or Apple, or contact support.');
      return;
    }
    try {
      if (Platform.OS === 'android') {
        await GoogleSignin.hasPlayServices();
      }
      const response = await GoogleSignin.signIn();
      const idToken = response?.data?.idToken;
      if (!idToken) throw new Error('No ID token received from Google');
      await googleLogin(idToken);
    } catch (error) {
      if (error.code === statusCodes.SIGN_IN_CANCELLED) return;
      if (error.code === statusCodes.IN_PROGRESS) return;
      if (error.message?.includes('ACCOUNT_EXISTS') || error.response?.data?.code === 'ACCOUNT_EXISTS') {
        setError('This email is already registered. Please sign in with your password.');
      } else if (error.message?.includes('determine clientID') || error.message?.includes('GoogleService-Info')) {
        setError('Google Sign-In isn\'t configured in this build. Please use email or Apple.');
      } else {
        setError(error.message || 'Google sign-in failed');
      }
    }
  };

  const handleAppleSignIn = async () => {
    try {
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      });
      const fullName = credential.fullName?.givenName
        ? { givenName: credential.fullName.givenName, familyName: credential.fullName.familyName || '' }
        : null;
      await appleLogin(credential.identityToken, fullName);
    } catch (error) {
      if (error.code === 'ERR_REQUEST_CANCELED') return;
      if (error.message?.includes('ACCOUNT_EXISTS') || error.response?.data?.code === 'ACCOUNT_EXISTS') {
        setError('This email is already registered. Please sign in with your password.');
      } else {
        setError(error.message || 'Apple sign-in failed');
      }
    }
  };

  const doSignup = async (token) => {
    setLoading(true);
    try {
      await signup(email.trim(), password, displayName.trim(), token);
    } catch (err) {
      setError(err.message);
      // Turnstile tokens are single-use -- the next attempt needs a new one.
      setTurnstileToken(null);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async () => {
    if (!displayName.trim() || !email.trim() || !password) return;
    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    if (password.length < 8 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
      setError('Password must be at least 8 characters with uppercase, lowercase, and a number');
      return;
    }
    setError('');

    if (TURNSTILE_ENABLED && !turnstileToken) {
      setShowTurnstile(true);
      return;
    }
    await doSignup(turnstileToken);
  };

  const handleTurnstileVerify = (token) => {
    setTurnstileToken(token);
    setShowTurnstile(false);
    doSignup(token);
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.sidebar }, isTablet && styles.tabletContainer]}>
      <KeyboardAvoidingView
        behavior="padding"
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={[styles.scrollContent, isTablet && { maxWidth: contentMaxWidth, alignSelf: 'center', width: '100%' }]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        >
          {/* Text outside the card sits on colors.sidebar (dark in every
              theme), so it uses headerText — textPrimary is near-black in
              light mode and was unreadable here. */}
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.headerText }]} accessibilityRole="header" maxFontSizeMultiplier={1.6}>BandChat</Text>
            <Text style={[styles.subtitle, { color: colors.headerText, opacity: 0.75 }]} maxFontSizeMultiplier={1.6}>
              Create your account
            </Text>
          </View>

          <View style={[styles.card, { backgroundColor: colors.bgSecondary }]}>
            {error ? (
              <View style={[styles.errorBox, { borderColor: colors.error }]} accessibilityLiveRegion="polite">
                <Text style={[styles.errorText, { color: colors.error }]} maxFontSizeMultiplier={1.5}>{error}</Text>
              </View>
            ) : null}

            <Text style={[styles.label, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.6}>Display Name</Text>
            <TextInput
              style={[styles.input, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]}
              placeholder="Your name"
              placeholderTextColor={colors.textSecondary}
              value={displayName}
              onChangeText={setDisplayName}
              autoCapitalize="words"
              autoComplete="name"
              textContentType="name"
              editable={!loading}
              returnKeyType="next"
              onSubmitEditing={() => emailRef.current?.focus()}
              blurOnSubmit={false}
              accessibilityLabel="Display name"
            />

            <Text style={[styles.label, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.6}>Email</Text>
            <TextInput
              ref={emailRef}
              style={[styles.input, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]}
              placeholder="you@example.com"
              placeholderTextColor={colors.textSecondary}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="emailAddress"
              editable={!loading}
              returnKeyType="next"
              onSubmitEditing={() => passwordRef.current?.focus()}
              blurOnSubmit={false}
              accessibilityLabel="Email address"
            />

            <Text style={[styles.label, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.6}>Password</Text>
            <View style={styles.passwordWrapper}>
              <TextInput
                ref={passwordRef}
                style={[styles.input, styles.passwordInput, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]}
                placeholder="Min 8, upper + lower + number"
                placeholderTextColor={colors.textSecondary}
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                autoComplete="new-password"
                textContentType="newPassword"
                editable={!loading}
                returnKeyType="next"
                onSubmitEditing={() => confirmRef.current?.focus()}
                blurOnSubmit={false}
                accessibilityLabel="Password"
              />
              <TouchableOpacity
                style={styles.showHideButton}
                onPress={() => setShowPassword(!showPassword)}
                accessibilityRole="button"
                accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
              >
                <Ionicons
                  name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={22}
                  color={colors.textSecondary}
                />
              </TouchableOpacity>
            </View>

            <Text style={[styles.label, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.6}>Confirm Password</Text>
            <TextInput
              ref={confirmRef}
              style={[styles.input, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]}
              placeholder="Repeat password"
              placeholderTextColor={colors.textSecondary}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              secureTextEntry={!showPassword}
              autoComplete="new-password"
              textContentType="newPassword"
              editable={!loading}
              onSubmitEditing={handleSubmit}
              returnKeyType="go"
              accessibilityLabel="Confirm password"
            />

            <TouchableOpacity
              style={styles.termsRow}
              onPress={() => setAgreedToTerms(!agreedToTerms)}
              activeOpacity={0.7}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: agreedToTerms }}
              accessibilityLabel="Agree to Terms of Service and Privacy Policy"
            >
              <View style={[styles.checkbox, { borderColor: colors.border, backgroundColor: agreedToTerms ? colors.primary : 'transparent' }]}>
                {agreedToTerms && <Ionicons name="checkmark" size={14} color={colors.primaryText} />}
              </View>
              <Text style={[styles.termsText, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>
                I agree to the{' '}
                <Text
                  style={{ color: colors.primary }}
                  onPress={() => Linking.openURL(`${APP_BASE_URL}/terms`)}
                maxFontSizeMultiplier={1.5}>
                  Terms of Service
                </Text>
                {' '}and{' '}
                <Text
                  style={{ color: colors.primary }}
                  onPress={() => Linking.openURL(`${APP_BASE_URL}/privacy`)}
                maxFontSizeMultiplier={1.5}>
                  Privacy Policy
                </Text>
              </Text>
            </TouchableOpacity>

            <PressableRow
              style={[styles.button, { backgroundColor: colors.primary }, (loading || !canSubmit) && styles.buttonDisabled]}
              onPress={handleSubmit}
              disabled={loading || !canSubmit}
              rippleColor="rgba(255,255,255,0.2)"
              accessibilityRole="button"
              accessibilityState={{ disabled: loading || !canSubmit }}
              accessibilityLabel="Create account"
            >
              {loading ? (
                <ActivityIndicator color={colors.primaryText} size="small" />
              ) : (
                <Text style={[styles.buttonText, { color: colors.primaryText }]} maxFontSizeMultiplier={1.5}>Create Account</Text>
              )}
            </PressableRow>

            <TouchableOpacity
              style={styles.linkButton}
              onPress={() => navigation.navigate('Login')}
              hitSlop={{ top: 10, bottom: 10, left: 16, right: 16 }}
              accessibilityRole="button"
              accessibilityLabel="Go to sign in"
            >
              <Text style={[styles.linkText, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>
                Already have an account?{' '}
                <Text style={{ color: colors.primary, fontWeight: '600' }} maxFontSizeMultiplier={1.5}>Sign In</Text>
              </Text>
            </TouchableOpacity>

            <View style={styles.divider}>
              <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
              <Text style={[styles.dividerText, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>or</Text>
              <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
            </View>

            {/* Apple first on iOS — App Store Guideline 4.8 wants Sign in
                with Apple offered with equivalent prominence to any other
                third-party login; convention is to put it on top. */}
            {Platform.OS === 'ios' && (
              <AppleAuthentication.AppleAuthenticationButton
                buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_UP}
                buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
                cornerRadius={8}
                style={styles.appleButton}
                onPress={handleAppleSignIn}
              />
            )}

            <TouchableOpacity
              onPress={handleGoogleSignIn}
              style={[styles.socialButton, { backgroundColor: colors.bgTertiary, borderColor: colors.border }]}
              accessibilityRole="button"
              accessibilityLabel="Sign up with Google"
            >
              <Text style={[styles.socialButtonText, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.5}>
                Sign up with Google
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.footer}>
            <View style={styles.footerLinks}>
              <TouchableOpacity onPress={() => Linking.openURL(`${APP_BASE_URL}/privacy`)} accessibilityRole="link" accessibilityLabel="Privacy Policy">
                <Text style={[styles.footerLink, { color: colors.headerText, opacity: 0.75 }]} maxFontSizeMultiplier={1.5}>Privacy</Text>
              </TouchableOpacity>
              <Text style={[styles.footerDot, { color: colors.headerText, opacity: 0.75 }]} maxFontSizeMultiplier={1.5}>{'\u00B7'}</Text>
              <TouchableOpacity onPress={() => Linking.openURL(`${APP_BASE_URL}/terms`)} accessibilityRole="link" accessibilityLabel="Terms of Service">
                <Text style={[styles.footerLink, { color: colors.headerText, opacity: 0.75 }]} maxFontSizeMultiplier={1.5}>Terms</Text>
              </TouchableOpacity>
              <Text style={[styles.footerDot, { color: colors.headerText, opacity: 0.75 }]} maxFontSizeMultiplier={1.5}>{'\u00B7'}</Text>
              <TouchableOpacity onPress={() => Linking.openURL(`${APP_BASE_URL}/support`)} accessibilityRole="link" accessibilityLabel="Support">
                <Text style={[styles.footerLink, { color: colors.headerText, opacity: 0.75 }]} maxFontSizeMultiplier={1.5}>Support</Text>
              </TouchableOpacity>
            </View>
            <Text style={[styles.footerVersion, { color: colors.headerText }]} maxFontSizeMultiplier={1.5}>
              v{Constants.expoConfig?.version || '1.0.0'}
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      <TurnstileModal
        visible={showTurnstile}
        onVerify={handleTurnstileVerify}
        onClose={() => setShowTurnstile(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  tabletContainer: { maxWidth: 500, width: '100%', alignSelf: 'center' },
  flex: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 24,
  },
  header: {
    alignItems: 'center',
    marginBottom: 32,
  },
  title: {
    fontSize: 36,
    fontWeight: '700',
    marginBottom: 8,
  },
  subtitle: { fontSize: 16 },
  card: {
    borderRadius: 12,
    padding: 24,
  },
  errorBox: {
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    borderWidth: 1,
    borderColor: '#ef4444',
    borderRadius: 8,
    padding: 12,
    marginBottom: 16,
  },
  errorText: { color: '#fca5a5', fontSize: 14 },
  label: {
    fontSize: 14,
    fontWeight: '500',
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    marginBottom: 16,
  },
  button: {
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  buttonDisabled: { opacity: 0.6 },
  buttonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
  },
  linkButton: {
    marginTop: 16,
    alignItems: 'center',
  },
  linkText: { fontSize: 14 },
  passwordWrapper: { position: 'relative' },
  passwordInput: { paddingRight: 56 },
  showHideButton: {
    position: 'absolute',
    right: 4,
    top: 0,
    bottom: 16,
    minWidth: MIN_TOUCH_TARGET,
    minHeight: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  termsRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 16,
    marginTop: 4,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 4,
    borderWidth: 2,
    marginRight: 10,
    marginTop: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkmark: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  termsText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
  },
  footer: {
    alignItems: 'center',
    marginTop: 24,
  },
  footerLinks: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  footerLink: { fontSize: 13 },
  footerDot: { fontSize: 13 },
  footerVersion: { fontSize: 12, marginTop: 8, opacity: 0.6 },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 20,
  },
  dividerLine: { flex: 1, height: 1 },
  dividerText: { marginHorizontal: 12, fontSize: 14 },
  socialButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  socialButtonText: { fontSize: 16, fontWeight: '600' },
  appleButton: { height: 48, width: '100%' },
});
