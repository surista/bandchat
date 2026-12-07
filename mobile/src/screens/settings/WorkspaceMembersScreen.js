import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  Modal,
  Alert,
  ActivityIndicator,
  RefreshControl,
  Platform,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import { mediumImpact, successNotification } from '../../utils/haptics';
import getInitial from '../../utils/getInitial';
import api from '../../services/api';
import { useLayout } from '../../hooks/useLayout';
import PressableRow from '../../components/PressableRow';
import ActionSheet from '../../components/ActionSheet';
import ErrorState from '../../components/ErrorState';

export default function WorkspaceMembersScreen({ route, navigation }) {
  const { workspaceId } = route.params;
  const { user } = useAuth()
  const { isTablet, contentMaxWidth } = useLayout();
  const { colors } = useTheme();
  const toast = useToast();

  const [members, setMembers] = useState([]);
  const [blockedIds, setBlockedIds] = useState(new Set());
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Action sheet
  const [selectedMember, setSelectedMember] = useState(null);
  const [showActions, setShowActions] = useState(false);
  const [updating, setUpdating] = useState(false);

  // Remove confirmation
  const [showRemoveConfirm, setShowRemoveConfirm] = useState(false);
  const [postAction, setPostAction] = useState('keep');


  useEffect(() => {
    api.getBlockedUsers().then(blocks => {
      setBlockedIds(new Set(blocks.map(b => b.blockedUserId)));
    }).catch(() => {});
  }, []);

  const [loadError, setLoadError] = useState(false);
  const loadMembers = useCallback(async () => {
    try {
      const ws = await api.getWorkspace(workspaceId);
      setMembers(ws.members || []);
      const me = (ws.members || []).find(m => m.userId === user?.id);
      setIsAdmin(me?.role === 'ADMIN');
      setLoadError(false);
    } catch (err) {
      setLoadError(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadMembers();
  }, [loadMembers]);

  const handleToggleRole = useCallback(async () => {
    if (!selectedMember) return;
    const newRole = selectedMember.role === 'ADMIN' ? 'MEMBER' : 'ADMIN';
    setUpdating(true);
    try {
      await api.updateMemberRole(workspaceId, selectedMember.userId, newRole);
      setShowActions(false);
      setSelectedMember(null);
      loadMembers();
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to update role');
    } finally {
      setUpdating(false);
    }
  }, [selectedMember, workspaceId, loadMembers]);

  const handleRemoveMember = useCallback(async () => {
    if (!selectedMember) return;
    setUpdating(true);
    try {
      await api.removeMember(workspaceId, selectedMember.userId, postAction);
      setShowRemoveConfirm(false);
      setShowActions(false);
      setSelectedMember(null);
      loadMembers();
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to remove member');
    } finally {
      setUpdating(false);
    }
  }, [selectedMember, workspaceId, postAction, loadMembers]);

  const openRemoveConfirm = useCallback(() => {
    setPostAction('keep');
    setShowRemoveConfirm(true);
  }, []);

  // Emails the member a reset link. Admins can't set a member's password:
  // it belongs to the member's whole account, not to this workspace.
  const openPasswordReset = useCallback(() => {
    // <ActionSheet> runs onClose before this, so work from the member captured
    // here rather than from state the close may clear.
    const member = selectedMember;
    setShowActions(false);
    if (!member) return;
    const name = member.user?.displayName || 'this member';
    // Let the sheet finish dismissing before the alert appears.
    setTimeout(() => {
      Alert.alert(
        'Send password reset email?',
        `We'll email ${name} a link to choose a new password. The link expires in 1 hour.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Send Email',
            onPress: async () => {
              try {
                const result = await api.adminResetPassword(workspaceId, member.userId);
                successNotification();
                toast.success(result?.message || `Reset link emailed to ${name}`);
                setSelectedMember(null);
              } catch (err) {
                Alert.alert('Error', err.message || 'Could not send the reset email');
              }
            },
          },
        ],
      );
    }, 350);
  }, [selectedMember, workspaceId, toast]);

  const visibleMembers = useMemo(
    () => members.filter(m => !blockedIds.has(m.userId)),
    [members, blockedIds]
  );

  const renderMember = useCallback(({ item }) => {
    const displayName = item.user?.displayName || 'Unknown';
    const email = item.user?.email || '';
    const isCurrentUser = item.userId === user?.id;
    return (
      <PressableRow
        style={[styles.memberCard, { backgroundColor: colors.bgSecondary }]}
        onPress={() => navigation.navigate('MemberProfile', {
          workspaceId,
          userId: item.userId,
          displayName: item.user?.displayName,
        })}
        onLongPress={() => {
          if (!isCurrentUser && isAdmin) {
            mediumImpact();
            setSelectedMember(item);
            setShowActions(true);
          }
        }}
        delayLongPress={400}
      >
        <View style={[styles.avatar, { backgroundColor: colors.primary }]}>
          <Text style={[styles.avatarText, { color: colors.primaryText }]}>{getInitial(displayName)}</Text>
        </View>
        <View style={styles.memberInfo}>
          <View style={styles.nameRow}>
            <Text style={[styles.memberName, { color: colors.textPrimary }]}>
              {displayName}
              {isCurrentUser ? ' (You)' : ''}
            </Text>
            <View style={[styles.roleBadge, {
              backgroundColor: item.role === 'ADMIN' ? colors.primary + '20' : colors.bgTertiary,
            }]}>
              <Text style={[styles.roleText, {
                color: item.role === 'ADMIN' ? colors.primary : colors.textSecondary,
              }]}>
                {item.role === 'ADMIN' ? 'Admin' : 'Member'}
              </Text>
            </View>
          </View>
          <Text style={[styles.memberEmail, { color: colors.textSecondary }]}>{email}</Text>
        </View>
      </PressableRow>
    );
  }, [colors, user?.id, isAdmin, navigation, workspaceId]);

  if (loading) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.bgPrimary }, isTablet && styles.tabletContainer]} edges={['bottom']}>
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.bgPrimary }, isTablet && styles.tabletContainer]} edges={['bottom']}>
      <FlatList
        data={visibleMembers}
        keyExtractor={(item) => item.userId}
        renderItem={renderMember}
        // Large-title header is translucent on iOS; inset the list (count bar
        // included, as the list header) so nothing renders underneath it.
        contentInsetAdjustmentBehavior="automatic"
        // A failed load used to render as a bare "0 members" bar.
        ListEmptyComponent={loadError ? (
          <ErrorState
            iconName="cloud-offline-outline"
            title="Couldn't load members"
            message="Check your connection and try again."
            onRetry={() => { setLoading(true); loadMembers(); }}
          />
        ) : (
          <ErrorState
            iconName="people-outline"
            title="No members yet"
            message="Invite your bandmates to get started."
          />
        )}
        ListHeaderComponent={loadError && visibleMembers.length === 0 ? null : (
          <View style={[styles.countBar, { backgroundColor: colors.bgSecondary }]}>
            <Text style={[styles.countText, { color: colors.textSecondary }]}>
              {visibleMembers.length} member{visibleMembers.length !== 1 ? 's' : ''}
            </Text>
          </View>
        )}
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

      <ActionSheet
        visible={showActions}
        title={selectedMember?.user?.displayName || 'Member'}
        actions={[
          {
            label: selectedMember?.role === 'ADMIN' ? 'Demote to Member' : 'Promote to Admin',
            onPress: handleToggleRole,
          },
          { label: 'Reset Password', onPress: openPasswordReset },
          { label: 'Remove from Workspace', destructive: true, onPress: openRemoveConfirm },
        ]}
        // Only hide the sheet. ActionSheet calls onClose *before* the chosen
        // action, so clearing selectedMember here meant Remove and Reset
        // Password opened with no member and did nothing / threw.
        onClose={() => setShowActions(false)}
      />

      {/* Remove Confirmation Modal */}
      <Modal visible={showRemoveConfirm} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setShowRemoveConfirm(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: colors.modalBg }]} accessibilityViewIsModal>
            <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>Remove Member</Text>
            <Text style={[styles.modalDesc, { color: colors.textSecondary }]}>
              Remove {selectedMember?.user?.displayName || 'this member'} from the workspace?
            </Text>
            <Text style={[styles.modalLabel, { color: colors.textSecondary }]}>
              What should happen to their messages?
            </Text>
            {['keep', 'anonymize', 'delete'].map(action => (
              <TouchableOpacity
                key={action}
                style={[
                  styles.radioRow,
                  postAction === action && { backgroundColor: colors.bgTertiary },
                ]}
                onPress={() => setPostAction(action)}
                activeOpacity={0.6}
              >
                <View style={[styles.radio, { borderColor: colors.border }]}>
                  {postAction === action && <View style={[styles.radioFill, { backgroundColor: colors.primary }]} />}
                </View>
                <Text style={[styles.radioLabel, { color: colors.textPrimary }]}>
                  {action === 'keep' ? 'Keep messages' : action === 'anonymize' ? 'Anonymize messages' : 'Delete messages'}
                </Text>
              </TouchableOpacity>
            ))}
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: colors.bgTertiary }]}
                onPress={() => setShowRemoveConfirm(false)}
                disabled={updating}
              >
                <Text style={[styles.modalButtonText, { color: colors.textPrimary }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: '#ef4444' }]}
                onPress={handleRemoveMember}
                disabled={updating}
              >
                {updating ? (
                  <ActivityIndicator color="#ffffff" size="small" />
                ) : (
                  <Text style={styles.modalButtonTextWhite}>Remove</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  tabletContainer: { maxWidth: 700, width: '100%', alignSelf: 'center' },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  // Rendered as the FlatList header, so cancel listContent's padding to keep
  // the bar full-bleed as it was when it sat above the list.
  countBar: { paddingHorizontal: 16, paddingVertical: 10, marginHorizontal: -12, marginTop: -12, marginBottom: 12 },
  countText: { fontSize: 14, fontWeight: '600' },
  listContent: { padding: 12, paddingBottom: 20 },
  // Member card
  memberCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  avatarText: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
  memberInfo: { flex: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  memberName: { fontSize: 15, fontWeight: '600', flex: 1 },
  roleBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  roleText: { fontSize: 12, fontWeight: '600' },
  memberEmail: { fontSize: 13, marginTop: 2 },
  // Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    padding: 24,
  },
  modalContent: { borderRadius: 12, padding: 24, maxWidth: 500, width: '100%' },
  modalTitle: { fontSize: 20, fontWeight: '700', marginBottom: 8 },
  modalDesc: { fontSize: 15, marginBottom: 16 },
  modalLabel: { fontSize: 14, fontWeight: '500', marginBottom: 10 },
  radioRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 8,
    marginBottom: 4,
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  radioFill: { width: 10, height: 10, borderRadius: 5 },
  radioLabel: { fontSize: 15 },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 16 },
  modalButton: { flex: 1, paddingVertical: 12, borderRadius: 8, alignItems: 'center' },
  modalButtonText: { fontSize: 15, fontWeight: '600' },
  modalButtonTextWhite: { fontSize: 15, fontWeight: '600', color: '#ffffff' },
  inputLabel: { fontSize: 14, fontWeight: '500', marginBottom: 6, marginTop: 12 },
  modalInput: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
  },
});
