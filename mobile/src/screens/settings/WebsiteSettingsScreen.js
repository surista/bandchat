import { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  Linking,
  Switch,
  StyleSheet,
  Platform,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { prepareImageForUpload } from '../../utils/prepareImageUpload';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useHeaderHeight } from '@react-navigation/elements';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import { MIN_TOUCH_TARGET } from '../../utils/touchTarget';
import { useLayout } from '../../hooks/useLayout';
import { useDiscardChangesGuard } from '../../hooks/useDiscardChangesGuard';
import { successNotification } from '../../utils/haptics';
import api from '../../services/api';
import ErrorState from '../../components/ErrorState';
import { APP_BASE_URL } from '../../utils/constants';
import { isSafeUrl } from '../../utils/urlSafety';

const THEMES = [
  { id: 'rock', label: 'Rock', bg: '#0a0a0a', accent: '#e81c2e', accent2: '#ff5722', desc: 'Bold & high energy' },
  { id: 'grunge', label: 'Grunge', bg: '#1a1611', accent: '#a63c2e', accent2: '#bfa84f', desc: 'Raw & textured' },
  { id: 'pop', label: 'Pop', bg: '#faf8ff', accent: '#f637e3', accent2: '#7c3aed', desc: 'Bright & playful', light: true },
  { id: 'jazz', label: 'Jazz', bg: '#0b1021', accent: '#c9a84c', accent2: '#6b7394', desc: 'Sophisticated & warm' },
  { id: 'covers', label: 'Covers', bg: '#121218', accent: '#ff2d78', accent2: '#00c2ff', desc: 'Fun & versatile' },
  { id: 'country', label: 'Country', bg: '#1c1712', accent: '#c8873a', accent2: '#a0522d', desc: 'Rustic & honest' },
  { id: 'metal', label: 'Metal', bg: '#050505', accent: '#8b0000', accent2: '#4a4a4a', desc: 'Dark & aggressive' },
  { id: 'electronic', label: 'Electronic', bg: '#080810', accent: '#00ffc8', accent2: '#6a00ff', desc: 'Futuristic & sharp' },
  { id: 'funk', label: 'Funk / Soul', bg: '#1a0e08', accent: '#e86a17', accent2: '#daa520', desc: 'Groovy & retro' },
  { id: 'reggae', label: 'Reggae', bg: '#0f1a0a', accent: '#2d8b2e', accent2: '#daa520', desc: 'Warm & positive' },
  { id: 'classical', label: 'Classical', bg: '#fdfcf9', accent: '#1a1a1a', accent2: '#9e8a5e', desc: 'Elegant & refined', light: true },
];

