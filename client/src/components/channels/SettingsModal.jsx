/* global __APP_VERSION__ */
/**
 * @fileoverview Settings modal extracted from Sidebar.
 * Contains profile, workspace, theme, members, band members, import, what's new, and support tabs.
 */

import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import api from '../../services/api';
import userPreferences, { useUserPreference } from '../../services/userPreferences';
import useIsAdmin from '../../hooks/useIsAdmin';
import Modal from '../common/Modal';
import { CURRENCIES } from '../../utils/currencies';
import BandMemberForm from '../band/BandMembers/BandMemberForm';
import Skeleton from '../common/Skeleton';
import ConfirmDialog from '../common/ConfirmDialog';
import { useEscapeToClose, useDialogFocus } from '../../hooks/useModalStack';
import SlackImportWizard from '../workspaces/SlackImportWizard';
import WebsiteTab from './WebsiteTab';
import WhatsNewModal from '../common/WhatsNewModal';

// Note: FREE_THEME_IDS is also defined in server/src/lib/planLimits.js.
// If these values change, update both locations.
const FREE_THEME_IDS = ['default', 'midnight', 'ocean'];

function SettingsModal({ isOpen, onClose, workspace, user, onLogout, onRefreshWorkspace, onStartDM }) {
  const navigate = useNavigate();
  const { updateUser } = useAuth();
  const { currentTheme, setTheme, themes, mode, toggleMode, globalTheme, setGlobalTheme, setWorkspaceTheme, getWorkspaceTheme } = useTheme();
  const toast = useToast();
  const showRepliesInline = useUserPreference('messages.showRepliesInline', false);

  const [settingsTab, setSettingsTab] = useState('profile');
  const [showAboutModal, setShowAboutModal] = useState(false);
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editAvatarUrl, setEditAvatarUrl] = useState('');
  const [profileLoading, setProfileLoading] = useState(false);
  const [emailLoading, setEmailLoading] = useState(false);
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [exportLoading, setExportLoading] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [settingsError, setSettingsError] = useState('');
  const [settingsSuccess, setSettingsSuccess] = useState('');
  const [avatarUploading, setAvatarUploading] = useState(false);
  // Password change
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  // Email change
  const [newEmail, setNewEmail] = useState('');
  const [emailPassword, setEmailPassword] = useState('');
  const [bandMembers, setBandMembers] = useState({ current: [], former: [], all: [] });
  const [bandMembersLoading, setBandMembersLoading] = useState(false);
  const [editingBandMember, setEditingBandMember] = useState(null);
  const [showBandMemberForm, setShowBandMemberForm] = useState(false);
  const [deleteBandMemberId, setDeleteBandMemberId] = useState(null);
  const [passwordResetMember, setPasswordResetMember] = useState(null);
  const [resetAdminPassword, setResetAdminPassword] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [removingMember, setRemovingMember] = useState(null);
  const [removePostAction, setRemovePostAction] = useState('keep');
  const [removeMergeUserId, setRemoveMergeUserId] = useState('');
  const [removeLoading, setRemoveLoading] = useState(false);
  // Bio editing
  const [editBio, setEditBio] = useState('');
  // Account deletion
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  // Workspace leave/delete
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [deleteWsConfirmOpen, setDeleteWsConfirmOpen] = useState(false);
  const [deleteWsName, setDeleteWsName] = useState('');
  const [wsActionLoading, setWsActionLoading] = useState(false);
  const [wsActionError, setWsActionError] = useState('');
  // Admin member editing
  const [editingMemberId, setEditingMemberId] = useState(null);
  const [editMemberName, setEditMemberName] = useState('');
  const [editMemberEmail, setEditMemberEmail] = useState('');
  const [editMemberLoading, setEditMemberLoading] = useState(false);
  // Slack import
  const [showSlackImport, setShowSlackImport] = useState(false);
  // Relink messages
  const [relinkLoading, setRelinkLoading] = useState(false);
  const [relinkResult, setRelinkResult] = useState(null);
  const [orphanedAuthors, setOrphanedAuthors] = useState(null);
  const [orphanLoading, setOrphanLoading] = useState(false);
  const [manualMappings, setManualMappings] = useState({});
  const [applyLoading, setApplyLoading] = useState(false);
  const [applyResult, setApplyResult] = useState(null);
  // Workspace defaults
  const [wsDefaultsLoading, setWsDefaultsLoading] = useState(false);
  const [wsCurrency, setWsCurrency] = useState(workspace?.currency || 'USD');
  const [wsEventType, setWsEventType] = useState(workspace?.defaultEventType || 'GIG');
  const [wsStartTime, setWsStartTime] = useState(workspace?.defaultStartTime || '19:00');
  const [wsEndTime, setWsEndTime] = useState(workspace?.defaultEndTime || '21:00');
  const [wsVenue, setWsVenue] = useState(workspace?.defaultVenue || '');
  const [wsContactEmail, setWsContactEmail] = useState(workspace?.contactEmail || '');
  const [wsTransitionPadding, setWsTransitionPadding] = useState(
    typeof workspace?.transitionPaddingSecs === 'number' ? workspace.transitionPaddingSecs : 15
  );
  const [wsDefaultsSaved, setWsDefaultsSaved] = useState(false);
  // Notification preferences
  const [notifPrefs, setNotifPrefs] = useState(null);
  const [notifPrefsLoading, setNotifPrefsLoading] = useState(false);

  // Reset form state when modal opens
  useEffect(() => {
    if (isOpen) {
      setEditDisplayName(user?.displayName || '');
      setEditAvatarUrl(user?.avatarUrl || '');
      setEditBio(user?.bio || '');
      setSettingsError('');
      setSettingsSuccess('');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setNewEmail('');
      setEmailPassword('');
      setSettingsTab('profile');
      // Re-sync workspace defaults
      setWsCurrency(workspace?.currency || 'USD');
      setWsEventType(workspace?.defaultEventType || 'GIG');
      setWsStartTime(workspace?.defaultStartTime || '19:00');
      setWsEndTime(workspace?.defaultEndTime || '21:00');
      setWsVenue(workspace?.defaultVenue || '');
      setWsContactEmail(workspace?.contactEmail || '');
      setWsTransitionPadding(
        typeof workspace?.transitionPaddingSecs === 'number' ? workspace.transitionPaddingSecs : 15
      );
      setWsDefaultsSaved(false);
    }
  }, [isOpen, user?.displayName, user?.avatarUrl, user?.bio]);

  // ESC key to close — through the shared overlay stack, so Escape on a
  // ConfirmDialog/Modal opened from inside Settings closes only that dialog
  // instead of taking Settings (and any unsaved edits) down with it.
  useEscapeToClose(isOpen, onClose);
  // Move focus into the dialog on open; restore it to the trigger on close.
  const dialogContentRef = useRef(null);
  useDialogFocus(isOpen, dialogContentRef);
  // Backdrop closes only when the press both starts and ends on it (a text
  // selection drag released over the backdrop must not discard the form).
  const pressStartedOnBackdrop = useRef(false);

  // Clear error/success messages when switching tabs
  useEffect(() => {
    setSettingsError('');
    setSettingsSuccess('');
  }, [settingsTab]);

  // Load band members when bandmembers tab is selected
  useEffect(() => {
    if (settingsTab === 'bandmembers' && workspace?.id) {
      loadBandMembers();
    }
  }, [settingsTab, workspace?.id]);

  // Load notification preferences when notifications tab is selected
  useEffect(() => {
    if (settingsTab === 'notifications' && workspace?.id) {
      setNotifPrefsLoading(true);
      api.getNotificationPreferences(workspace.id)
        .then(data => setNotifPrefs(data))
        .catch(() => setNotifPrefs({ notifyDMs: true, notifyMentions: true, notifyGigChanges: true, notifyAnnouncements: true, notifyChannelMessages: true }))
        .finally(() => setNotifPrefsLoading(false));
    }
  }, [settingsTab, workspace?.id]);

  const isAdmin = useIsAdmin(workspace);
  // Support tab: where a question about this workspace goes. The workspace's
  // own contact email first, then the one set for its band website; with
  // neither, members message an admin directly.
  const isWorkspaceAdmin = isAdmin;
  const workspaceContactEmail = (workspace?.contactEmail || workspace?.websiteConfig?.contactEmail || '').trim();
  const otherAdmins = (workspace?.members || []).filter(
    (m) => m.role === 'ADMIN' && m.userId !== user?.id
  );

  const loadBandMembers = async () => {
    setBandMembersLoading(true);
    try {
      const data = await api.getBandMembers(workspace.id);
      setBandMembers(data);
    } catch (err) {
      setSettingsError(err.message);
    } finally {
      setBandMembersLoading(false);
    }
  };

  const handleSaveBandMember = async (data) => {
    setProfileLoading(true);
    setSettingsError('');
    try {
      if (editingBandMember) {
        await api.updateBandMember(editingBandMember.id, data);
      } else {
        await api.createBandMember(workspace.id, data);
      }
      await loadBandMembers();
      setShowBandMemberForm(false);
      setEditingBandMember(null);
    } catch (err) {
      setSettingsError(err.message);
    } finally {
      setProfileLoading(false);
    }
  };

  const handleDeleteBandMember = async (memberId) => {
    try {
      await api.deleteBandMember(memberId);
      await loadBandMembers();
      setDeleteBandMemberId(null);
    } catch (err) {
      setSettingsError(err.message);
      setDeleteBandMemberId(null);
    }
  };

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 10 * 1024 * 1024) {
      setSettingsError('File size must be less than 10MB');
      return;
    }

    setAvatarUploading(true);
    setSettingsError('');
    try {
      // This is the signed-in user's own profile picture, not a workspace
      // asset — upload it under the avatar scope so it isn't billed to
      // whichever workspace happens to be open.
      const result = await api.uploadFile(file);
      setEditAvatarUrl(result.url);
    } catch (err) {
      setSettingsError(err.message || 'Failed to upload avatar');
    } finally {
      setAvatarUploading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <>
      {createPortal(
        <div
          className="modal-backdrop !items-start !pt-12"
          role="dialog"
          aria-modal="true"
          aria-label="Settings"
          onMouseDown={(e) => { pressStartedOnBackdrop.current = e.target === e.currentTarget; }}
          onClick={(e) => {
            const startedHere = pressStartedOnBackdrop.current;
            pressStartedOnBackdrop.current = false;
            if (startedHere && e.target === e.currentTarget) onClose();
          }}
        >
          <div ref={dialogContentRef} tabIndex={-1} className="modal-content max-w-3xl max-h-modal flex flex-col outline-none">
            <div className="modal-header">
              <h3>Settings</h3>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close settings"
                className="text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] text-2xl leading-none min-w-[44px] min-h-[44px] -my-2 -mr-2 flex items-center justify-center rounded-lg"
              >
                &times;
              </button>
            </div>

            {/* Tabs */}
            <div className="border-b border-[var(--color-modal-border)]" role="tablist">
              {/* Row 1: Personal settings + general */}
              <div className="flex justify-start sm:justify-center overflow-x-auto scrollbar-hide">
                {[
                  ['profile', 'Profile'],
                  ['workspace', 'Workspace'],
                  ['theme', 'Theme'],
                  ['notifications', 'Notifications'],
                  ['whatsnew', 'New'],
                  ['plan', 'Plan'],
                  ['support', 'Support'],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    role="tab"
                    aria-selected={settingsTab === key}
                    onClick={() => setSettingsTab(key)}
                    className={`px-3 pt-3 pb-3.5 font-medium whitespace-nowrap transition-colors text-sm ${
                      settingsTab === key
                        ? 'text-[var(--color-primary)] border-b-2 border-[var(--color-primary)]'
                        : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {/* Row 2: Admin-only tabs */}
              {isAdmin && (
                <div className="flex justify-start sm:justify-center overflow-x-auto scrollbar-hide">
                  {[
                    ['members', 'Members'],
                    ['bandmembers', 'Band'],
                    ['import', 'Import'],
                    ['website', 'Website'],
                  ].map(([key, label]) => (
                    <button
                      key={key}
                      role="tab"
                      aria-selected={settingsTab === key}
                      onClick={() => setSettingsTab(key)}
                      className={`px-3 pt-2 pb-2.5 font-medium whitespace-nowrap transition-colors text-sm ${
                        settingsTab === key
                          ? 'text-[var(--color-primary)] border-b-2 border-[var(--color-primary)]'
                          : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-6" role="tabpanel">
              {settingsError && (
                <div className="bg-red-900/50 border border-red-500 text-red-200 px-4 py-2 rounded-lg mb-4" role="alert">
                  {settingsError}
                </div>
              )}
              {settingsSuccess && (
                <div className="bg-green-900/50 border border-green-500 text-green-200 px-4 py-2 rounded-lg mb-4" role="alert">
                  {settingsSuccess}
                </div>
              )}

              {/* Profile Tab */}
              {settingsTab === 'profile' && (
                <div className="space-y-4">
                  {/* Profile Info Section */}
                  <form
                    className="bg-[var(--color-modal-card)] rounded-lg p-5 border border-[var(--color-modal-border)]"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setProfileLoading(true);
                      setSettingsError('');
                      setSettingsSuccess('');
                      try {
                        const updated = await api.updateProfile({
                          displayName: editDisplayName,
                          avatarUrl: editAvatarUrl || null,
                          bio: editBio || null
                        });
                        updateUser(updated);
                        setSettingsSuccess('Profile updated successfully');
                      } catch (err) {
                        setSettingsError(err.message);
                      } finally {
                        setProfileLoading(false);
                      }
                    }}
                  >
                    <h4 className="text-lg font-medium text-[var(--color-text-primary)] mb-4">Profile Information</h4>
                    <div className="mb-4">
                      <label className="modal-label">Display Name</label>
                      <input
                        type="text"
                        value={editDisplayName}
                        onChange={(e) => setEditDisplayName(e.target.value)}
                        className="modal-input"
                        required
                      />
                    </div>
                    <div className="mb-4">
                      <label className="modal-label">Avatar</label>
                      <div className="flex items-start gap-4">
                        <div className="flex-shrink-0">
                          {editAvatarUrl ? (
                            <img
                              src={editAvatarUrl}
                              alt="Avatar preview"
                              className="w-16 h-16 rounded-full object-cover border-2 border-[var(--color-modal-border)]"
                            />
                          ) : (
                            <div className="w-16 h-16 rounded-full bg-[var(--color-accent)] flex items-center justify-center text-white text-2xl font-medium">
                              {editDisplayName?.charAt(0).toUpperCase() || '?'}
                            </div>
                          )}
                        </div>
                        <div className="flex-1">
                          <label className="block">
                            <span className="btn btn-secondary cursor-pointer inline-block">
                              {avatarUploading ? 'Uploading...' : 'Upload Photo'}
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={handleAvatarUpload}
                              disabled={avatarUploading}
                              className="hidden"
                            />
                          </label>
                          <p className="text-xs text-[var(--color-text-muted)] mt-2">
                            Max 10MB. JPG, PNG, GIF, WebP.
                          </p>
                          {editAvatarUrl && (
                            <button
                              type="button"
                              onClick={() => setEditAvatarUrl('')}
                              className="text-xs text-red-400 hover:text-red-300 mt-1"
                            >
                              Remove avatar
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[var(--color-text-secondary)] mb-1">
                        Bio
                      </label>
                      <textarea
                        value={editBio}
                        onChange={(e) => setEditBio(e.target.value)}
                        className="w-full bg-[var(--color-modal-input)] border border-[var(--color-modal-border)] rounded px-3 py-2 text-[var(--color-text-primary)] placeholder-[var(--color-text-muted)]"
                        placeholder="Tell others about yourself..."
                        rows={3}
                        maxLength={500}
                      />
                      <p className="text-xs text-[var(--color-text-muted)] mt-1">
                        {editBio.length}/500 characters
                      </p>
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={profileLoading}
                        className="btn btn-primary"
                      >
                        {profileLoading ? 'Saving...' : 'Update Profile'}
                      </button>
                    </div>
                  </form>

                  {/* Calendar Privacy */}
                  <div className="bg-[var(--color-modal-card)] rounded-lg p-5 border border-[var(--color-modal-border)]">
                    <h4 className="text-lg font-medium text-[var(--color-text-primary)] mb-2">Calendar Privacy</h4>
                    <p className="text-sm text-[var(--color-text-muted)] mb-4">
                      When you have a scheduling conflict with another band, control what they see.
                    </p>
                    <div className="flex flex-col gap-2">
                      {[
                        { value: 'BUSY_ONLY', label: 'Show as Busy only', desc: 'Other bands just see "Busy — other commitment"' },
                        { value: 'DETAILED', label: 'Show band name & event type', desc: 'Other bands see "Gig with [band name]"' },
                      ].map(opt => (
                        <label key={opt.value} className="flex items-start gap-3 p-3 rounded-lg hover:bg-[var(--color-bg-tertiary)] cursor-pointer">
                          <input
                            type="radio"
                            name="calendarVisibility"
                            value={opt.value}
                            checked={(user?.calendarVisibility || 'BUSY_ONLY') === opt.value}
                            onChange={async () => {
                              try {
                                await api.setCalendarVisibility(opt.value);
                                updateUser({ calendarVisibility: opt.value });
                              } catch (err) {
                                console.error('Failed to update calendar visibility:', err);
                              }
                            }}
                            className="mt-1"
                          />
                          <div>
                            <div className="text-sm font-medium text-[var(--color-text-primary)]">{opt.label}</div>
                            <div className="text-xs text-[var(--color-text-muted)]">{opt.desc}</div>
                          </div>
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* Email Section */}
                  <form
                    className="bg-[var(--color-modal-card)] rounded-lg p-5 border border-[var(--color-modal-border)]"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setEmailLoading(true);
                      setSettingsError('');
                      setSettingsSuccess('');
                      try {
                        await api.requestEmailChange(newEmail, emailPassword);
                        setSettingsSuccess('Verification email sent to ' + newEmail);
                        setNewEmail('');
                        setEmailPassword('');
                      } catch (err) {
                        setSettingsError(err.message);
                      } finally {
                        setEmailLoading(false);
                      }
                    }}
                  >
                    <h4 className="text-lg font-medium text-[var(--color-text-primary)] mb-4">Change Email</h4>
                    <p className="text-sm text-[var(--color-text-muted)] mb-4">
                      Current email: <span className="text-[var(--color-text-primary)]">{user?.email}</span>
                    </p>
                    <div className="mb-4">
                      <label className="modal-label">New Email Address</label>
                      <input
                        type="email"
                        value={newEmail}
                        onChange={(e) => setNewEmail(e.target.value)}
                        className="modal-input"
                        placeholder="new@email.com"
                        required
                      />
                    </div>
                    <div className="mb-4">
                      <label className="modal-label">Current Password</label>
                      <input
                        type="password"
                        value={emailPassword}
                        onChange={(e) => setEmailPassword(e.target.value)}
                        className="modal-input"
                        placeholder="Enter your password to confirm"
                        required
                      />
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={emailLoading || !newEmail}
                        className="btn btn-blue"
                      >
                        {emailLoading ? 'Sending...' : 'Send Verification Email'}
                      </button>
                    </div>
                  </form>

                  {/* Password Section */}
                  <form
                    className="bg-[var(--color-modal-card)] rounded-lg p-5 border border-[var(--color-modal-border)]"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (newPassword !== confirmPassword) {
                        setSettingsError('New passwords do not match');
                        return;
                      }
                      setPasswordLoading(true);
                      setSettingsError('');
                      setSettingsSuccess('');
                      try {
                        await api.changePassword(currentPassword, newPassword);
                        setSettingsSuccess('Password changed successfully');
                        setCurrentPassword('');
                        setNewPassword('');
                        setConfirmPassword('');
                      } catch (err) {
                        setSettingsError(err.message);
                      } finally {
                        setPasswordLoading(false);
                      }
                    }}
                  >
                    <h4 className="text-lg font-medium text-[var(--color-text-primary)] mb-4">Change Password</h4>
                    <div className="mb-4">
                      <label className="modal-label">Current Password</label>
                      <input
                        type="password"
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        className="modal-input"
                        placeholder="Enter current password"
                      />
                      <p className="text-xs text-[var(--color-text-muted)] mt-1">
                        Leave blank if you signed up with Google and haven't set a password
                      </p>
                    </div>
                    <div className="mb-4">
                      <label className="modal-label">New Password</label>
                      <input
                        type="password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        className="modal-input"
                        placeholder="Min 8 chars, upper + lower + number"
                        minLength={8}
                        maxLength={128}
                        required
                      />
                    </div>
                    <div className="mb-4">
                      <label className="modal-label">Confirm New Password</label>
                      <input
                        type="password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="modal-input"
                        placeholder="Confirm new password"
                        maxLength={128}
                        required
                      />
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={passwordLoading || !newPassword || !confirmPassword}
                        className="btn btn-blue"
                      >
                        {passwordLoading ? 'Changing...' : 'Change Password'}
                      </button>
                    </div>
                  </form>

                  {/* Export My Data */}
                  <div className="bg-[var(--color-modal-card)] rounded-lg p-5 border border-[var(--color-modal-border)]">
                    <h4 className="text-lg font-medium text-[var(--color-text-primary)] mb-2">Export My Data</h4>
                    <p className="text-sm text-[var(--color-text-muted)] mb-3">
                      Download all your data as a JSON file including your profile, messages, and content you created.
                    </p>
                    <button
                      onClick={async () => {
                        setExportLoading(true);
                        setSettingsError('');
                        try {
                          await api.exportUserData();
                          setSettingsSuccess('Export downloaded');
                        } catch (err) {
                          setSettingsError(err.message);
                        } finally {
                          setExportLoading(false);
                        }
                      }}
                      disabled={exportLoading}
                      className="btn btn-blue"
                    >
                      {exportLoading ? 'Exporting...' : 'Download My Data'}
                    </button>
                  </div>

                  {/* Delete Account */}
                  <div className="bg-[var(--color-modal-card)] rounded-lg p-5 border border-red-900/50">
                    <h4 className="text-lg font-medium text-red-400 mb-2">Delete Account</h4>
                    <p className="text-sm text-[var(--color-text-muted)] mb-3">
                      This will permanently delete your account across all workspaces. Your messages will be anonymized and your profile data removed. This cannot be undone. If you just want to leave this workspace, you can do that under the Workspace tab.
                    </p>
                    {!deleteConfirmOpen ? (
                      <button
                        onClick={() => setDeleteConfirmOpen(true)}
                        className="btn bg-red-600 hover:bg-red-700 text-white"
                      >
                        Delete My Account
                      </button>
                    ) : (
                      <div className="bg-red-900/30 border border-red-700 rounded-lg p-4 space-y-3">
                        <p className="text-sm text-red-300 font-medium">
                          Are you sure? This will permanently delete your account. Your messages will be anonymized and your profile data removed.
                        </p>
                        {user?.hasPassword && (
                          <input
                            type="password"
                            placeholder="Enter your password to confirm"
                            value={deletePassword}
                            onChange={(e) => setDeletePassword(e.target.value)}
                            className="modal-input w-full"
                            autoComplete="current-password"
                          />
                        )}
                        {deleteError && (
                          <p className="text-sm text-red-400">{deleteError}</p>
                        )}
                        <div className="flex gap-2">
                          <button
                            onClick={async () => {
                              if (user?.hasPassword && !deletePassword) {
                                setDeleteError('Password is required');
                                return;
                              }
                              setDeleteError('');
                              setDeleteLoading(true);
                              try {
                                await api.deleteAccount(deletePassword || undefined);
                                onLogout();
                              } catch (err) {
                                setDeleteError(err.message);
                              } finally {
                                setDeleteLoading(false);
                              }
                            }}
                            disabled={deleteLoading || (user?.hasPassword && !deletePassword)}
                            className="btn btn-danger"
                          >
                            {deleteLoading ? 'Deleting...' : 'Permanently Delete'}
                          </button>
                          <button
                            onClick={() => { setDeleteConfirmOpen(false); setDeleteError(''); setDeletePassword(''); }}
                            className="btn btn-secondary"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Theme Tab */}
              {settingsTab === 'theme' && (
                <div>
                  {/* Dark/Light Mode Toggle */}
                  <div className="flex items-center justify-between mb-6 p-3 bg-[var(--color-bg-secondary)] rounded-lg">
                    <span className="text-[var(--color-text-secondary)] text-sm font-medium">Appearance</span>
                    <div className="flex rounded-lg bg-[var(--color-bg-primary)] p-0.5">
                      <button
                        onClick={() => mode !== 'dark' && toggleMode()}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm transition-colors ${
                          mode === 'dark' ? 'bg-[var(--color-bg-tertiary)] text-[var(--color-text-primary)]' : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]'
                        }`}
                      >
                        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                          <path d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
                        </svg>
                        Dark
                      </button>
                      <button
                        onClick={() => mode !== 'light' && toggleMode()}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm transition-colors ${
                          mode === 'light' ? 'bg-[var(--color-bg-tertiary)] text-[var(--color-text-primary)]' : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]'
                        }`}
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
                        </svg>
                        Light
                      </button>
                    </div>
                  </div>
                  {/* Per-workspace theme toggle */}
                  {workspace && (
                    <div className="flex items-center justify-between mb-4 p-3 bg-[var(--color-bg-secondary)] rounded-lg">
                      <div>
                        <span className="text-sm font-medium text-[var(--color-text-primary)]">Custom theme for {workspace.name}</span>
                        <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
                          {getWorkspaceTheme(workspace.id)
                            ? `Using ${themes[getWorkspaceTheme(workspace.id)]?.name || 'custom'} for this band`
                            : `Uses your default theme (${themes[globalTheme]?.name || 'Default'})`}
                        </p>
                      </div>
                      <button
                        role="switch"
                        aria-checked={!!getWorkspaceTheme(workspace.id)}
                        aria-label={`Custom theme for ${workspace.name}`}
                        onClick={() => {
                          if (getWorkspaceTheme(workspace.id)) {
                            setWorkspaceTheme(workspace.id, null);
                          } else {
                            setWorkspaceTheme(workspace.id, currentTheme);
                          }
                        }}
                        className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] focus-visible:ring-offset-2 ${
                          getWorkspaceTheme(workspace.id) ? 'bg-[var(--color-primary)]' : 'bg-[var(--color-bg-tertiary)]'
                        }`}
                      >
                        <span className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                          getWorkspaceTheme(workspace.id) ? 'translate-x-6' : 'translate-x-1'
                        }`} />
                      </button>
                    </div>
                  )}

                  <div className="flex items-center justify-between mb-6 p-3 bg-[var(--color-bg-secondary)] rounded-lg">
                    <div>
                      <span className="text-sm font-medium text-[var(--color-text-primary)]">Expand replies inline</span>
                      <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
                        Show thread replies indented under the message, in addition to the thread panel
                      </p>
                    </div>
                    <button
                      role="switch"
                      aria-checked={showRepliesInline}
                      aria-label="Expand replies inline"
                      onClick={() => userPreferences.set('messages.showRepliesInline', !showRepliesInline)}
                      className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors flex-shrink-0 focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] focus-visible:ring-offset-2 ${
                        showRepliesInline ? 'bg-[var(--color-primary)]' : 'bg-[var(--color-bg-tertiary)]'
                      }`}
                    >
                      <span className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                        showRepliesInline ? 'translate-x-6' : 'translate-x-1'
                      }`} />
                    </button>
                  </div>

                  <p className="text-[var(--color-text-muted)] mb-4">
                    {workspace && getWorkspaceTheme(workspace.id)
                      ? `Choose a theme for ${workspace.name}`
                      : 'Choose your default theme'}
                  </p>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-3" role="radiogroup" aria-label="Theme selection">
                    {Object.entries(themes).map(([id, theme]) => {
                      const isLocked = workspace?.effectivePlan !== 'PRO' && !FREE_THEME_IDS.includes(id);
                      const isActive = currentTheme === id;
                      return (
                      <button
                        key={id}
                        role="radio"
                        aria-checked={isActive}
                        aria-disabled={isLocked || undefined}
                        onClick={() => {
                          if (isLocked) return;
                          if (workspace && getWorkspaceTheme(workspace.id)) {
                            setWorkspaceTheme(workspace.id, id);
                          } else {
                            setGlobalTheme(id);
                          }
                        }}
                        className={`p-3 rounded-lg border-2 transition-all ${
                          isLocked ? 'opacity-50 cursor-not-allowed' :
                          isActive
                            ? 'border-[var(--color-primary)] ring-2 ring-[var(--color-primary)]/30'
                            : 'border-[var(--color-modal-border)] hover:border-[var(--color-border)]'
                        }`}
                      >
                        <div className="flex gap-1 mb-2">
                          <div
                            className="w-4 h-4 rounded"
                            style={{ backgroundColor: theme.sidebar }}
                          />
                          <div
                            className="w-4 h-4 rounded"
                            style={{ backgroundColor: theme.sidebarActive }}
                          />
                          <div
                            className="w-4 h-4 rounded"
                            style={{ backgroundColor: theme.primary }}
                          />
                        </div>
                        <div className="text-xs font-medium text-[var(--color-text-secondary)]">
                          {isLocked ? '🔒 ' : ''}{theme.name}
                        </div>
                        {isActive && (
                          <div className="text-xs text-[var(--color-primary)] mt-1">Active</div>
                        )}
                      </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Members Tab (Admin only) */}
              {settingsTab === 'members' && (
                <div className="space-y-2">
                  {/* Export Workspace Data (Admin) */}
                  <div className="p-3 bg-[var(--color-modal-card)] rounded-lg mb-4">
                    <h4 className="text-sm font-medium text-[var(--color-text-primary)] mb-1">Export Workspace Data</h4>
                    <p className="text-xs text-[var(--color-text-muted)] mb-2">Download all workspace data as JSON (channels, messages, songs, gigs, etc.)</p>
                    <button
                      onClick={async () => {
                        setExportLoading(true);
                        setSettingsError('');
                        try {
                          await api.exportWorkspaceData(workspace.id);
                          setSettingsSuccess('Workspace export downloaded');
                        } catch (err) {
                          setSettingsError(err.message);
                        } finally {
                          setExportLoading(false);
                        }
                      }}
                      disabled={exportLoading}
                      className="btn btn-blue text-sm"
                    >
                      {exportLoading ? 'Exporting...' : 'Download Workspace Data'}
                    </button>
                  </div>

                  {workspace.members?.map((member) => (
                    <div
                      key={member.user.id}
                      className="p-3 bg-[var(--color-modal-card)] rounded-lg"
                    >
                      {editingMemberId === member.user.id ? (
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            setEditMemberLoading(true);
                            try {
                              const updates = {};
                              if (editMemberName.trim() !== member.user.displayName) {
                                updates.displayName = editMemberName.trim();
                              }
                              if (editMemberEmail.trim().toLowerCase() !== member.user.email?.toLowerCase()) {
                                updates.email = editMemberEmail.trim();
                              }
                              if (Object.keys(updates).length > 0) {
                                await api.adminUpdateMember(workspace.id, member.user.id, updates);
                                setEditingMemberId(null);
                                if (onRefreshWorkspace) onRefreshWorkspace();
                              } else {
                                setEditingMemberId(null);
                              }
                            } catch (err) {
                              toast.error(err.message);
                            } finally {
                              setEditMemberLoading(false);
                            }
                          }}
                          className="space-y-2"
                        >
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded bg-[var(--color-accent)] flex items-center justify-center text-white font-medium flex-shrink-0">
                              {editMemberName?.charAt(0)?.toUpperCase() || '?'}
                            </div>
                            <div className="flex-1 space-y-2">
                              <input
                                type="text"
                                value={editMemberName}
                                onChange={(e) => setEditMemberName(e.target.value)}
                                className="modal-input w-full"
                                placeholder="Display name"
                                required
                                minLength={2}
                                maxLength={50}
                                autoFocus
                              />
                              <input
                                type="email"
                                value={editMemberEmail}
                                onChange={(e) => setEditMemberEmail(e.target.value)}
                                className="modal-input w-full"
                                placeholder="Email address"
                                required
                              />
                            </div>
                          </div>
                          <div className="flex gap-2 justify-end">
                            <button
                              type="button"
                              onClick={() => setEditingMemberId(null)}
                              className="btn btn-secondary text-xs"
                              disabled={editMemberLoading}
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              className="btn btn-blue text-xs"
                              disabled={editMemberLoading}
                            >
                              {editMemberLoading ? 'Saving...' : 'Save'}
                            </button>
                          </div>
                        </form>
                      ) : (
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            {member.user.avatarUrl ? (
                              <img
                                src={member.user.avatarUrl}
                                alt=""
                                className="w-8 h-8 rounded-full object-cover"
                              />
                            ) : (
                              <div className="w-8 h-8 rounded-full bg-[var(--color-accent)] flex items-center justify-center text-white font-medium">
                                {member.user.displayName?.charAt(0).toUpperCase()}
                              </div>
                            )}
                            <div>
                              <div className="font-medium text-[var(--color-text-primary)]">
                                {member.user.displayName}
                                {member.user.id === user?.id && (
                                  <span className="text-[var(--color-text-muted)] ml-1">(you)</span>
                                )}
                              </div>
                              <div className="text-sm text-[var(--color-text-muted)]">{member.user.email}</div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            {member.user.id !== user?.id && (
                              <>
                                <button
                                  onClick={() => {
                                    setEditingMemberId(member.user.id);
                                    setEditMemberName(member.user.displayName || '');
                                    setEditMemberEmail(member.user.email || '');
                                  }}
                                  className="text-xs text-green-400 hover:text-green-300 px-2 py-1"
                                >
                                  Edit
                                </button>
                                <button
                                  onClick={() => {
                                    setPasswordResetMember(member);
                                    setResetAdminPassword('');
                                    setResetNewPassword('');
                                  }}
                                  className="text-xs text-blue-400 hover:text-blue-300 px-2 py-1"
                                >
                                  Reset PW
                                </button>
                                <button
                                  onClick={() => {
                                    setRemovingMember(member);
                                    setRemovePostAction('keep');
                                    setRemoveMergeUserId('');
                                  }}
                                  className="text-xs text-red-400 hover:text-red-300 px-2 py-1"
                                >
                                  Remove
                                </button>
                              </>
                            )}
                            <select
                              value={member.role}
                              disabled={member.user.id === user?.id}
                              onChange={async (e) => {
                                try {
                                  await api.updateMemberRole(
                                    workspace.id,
                                    member.user.id,
                                    e.target.value
                                  );
                                  if (onRefreshWorkspace) onRefreshWorkspace();
                                } catch (err) {
                                  toast.error(err.message);
                                }
                              }}
                              className="modal-input w-auto"
                            >
                              <option value="MEMBER">Member</option>
                              <option value="ADMIN">Admin</option>
                            </select>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}

                  {/* Remove Member Modal */}
                  <Modal isOpen={!!removingMember} onClose={() => setRemovingMember(null)} title={removingMember ? `Remove ${removingMember.user.displayName}?` : ''}>
                        <div className="p-6 pt-0">
                          <p className="text-[var(--color-text-muted)] text-sm mb-4">
                            What should happen to their messages?
                          </p>
                          <div className="space-y-2 mb-4">
                            <label className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="radio"
                                name="postAction"
                                value="keep"
                                checked={removePostAction === 'keep'}
                                onChange={(e) => setRemovePostAction(e.target.value)}
                              />
                              <span className="text-[var(--color-text-primary)]">Keep messages as-is</span>
                            </label>
                            <label className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="radio"
                                name="postAction"
                                value="hide"
                                checked={removePostAction === 'hide'}
                                onChange={(e) => setRemovePostAction(e.target.value)}
                              />
                              <span className="text-[var(--color-text-primary)]">Hide all messages</span>
                            </label>
                            <label className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="radio"
                                name="postAction"
                                value="delete"
                                checked={removePostAction === 'delete'}
                                onChange={(e) => setRemovePostAction(e.target.value)}
                              />
                              <span className="text-[var(--color-text-primary)]">Delete all messages</span>
                            </label>
                            <label className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="radio"
                                name="postAction"
                                value="anonymize"
                                checked={removePostAction === 'anonymize'}
                                onChange={(e) => setRemovePostAction(e.target.value)}
                              />
                              <span className="text-[var(--color-text-primary)]">Show as "Removed User"</span>
                            </label>
                            <label className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="radio"
                                name="postAction"
                                value="merge"
                                checked={removePostAction === 'merge'}
                                onChange={(e) => setRemovePostAction(e.target.value)}
                              />
                              <span className="text-[var(--color-text-primary)]">Transfer messages to another member</span>
                            </label>
                            {removePostAction === 'merge' && (
                              <select
                                value={removeMergeUserId}
                                onChange={(e) => setRemoveMergeUserId(e.target.value)}
                                className="modal-input ml-6 mt-2"
                              >
                                <option value="">Select member...</option>
                                {workspace.members
                                  ?.filter(m => m.user.id !== removingMember.user.id && m.user.id !== user?.id)
                                  .map(m => (
                                    <option key={m.user.id} value={m.user.id}>
                                      {m.user.displayName}
                                    </option>
                                  ))}
                              </select>
                            )}
                          </div>
                          <div className="flex gap-2 justify-end">
                            <button
                              onClick={() => setRemovingMember(null)}
                              className="btn btn-secondary"
                              disabled={removeLoading}
                            >
                              Cancel
                            </button>
                            <button
                              onClick={async () => {
                                if (removePostAction === 'merge' && !removeMergeUserId) {
                                  toast.warning('Please select a member to transfer messages to');
                                  return;
                                }
                                setRemoveLoading(true);
                                try {
                                  await api.removeMember(
                                    workspace.id,
                                    removingMember.user.id,
                                    removePostAction,
                                    removeMergeUserId || null
                                  );
                                  setRemovingMember(null);
                                  if (onRefreshWorkspace) onRefreshWorkspace();
                                } catch (err) {
                                  toast.error(err.message);
                                } finally {
                                  setRemoveLoading(false);
                                }
                              }}
                              className="btn bg-red-600 hover:bg-red-700 text-white"
                              disabled={removeLoading}
                            >
                              {removeLoading ? 'Removing...' : 'Remove Member'}
                            </button>
                          </div>
                        </div>
                  </Modal>
                </div>
              )}

              {/* Band Members Tab (Admin only) */}
              {settingsTab === 'bandmembers' && (
                <div>
                  {showBandMemberForm ? (
                    <div>
                      <h4 className="text-lg font-medium text-[var(--color-text-primary)] mb-4">
                        {editingBandMember ? 'Edit Band Member' : 'Add Band Member'}
                      </h4>
                      <BandMemberForm
                        member={editingBandMember}
                        onSave={handleSaveBandMember}
                        onCancel={() => {
                          setShowBandMemberForm(false);
                          setEditingBandMember(null);
                        }}
                        loading={profileLoading}
                        workspaceMembers={workspace?.members || []}
                        workspaceId={workspace?.id}
                      />
                    </div>
                  ) : (
                    <div>
                      <div className="flex items-center justify-between mb-4">
                        <p className="text-[var(--color-text-muted)]">Manage band member history for the timeline</p>
                        <button
                          onClick={() => setShowBandMemberForm(true)}
                          className="btn btn-primary"
                        >
                          + Add Member
                        </button>
                      </div>

                      {bandMembersLoading ? (
                        <div className="space-y-4 p-4">
                          {Array.from({length: 3}).map((_, i) => <Skeleton.ListItem key={i} />)}
                        </div>
                      ) : (
                        <div className="space-y-4">
                          {(() => {
                            const currentRegular = bandMembers.current.filter(m => !m.isGuest);
                            const formerRegular = bandMembers.former.filter(m => !m.isGuest);
                            const guests = bandMembers.all.filter(m => m.isGuest);
                            const currentIds = new Set(bandMembers.current.map(m => m.id));
                            const formerIds = new Set(bandMembers.former.map(m => m.id));
                            const incomplete = bandMembers.all.filter(m =>
                              !m.isGuest && !currentIds.has(m.id) && !formerIds.has(m.id)
                            );
                            const hasMembers = currentRegular.length > 0 || formerRegular.length > 0 || guests.length > 0 || incomplete.length > 0;

                            const renderMemberCard = (member, variant = 'default') => {
                              const instruments = [...new Set(member.stints?.flatMap(s => s.instruments || (s.instrument ? [s.instrument] : [])) || [])];

                              let subtitle = '';
                              if (variant === 'current') {
                                const earliestYear = member.stints?.length > 0
                                  ? Math.min(...member.stints.map(s => new Date(s.startDate).getFullYear()))
                                  : null;
                                subtitle = `${instruments.length > 0 ? instruments.join(', ') : 'Unknown'} ${earliestYear ? `• Since ${earliestYear}` : ''}`;
                              } else if (variant === 'former') {
                                const years = member.stints?.length > 0 ? (() => {
                                  const starts = member.stints.map(s => new Date(s.startDate).getFullYear());
                                  const ends = member.stints.filter(s => s.endDate).map(s => new Date(s.endDate).getFullYear());
                                  const minYear = Math.min(...starts);
                                  const maxYear = ends.length > 0 ? Math.max(...ends) : minYear;
                                  return minYear === maxYear ? `${minYear}` : `${minYear}–${maxYear}`;
                                })() : '';
                                subtitle = `${instruments.length > 0 ? instruments.join(', ') : 'Unknown'} ${years ? `• ${years}` : ''}`;
                              } else if (variant === 'guest') {
                                subtitle = instruments.length > 0 ? instruments.join(', ') : 'Guest musician';
                              } else if (variant === 'incomplete') {
                                subtitle = 'No instruments defined';
                              }

                              const cardClasses = {
                                current: 'bg-[var(--color-modal-card)] rounded-lg',
                                former: 'bg-[var(--color-modal-card)] rounded-lg opacity-75',
                                guest: 'bg-purple-900/20 border border-purple-800/30 rounded-lg',
                                incomplete: 'bg-red-900/20 border border-red-800/30 rounded-lg'
                              };
                              const avatarClasses = {
                                current: 'bg-gray-600',
                                former: 'bg-gray-600',
                                guest: 'bg-purple-700',
                                incomplete: 'bg-red-700'
                              };
                              const subtitleClasses = {
                                current: 'text-[var(--color-text-muted)]',
                                former: 'text-[var(--color-text-muted)]',
                                guest: 'text-purple-300',
                                incomplete: 'text-red-300'
                              };

                              return (
                                <div key={member.id} className={`flex items-center justify-between p-3 ${cardClasses[variant] || cardClasses.current}`}>
                                  <div className="flex items-center gap-3">
                                    {member.imageUrl ? (
                                      <img src={member.imageUrl} alt={member.name} className="w-10 h-10 rounded-full object-cover flex-shrink-0" />
                                    ) : (
                                      <div className={`w-10 h-10 rounded-full ${avatarClasses[variant] || avatarClasses.current} flex items-center justify-center text-white font-medium flex-shrink-0`}>
                                        {member.name?.charAt(0).toUpperCase()}
                                      </div>
                                    )}
                                    <div>
                                      <div className="font-medium text-[var(--color-text-primary)]">{member.name}</div>
                                      <div className={`text-sm ${subtitleClasses[variant] || subtitleClasses.current}`}>
                                        {subtitle}
                                      </div>
                                    </div>
                                  </div>
                                  <div className="flex gap-2">
                                    <button
                                      onClick={() => {
                                        setEditingBandMember(member);
                                        setShowBandMemberForm(true);
                                      }}
                                      className="text-blue-400 hover:text-blue-300 text-sm"
                                    >
                                      Edit
                                    </button>
                                    <button
                                      onClick={() => setDeleteBandMemberId(member.id)}
                                      className="text-red-400 hover:text-red-300 text-sm"
                                    >
                                      Delete
                                    </button>
                                  </div>
                                </div>
                              );
                            };

                            return (
                              <>
                                {currentRegular.length > 0 && (
                                  <div>
                                    <h5 className="text-sm font-medium text-[var(--color-text-muted)] uppercase tracking-wide mb-2">
                                      Current Members ({currentRegular.length})
                                    </h5>
                                    <div className="space-y-2">
                                      {currentRegular.map(m => renderMemberCard(m, 'current'))}
                                    </div>
                                  </div>
                                )}
                                {formerRegular.length > 0 && (
                                  <div>
                                    <h5 className="text-sm font-medium text-[var(--color-text-muted)] uppercase tracking-wide mb-2">
                                      Former Members ({formerRegular.length})
                                    </h5>
                                    <div className="space-y-2">
                                      {formerRegular.map(m => renderMemberCard(m, 'former'))}
                                    </div>
                                  </div>
                                )}
                                {guests.length > 0 && (
                                  <div>
                                    <h5 className="text-sm font-medium text-purple-400 uppercase tracking-wide mb-2">
                                      Guest Musicians ({guests.length})
                                    </h5>
                                    <div className="space-y-2">
                                      {guests.map(m => renderMemberCard(m, 'guest'))}
                                    </div>
                                  </div>
                                )}
                                {incomplete.length > 0 && (
                                  <div>
                                    <h5 className="text-sm font-medium text-red-400 uppercase tracking-wide mb-2">
                                      Incomplete Members ({incomplete.length})
                                    </h5>
                                    <p className="text-xs text-[var(--color-text-muted)] mb-2">These members have no instruments/dates. Edit or delete them.</p>
                                    <div className="space-y-2">
                                      {incomplete.map(m => renderMemberCard(m, 'incomplete'))}
                                    </div>
                                  </div>
                                )}
                                {!hasMembers && (
                                  <div className="text-center py-8 text-[var(--color-text-muted)]">
                                    <p className="mb-2">No band members added yet</p>
                                    <p className="text-sm">Add members to see them on the Band Members timeline</p>
                                  </div>
                                )}
                              </>
                            );
                          })()}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Workspace Tab */}
              {settingsTab === 'workspace' && (
                <div className="space-y-4">
                  <div className="bg-[var(--color-modal-card)] rounded-lg p-5 border border-[var(--color-modal-border)]">
                    <h4 className="text-lg font-medium text-[var(--color-text-primary)] mb-3">Workspace</h4>
                    <div className="flex items-start gap-4">
                      {/* Workspace Avatar */}
                      <div className="flex flex-col items-center gap-1.5">
                        <div className="w-16 h-16 rounded-xl overflow-hidden flex items-center justify-center bg-[var(--color-bg-tertiary)]">
                          {workspace.avatarUrl ? (
                            <img src={workspace.avatarUrl} alt="" className="w-full h-full object-cover" />
                          ) : (
                            <span className="text-2xl font-bold text-[var(--color-text-muted)]">{workspace.name.charAt(0).toUpperCase()}</span>
                          )}
                        </div>
                        {isAdmin && (
                          <label className="text-xs text-[var(--color-text-link)] hover:underline cursor-pointer">
                            {workspace.avatarUrl ? 'Change' : 'Upload'}
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/gif,image/webp,image/heic,image/heif"
                              className="hidden"
                              onChange={async (e) => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                if (file.size > 10 * 1024 * 1024) {
                                  setWsActionError('File size must be less than 10MB');
                                  return;
                                }
                                try {
                                  const result = await api.uploadFile(file, workspace.id);
                                  await api.updateWorkspace(workspace.id, { avatarUrl: result.url });
                                  if (onRefreshWorkspace) onRefreshWorkspace();
                                } catch (err) {
                                  setWsActionError(err.message || 'Failed to upload avatar');
                                }
                                e.target.value = '';
                              }}
                            />
                          </label>
                        )}
                        {isAdmin && workspace.avatarUrl && (
                          <button
                            className="text-xs text-[var(--color-text-muted)] hover:text-red-400"
                            onClick={async () => {
                              try {
                                await api.updateWorkspace(workspace.id, { avatarUrl: null });
                                if (onRefreshWorkspace) onRefreshWorkspace();
                              } catch (err) {
                                setWsActionError(err.message);
                              }
                            }}
                          >
                            Remove
                          </button>
                        )}
                      </div>
                      {/* Workspace Name */}
                      <div className="flex-1 min-w-0">
                        {isAdmin ? (
                          <input
                            type="text"
                            defaultValue={workspace.name}
                            maxLength={100}
                            className="modal-input w-full"
                            onBlur={async (e) => {
                              const newName = e.target.value.trim();
                              if (newName && newName !== workspace.name) {
                                try {
                                  await api.updateWorkspace(workspace.id, { name: newName });
                                  if (onRefreshWorkspace) onRefreshWorkspace();
                                } catch (err) {
                                  e.target.value = workspace.name;
                                  setWsActionError(err.message);
                                }
                              } else {
                                e.target.value = workspace.name;
                              }
                            }}
                            onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }}
                          />
                        ) : (
                          <p className="text-sm text-[var(--color-text-primary)] font-medium">{workspace.name}</p>
                        )}
                        <p className="text-xs text-[var(--color-text-muted)] mt-2">{workspace.members?.length || 0} members</p>
                      </div>
                    </div>
                  </div>

                  {/* Workspace Defaults (Admin only) */}
                  {isAdmin && (
                    <div className="bg-[var(--color-modal-card)] rounded-lg p-5 border border-[var(--color-modal-border)]">
                      <h4 className="text-lg font-medium text-[var(--color-text-primary)] mb-4">Workspace Defaults</h4>
                      <div className="space-y-4">
                        <div>
                          <label className="modal-label">Currency</label>
                          <select value={wsCurrency} onChange={(e) => setWsCurrency(e.target.value)} className="modal-input">
                            {CURRENCIES.map(c => (
                              <option key={c.code} value={c.code}>{c.symbol} - {c.name} ({c.code})</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="modal-label">Default Event Type</label>
                          <select value={wsEventType} onChange={(e) => setWsEventType(e.target.value)} className="modal-input">
                            <option value="GIG">Gig</option>
                            <option value="REHEARSAL">Rehearsal</option>
                            <option value="RECORDING">Recording</option>
                            <option value="OTHER">Other</option>
                          </select>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <label className="modal-label">Default Start Time</label>
                            <input type="time" value={wsStartTime} onChange={(e) => setWsStartTime(e.target.value)} className="modal-input" />
                          </div>
                          <div>
                            <label className="modal-label">Default End Time</label>
                            <input type="time" value={wsEndTime} onChange={(e) => setWsEndTime(e.target.value)} className="modal-input" />
                          </div>
                        </div>
                        <div>
                          <label className="modal-label">Default Venue</label>
                          <input type="text" value={wsVenue} onChange={(e) => setWsVenue(e.target.value)} className="modal-input" placeholder="e.g., Ebisu Noah" />
                        </div>
                        <div>
                          <label className="modal-label" htmlFor="ws-contact-email">Contact Email</label>
                          <input
                            id="ws-contact-email"
                            type="email"
                            value={wsContactEmail}
                            onChange={(e) => setWsContactEmail(e.target.value)}
                            className="modal-input"
                            placeholder="e.g., info@yourband.com"
                            maxLength={254}
                            autoComplete="off"
                          />
                          <div className="text-xs text-[var(--color-text-muted)] mt-1">
                            Where members can send questions about {workspace?.name || 'this workspace'} (shown under Settings → Support). Leave blank and members can message an admin directly instead.
                          </div>
                        </div>
                        <div>
                          <label className="modal-label">Transition Time Between Songs</label>
                          <select
                            value={wsTransitionPadding}
                            onChange={(e) => setWsTransitionPadding(Number(e.target.value))}
                            className="modal-input"
                          >
                            <option value={0}>No padding (pure song durations)</option>
                            <option value={10}>10 seconds</option>
                            <option value={15}>15 seconds (default)</option>
                            <option value={20}>20 seconds</option>
                            <option value={30}>30 seconds</option>
                            <option value={45}>45 seconds</option>
                            <option value={60}>60 seconds</option>
                          </select>
                          <div className="text-xs text-[var(--color-text-muted)] mt-1">
                            Added between songs in setlist totals to account for tuning, banter, and gear changes. The last song of the gig isn't padded.
                          </div>
                        </div>
                        {wsDefaultsSaved && (
                          <div className="text-green-400 text-sm">Defaults saved.</div>
                        )}
                        <button
                          className="btn bg-green-600 hover:bg-green-700 text-white"
                          disabled={wsDefaultsLoading}
                          onClick={async () => {
                            setWsDefaultsLoading(true);
                            setWsDefaultsSaved(false);
                            try {
                              await api.updateWorkspace(workspace.id, {
                                currency: wsCurrency,
                                defaultEventType: wsEventType,
                                defaultStartTime: wsStartTime,
                                defaultEndTime: wsEndTime,
                                defaultVenue: wsVenue,
                                contactEmail: wsContactEmail.trim(),
                                transitionPaddingSecs: wsTransitionPadding
                              });
                              setWsDefaultsSaved(true);
                              if (onRefreshWorkspace) onRefreshWorkspace();
                            } catch (err) {
                              setWsActionError(err.message);
                            } finally {
                              setWsDefaultsLoading(false);
                            }
                          }}
                        >
                          {wsDefaultsLoading ? 'Saving...' : 'Save Defaults'}
                        </button>
                      </div>
                    </div>
                  )}

                  {wsActionError && (
                    <div className="bg-red-900/50 border border-red-500 text-red-200 px-4 py-2 rounded-lg">
                      {wsActionError}
                    </div>
                  )}

                  {/* Leave Workspace */}
                  <div className="bg-[var(--color-modal-card)] rounded-lg p-5 border border-[var(--color-modal-border)]">
                    <h4 className="text-lg font-medium text-[var(--color-text-primary)] mb-2">Leave Workspace</h4>
                    <p className="text-sm text-[var(--color-text-muted)] mb-4">
                      You will lose access to all channels and messages in this workspace. You can rejoin later with an invite code.
                    </p>
                    {!leaveConfirmOpen ? (
                      <button
                        onClick={() => { setLeaveConfirmOpen(true); setWsActionError(''); }}
                        className="btn bg-red-600 hover:bg-red-700 text-white"
                      >
                        Leave Workspace
                      </button>
                    ) : (
                      <div className="bg-red-900/30 border border-red-700 rounded-lg p-4 space-y-3">
                        <p className="text-sm text-red-300 font-medium">
                          Are you sure you want to leave {workspace.name}?
                        </p>
                        <div className="flex gap-2">
                          <button
                            onClick={async () => {
                              setWsActionLoading(true);
                              setWsActionError('');
                              try {
                                await api.leaveWorkspace(workspace.id);
                                onClose();
                                navigate('/');
                              } catch (err) {
                                setWsActionError(err.message);
                              } finally {
                                setWsActionLoading(false);
                              }
                            }}
                            disabled={wsActionLoading}
                            className="btn btn-danger"
                          >
                            {wsActionLoading ? 'Leaving...' : 'Confirm Leave'}
                          </button>
                          <button
                            onClick={() => { setLeaveConfirmOpen(false); setWsActionError(''); }}
                            className="btn btn-secondary"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Delete Workspace (Admin only) */}
                  {isAdmin && (
                    <div className="bg-[var(--color-modal-card)] rounded-lg p-5 border border-red-900/50">
                      <h4 className="text-lg font-medium text-red-400 mb-2">Delete Workspace</h4>
                      <p className="text-sm text-[var(--color-text-muted)] mb-4">
                        Permanently delete this workspace and all its data including channels, messages, songs, setlists, and gigs. This cannot be undone.
                      </p>
                      {!deleteWsConfirmOpen ? (
                        <button
                          onClick={() => { setDeleteWsConfirmOpen(true); setDeleteWsName(''); setWsActionError(''); }}
                          className="btn bg-red-600 hover:bg-red-700 text-white"
                        >
                          Delete Workspace
                        </button>
                      ) : (
                        <div className="bg-red-900/30 border border-red-700 rounded-lg p-4 space-y-3">
                          <p className="text-sm text-red-300 font-medium">
                            Type <span className="font-bold text-[var(--color-text-primary)]">{workspace.name}</span> to confirm deletion:
                          </p>
                          <input
                            type="text"
                            value={deleteWsName}
                            onChange={(e) => setDeleteWsName(e.target.value)}
                            className="modal-input"
                            placeholder={workspace.name}
                            autoFocus
                          />
                          <div className="flex gap-2">
                            <button
                              onClick={async () => {
                                setWsActionLoading(true);
                                setWsActionError('');
                                try {
                                  await api.deleteWorkspace(workspace.id);
                                  onClose();
                                  navigate('/');
                                } catch (err) {
                                  setWsActionError(err.message);
                                } finally {
                                  setWsActionLoading(false);
                                }
                              }}
                              disabled={wsActionLoading || deleteWsName !== workspace.name}
                              className="btn btn-danger"
                            >
                              {wsActionLoading ? 'Deleting...' : 'Permanently Delete'}
                            </button>
                            <button
                              onClick={() => { setDeleteWsConfirmOpen(false); setDeleteWsName(''); setWsActionError(''); }}
                              className="btn btn-secondary"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* What's New Tab */}
              {settingsTab === 'whatsnew' && (
                <div className="space-y-4">
                  <div className="bg-[var(--color-modal-card)] rounded-lg p-4 border border-[var(--color-modal-border)]">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-xs bg-green-600/20 text-green-400 px-2 py-0.5 rounded">NEW</span>
                      <span className="text-sm text-[var(--color-text-muted)]">v1.05.07</span>
                    </div>
                    <h4 className="font-medium text-[var(--color-text-primary)] mb-1">All Messages, Pin Setlists & Stage Plot Upgrades</h4>
                    <p className="text-sm text-[var(--color-text-muted)]">
                      All Messages feed across all channels. Pin setlists to channels with expandable song list (key, BPM, MC breaks). Calendar splits into Upcoming/Past. Stage plot resize, flip, rotate with real instrument images. Poll push notifications. Mobile pin setlist UI. Security and backup fixes.
                    </p>
                  </div>
                  <div className="bg-[var(--color-modal-card)] rounded-lg p-4 border border-[var(--color-modal-border)]">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-sm text-[var(--color-text-muted)]">v1.04.95</span>
                    </div>
                    <h4 className="font-medium text-[var(--color-text-primary)] mb-1">Stage Plots, Swipe React & Bug Fixes</h4>
                    <p className="text-sm text-[var(--color-text-muted)]">
                      Drag-and-drop stage plot editor with 20+ equipment icons and text labels. Swipe left to react, right to reply. Dismiss link previews on your own messages. iPad-optimized layouts and workspace backup/restore.
                    </p>
                  </div>
                  <div className="bg-[var(--color-modal-card)] rounded-lg p-4 border border-[var(--color-modal-border)]">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-sm text-[var(--color-text-muted)]">v1.04.59</span>
                    </div>
                    <h4 className="font-medium text-[var(--color-text-primary)] mb-1">Gig Time Fields & Setlist Rename</h4>
                    <p className="text-sm text-[var(--color-text-muted)]">
                      Sound check, doors, and stage times for gigs. Rename setlists inline. Mobile API caching for faster loading.
                    </p>
                  </div>
                  <div className="bg-[var(--color-modal-card)] rounded-lg p-4 border border-[var(--color-modal-border)]">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-sm text-[var(--color-text-muted)]">v1.04.49</span>
                    </div>
                    <h4 className="font-medium text-[var(--color-text-primary)] mb-1">Soft-Delete & Demo Workspace</h4>
                    <p className="text-sm text-[var(--color-text-muted)]">
                      Accounts and workspaces have a 30-day recovery window before permanent deletion. Admin dashboard for managing deleted items.
                    </p>
                  </div>
                  <div className="bg-[var(--color-modal-card)] rounded-lg p-4 border border-[var(--color-modal-border)]">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-sm text-[var(--color-text-muted)]">v1.04.40</span>
                    </div>
                    <h4 className="font-medium text-[var(--color-text-primary)] mb-1">Security & Performance</h4>
                    <p className="text-sm text-[var(--color-text-muted)]">
                      Security hardening, bookmarks, image thumbnails, swipe gestures, upcoming event banner, and API caching.
                    </p>
                  </div>
                  <div className="bg-[var(--color-modal-card)] rounded-lg p-4 border border-[var(--color-modal-border)]">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-sm text-[var(--color-text-muted)]">v1.04.37</span>
                    </div>
                    <h4 className="font-medium text-[var(--color-text-primary)] mb-1">Calendar & Profiles</h4>
                    <p className="text-sm text-[var(--color-text-muted)]">
                      Sort calendar events newest-first with a toggle, tap band members to view profiles and stats, and security hardening across the platform.
                    </p>
                  </div>
                  <div className="bg-[var(--color-modal-card)] rounded-lg p-4 border border-[var(--color-modal-border)]">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-sm text-[var(--color-text-muted)]">v1.04.27</span>
                    </div>
                    <h4 className="font-medium text-[var(--color-text-primary)] mb-1">Quality & Polish</h4>
                    <p className="text-sm text-[var(--color-text-muted)]">
                      Per-workspace currency, message density settings, admin role guards, and dozens of bug fixes across web and mobile.
                    </p>
                  </div>
                  <div className="bg-[var(--color-modal-card)] rounded-lg p-4 border border-[var(--color-modal-border)]">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-sm text-[var(--color-text-muted)]">v1.04.11</span>
                    </div>
                    <h4 className="font-medium text-[var(--color-text-primary)] mb-1">App Store Launch</h4>
                    <p className="text-sm text-[var(--color-text-muted)]">
                      BandChat on iOS! Content moderation, account deletion, and App Store compliance.
                    </p>
                  </div>
                  <div className="bg-[var(--color-modal-card)] rounded-lg p-4 border border-[var(--color-modal-border)]">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-sm text-[var(--color-text-muted)]">v1.01</span>
                    </div>
                    <h4 className="font-medium text-[var(--color-text-primary)] mb-1">Band Features & Themes</h4>
                    <p className="text-sm text-[var(--color-text-muted)]">
                      Songs, setlists, calendar, stats, bulk import with metadata, MC sections, 20+ themes, and Slack workspace import.
                    </p>
                  </div>
                </div>
              )}

              {/* Plan Tab */}
              {settingsTab === 'plan' && (
                <div className="space-y-6">
                  {/* Current Plan */}
                  <div className={`p-4 rounded-lg border-2 ${
                    workspace?.effectivePlan === 'PRO'
                      ? 'border-green-500/30 bg-green-900/10'
                      : 'border-[var(--color-border)] bg-[var(--color-bg-secondary)]'
                  }`}>
                    <div className="flex items-center gap-3 mb-2">
                      <span className="text-2xl">{workspace?.effectivePlan === 'PRO' ? '⭐' : '🆓'}</span>
                      <div>
                        <h3 className="text-lg font-bold text-[var(--color-text-primary)]">
                          {workspace?.effectivePlan === 'PRO' ? 'Pro Plan' : 'Free Plan'}
                        </h3>
                        {workspace?.effectivePlan === 'PRO' && workspace?.planSource && (
                          <p className="text-xs text-[var(--color-text-muted)]">
                            via {workspace.planSource === 'APPLE' ? 'App Store' : workspace.planSource === 'GOOGLE' ? 'Google Play' : workspace.planSource}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  {workspace?.effectivePlan !== 'PRO' ? (
                    <>
                      {/* Feature comparison for free users */}
                      <div>
                        <h4 className="text-sm font-medium text-[var(--color-text-primary)] mb-3">Unlock with Pro</h4>
                        <div className="space-y-2">
                          {[
                            'Unlimited members',
                            'Unlimited songs & setlists',
                            'Full message history',
                            '10GB storage',
                            'Band Kitty (shared finances)',
                            'Gig Stats & revenue tracking',
                            'Practice Dashboard',
                            'Song Intelligence',
                            'Slack workspace import',
                            'All 20+ themes',
                            'PDF export',
                          ].map(feature => (
                            <div key={feature} className="flex items-center gap-2 text-sm text-[var(--color-text-secondary)]">
                              <span className="text-green-500">✓</span>
                              {feature}
                            </div>
                          ))}
                        </div>
                      </div>
                      <div className="bg-[var(--color-bg-secondary)] rounded-lg p-4">
                        <p className="text-sm text-[var(--color-text-muted)]">
                          Upgrade in the <strong className="text-[var(--color-text-primary)]">BandChat mobile app</strong> to unlock all Pro features.
                        </p>
                      </div>
                    </>
                  ) : (
                    <div>
                      <h4 className="text-sm font-medium text-[var(--color-text-primary)] mb-3">Your Pro features</h4>
                      <div className="space-y-2">
                        {[
                          'Unlimited members',
                          'Unlimited songs & setlists',
                          'Full message history',
                          '10GB storage',
                          'All themes unlocked',
                          'Band Kitty, Stats, Practice, Song Intelligence',
                          'Slack import & PDF export',
                        ].map(feature => (
                          <div key={feature} className="flex items-center gap-2 text-sm text-[var(--color-text-secondary)]">
                            <span className="text-green-500">✓</span>
                            {feature}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Support Tab */}
              {settingsTab === 'support' && (
                <div className="space-y-6">
                  <div className="text-center py-4">
                    <img
                      src="/bc_icon_06.png"
                      alt="BandChat"
                      className="w-20 h-20 mx-auto mb-3 rounded-xl shadow-lg"
                    />
                    <h3 className="text-xl font-bold text-[var(--color-text-primary)]">BandChat</h3>
                    <p className="text-[var(--color-text-muted)]">v{__APP_VERSION__}</p>
                  </div>

                  <div className="bg-[var(--color-modal-card)] rounded-lg p-4 space-y-3">
                    {/* Two different audiences: the people who run this
                        workspace, and the people who run BandChat. */}
                    <div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-sm text-[var(--color-text-secondary)]">
                          Questions about {workspace?.name || 'this workspace'}
                        </span>
                        {workspaceContactEmail ? (
                          <a
                            href={`mailto:${workspaceContactEmail}?subject=${encodeURIComponent(`Question about ${workspace?.name || 'the workspace'}`)}`}
                            className="text-sm text-[var(--color-primary)] hover:underline break-all text-right"
                          >
                            {workspaceContactEmail}
                          </a>
                        ) : otherAdmins.length === 0 ? (
                          <span className="text-sm text-[var(--color-text-muted)] text-right">
                            {isWorkspaceAdmin ? 'You are the admin — add a contact email in Workspace settings' : 'No admin to contact'}
                          </span>
                        ) : null}
                      </div>
                      {!workspaceContactEmail && otherAdmins.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-2">
                          {otherAdmins.map((m) => (
                            <button
                              key={m.userId}
                              type="button"
                              className="text-sm px-3 py-1.5 rounded-lg bg-[var(--color-bg-tertiary)] text-[var(--color-primary)] hover:opacity-80"
                              onClick={() => {
                                if (onStartDM) onStartDM(m.userId);
                                onClose();
                              }}
                            >
                              Message {m.user?.displayName || 'admin'}
                            </button>
                          ))}
                        </div>
                      )}
                      <div className="text-xs text-[var(--color-text-muted)] mt-1">
                        Gigs, rehearsals, membership — anything about this band goes to its admins.
                      </div>
                    </div>
                    <div className="border-t border-[var(--color-modal-border)]" />
                    <div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-sm text-[var(--color-text-secondary)]">Questions about BandChat</span>
                        <a
                          href="mailto:admin@bandchat.app?subject=BandChat Support"
                          className="text-sm text-[var(--color-primary)] hover:underline"
                        >
                          admin@bandchat.app
                        </a>
                      </div>
                      <div className="text-xs text-[var(--color-text-muted)] mt-1">
                        Problems with the app, your account or billing.
                      </div>
                    </div>
                    <div className="border-t border-[var(--color-modal-border)]" />
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-[var(--color-text-secondary)]">Privacy Policy</span>
                      <a
                        href="/privacy"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm text-[var(--color-primary)] hover:underline"
                      >
                        View
                      </a>
                    </div>
                    <div className="border-t border-[var(--color-modal-border)]" />
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-[var(--color-text-secondary)]">Terms of Service</span>
                      <a
                        href="/terms"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm text-[var(--color-primary)] hover:underline"
                      >
                        View
                      </a>
                    </div>
                    <div className="border-t border-[var(--color-modal-border)]" />
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-[var(--color-text-secondary)]">Send Feedback</span>
                      <a
                        href="mailto:admin@bandchat.app?subject=BandChat Feedback"
                        className="text-sm text-[var(--color-primary)] hover:underline"
                      >
                        Email
                      </a>
                    </div>
                    <div className="border-t border-[var(--color-modal-border)]" />
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-[var(--color-text-secondary)]">About BandChat</span>
                      <button
                        type="button"
                        onClick={() => setShowAboutModal(true)}
                        className="text-sm text-[var(--color-primary)] hover:underline"
                      >
                        What&apos;s new
                      </button>
                    </div>
                  </div>

                  <div className="bg-[var(--color-modal-card)] rounded-lg p-4">
                    <p className="text-[var(--color-text-secondary)] text-sm leading-relaxed">
                      BandChat is a communication and organization app built specifically for bands.
                      Chat with your bandmates, manage your song library, create setlists, and track your gigs - all in one place.
                    </p>
                  </div>

                  <div className="space-y-3">
                    <h4 className="font-medium text-[var(--color-text-primary)]">Features</h4>
                    <ul className="text-sm text-[var(--color-text-secondary)] space-y-2">
                      <li className="flex items-center gap-2">
                        <span className="text-[var(--color-primary)]">✓</span>
                        Real-time messaging with threads and reactions
                      </li>
                      <li className="flex items-center gap-2">
                        <span className="text-[var(--color-primary)]">✓</span>
                        Song database with BPM, key, and duration
                      </li>
                      <li className="flex items-center gap-2">
                        <span className="text-[var(--color-primary)]">✓</span>
                        Drag-and-drop setlist builder
                      </li>
                      <li className="flex items-center gap-2">
                        <span className="text-[var(--color-primary)]">✓</span>
                        Gig calendar and statistics
                      </li>
                      <li className="flex items-center gap-2">
                        <span className="text-[var(--color-primary)]">✓</span>
                        File sharing and image uploads
                      </li>
                    </ul>
                  </div>

                  <div className="border-t border-[var(--color-modal-border)] pt-4">
                    <h4 className="font-medium text-[var(--color-text-primary)] mb-2">Credits</h4>
                    <p className="text-sm text-[var(--color-text-muted)]">
                      Song metadata (BPM, key) provided by{' '}
                      <a
                        href="https://getsongbpm.com"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[var(--color-primary)] hover:underline"
                      >
                        GetSongBPM.com
                      </a>
                    </p>
                  </div>

                  <div className="text-center text-xs text-[var(--color-text-muted)] pt-4">
                    Made with ♥ for musicians everywhere
                  </div>
                </div>
              )}

              {settingsTab === 'notifications' && (
                <div className="space-y-6">
                  <h3 className="text-lg font-bold text-[var(--color-text-primary)]">Notification Preferences</h3>
                  <p className="text-sm text-[var(--color-text-muted)]">
                    Choose which types of notifications you receive for this workspace.
                  </p>
                  {notifPrefsLoading ? (
                    <div className="space-y-3 py-8 px-4">
                      {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}
                    </div>
                  ) : notifPrefs ? (
                    <div className="bg-[var(--color-modal-card)] rounded-lg divide-y divide-[var(--color-modal-border)]">
                      {[
                        { key: 'notifyDMs', label: 'Direct Messages', desc: 'Get notified for new direct messages' },
                        { key: 'notifyMentions', label: 'Mentions', desc: 'Get notified when someone mentions you' },
                        { key: 'notifyGigChanges', label: 'Gig Changes', desc: 'Get notified about gig updates and changes' },
                        { key: 'notifyAnnouncements', label: 'Announcements', desc: 'Get notified about new announcements' },
                        { key: 'notifyChannelMessages', label: 'All Channel Messages', desc: 'Get notified for all channel messages' },
                      ].map(({ key, label, desc }) => (
                        <div key={key} className="flex items-center justify-between px-4 py-3">
                          <div>
                            <div className="text-[var(--color-text-primary)] font-medium">{label}</div>
                            <div className="text-xs text-[var(--color-text-muted)]">{desc}</div>
                          </div>
                          <button
                            onClick={async () => {
                              const newVal = !(notifPrefs[key] !== false);
                              setNotifPrefs(prev => ({ ...prev, [key]: newVal }));
                              try {
                                await api.updateNotificationPreferences(workspace.id, { [key]: newVal });
                              } catch {
                                setNotifPrefs(prev => ({ ...prev, [key]: !newVal }));
                              }
                            }}
                            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                              notifPrefs[key] !== false ? 'bg-[var(--color-primary)]' : 'bg-gray-600'
                            }`}
                            role="switch"
                            aria-checked={notifPrefs[key] !== false}
                            aria-label={`${label} notifications`}
                          >
                            <span
                              className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                                notifPrefs[key] !== false ? 'translate-x-6' : 'translate-x-1'
                              }`}
                            />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              )}

              {settingsTab === 'import' && (
                <div className="space-y-6">
                  <div className="bg-[var(--color-modal-card)] rounded-lg p-6 text-center">
                    <div className="text-4xl mb-3">📦</div>
                    <h3 className="text-lg font-bold text-[var(--color-text-primary)] mb-2">Import from Slack</h3>
                    <p className="text-[var(--color-text-muted)] text-sm mb-4 leading-relaxed">
                      Import your Slack workspace history into BandChat. Upload a Slack export ZIP file and
                      choose how to map users, channels, and gigs.
                    </p>
                    <button
                      className="btn btn-primary"
                      onClick={() => {
                        onClose();
                        setShowSlackImport(true);
                      }}
                    >
                      Start Import Wizard
                    </button>
                  </div>

                  <div className="bg-[var(--color-modal-card)] rounded-lg p-6 text-center">
                    <div className="text-4xl mb-3">🔗</div>
                    <h3 className="text-lg font-bold text-[var(--color-text-primary)] mb-2">Relink Imported Messages</h3>
                    <p className="text-[var(--color-text-muted)] text-sm mb-4 leading-relaxed">
                      Match orphaned imported messages to current workspace members by display name.
                      This fixes avatars and profiles on historical messages.
                    </p>
                    {relinkResult && (
                      <div className={`mb-4 p-3 ${relinkResult.error ? 'bg-red-900/30 border-red-700 text-red-300' : 'bg-green-900/30 border-green-700 text-green-300'} border rounded text-sm`}>
                        {relinkResult.error ? (
                          <div>{relinkResult.error}</div>
                        ) : (
                          <>
                            {relinkResult.relinked > 0 && <div>Relinked {relinkResult.relinked} of {relinkResult.total} orphaned messages.</div>}
                            {relinkResult.avatarsSynced > 0 && <div>Synced {relinkResult.avatarsSynced} band member avatars to user profiles.</div>}
                            {relinkResult.relinked === 0 && !relinkResult.avatarsSynced && <div>No changes needed — all messages and avatars are up to date.</div>}
                            {relinkResult.unmatched > 0 && <div>{relinkResult.unmatched} messages could not be matched.</div>}
                          </>
                        )}
                      </div>
                    )}
                    <button
                      className="btn bg-gray-600 hover:bg-gray-500 text-white"
                      disabled={relinkLoading}
                      onClick={async () => {
                        setRelinkLoading(true);
                        setRelinkResult(null);
                        try {
                          const result = await api.relinkMessages(workspace.id);
                          setRelinkResult(result);
                        } catch (err) {
                          setRelinkResult({ total: 0, relinked: 0, unmatched: 0, error: err.message });
                        } finally {
                          setRelinkLoading(false);
                        }
                      }}
                    >
                      {relinkLoading ? 'Relinking...' : 'Relink Messages'}
                    </button>
                  </div>

                  <div className="bg-[var(--color-modal-card)] rounded-lg p-6">
                    <div className="text-4xl mb-3 text-center">🗺️</div>
                    <h3 className="text-lg font-bold text-[var(--color-text-primary)] mb-2 text-center">Manual Message Mapping</h3>
                    <p className="text-[var(--color-text-muted)] text-sm mb-4 leading-relaxed text-center">
                      Manually assign orphaned Slack names to workspace members when auto-matching can't find a match.
                    </p>

                    {!orphanedAuthors ? (
                      <div className="text-center">
                        <button
                          className="btn bg-gray-600 hover:bg-gray-500 text-white"
                          disabled={orphanLoading}
                          onClick={async () => {
                            setOrphanLoading(true);
                            try {
                              const data = await api.getOrphanedAuthors(workspace.id);
                              setOrphanedAuthors(data);
                              setManualMappings({});
                              setApplyResult(null);
                            } catch (err) {
                              console.error('Failed to load orphaned authors:', err);
                            } finally {
                              setOrphanLoading(false);
                            }
                          }}
                        >
                          {orphanLoading ? 'Loading...' : 'Load Orphaned Names'}
                        </button>
                      </div>
                    ) : orphanedAuthors.orphanedNames.length === 0 ? (
                      <div className="text-center text-green-400 text-sm">
                        No orphaned messages found — all messages are linked.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="text-xs text-[var(--color-text-muted)] mb-2">
                          {orphanedAuthors.orphanedNames.length} unmatched name{orphanedAuthors.orphanedNames.length !== 1 ? 's' : ''}
                        </div>
                        <div className="max-h-64 overflow-y-auto space-y-2">
                          {orphanedAuthors.orphanedNames.map(({ name, count }) => (
                            <div key={name} className="flex items-center gap-3 bg-[var(--color-bg-primary)] rounded p-3">
                              <div className="flex-1 min-w-0">
                                <div className="font-medium text-[var(--color-text-primary)] text-sm">{name}</div>
                                <div className="text-xs text-[var(--color-text-muted)]">{count.toLocaleString()} messages</div>
                              </div>
                              <select
                                className="modal-input text-sm py-1 px-2 max-w-[180px]"
                                value={manualMappings[name] || ''}
                                onChange={(e) => {
                                  setManualMappings(prev => {
                                    if (e.target.value) return { ...prev, [name]: e.target.value };
                                    const next = { ...prev };
                                    delete next[name];
                                    return next;
                                  });
                                }}
                              >
                                <option value="">-- Select --</option>
                                <optgroup label="Workspace Members">
                                  {orphanedAuthors.workspaceMembers.map(m => (
                                    <option key={m.userId} value={m.userId}>{m.displayName}</option>
                                  ))}
                                </optgroup>
                                {orphanedAuthors.bandMembers.length > 0 && (
                                  <optgroup label="Band Members">
                                    {orphanedAuthors.bandMembers.map(bm => (
                                      <option key={bm.id} value={bm.linkedUserId}>
                                        {bm.name}{bm.displayName && bm.displayName !== bm.name ? ` (${bm.displayName})` : ''}
                                      </option>
                                    ))}
                                  </optgroup>
                                )}
                              </select>
                            </div>
                          ))}
                        </div>

                        {applyResult && (
                          <div className={`p-3 ${applyResult.error ? 'bg-red-900/30 border-red-700 text-red-300' : 'bg-green-900/30 border-green-700 text-green-300'} border rounded text-sm`}>
                            {applyResult.error || `Mapped ${applyResult.totalMapped.toLocaleString()} messages.`}
                          </div>
                        )}

                        <button
                          className="btn bg-green-600 hover:bg-green-700 text-white w-full"
                          disabled={applyLoading || Object.keys(manualMappings).length === 0}
                          onClick={async () => {
                            setApplyLoading(true);
                            setApplyResult(null);
                            try {
                              const result = await api.applyMessageMappings(workspace.id, manualMappings);
                              setApplyResult(result);
                              // Refresh the orphan list
                              const data = await api.getOrphanedAuthors(workspace.id);
                              setOrphanedAuthors(data);
                              setManualMappings({});
                            } catch (err) {
                              setApplyResult({ error: err.message });
                            } finally {
                              setApplyLoading(false);
                            }
                          }}
                        >
                          {applyLoading ? 'Applying...' : `Apply Mappings (${Object.keys(manualMappings).length} selected)`}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {settingsTab === 'website' && (
                <WebsiteTab workspace={workspace} />
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      <ConfirmDialog
        isOpen={deleteBandMemberId !== null}
        title="Delete Band Member"
        message="Delete this band member?"
        confirmText="Delete"
        confirmVariant="danger"
        onConfirm={() => handleDeleteBandMember(deleteBandMemberId)}
        onCancel={() => setDeleteBandMemberId(null)}
      />

      {/* Password Reset Modal */}
      <Modal isOpen={!!passwordResetMember} onClose={() => setPasswordResetMember(null)} title={passwordResetMember ? `Reset Password for ${passwordResetMember.user.displayName}` : ''} maxWidth="max-w-sm">
            <div className="p-6 pt-0">
              <div className="space-y-3">
                <div>
                  <label className="text-sm text-[var(--color-text-muted)] mb-1 block">Your password (confirm)</label>
                  <input
                    type="password"
                    value={resetAdminPassword}
                    onChange={(e) => setResetAdminPassword(e.target.value)}
                    className="modal-input w-full"
                    placeholder="Your admin password"
                  />
                </div>
                <div>
                  <label className="text-sm text-[var(--color-text-muted)] mb-1 block">New password (min 8 characters)</label>
                  <input
                    type="password"
                    value={resetNewPassword}
                    onChange={(e) => setResetNewPassword(e.target.value)}
                    className="modal-input w-full"
                    placeholder="New password"
                  />
                </div>
              </div>
              <div className="flex gap-3 justify-end mt-6">
                <button
                  onClick={() => setPasswordResetMember(null)}
                  className="btn btn-secondary min-h-[44px] px-4"
                >
                  Cancel
                </button>
                <button
                  onClick={async () => {
                    if (!resetAdminPassword || !resetNewPassword) return;
                    if (resetNewPassword.length < 8 || !/[A-Z]/.test(resetNewPassword) || !/[a-z]/.test(resetNewPassword) || !/[0-9]/.test(resetNewPassword)) {
                      toast.warning('Password must be at least 8 characters with uppercase, lowercase, and a number');
                      return;
                    }
                    try {
                      await api.adminResetPassword(workspace.id, passwordResetMember.user.id, resetNewPassword, resetAdminPassword);
                      toast.success(`Password reset for ${passwordResetMember.user.displayName}`);
                      setPasswordResetMember(null);
                    } catch (err) {
                      toast.error(err.message);
                    }
                  }}
                  disabled={!resetAdminPassword || !resetNewPassword}
                  className="btn btn-blue min-h-[44px] px-4"
                >
                  Reset Password
                </button>
              </div>
            </div>
      </Modal>

      {showSlackImport && (
        <SlackImportWizard
          workspace={workspace}
          onClose={() => setShowSlackImport(false)}
        />
      )}

      <WhatsNewModal
        mode="manual"
        isOpen={showAboutModal}
        onClose={() => setShowAboutModal(false)}
      />
    </>
  );
}

export default SettingsModal;
