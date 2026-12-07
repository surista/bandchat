import { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Modal,
  Alert,
  ActivityIndicator,
  Linking,
  StyleSheet,
  Platform,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { File, Paths } from 'expo-file-system/next';
import * as Sharing from 'expo-sharing';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import * as ImagePicker from 'expo-image-picker';
import { prepareImageForUpload } from '../../utils/prepareImageUpload';
import { successNotification, errorNotification, warningNotification, selectionFeedback } from '../../utils/haptics';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import getInitial from '../../utils/getInitial';
import api from '../../services/api';
import { APP_BASE_URL } from '../../utils/constants';
import PressableRow from '../../components/PressableRow';
import WhatsNewModal from '../../components/WhatsNewModal';
import ActionSheet from '../../components/ActionSheet';
import { useLayout } from '../../hooks/useLayout';

const CURRENCIES = ['USD', 'GBP', 'EUR', 'JPY', 'AUD', 'CAD', 'NZD', 'CHF', 'ZAR'];
const EVENT_TYPES = [
  { value: 'GIG', label: 'Gig' },
  { value: 'REHEARSAL', label: 'Rehearsal' },
  { value: 'RECORDING', label: 'Recording' },
  { value: 'OTHER', label: 'Other' },
];

function SettingsRow({ icon, label, subtitle, onPress, color, colors, showArrow = true }) {
  return (
    <PressableRow
      style={[styles.row, { backgroundColor: colors.bgSecondary }]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Opens setting"
    >
      <View style={styles.rowIconContainer}>
        <Ionicons name={icon} size={20} color={color || colors.textSecondary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowLabel, { color: color || colors.textPrimary }]} maxFontSizeMultiplier={1.5}>{label}</Text>
        {subtitle ? <Text style={[styles.rowSubtitle, { color: colors.textSecondary }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>{subtitle}</Text> : null}
      </View>
      {showArrow && (
        <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
      )}
    </PressableRow>
  );
}

function SectionHeader({ title, colors }) {
  return (
    <Text style={[styles.sectionHeader, { color: colors.textSecondary }]} accessibilityRole="header" maxFontSizeMultiplier={1.5}>{title}</Text>
  );
}

export default function SettingsScreen({ navigation, route }) {
  const { workspaceId } = route.params;
  const { user, logout } = useAuth()
  const { isTablet, contentMaxWidth } = useLayout();
  const { colors, messageDensity, setMessageDensity } = useTheme();
  const toast = useToast();
  const [isAdmin, setIsAdmin] = useState(false);
  const [workspaceName, setWorkspaceName] = useState('');
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [effectivePlan, setEffectivePlan] = useState('FREE');
  const [showRenameModal, setShowRenameModal] = useState(false);
  const [renameText, setRenameText] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [wsAvatarUrl, setWsAvatarUrl] = useState(null);
  const [uploadingWsAvatar, setUploadingWsAvatar] = useState(false);
  const [showAboutModal, setShowAboutModal] = useState(false);
  const [showDensitySheet, setShowDensitySheet] = useState(false);
  const [showCalendarPrivacySheet, setShowCalendarPrivacySheet] = useState(false);
  const [showWsAvatarSheet, setShowWsAvatarSheet] = useState(false);

  // Workspace defaults state
  const [showDefaultsModal, setShowDefaultsModal] = useState(false);
  const [wsCurrency, setWsCurrency] = useState('USD');
  const [wsEventType, setWsEventType] = useState('GIG');
  const [wsStartTime, setWsStartTime] = useState('19:00');
  const [wsEndTime, setWsEndTime] = useState('21:00');
  const [wsVenue, setWsVenue] = useState('');
  const [wsContactEmail, setWsContactEmail] = useState('');
  // Support section: where a question about this workspace goes — the
  // workspace contact email (or its website's), else a DM to an admin.
  const [websiteContactEmail, setWebsiteContactEmail] = useState('');
  const [savedContactEmail, setSavedContactEmail] = useState('');
  const [otherAdmins, setOtherAdmins] = useState([]);
  const [showAdminSheet, setShowAdminSheet] = useState(false);
  const [wsTransitionPadding, setWsTransitionPadding] = useState(15);
  const [savingDefaults, setSavingDefaults] = useState(false);

  useEffect(() => {
    const checkRole = async () => {
      try {
        const ws = await api.getWorkspace(workspaceId);
        setWorkspaceName(ws.name || '');
        setWsAvatarUrl(ws.avatarUrl || null);
        const membership = ws.members?.find(m => m.userId === user?.id);
        setIsAdmin(membership?.role === 'ADMIN');
        // Load workspace defaults
        setWsCurrency(ws.currency || 'USD');
        setWsEventType(ws.defaultEventType || 'GIG');
        setWsStartTime(ws.defaultStartTime || '19:00');
        setWsEndTime(ws.defaultEndTime || '21:00');
        setWsVenue(ws.defaultVenue || '');
        setWsContactEmail(ws.contactEmail || '');
        setSavedContactEmail(ws.contactEmail || '');
        setWebsiteContactEmail(typeof ws.websiteConfig?.contactEmail === 'string' ? ws.websiteConfig.contactEmail : '');
        setOtherAdmins((ws.members || []).filter(m => m.role === 'ADMIN' && m.userId !== user?.id));
        setWsTransitionPadding(typeof ws.transitionPaddingSecs === 'number' ? ws.transitionPaddingSecs : 15);
        setEffectivePlan(ws.effectivePlan || 'FREE');
      } catch {
        // Default to non-admin
      }
    };
    checkRole();
  }, [workspaceId, user?.id]);

  const handleLogout = useCallback(() => {
    Alert.alert('Log Out', 'Are you sure you want to log out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log Out',
        style: 'destructive',
        onPress: async () => {
          await logout();
        },
      },
    ]);
  }, [logout]);

  const handleLeaveWorkspace = useCallback(() => {
    // Warning, not error: nothing has failed, a confirmation is opening.
    warningNotification();
    Alert.alert(
      'Leave Workspace',
      `Are you sure you want to leave "${workspaceName}"? You will lose access to all channels and messages.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Leave',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.leaveWorkspace(workspaceId);
              navigation.reset({ index: 0, routes: [{ name: 'WorkspaceList' }] });
            } catch (err) {
              Alert.alert('Error', err.message || 'Failed to leave workspace');
            }
          },
        },
      ]
    );
  }, [workspaceId, workspaceName, navigation]);

  const handleDeleteWorkspace = useCallback(async () => {
    if (deleteConfirmText.trim() !== workspaceName) {
      errorNotification();
      Alert.alert('Error', 'Workspace name does not match');
      return;
    }
    setDeleting(true);
    try {
      await api.deleteWorkspace(workspaceId);
      setShowDeleteModal(false);
      navigation.reset({ index: 0, routes: [{ name: 'WorkspaceList' }] });
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to delete workspace');
    } finally {
      setDeleting(false);
    }
  }, [workspaceId, workspaceName, deleteConfirmText, navigation]);

  const handleRenameWorkspace = useCallback(async () => {
    const trimmed = renameText.trim();
    if (!trimmed || trimmed === workspaceName) {
      setShowRenameModal(false);
      return;
    }
    setRenaming(true);
    try {
      await api.updateWorkspace(workspaceId, { name: trimmed });
      setWorkspaceName(trimmed);
      navigation.setParams({ name: trimmed });
      setShowRenameModal(false);
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to rename workspace');
    } finally {
      setRenaming(false);
    }
  }, [workspaceId, renameText, workspaceName, navigation]);

  const handleSaveDefaults = useCallback(async () => {
    setSavingDefaults(true);
    try {
      await api.updateWorkspace(workspaceId, {
        currency: wsCurrency,
        defaultEventType: wsEventType,
        defaultStartTime: wsStartTime,
        defaultEndTime: wsEndTime,
        defaultVenue: wsVenue || null,
        contactEmail: wsContactEmail.trim(),
        transitionPaddingSecs: wsTransitionPadding,
      });
      setSavedContactEmail(wsContactEmail.trim());
      successNotification();
      toast.success('Workspace defaults updated');
      setShowDefaultsModal(false);
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to save defaults');
    } finally {
      setSavingDefaults(false);
    }
  }, [workspaceId, wsCurrency, wsEventType, wsStartTime, wsEndTime, wsVenue, wsContactEmail, wsTransitionPadding, toast]);

  const workspaceContactEmail = (savedContactEmail || websiteContactEmail || '').trim();

  const openAdminDM = useCallback(async (member) => {
    try {
      const dm = await api.createOrGetDM(workspaceId, [member.userId]);
      navigation.navigate('Channel', {
        channel: { ...dm, displayName: member.user?.displayName || 'Admin', isDM: true },
        workspaceId,
      });
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to open conversation');
    }
  }, [workspaceId, navigation]);

  const handleContactWorkspace = useCallback(() => {
    if (workspaceContactEmail) {
      const subject = encodeURIComponent(`Question about ${workspaceName || 'the workspace'}`);
      Linking.openURL(`mailto:${workspaceContactEmail}?subject=${subject}`).catch(() => {
        Alert.alert('No mail app', `Email ${workspaceContactEmail} from your mail app.`);
      });
      return;
    }
    if (otherAdmins.length === 1) {
      openAdminDM(otherAdmins[0]);
    } else if (otherAdmins.length > 1) {
      setShowAdminSheet(true);
    }
  }, [workspaceContactEmail, workspaceName, otherAdmins, openAdminDM]);

  const handlePickWsAvatar = useCallback(async () => {
    // Android's system photo picker (used by launchImageLibraryAsync on 13+)
    // needs no permission — gating on it blocked users who'd denied access.
    const { status } = Platform.OS === 'android'
      ? { status: 'granted' }
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert(
        'Permission Required',
        'Please allow access to your photo library to upload a workspace avatar.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Open Settings', onPress: () => Linking.openSettings() },
        ]
      );
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: Platform.OS === 'ios',
      aspect: [1, 1],
      quality: 0.8,
    });
    if (result.canceled) return;

    const asset = await prepareImageForUpload(result.assets[0]);
    setUploadingWsAvatar(true);
    try {
      const filename = asset.fileName || 'workspace-avatar.jpg';
      const mimeType = asset.mimeType || 'image/jpeg';
      // A workspace avatar belongs to the workspace — bill its quota rather
      // than slipping through as an unattributed personal avatar.
      const uploaded = await api.uploadFile(asset.uri, filename, mimeType, workspaceId);
      await api.updateWorkspace(workspaceId, { avatarUrl: uploaded.url });
      setWsAvatarUrl(uploaded.url);
      successNotification();
    } catch (err) {
      errorNotification();
      Alert.alert('Error', err.message || 'Failed to upload workspace avatar');
    } finally {
      setUploadingWsAvatar(false);
    }
  }, [workspaceId]);

  const handleRemoveWsAvatar = useCallback(async () => {
    try {
      await api.updateWorkspace(workspaceId, { avatarUrl: null });
      setWsAvatarUrl(null);
      successNotification();
    } catch (err) {
      errorNotification();
      Alert.alert('Error', err.message || 'Failed to remove workspace avatar');
    }
  }, [workspaceId]);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.bgPrimary }, isTablet && styles.tabletContainer]} edges={['bottom']}>
      <ScrollView
        contentContainerStyle={[styles.content, isTablet && { maxWidth: contentMaxWidth, alignSelf: 'center', width: '100%' }]}
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        contentInsetAdjustmentBehavior="automatic"
      >
        {/* User Card */}
        <TouchableOpacity
          style={[styles.userCard, { backgroundColor: colors.bgSecondary }]}
          onPress={() => navigation.navigate('EditProfile')}
          activeOpacity={0.6}
          accessibilityRole="button"
          accessibilityLabel="Edit profile"
        >
          {user?.avatarUrl ? (
            <Image source={{ uri: user.avatarUrl }} style={styles.avatarImg} accessibilityLabel={`${user?.displayName || 'User'} avatar`} />
          ) : (
            <View style={[styles.avatarImg, { backgroundColor: colors.primary }]}>
              <Text style={[styles.avatarText, { color: colors.primaryText }]} maxFontSizeMultiplier={1.2}>{getInitial(user?.displayName)}</Text>
            </View>
          )}
          <View style={styles.userInfo}>
            <Text style={[styles.userName, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.5}>
              {user?.displayName || 'User'}
            </Text>
            <Text style={[styles.userEmail, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>
              {user?.email || ''}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
        </TouchableOpacity>

        {/* Subscription */}
        <SectionHeader title="SUBSCRIPTION" colors={colors} />
        <View style={styles.group}>
          <SettingsRow
            icon="star-outline"
            label={effectivePlan === 'PRO' ? 'Pro Plan' : 'Upgrade to Pro'}
            onPress={() => navigation.navigate('Upgrade', { workspaceId })}
            colors={colors}
          />
        </View>

        {/* Account */}
        <SectionHeader title="ACCOUNT" colors={colors} />
        <View style={styles.group}>
          <SettingsRow
            icon="person-outline"
            label="Profile"
            onPress={() => navigation.navigate('EditProfile')}
            colors={colors}
          />
          <View style={[styles.separator, { backgroundColor: colors.border }]} />
          <SettingsRow
            icon="lock-closed-outline"
            label="Security"
            onPress={() => navigation.navigate('Security')}
            colors={colors}
          />
          <View style={[styles.separator, { backgroundColor: colors.border }]} />
          <SettingsRow
            icon="ban-outline"
            label="Blocked Users"
            onPress={() => navigation.navigate('BlockedUsers')}
            colors={colors}
          />
        </View>

        {/* Preferences */}
        <SectionHeader title="PREFERENCES" colors={colors} />
        <View style={styles.group}>
          <SettingsRow
            icon="color-palette-outline"
            label="Appearance"
            onPress={() => navigation.navigate('Appearance', { workspaceId })}
            colors={colors}
          />
          <View style={[styles.separator, { backgroundColor: colors.border }]} />
          <SettingsRow
            icon="notifications-outline"
            label="Notifications"
            onPress={() => navigation.navigate('Notifications', { workspaceId })}
            colors={colors}
          />
          <View style={[styles.separator, { backgroundColor: colors.border }]} />
          <SettingsRow
            icon="options-outline"
            label={`Message Density (${messageDensity.charAt(0).toUpperCase() + messageDensity.slice(1)})`}
            // ActionSheet, not Alert: Android's Alert keeps only the first 3
            // buttons, which silently dropped Cancel (and alerts aren't
            // back-dismissable), trapping the user until they picked one.
            onPress={() => setShowDensitySheet(true)}
            colors={colors}
          />
          <View style={[styles.separator, { backgroundColor: colors.border }]} />
          <SettingsRow
            icon="calendar-outline"
            label="Calendar Privacy"
            // ActionSheet, not a three-button Alert: Android lays those out
            // as neutral / negative / positive, which put Cancel in the
            // affirmative slot.
            onPress={() => setShowCalendarPrivacySheet(true)}
            colors={colors}
          />
        </View>

        {/* Workspace */}
        <SectionHeader title="WORKSPACE" colors={colors} />
        <View style={styles.group}>
          {isAdmin && (
            <>
              <TouchableOpacity
                style={[styles.row, { backgroundColor: colors.bgSecondary }]}
                onPress={() => {
                  selectionFeedback();
                  if (wsAvatarUrl) {
                    // <ActionSheet> below: native UIAlertController on iOS
                    // (as before), themed sheet on Android instead of a
                    // three-button Alert with Cancel in the affirmative slot.
                    setShowWsAvatarSheet(true);
                  } else {
                    handlePickWsAvatar();
                  }
                }}
                activeOpacity={0.6}
                disabled={uploadingWsAvatar}
                accessibilityRole="button"
                accessibilityLabel={wsAvatarUrl
                  ? `Workspace avatar for ${workspaceName}`
                  : `Add workspace avatar for ${workspaceName}`}
                accessibilityHint={wsAvatarUrl ? 'Opens options to change or remove the photo' : 'Opens the photo picker'}
                accessibilityState={{ busy: uploadingWsAvatar }}
              >
                <View style={styles.wsAvatarRow}>
                  <View style={[styles.wsAvatarThumb, { backgroundColor: colors.bgTertiary }]}>
                    {uploadingWsAvatar ? (
                      <ActivityIndicator size="small" color={colors.primary} />
                    ) : (
                      <>
                        <Text style={[styles.wsAvatarInitial, { color: colors.textSecondary }, wsAvatarUrl && styles.avatarFallback]} maxFontSizeMultiplier={1.5}>
                          {workspaceName.charAt(0).toUpperCase()}
                        </Text>
                        {wsAvatarUrl && (
                          <Image source={{ uri: wsAvatarUrl }} style={styles.wsAvatarImg} contentFit="cover" accessible={false} />
                        )}
                      </>
                    )}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.rowLabel, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.5}>Workspace Avatar</Text>
                    <Text style={[styles.rowSubtitle, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.6}>
                      {wsAvatarUrl ? 'Tap to change or remove' : 'Tap to upload a logo'}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
                </View>
              </TouchableOpacity>
              <View style={[styles.separator, { backgroundColor: colors.border }]} />
              <SettingsRow
                icon="pencil-outline"
                label="Rename Workspace"
                subtitle={workspaceName}
                onPress={() => {
                  setRenameText(workspaceName);
                  setShowRenameModal(true);
                }}
                colors={colors}
              />
              <View style={[styles.separator, { backgroundColor: colors.border }]} />
              <SettingsRow
                icon="people-outline"
                label="Members"
                onPress={() => navigation.navigate('WorkspaceMembers', { workspaceId })}
                colors={colors}
              />
              <View style={[styles.separator, { backgroundColor: colors.border }]} />
              <SettingsRow
                icon="download-outline"
                label="Export Workspace"
                onPress={async () => {
                  try {
                    const data = await api.exportWorkspaceData(workspaceId);
                    const json = JSON.stringify(data, null, 2);
                    const file = new File(Paths.cache, 'bandchat-workspace-export.json');
                    await file.write(json);
                    await Sharing.shareAsync(file.uri, { mimeType: 'application/json' });
                  } catch (err) {
                    Alert.alert('Error', err.message || 'Failed to export workspace');
                  }
                }}
                colors={colors}
              />
              <View style={[styles.separator, { backgroundColor: colors.border }]} />
              <SettingsRow
                icon="cloud-upload-outline"
                label="Import from Slack"
                onPress={() => Alert.alert(
                  'Desktop Feature',
                  `Slack workspace import is available on the web app at ${APP_BASE_URL}`,
                  [{ text: 'OK' }]
                )}
                colors={colors}
              />
              <View style={[styles.separator, { backgroundColor: colors.border }]} />
              <SettingsRow
                icon="person-add-outline"
                label="Invite People"
                onPress={() => navigation.navigate('Invite', { workspaceId })}
                colors={colors}
              />
              <View style={[styles.separator, { backgroundColor: colors.border }]} />
              <SettingsRow
                icon="settings-outline"
                label="Workspace Defaults"
                onPress={() => setShowDefaultsModal(true)}
                colors={colors}
              />
              <View style={[styles.separator, { backgroundColor: colors.border }]} />
              <SettingsRow
                icon="globe-outline"
                label="Band Website"
                onPress={() => navigation.navigate('WebsiteSettings', { workspaceId, workspaceName })}
                colors={colors}
              />
              <View style={[styles.separator, { backgroundColor: colors.border }]} />
            </>
          )}
          <SettingsRow
            icon="exit-outline"
            label="Leave Workspace"
            onPress={handleLeaveWorkspace}
            color="#f59e0b"
            colors={colors}
            showArrow={false}
          />
          {isAdmin && (
            <>
              <View style={[styles.separator, { backgroundColor: colors.border }]} />
              <SettingsRow
                icon="trash-outline"
                label="Delete Workspace"
                onPress={() => { setDeleteConfirmText(''); setShowDeleteModal(true); }}
                color="#ef4444"
                colors={colors}
                showArrow={false}
              />
            </>
          )}
        </View>

        {/* Support */}
        <SectionHeader title="SUPPORT" colors={colors} />
        <View style={styles.group}>
          {/* Two different audiences: the people who run this workspace,
              and the people who run BandChat. */}
          {(workspaceContactEmail || otherAdmins.length > 0) ? (
            <>
              <SettingsRow
                icon="people-outline"
                label={`Questions about ${workspaceName || 'this workspace'}`}
                subtitle={workspaceContactEmail
                  || (otherAdmins.length === 1
                    ? `Message ${otherAdmins[0].user?.displayName || 'the admin'}`
                    : 'Message an admin')}
                onPress={handleContactWorkspace}
                colors={colors}
              />
              <View style={[styles.separator, { backgroundColor: colors.border }]} />
            </>
          ) : null}
          <SettingsRow
            icon="mail-outline"
            label="Questions about BandChat"
            subtitle="admin@bandchat.app"
            onPress={() => Linking.openURL('mailto:admin@bandchat.app?subject=BandChat Support')}
            colors={colors}
          />
          <View style={[styles.separator, { backgroundColor: colors.border }]} />
          <SettingsRow
            icon="shield-checkmark-outline"
            label="Privacy Policy"
            onPress={() => Linking.openURL(`${APP_BASE_URL}/privacy`)}
            colors={colors}
          />
          <View style={[styles.separator, { backgroundColor: colors.border }]} />
          <SettingsRow
            icon="document-text-outline"
            label="Terms of Service"
            onPress={() => Linking.openURL(`${APP_BASE_URL}/terms`)}
            colors={colors}
          />
          <View style={[styles.separator, { backgroundColor: colors.border }]} />
          <SettingsRow
            icon="chatbubble-outline"
            label="Send Feedback"
            onPress={() => Linking.openURL('mailto:admin@bandchat.app?subject=BandChat Feedback')}
            colors={colors}
          />
          <View style={[styles.separator, { backgroundColor: colors.border }]} />
          <SettingsRow
            icon="sparkles-outline"
            label="About BandChat"
            subtitle="What's new in this version"
            onPress={() => { selectionFeedback(); setShowAboutModal(true); }}
            colors={colors}
          />
        </View>

        {/* App */}
        <SectionHeader title="APP" colors={colors} />
        <View style={styles.group}>
          <SettingsRow
            icon="log-out-outline"
            label="Log Out"
            onPress={handleLogout}
            color="#ef4444"
            colors={colors}
            showArrow={false}
          />
        </View>

        <Text style={[styles.version, { color: colors.textSecondary }]} accessibilityRole="text" maxFontSizeMultiplier={1.5}>
          BandChat v{Constants.expoConfig?.version || '1.0.0'}
        </Text>
      </ScrollView>

      {/* Rename Workspace Modal */}
      <Modal visible={showRenameModal} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setShowRenameModal(false)}>
        <KeyboardAvoidingView style={styles.modalOverlay} behavior="padding">
          <View style={[styles.modalContent, { backgroundColor: colors.modalBg }]} accessibilityViewIsModal>
            <Text style={[styles.modalTitle, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.6}>Rename Workspace</Text>
            <TextInput
              style={[styles.modalInput, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]}
              value={renameText}
              onChangeText={setRenameText}
              placeholder="Workspace name"
              placeholderTextColor={colors.textSecondary}
              maxLength={100}
              autoFocus
              selectTextOnFocus
              returnKeyType="done"
              onSubmitEditing={handleRenameWorkspace}
              accessibilityLabel="New workspace name"
            />
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: colors.bgTertiary }]}
                onPress={() => setShowRenameModal(false)}
                disabled={renaming}
                accessibilityRole="button"
                accessibilityLabel="Cancel"
              >
                <Text style={[styles.modalButtonText, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.5}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: '#22c55e' }, (!renameText.trim() || renameText.trim() === workspaceName) && { opacity: 0.5 }]}
                onPress={handleRenameWorkspace}
                disabled={renaming || !renameText.trim() || renameText.trim() === workspaceName}
                accessibilityRole="button"
                accessibilityLabel="Save new name"
              >
                <Text style={[styles.modalButtonText, { color: colors.primaryText }]} maxFontSizeMultiplier={1.5}>{renaming ? 'Saving...' : 'Save'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Delete Workspace Confirmation Modal */}
      <Modal visible={showDeleteModal} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setShowDeleteModal(false)}>
        <KeyboardAvoidingView style={styles.modalOverlay} behavior="padding">
          <View style={[styles.modalContent, { backgroundColor: colors.modalBg }]} accessibilityViewIsModal>
            <Text style={[styles.modalTitle, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.6}>Delete Workspace</Text>
            <Text style={[styles.modalDesc, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>
              This will permanently delete "{workspaceName}" and all its data. Type the workspace name to confirm:
            </Text>
            <TextInput
              style={[styles.modalInput, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]}
              value={deleteConfirmText}
              onChangeText={setDeleteConfirmText}
              placeholder={workspaceName}
              placeholderTextColor={colors.textSecondary}
              autoFocus
              accessibilityLabel="Type workspace name to confirm deletion"
            />
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: colors.bgTertiary }]}
                onPress={() => setShowDeleteModal(false)}
                disabled={deleting}
                accessibilityRole="button"
                accessibilityLabel="Cancel"
              >
                <Text style={[styles.modalButtonText, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.5}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: '#ef4444' }, deleteConfirmText.trim() !== workspaceName && { opacity: 0.5 }]}
                onPress={handleDeleteWorkspace}
                disabled={deleting || deleteConfirmText.trim() !== workspaceName}
                accessibilityRole="button"
                accessibilityLabel="Delete workspace"
              >
                {deleting ? (
                  <ActivityIndicator color="#ffffff" size="small" />
                ) : (
                  <Text style={styles.modalButtonTextWhite} maxFontSizeMultiplier={1.5}>Delete</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Workspace Defaults Modal */}
      <Modal visible={showDefaultsModal} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setShowDefaultsModal(false)}>
        {/* Tall form: scroll inside the card and lift above the keyboard, so
            the Venue field and Save button stay reachable (and large text
            doesn't push them off-screen). */}
        <KeyboardAvoidingView style={styles.modalOverlay} behavior="padding">
          <View style={[styles.modalContent, { backgroundColor: colors.modalBg, maxHeight: '100%', padding: 0 }]} accessibilityViewIsModal>
            <ScrollView contentContainerStyle={{ padding: 24 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
            <Text style={[styles.modalTitle, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.6}>Workspace Defaults</Text>

            {/* Currency */}
            <Text style={[styles.modalLabel, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>Currency</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={styles.chipScrollContent}>
              {CURRENCIES.map(cur => (
                <TouchableOpacity
                  key={cur}
                  style={[styles.chip, { backgroundColor: wsCurrency === cur ? colors.primary : colors.bgTertiary }]}
                  onPress={() => setWsCurrency(cur)}
                  disabled={savingDefaults}
                  hitSlop={{ top: 6, bottom: 6 }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: wsCurrency === cur }}
                  accessibilityLabel={`${cur} currency`}
                >
                  <Text style={[styles.chipText, { color: wsCurrency === cur ? colors.primaryText : colors.textPrimary }]} maxFontSizeMultiplier={1.2}>{cur}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            {/* Event Type */}
            <Text style={[styles.modalLabel, { color: colors.textSecondary, marginTop: 16 }]} maxFontSizeMultiplier={1.5}>Default Event Type</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={styles.chipScrollContent}>
              {EVENT_TYPES.map(et => (
                <TouchableOpacity
                  key={et.value}
                  style={[styles.chip, { backgroundColor: wsEventType === et.value ? colors.primary : colors.bgTertiary }]}
                  onPress={() => setWsEventType(et.value)}
                  disabled={savingDefaults}
                  hitSlop={{ top: 6, bottom: 6 }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: wsEventType === et.value }}
                  accessibilityLabel={`${et.label} event type`}
                >
                  <Text style={[styles.chipText, { color: wsEventType === et.value ? colors.primaryText : colors.textPrimary }]} maxFontSizeMultiplier={1.2}>{et.label}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            {/* Default Times */}
            <View style={styles.timeRow}>
              <View style={styles.timeCol}>
                <Text style={[styles.modalLabel, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>Start Time</Text>
                <TextInput
                  style={[styles.timeInput, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]}
                  value={wsStartTime}
                  onChangeText={setWsStartTime}
                  placeholder="19:00"
                  placeholderTextColor={colors.textSecondary}
                  editable={!savingDefaults}
                />
              </View>
              <View style={styles.timeCol}>
                <Text style={[styles.modalLabel, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>End Time</Text>
                <TextInput
                  style={[styles.timeInput, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]}
                  value={wsEndTime}
                  onChangeText={setWsEndTime}
                  placeholder="21:00"
                  placeholderTextColor={colors.textSecondary}
                  editable={!savingDefaults}
                />
              </View>
            </View>

            {/* Default Venue */}
            <Text style={[styles.modalLabel, { color: colors.textSecondary, marginTop: 8 }]} maxFontSizeMultiplier={1.5}>Default Venue</Text>
            <TextInput
              style={[styles.modalInput, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]}
              value={wsVenue}
              onChangeText={setWsVenue}
              placeholder="Leave blank for none"
              placeholderTextColor={colors.textSecondary}
              editable={!savingDefaults}
            />

            {/* Contact email */}
            <Text style={[styles.modalLabel, { color: colors.textSecondary, marginTop: 16 }]} maxFontSizeMultiplier={1.5}>Contact Email</Text>
            <TextInput
              style={[styles.modalInput, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]}
              value={wsContactEmail}
              onChangeText={setWsContactEmail}
              placeholder="e.g. info@yourband.com"
              placeholderTextColor={colors.textSecondary}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={254}
              editable={!savingDefaults}
              accessibilityLabel="Workspace contact email"
            />
            <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4 }} maxFontSizeMultiplier={1.5}>
              Where members can send questions about this workspace. Leave blank and they can message an admin instead. A new address gets a confirmation email before website messages are delivered to it.
            </Text>

            {/* Transition padding between songs */}
            <Text style={[styles.modalLabel, { color: colors.textSecondary, marginTop: 16 }]} maxFontSizeMultiplier={1.5}>Transition Between Songs</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={styles.chipScrollContent}>
              {[0, 10, 15, 20, 30, 45, 60].map(secs => (
                <TouchableOpacity
                  key={secs}
                  style={[styles.chip, { backgroundColor: wsTransitionPadding === secs ? colors.primary : colors.bgTertiary }]}
                  onPress={() => setWsTransitionPadding(secs)}
                  disabled={savingDefaults}
                  hitSlop={{ top: 6, bottom: 6 }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: wsTransitionPadding === secs }}
                  accessibilityLabel={secs === 0 ? 'No padding' : `${secs} seconds between songs`}
                >
                  <Text style={[styles.chipText, { color: wsTransitionPadding === secs ? colors.primaryText : colors.textPrimary }]} maxFontSizeMultiplier={1.2}>
                    {secs === 0 ? 'None' : `${secs}s`}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <Text style={{ color: colors.textSecondary, fontSize: 11, marginTop: 4 }} maxFontSizeMultiplier={1.5}>
              Added between songs in setlist totals for tuning and banter. The last song isn't padded.
            </Text>

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: colors.bgTertiary }]}
                onPress={() => setShowDefaultsModal(false)}
                disabled={savingDefaults}
                accessibilityRole="button"
                accessibilityLabel="Cancel"
              >
                <Text style={[styles.modalButtonText, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.5}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: colors.primary }]}
                onPress={handleSaveDefaults}
                disabled={savingDefaults}
                accessibilityRole="button"
                accessibilityLabel="Save"
              >
                {savingDefaults ? (
                  <ActivityIndicator color={colors.primaryText} size="small" />
                ) : (
                  <Text style={[styles.modalButtonTextWhite, { color: colors.primaryText }]} maxFontSizeMultiplier={1.5}>Save</Text>
                )}
              </TouchableOpacity>
            </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <ActionSheet
        visible={showAdminSheet}
        title={`Message an admin of ${workspaceName || 'this workspace'}`}
        actions={otherAdmins.map(m => ({
          label: m.user?.displayName || 'Admin',
          onPress: () => openAdminDM(m),
        }))}
        onClose={() => setShowAdminSheet(false)}
      />
      <ActionSheet
        visible={showDensitySheet}
        title="Message Density"
        actions={[
          { label: 'Comfortable', onPress: () => setMessageDensity('comfortable') },
          { label: 'Default', onPress: () => setMessageDensity('default') },
          { label: 'Compact', onPress: () => setMessageDensity('compact') },
        ]}
        onClose={() => setShowDensitySheet(false)}
      />
      <ActionSheet
        visible={showCalendarPrivacySheet}
        title="Calendar Privacy"
        message="When you have a scheduling conflict with another band, control what they see."
        actions={[
          { label: 'Busy only', onPress: () => api.setCalendarVisibility('BUSY_ONLY').catch(() => {}) },
          { label: 'Show band name', onPress: () => api.setCalendarVisibility('DETAILED').catch(() => {}) },
        ]}
        onClose={() => setShowCalendarPrivacySheet(false)}
      />
      <ActionSheet
        visible={showWsAvatarSheet}
        title="Workspace Avatar"
        actions={[
          { label: 'Change Photo', onPress: handlePickWsAvatar },
          { label: 'Remove Photo', destructive: true, onPress: handleRemoveWsAvatar },
        ]}
        onClose={() => setShowWsAvatarSheet(false)}
      />
      <WhatsNewModal
        mode="manual"
        visible={showAboutModal}
        onClose={() => setShowAboutModal(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  tabletContainer: { maxWidth: 700, width: '100%', alignSelf: 'center' },
  content: { padding: 16, paddingBottom: 40 },
  // User card
  userCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    padding: 16,
    marginBottom: 8,
  },
  avatarImg: {
    width: 56,
    height: 56,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  avatarText: { color: '#ffffff', fontSize: 22, fontWeight: '700' },
  userInfo: { flex: 1 },
  userName: { fontSize: 18, fontWeight: '700', marginBottom: 2 },
  userEmail: { fontSize: 14 },
  // Section
  sectionHeader: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginTop: 24,
    marginBottom: 8,
    marginLeft: 4,
  },
  group: {
    borderRadius: 12,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  rowIconContainer: { width: 30, alignItems: 'center', justifyContent: 'center' },
  rowLabel: { fontSize: 16, marginLeft: 4 },
  rowSubtitle: { fontSize: 13, marginLeft: 4, marginTop: 2 },
  rowArrow: { fontSize: 22, fontWeight: '300' },
  wsAvatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  wsAvatarThumb: {
    width: 44,
    height: 44,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  wsAvatarImg: {
    ...StyleSheet.absoluteFillObject,
    width: 44,
    height: 44,
    borderRadius: 10,
  },
  wsAvatarInitial: {
    fontSize: 20,
    fontWeight: '700',
  },
  avatarFallback: {
    position: 'absolute',
  },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: 50 },
  version: { fontSize: 13, textAlign: 'center', marginTop: 32 },
  // Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    padding: 24,
  },
  modalContent: { borderRadius: 12, padding: 24, maxWidth: 500, width: '100%' },
  modalTitle: { fontSize: 20, fontWeight: '700', marginBottom: 8 },
  modalDesc: { fontSize: 15, marginBottom: 16, lineHeight: 22 },
  modalInput: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    marginBottom: 16,
  },
  modalActions: { flexDirection: 'row', gap: 10 },
  modalButton: { flex: 1, paddingVertical: 12, borderRadius: 8, alignItems: 'center' },
  modalButtonText: { fontSize: 15, fontWeight: '600' },
  modalButtonTextWhite: { fontSize: 15, fontWeight: '600', color: '#ffffff' },
  modalLabel: { fontSize: 14, fontWeight: '500', marginBottom: 8 },
  // Chip styles for currency/event type
  // The chips are 36pt tall with a 6pt hitSlop above and below. hitSlop never
  // reaches past the parent's bounds, so the scroller is padded by that 6pt
  // (and its margins pulled in to match — the chips don't move); without the
  // padding the slop was clipped and the target stayed 36pt.
  chipScroll: { marginTop: -6, marginBottom: 2 },
  chipScrollContent: { paddingVertical: 6 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    marginRight: 8,
    minHeight: 36,
    justifyContent: 'center',
  },
  chipText: { fontSize: 14, fontWeight: '600' },
  // Time row
  timeRow: { flexDirection: 'row', gap: 12, marginTop: 16 },
  timeCol: { flex: 1 },
  timeInput: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 16,
    textAlign: 'center',
  },
});