export default function WebsiteSettingsScreen({ route, navigation }) {
  const { workspaceId, workspaceName } = route.params;
  const { colors } = useTheme();
  const toast = useToast();
  const { isTablet, contentMaxWidth } = useLayout();
  const headerHeight = useHeaderHeight();

  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [deploying, setDeploying] = useState(false);
  const [syncing, setSyncing] = useState(false);
  // Change-address form (moves the site to a new <name>.bandchat.app)
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [addressInput, setAddressInput] = useState('');
  const [addressError, setAddressError] = useState('');
  const [changingAddress, setChangingAddress] = useState(false);
  const [websiteData, setWebsiteData] = useState(null);

  // Config form — band identity
  const [bandName, setBandName] = useState(workspaceName || '');
  const [tagline, setTagline] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [genre, setGenre] = useState('');
  const [founded, setFounded] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [resendingConfirm, setResendingConfirm] = useState(false);
  // Template
  const [template, setTemplate] = useState('covers');
  // Branding
  const [primaryColor, setPrimaryColor] = useState('#ff3250');
  const [secondaryColor, setSecondaryColor] = useState('#ffc800');
  const [logoUrl, setLogoUrl] = useState('');
  const [heroImageUrl, setHeroImageUrl] = useState('');
  const [logoUploading, setLogoUploading] = useState(false);
  const [heroUploading, setHeroUploading] = useState(false);
  // Social
  const [instagram, setInstagram] = useState('');
  const [facebook, setFacebook] = useState('');
  const [youtube, setYoutube] = useState('');
  const [spotify, setSpotify] = useState('');
  // Features
  const [showSongs, setShowSongs] = useState(true);
  const [showArchive, setShowArchive] = useState(true);
  const [showSetlists, setShowSetlists] = useState(true);
  const [showTimeline, setShowTimeline] = useState(true);
  const [showMedia, setShowMedia] = useState(true);
  const [showStats, setShowStats] = useState(true);
  const [showSongRequests, setShowSongRequests] = useState(false);
  const [showTrivia, setShowTrivia] = useState(false);
  // SEO
  const [seoTitle, setSeoTitle] = useState('');
  const [seoDescription, setSeoDescription] = useState('');

  const [savingConfig, setSavingConfig] = useState(false);

  // Public booking inbox is opt-in and lives on the server (not in
  // websiteConfig) because it works even when the band hasn't deployed a
  // website. The inbox itself is web-only by design (see CLAUDE.md), but the
  // toggle has to be reachable from mobile so band leaders can flip it from
  // their phone.
  const [bookingSettings, setBookingSettings] = useState(null); // { slug, bookingEnabled }
  const [savingBooking, setSavingBooking] = useState(false);

  useEffect(() => {
    loadWebsite();
    loadBookingSettings();
  }, [workspaceId]);

  // Deploy and Sync only start a build; the server reports 'deploying' until
  // Vercel has finished it, and the site URL 404s until the first build is
  // done. Poll so the card flips to Active (or the error banner) by itself.
  // Only status fields are merged — websiteConfig keeps its identity, so
  // neither the form nor the discard guard's baseline is touched.
  const isBuilding = websiteData?.websiteStatus === 'deploying';
  useEffect(() => {
    if (!isBuilding) return undefined;
    let cancelled = false;
    const timer = setInterval(async () => {
      try {
        const s = await api.getWebsiteStatus(workspaceId);
        if (cancelled || !s?.status || s.status === 'deploying') return;
        setWebsiteData(prev => (prev ? {
          ...prev,
          websiteStatus: s.status,
          websiteDeployedAt: s.deployedAt,
          websiteUrl: s.url ?? prev.websiteUrl,
        } : prev));
        if (s.status === 'active') {
          successNotification();
          toast.success('Your website is live');
        }
      } catch {
        // Transient — the next tick retries.
      }
    }, 5000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [isBuilding, workspaceId]);

  async function loadBookingSettings() {
    try {
      const data = await api.request(`/bookings/workspace/${workspaceId}/settings`);
      setBookingSettings(data);
    } catch {
      // Non-fatal — just hide the section if the call fails.
      setBookingSettings(null);
    }
  }

  async function toggleBookingEnabled(next) {
    if (!bookingSettings?.slug && next) {
      Alert.alert('Set a workspace slug first', 'Public booking links use your workspace slug. Set one in workspace settings before enabling.');
      return;
    }
    setSavingBooking(true);
    try {
      const updated = await api.request(`/bookings/workspace/${workspaceId}/settings`, {
        method: 'PUT',
        body: JSON.stringify({ bookingEnabled: next }),
      });
      setBookingSettings(updated);
      successNotification();
      toast.success(next ? 'Public booking enabled' : 'Public booking disabled');
    } catch (err) {
      toast.error(err.message || 'Could not update booking settings');
    } finally {
      setSavingBooking(false);
    }
  }

  async function loadWebsite() {
    setLoading(true);
    setLoadFailed(false);
    try {
      const data = await api.getWebsiteConfig(workspaceId);
      setWebsiteData(data);
      if (data.websiteConfig) {
        const c = data.websiteConfig;
        setBandName(c.bandName || c.band?.name || workspaceName || '');
        setTagline(c.tagline || c.band?.tagline || '');
        setDescription(c.description || c.band?.description || '');
        setLocation(c.location || c.band?.location || '');
        setGenre(c.genre || c.band?.genre || '');
        setFounded(String(c.founded || c.band?.founded || ''));
        setContactEmail(c.contactEmail || c.emails?.info || '');
        setTemplate(c.template || c.theme?.template || 'covers');
        setPrimaryColor(c.theme?.primaryAccent || '#ff3250');
        setSecondaryColor(c.theme?.secondaryAccent || '#ffc800');
        setLogoUrl(c.images?.logo || '');
        setHeroImageUrl(c.images?.heroImages?.[0] || '');
        if (Array.isArray(c.social)) {
          setInstagram(c.social.find(s => s.platform === 'instagram')?.url || '');
          setFacebook(c.social.find(s => s.platform === 'facebook')?.url || '');
          setYoutube(c.social.find(s => s.platform === 'youtube')?.url || '');
          setSpotify(c.social.find(s => s.platform === 'spotify')?.url || '');
        } else {
          setInstagram(c.socialLinks?.instagram || '');
          setFacebook(c.socialLinks?.facebook || '');
          setYoutube(c.socialLinks?.youtube || '');
          setSpotify(c.socialLinks?.spotify || '');
        }
        const f = c.features || {};
        setShowSongs(f.songs !== false);
        setShowArchive(f.archive !== false);
        setShowSetlists(f.setlists !== false);
        setShowTimeline(f.timeline !== false);
        setShowMedia(f.media !== false);
        setShowStats(f.stats !== false);
        setShowSongRequests(f.songRequests === true);
        setShowTrivia(f.trivia === true);
        setSeoTitle(c.seo?.title || '');
        setSeoDescription(c.seo?.description || '');
      }
    } catch {
      // Never fall through to the form: it would render with blank defaults,
      // and Save / Deploy would then overwrite the real site config with them.
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }

  function getConfig() {
    const socialArray = [
      instagram.trim() && { platform: 'instagram', url: instagram.trim(), label: 'Instagram' },
      facebook.trim() && { platform: 'facebook', url: facebook.trim(), label: 'Facebook' },
      youtube.trim() && { platform: 'youtube', url: youtube.trim(), label: 'YouTube' },
      spotify.trim() && { platform: 'spotify', url: spotify.trim(), label: 'Spotify' },
    ].filter(Boolean);

    return {
      bandName: bandName.trim(),
      band: {
        name: bandName.trim(),
        tagline: tagline.trim(),
        description: description.trim(),
        location: location.trim(),
        genre: genre.trim(),
        founded: founded ? parseInt(founded) || null : null,
      },
      tagline: tagline.trim(),
      description: description.trim(),
      location: location.trim(),
      genre: genre.trim(),
      founded: founded ? parseInt(founded) || null : null,
      contactEmail: contactEmail.trim(),
      emails: { info: contactEmail.trim() },
      social: socialArray,
      socialLinks: { instagram: instagram.trim(), facebook: facebook.trim(), youtube: youtube.trim(), spotify: spotify.trim() },
      template,
      theme: { template, primaryAccent: primaryColor, secondaryAccent: secondaryColor },
      images: { logo: logoUrl || null, heroImages: heroImageUrl ? [heroImageUrl] : [] },
      features: {
        songs: showSongs, archive: showArchive, setlists: showSetlists,
        timeline: showTimeline, media: showMedia, stats: showStats,
        songRequests: showSongRequests, trivia: showTrivia,
        blog: false, community: false, merch: false,
      },
      seo: {
        title: seoTitle.trim() || `${bandName.trim()} | Official Website`,
        description: seoDescription.trim() || description.trim(),
      },
    };
  }

  // Shared by the logo and hero-image upload buttons below, which were two
  // near-identical copies of this same pick-permission-upload flow — neither
  // checked photo-library permission first (unlike EditProfileScreen's own
  // avatar picker), so a denial silently no-op'd with no feedback.
  const pickAndUploadImage = useCallback(async ({ setUrl, setUploading, filename, errorMessage }) => {
    // Android's system photo picker (used by launchImageLibraryAsync on 13+)
    // needs no permission — gating on it blocked users who'd denied access.
    const { status } = Platform.OS === 'android'
      ? { status: 'granted' }
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert(
        'Permission Required',
        'Please allow access to your photo library to upload an image.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Open Settings', onPress: () => Linking.openSettings() },
        ]
      );
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: 'images', quality: 0.8 });
    if (result.canceled) return;
    setUploading(true);
    try {
      const asset = await prepareImageForUpload(result.assets[0]);
      const uploaded = await api.uploadFile(
        asset.uri,
        asset.fileName || filename,
        asset.mimeType || 'image/jpeg',
        workspaceId
      );
      setUrl(uploaded.url);
    } catch {
      Alert.alert('Error', errorMessage);
    } finally {
      setUploading(false);
    }
  }, [workspaceId]);

  const handleSaveConfig = useCallback(async () => {
    if (!bandName.trim()) { Alert.alert('Error', 'Band name is required'); return; }
    setSavingConfig(true);
    try {
      const saved = await api.updateWebsiteConfig(workspaceId, getConfig());
      successNotification();
      toast.success(saved?.contactEmailStatus === 'sent'
        ? `Saved. We emailed a confirmation link to ${contactEmail.trim()}.`
        : 'Website config saved');
      await loadWebsite();
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to save config');
    } finally { setSavingConfig(false); }
  }, [workspaceId, bandName, tagline, description, location, genre, founded, contactEmail, primaryColor, secondaryColor, instagram, facebook, youtube, spotify, showSongs, showArchive, showSetlists, showTimeline, showMedia, showStats, showSongRequests, showTrivia, seoTitle, seoDescription, logoUrl, heroImageUrl, template]);

  const handleResendConfirm = useCallback(async () => {
    setResendingConfirm(true);
    try {
      await api.resendContactEmailConfirmation(workspaceId);
      toast.success('Confirmation link sent');
    } catch (err) {
      Alert.alert('Error', err.message || 'Could not send the confirmation link');
    } finally { setResendingConfirm(false); }
  }, [workspaceId, toast]);

  const handleDeploy = useCallback(async () => {
    if (!bandName.trim()) { Alert.alert('Error', 'Band name is required'); return; }
    setDeploying(true);
    try {
      await api.updateWebsiteConfig(workspaceId, getConfig());
      await api.deployWebsite(workspaceId);
      successNotification();
      toast.success('Building your website…');
      await loadWebsite();
    } catch (err) {
      Alert.alert('Error', err.message || 'Deployment failed');
    } finally { setDeploying(false); }
  }, [workspaceId, bandName, tagline, description, location, genre, founded, contactEmail, primaryColor, secondaryColor, instagram, facebook, youtube, spotify, showSongs, showArchive, showSetlists, showTimeline, showMedia, showStats, showSongRequests, showTrivia, seoTitle, seoDescription, logoUrl, heroImageUrl, template]);

  // Only sites on a bandchat.app address can be moved from here.
  const SITE_SUFFIX = '.bandchat.app';
  const currentHost = (websiteData?.websiteUrl || '').replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const canChangeAddress = currentHost.endsWith(SITE_SUFFIX);
  const currentSiteName = canChangeAddress ? currentHost.slice(0, -SITE_SUFFIX.length) : '';
  const cleanedAddress = addressInput.trim().toLowerCase();
  const addressLooksValid = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(cleanedAddress) && !cleanedAddress.includes('--');
  const canSubmitAddress = addressLooksValid && cleanedAddress !== currentSiteName && !changingAddress;

  const handleChangeAddress = useCallback(async () => {
    if (!addressLooksValid || cleanedAddress === currentSiteName) return;
    setChangingAddress(true);
    setAddressError('');
    try {
      const result = await api.changeWebsiteAddress(workspaceId, cleanedAddress);
      setWebsiteData(prev => (prev ? {
        ...prev,
        websiteUrl: result.websiteUrl,
        websiteStatus: result.websiteStatus ?? prev.websiteStatus,
        websiteDeployedAt: result.websiteDeployedAt ?? prev.websiteDeployedAt,
      } : prev));
      setShowAddressForm(false);
      setAddressInput('');
      successNotification();
      toast.success(result.oldAddressRedirects === false
        ? 'Address changed. The old address still shows the site too.'
        : 'Address changed. The old address now redirects to the new one.');
    } catch (err) {
      setAddressError(err.message || 'Could not change the address');
    } finally {
      setChangingAddress(false);
    }
  }, [workspaceId, cleanedAddress, addressLooksValid, currentSiteName, toast]);

  const handleSync = useCallback(async () => {
    setSyncing(true);
    try {
      await api.syncWebsite(workspaceId);
      successNotification();
      toast.success('Rebuilding your website…');
      // Not loadWebsite(): that re-populates the form and would drop edits.
      setWebsiteData(prev => (prev ? { ...prev, websiteStatus: 'deploying' } : prev));
    } catch (err) {
      Alert.alert('Error', err.message || 'Sync failed');
    } finally { setSyncing(false); }
  }, [workspaceId]);

  const handleDelete = useCallback(() => {
    Alert.alert('Delete Website', 'This will permanently remove the website, Vercel project, and GitHub repository. This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        try {
          await api.deleteWebsite(workspaceId);
          toast.success('Website has been removed');
          await loadWebsite();
        } catch (err) { Alert.alert('Error', err.message || 'Failed to delete'); }
      }},
    ]);
  }, [workspaceId]);

  // Nothing here saves until "Save Changes" / "Deploy" is tapped, so Android
  // back / iOS swipe-back used to drop every edit without a word. Active once
  // the config has loaded; the baseline is re-captured whenever it is
  // (re)loaded — which a successful save or deploy does — so populating the
  // form from the server never counts as an edit.
  useDiscardChangesGuard(navigation, {
    active: !loading,
    // The config, not websiteData: status polling replaces websiteData while
    // the user may be mid-edit, and must not re-capture the baseline.
    resetKey: websiteData?.websiteConfig,
    values: [
      bandName, tagline, description, location, genre, founded, contactEmail,
      template, primaryColor, secondaryColor, logoUrl, heroImageUrl,
      instagram, facebook, youtube, spotify,
      showSongs, showArchive, showSetlists, showTimeline, showMedia, showStats,
      showSongRequests, showTrivia, seoTitle, seoDescription,
    ],
  });

  if (loading) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.bgPrimary }]} edges={['bottom']}>
        <View style={styles.center}><ActivityIndicator size="large" color={colors.primary} /></View>
      </SafeAreaView>
    );
  }

  if (loadFailed) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.bgPrimary }]} edges={['bottom']}>
        <ErrorState message="Couldn't load your website settings" onRetry={loadWebsite} />
      </SafeAreaView>
    );
  }

  // Provisioned sites keep their status card while a build is running; the
  // "Setting up" banner below is for the first deploy request itself.
  const isRebuilding = !!websiteData?.websiteEnabled && isBuilding;
  const isDeployed = websiteData?.websiteEnabled && (websiteData?.websiteStatus === 'active' || isRebuilding);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.bgPrimary }]} edges={['bottom']}>
      <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={headerHeight} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={[styles.content, isTablet && { maxWidth: contentMaxWidth, alignSelf: 'center', width: '100%' }]} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}>
          {/* Status card */}
          {isDeployed && (
            <View style={[styles.card, { backgroundColor: colors.bgSecondary }]}>
              {isRebuilding ? (
                <View style={styles.statusRow} accessibilityLiveRegion="polite">
                  <ActivityIndicator size="small" color="#eab308" style={{ marginRight: 8 }} />
                  <Text style={[styles.statusText, { color: '#eab308' }]} maxFontSizeMultiplier={1.5}>Building…</Text>
                </View>
              ) : (
                <View style={styles.statusRow}>
                  <View style={styles.statusDot} />
                  <Text style={[styles.statusText, { color: '#22c55e' }]} maxFontSizeMultiplier={1.5}>Active</Text>
                </View>
              )}
              <TouchableOpacity disabled={isRebuilding} onPress={() => isSafeUrl(websiteData.websiteUrl) && Linking.openURL(websiteData.websiteUrl)}>
                <Text style={[styles.urlText, { color: isRebuilding ? colors.textSecondary : colors.primary }]}>{websiteData.websiteUrl}</Text>
              </TouchableOpacity>
              {canChangeAddress && !isRebuilding && !showAddressForm ? (
                <TouchableOpacity
                  onPress={() => { setAddressInput(''); setAddressError(''); setShowAddressForm(true); }}
                  style={styles.changeAddressLink}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel="Change website address"
                >
                  <Text style={{ color: colors.primary, fontSize: 14, fontWeight: '600' }} maxFontSizeMultiplier={1.5}>Change address</Text>
                </TouchableOpacity>
              ) : null}
              {canChangeAddress && showAddressForm ? (
                <View style={styles.addressForm}>
                  <Text style={[styles.label, { color: colors.textSecondary, marginTop: 0 }]} maxFontSizeMultiplier={1.5}>New address</Text>
                  <View style={styles.addressInputRow}>
                    <TextInput
                      style={[styles.input, { flex: 1, backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]}
                      value={addressInput}
                      onChangeText={(t) => { setAddressInput(t); setAddressError(''); }}
                      placeholder={currentSiteName}
                      placeholderTextColor={colors.textSecondary}
                      autoCapitalize="none"
                      autoCorrect={false}
                      spellCheck={false}
                      keyboardType="url"
                      maxLength={40}
                      autoFocus
                      editable={!changingAddress}
                      returnKeyType="done"
                      onSubmitEditing={handleChangeAddress}
                      accessibilityLabel="New website address"
                    />
                    <Text style={{ color: colors.textSecondary, fontSize: 14, marginLeft: 6 }} maxFontSizeMultiplier={1.5}>{SITE_SUFFIX}</Text>
                  </View>
                  <Text style={[styles.deployedAt, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>
                    3–40 lowercase letters, numbers or hyphens. The current address keeps working and redirects to the new one. The site rebuilds, which takes a minute or two.
                  </Text>
                  {addressError ? (
                    <Text style={{ color: '#ef4444', fontSize: 14, marginTop: 6 }} accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.5}>{addressError}</Text>
                  ) : null}
                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      style={[styles.actionBtn, { backgroundColor: colors.primary }, !canSubmitAddress && { opacity: 0.5 }]}
                      onPress={handleChangeAddress}
                      disabled={!canSubmitAddress}
                      accessibilityRole="button"
                      accessibilityLabel="Change address"
                      accessibilityState={{ disabled: !canSubmitAddress }}
                    >
                      {changingAddress
                        ? <ActivityIndicator size="small" color={colors.primaryText} />
                        : <Text style={[styles.actionBtnText, { color: colors.primaryText }]}>Change address</Text>}
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.actionBtn, { backgroundColor: colors.bgTertiary }]}
                      onPress={() => setShowAddressForm(false)}
                      disabled={changingAddress}
                      accessibilityRole="button"
                      accessibilityLabel="Cancel"
                    >
                      <Text style={[styles.actionBtnText, { color: colors.textPrimary }]}>Cancel</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : null}
              {isRebuilding ? (
                <Text style={[styles.deployedAt, { color: colors.textSecondary }]}>This usually takes a minute or two. The link opens once the build has finished.</Text>
              ) : websiteData.websiteDeployedAt && (
                <Text style={[styles.deployedAt, { color: colors.textSecondary }]}>Last deployed: {new Date(websiteData.websiteDeployedAt).toLocaleString()}</Text>
              )}
              <View style={styles.actionRow}>
                <TouchableOpacity style={[styles.actionBtn, { backgroundColor: colors.primary }, isRebuilding && { opacity: 0.5 }]} onPress={() => isSafeUrl(websiteData.websiteUrl) && Linking.openURL(websiteData.websiteUrl)} disabled={isRebuilding} accessibilityRole="button" accessibilityLabel="View website" accessibilityState={{ disabled: isRebuilding }}>
                  <Text style={[styles.actionBtnText, { color: colors.primaryText }]}>View Site</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.actionBtn, { backgroundColor: colors.bgTertiary }, (syncing || isRebuilding) && { opacity: 0.5 }]} onPress={handleSync} disabled={syncing || isRebuilding} accessibilityRole="button" accessibilityLabel="Sync website" accessibilityState={{ disabled: syncing || isRebuilding }}>
                  <Text style={[styles.actionBtnText, { color: colors.textPrimary }]}>{syncing ? 'Syncing...' : 'Sync Now'}</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {!isDeployed && !websiteData?.websiteConfig && (
            <View style={styles.emptyState}>
              <Ionicons name="globe-outline" size={48} color={colors.textSecondary} style={{ marginBottom: 12 }} />
              <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>Launch Your Band Website</Text>
              <Text style={[styles.emptyDesc, { color: colors.textSecondary }]}>
                Get a professional website for your band in minutes. Automatically syncs your gigs, members, songs, and setlists from BandChat.
              </Text>
            </View>
          )}

          {isBuilding && !isRebuilding && (
            <View style={[styles.statusBanner, { backgroundColor: 'rgba(234,179,8,0.15)', borderColor: 'rgba(234,179,8,0.3)' }]}>
              <ActivityIndicator size="small" color="#eab308" />
              <Text style={{ color: '#eab308', fontSize: 14, marginLeft: 10 }}>Setting up your website...</Text>
            </View>
          )}

          {websiteData?.websiteStatus === 'error' && (
            <View style={[styles.statusBanner, { backgroundColor: 'rgba(239,68,68,0.15)', borderColor: 'rgba(239,68,68,0.3)' }]}>
              <Text style={{ color: '#ef4444', fontSize: 14 }}>Deployment failed. Check config and try again.</Text>
            </View>
          )}

          {/* Public Booking Form (independent of website deploy state) */}
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]} accessibilityRole="header">PUBLIC BOOKING FORM</Text>
          <View style={[styles.card, { backgroundColor: colors.bgSecondary }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={[styles.label, { color: colors.textPrimary, marginTop: 0, fontWeight: '600' }]}>
                  Accept booking requests
                </Text>
                <Text style={{ color: colors.textSecondary, fontSize: 13, marginTop: 4 }}>
                  {bookingSettings?.slug
                    ? 'When on, anyone with the link can submit a booking request that you can review in the web app.'
                    : 'Set a workspace slug first to enable public booking.'}
                </Text>
              </View>
              <Switch
                value={!!bookingSettings?.bookingEnabled}
                onValueChange={toggleBookingEnabled}
                disabled={savingBooking || !bookingSettings?.slug}
                accessibilityLabel="Enable public booking form"
              />
            </View>
            {bookingSettings?.bookingEnabled && bookingSettings?.slug && (
              <View style={{ marginTop: 12, padding: 10, borderRadius: 8, backgroundColor: colors.bgTertiary }}>
                <Text style={{ color: colors.textSecondary, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 }}>
                  Your public booking link
                </Text>
                <Text
                  selectable
                  style={{ color: colors.textPrimary, fontSize: 13, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' }}
                >
                  {`${APP_BASE_URL}/book/${bookingSettings.slug}`}
                </Text>
              </View>
            )}
          </View>

          {/* Band Identity */}
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]} accessibilityRole="header">BAND IDENTITY</Text>
          <View style={[styles.card, { backgroundColor: colors.bgSecondary }]}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>Band Name *</Text>
            <TextInput style={[styles.input, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]} value={bandName} onChangeText={setBandName} placeholder="Your band name" placeholderTextColor={colors.textSecondary} maxLength={500} />

            <Text style={[styles.label, { color: colors.textSecondary }]}>Tagline</Text>
            <TextInput style={[styles.input, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]} value={tagline} onChangeText={setTagline} placeholder="e.g. Tokyo's Premier Rock Band" placeholderTextColor={colors.textSecondary} maxLength={500} />

            <Text style={[styles.label, { color: colors.textSecondary }]}>About</Text>
            <TextInput style={[styles.input, styles.textArea, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]} value={description} onChangeText={setDescription} placeholder="Tell people about your band" placeholderTextColor={colors.textSecondary} multiline maxLength={2000} />

            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>Location</Text>
                <TextInput style={[styles.input, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]} value={location} onChangeText={setLocation} placeholder="Tokyo, Japan" placeholderTextColor={colors.textSecondary} maxLength={200} />
              </View>
              <View style={{ width: 12 }} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>Genre</Text>
                <TextInput style={[styles.input, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]} value={genre} onChangeText={setGenre} placeholder="Rock Covers" placeholderTextColor={colors.textSecondary} maxLength={200} />
              </View>
            </View>

            <Text style={[styles.label, { color: colors.textSecondary }]}>Founded Year</Text>
            <TextInput style={[styles.input, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border, width: 120 }]} value={founded} onChangeText={setFounded} placeholder="2024" placeholderTextColor={colors.textSecondary} keyboardType="number-pad" maxLength={4} />
          </View>

          {/* Branding */}
          {/* Template / Genre */}
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]} accessibilityRole="header">DESIGN TEMPLATE</Text>
          <Text style={[{ color: colors.textSecondary, fontSize: 12, marginBottom: 8, marginLeft: 4 }]}>Choose a style that fits your band's vibe</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
            {THEMES.map((t) => (
              <TouchableOpacity
                key={t.id}
                onPress={() => setTemplate(t.id)}
                style={{
                  width: '31%',
                  backgroundColor: t.bg,
                  borderRadius: 10,
                  padding: 10,
                  borderWidth: 2,
                  borderColor: template === t.id ? colors.primary : 'transparent',
                }}
                activeOpacity={0.7}
              >
                <View style={{ flexDirection: 'row', gap: 4, marginBottom: 6 }}>
                  <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: t.accent }} />
                  <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: t.accent2 }} />
                </View>
                <Text style={{ fontSize: 13, fontWeight: '700', color: t.light ? '#1a1a1a' : '#fff' }}>{t.label}</Text>
                <Text style={{ fontSize: 10, color: t.light ? '#666' : '#999', marginTop: 2 }}>{t.desc}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]} accessibilityRole="header">BRANDING</Text>
          <View style={[styles.card, { backgroundColor: colors.bgSecondary }]}>
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>Primary Color</Text>
                <TextInput style={[styles.input, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]} value={primaryColor} onChangeText={setPrimaryColor} placeholder="#ff3250" placeholderTextColor={colors.textSecondary} maxLength={7} autoCapitalize="none" />
              </View>
              <View style={{ width: 12 }} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>Secondary Color</Text>
                <TextInput style={[styles.input, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]} value={secondaryColor} onChangeText={setSecondaryColor} placeholder="#ffc800" placeholderTextColor={colors.textSecondary} maxLength={7} autoCapitalize="none" />
              </View>
            </View>

            {/* Logo */}
            <Text style={[styles.label, { color: colors.textSecondary }]}>Logo</Text>
            {logoUrl ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Image source={{ uri: logoUrl }} style={{ width: 72, height: 72, borderRadius: 8, backgroundColor: colors.bgTertiary }} contentFit="contain" accessibilityLabel="Website logo preview" />
                <TouchableOpacity onPress={() => setLogoUrl('')} style={{ backgroundColor: 'rgba(239,68,68,0.15)', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 }}>
                  <Text style={{ color: '#ef4444', fontSize: 14, fontWeight: '600' }}>Remove</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                style={[styles.uploadBtn, { backgroundColor: colors.bgTertiary, borderColor: colors.border }]}
                disabled={logoUploading}
                onPress={() => pickAndUploadImage({
                  setUrl: setLogoUrl,
                  setUploading: setLogoUploading,
                  filename: 'logo.jpg',
                  errorMessage: 'Failed to upload logo',
                })}
              >
                <Text style={[styles.uploadBtnText, { color: colors.textSecondary }]}>{logoUploading ? 'Uploading...' : 'Upload Logo'}</Text>
              </TouchableOpacity>
            )}

            {/* Hero Image */}
            <Text style={[styles.label, { color: colors.textSecondary }]}>Hero Image</Text>
            {heroImageUrl ? (
              <View style={{ gap: 8 }}>
                <Image source={{ uri: heroImageUrl }} style={{ width: '100%', height: 100, borderRadius: 8 }} contentFit="cover" accessibilityLabel="Website hero image preview" />
                <TouchableOpacity onPress={() => setHeroImageUrl('')} style={{ backgroundColor: 'rgba(239,68,68,0.15)', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, alignSelf: 'flex-start' }}>
                  <Text style={{ color: '#ef4444', fontSize: 14, fontWeight: '600' }}>Remove</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                style={[styles.uploadBtn, { backgroundColor: colors.bgTertiary, borderColor: colors.border }]}
                disabled={heroUploading}
                onPress={() => pickAndUploadImage({
                  setUrl: setHeroImageUrl,
                  setUploading: setHeroUploading,
                  filename: 'hero.jpg',
                  errorMessage: 'Failed to upload hero image',
                })}
              >
                <Text style={[styles.uploadBtnText, { color: colors.textSecondary }]}>{heroUploading ? 'Uploading...' : 'Upload Hero Image'}</Text>
              </TouchableOpacity>
            )}
            <Text style={[{ color: colors.textSecondary, fontSize: 12, marginTop: 4 }]}>Full-width background image for the homepage</Text>
          </View>

          {/* Contact & Social */}
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]} accessibilityRole="header">CONTACT & SOCIAL</Text>
          <View style={[styles.card, { backgroundColor: colors.bgSecondary }]}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>Contact Email</Text>
            <TextInput style={[styles.input, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]} value={contactEmail} onChangeText={setContactEmail} placeholder="bookings@yourband.com" placeholderTextColor={colors.textSecondary} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} maxLength={500} />
            {websiteData?.contactEmailVerified === false && contactEmail.trim() === (websiteData.websiteConfig?.contactEmail || '').trim() && (
              <View style={styles.confirmNotice}>
                <Text style={[styles.confirmNoticeText, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>
                  Not confirmed yet. We emailed a confirmation link to this address; until someone opens it and confirms, messages from your website go to the workspace admins.
                </Text>
                <TouchableOpacity
                  onPress={handleResendConfirm}
                  disabled={resendingConfirm}
                  style={[styles.confirmNoticeButton, resendingConfirm && { opacity: 0.5 }]}
                  accessibilityRole="button"
                  accessibilityLabel="Send the confirmation link again"
                  accessibilityState={{ disabled: resendingConfirm }}
                >
                  <Text style={[styles.confirmNoticeButtonText, { color: colors.primary }]} maxFontSizeMultiplier={1.5}>Send again</Text>
                </TouchableOpacity>
              </View>
            )}
            {[
              ['Instagram', instagram, setInstagram],
              ['Facebook', facebook, setFacebook],
              ['YouTube', youtube, setYoutube],
              ['Spotify', spotify, setSpotify],
            ].map(([lbl, val, setter]) => (
              <View key={lbl}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>{lbl}</Text>
                <TextInput style={[styles.input, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]} value={val} onChangeText={setter} placeholder={`${lbl} URL`} placeholderTextColor={colors.textSecondary} keyboardType="url" autoCapitalize="none" />
              </View>
            ))}
          </View>

          {/* Features */}
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]} accessibilityRole="header">WEBSITE PAGES</Text>
          <View style={[styles.card, { backgroundColor: colors.bgSecondary }]}>
            {[
              ['Songs', showSongs, setShowSongs],
              ['Gig Archive', showArchive, setShowArchive],
              ['Setlists', showSetlists, setShowSetlists],
              ['Timeline', showTimeline, setShowTimeline],
              ['Media', showMedia, setShowMedia],
              ['Stats', showStats, setShowStats],
              ['Song Requests', showSongRequests, setShowSongRequests],
              ['Trivia', showTrivia, setShowTrivia],
            ].map(([lbl, val, setter]) => (
              <View key={lbl} style={styles.toggleRow}>
                <Text style={[styles.toggleLabel, { color: colors.textPrimary }]}>{lbl}</Text>
                <Switch value={val} onValueChange={setter} trackColor={Platform.OS === 'ios' ? undefined : { false: colors.bgTertiary, true: colors.primary }} />
              </View>
            ))}
          </View>

          {/* SEO */}
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]} accessibilityRole="header">SEO</Text>
          <View style={[styles.card, { backgroundColor: colors.bgSecondary }]}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>Page Title</Text>
            <TextInput style={[styles.input, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]} value={seoTitle} onChangeText={setSeoTitle} placeholder={`${bandName || 'Your Band'} | Official Website`} placeholderTextColor={colors.textSecondary} maxLength={200} />
            <Text style={[styles.label, { color: colors.textSecondary }]}>Meta Description</Text>
            <TextInput style={[styles.input, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]} value={seoDescription} onChangeText={setSeoDescription} placeholder="Brief description for search engines" placeholderTextColor={colors.textSecondary} maxLength={300} />
          </View>

          {/* Actions */}
          <View style={styles.buttonGroup}>
            {isDeployed ? (
              <>
                <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: colors.primary }, (!bandName.trim() || savingConfig) && { opacity: 0.5 }]} onPress={handleSaveConfig} disabled={savingConfig || !bandName.trim()}>
                  {savingConfig ? <ActivityIndicator color={colors.primaryText} size="small" /> : <Text style={[styles.primaryBtnText, { color: colors.primaryText }]}>Save Config</Text>}
                </TouchableOpacity>
                <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: colors.bgTertiary }, (!bandName.trim() || deploying) && { opacity: 0.5 }]} onPress={handleDeploy} disabled={deploying || !bandName.trim()}>
                  {deploying ? <ActivityIndicator color={colors.textPrimary} size="small" /> : <Text style={[styles.primaryBtnText, { color: colors.textPrimary }]}>Save & Redeploy</Text>}
                </TouchableOpacity>
                <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: 'rgba(239,68,68,0.15)' }]} onPress={handleDelete}>
                  <Text style={[styles.primaryBtnText, { color: '#ef4444' }]}>Delete Website</Text>
                </TouchableOpacity>
              </>
            ) : (
              <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: '#22c55e' }, (!bandName.trim() || deploying) && { opacity: 0.5 }]} onPress={handleDeploy} disabled={deploying || !bandName.trim()}>
                {deploying ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.primaryBtnText}>{websiteData?.websiteConfig ? 'Deploy Website' : 'Create & Deploy Website'}</Text>}
              </TouchableOpacity>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  confirmNotice: { marginTop: 6 },
  confirmNoticeText: { fontSize: 12, lineHeight: 17 },
  confirmNoticeButton: { alignSelf: 'flex-start', minHeight: MIN_TOUCH_TARGET, justifyContent: 'center' },
  confirmNoticeButtonText: { fontSize: 13, fontWeight: '600' },
  container: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  content: { padding: 16, paddingBottom: 40 },
  card: { borderRadius: 12, padding: 16, marginBottom: 16 },
  sectionTitle: { fontSize: 13, fontWeight: '700', letterSpacing: 0.5, marginTop: 16, marginBottom: 8, marginLeft: 4 },
  label: { fontSize: 14, fontWeight: '500', marginBottom: 6, marginTop: 12 },
  input: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
  textArea: { minHeight: 80, textAlignVertical: 'top' },
  row: { flexDirection: 'row' },
  statusRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  statusDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#22c55e', marginRight: 8 },
  statusText: { fontSize: 14, fontWeight: '700' },
  urlText: { fontSize: 16, fontWeight: '600', marginBottom: 4 },
  changeAddressLink: { alignSelf: 'flex-start', paddingVertical: 6, marginBottom: 4 },
  addressForm: { marginTop: 8, marginBottom: 8 },
  addressInputRow: { flexDirection: 'row', alignItems: 'center' },
  deployedAt: { fontSize: 12, marginTop: 4 },
  actionRow: { flexDirection: 'row', gap: 10, marginTop: 16 },
  actionBtn: { flex: 1, paddingVertical: 12, borderRadius: 8, alignItems: 'center' },
  actionBtnText: { fontSize: 15, fontWeight: '600', color: '#ffffff' },
  toggleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10 },
  toggleLabel: { fontSize: 16 },
  emptyState: { alignItems: 'center', paddingVertical: 32 },
  emptyEmoji: { fontSize: 48, marginBottom: 12 },
  emptyTitle: { fontSize: 18, fontWeight: '700', marginBottom: 8 },
  emptyDesc: { fontSize: 15, textAlign: 'center', maxWidth: 300, lineHeight: 22 },
  statusBanner: { borderWidth: 1, borderRadius: 10, padding: 14, flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  buttonGroup: { gap: 12, marginTop: 8 },
  primaryBtn: { paddingVertical: 14, borderRadius: 10, alignItems: 'center' },
  primaryBtnText: { fontSize: 16, fontWeight: '700', color: '#ffffff' },
  uploadBtn: { borderWidth: 1, borderStyle: 'dashed', borderRadius: 8, paddingVertical: 16, alignItems: 'center' },
  uploadBtnText: { fontSize: 14, fontWeight: '500' },
});
