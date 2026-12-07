/**
 * WebsiteTab — admin-only tab in SettingsModal for managing band website.
 * Three states: no website, config form, deployed.
 */

import { useState, useEffect } from 'react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import ConfirmDialog from '../common/ConfirmDialog';
import Modal from '../common/Modal';

// Tiny dotted-numeric version compare ("1.3.10" vs "1.3.2"). Returns positive
// if a > b, negative if a < b, 0 if equal. Used to decide whether the band's
// repo is behind, ahead of, or current with the template. The previous
// implementation just checked `latest !== band` and called any difference an
// "upgrade" — which falsely flagged template downgrades (e.g. band at
// v1.3.1 locally, template at v1.3.0) as upgrades.
function compareSemver(a, b) {
  const pa = String(a || '').split('.').map(n => parseInt(n, 10) || 0);
  const pb = String(b || '').split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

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

// Keep in sync with FONT_PAIRS / TEMPLATE_DEFAULT_FONT_PAIR in bandchat-website-template/vite.config.js.
const FONT_PAIR_LABELS = {
  classic: 'Classic Rock',
  grunge: 'Grunge Typewriter',
  playful: 'Playful Pop',
  editorial: 'Editorial Serif',
  clean: 'Clean Modern',
  warm: 'Warm & Honest',
  tight: 'Aggressive Stencil',
  futuristic: 'Futuristic',
};
const TEMPLATE_FONT_DEFAULTS = {
  rock: 'classic',
  grunge: 'grunge',
  pop: 'playful',
  jazz: 'editorial',
  covers: 'clean',
  country: 'warm',
  metal: 'tight',
  electronic: 'futuristic',
};

export default function WebsiteTab({ workspace }) {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [deploying, setDeploying] = useState(false);
  const [syncing, setSyncing] = useState(false);
  // Change-address form (moves the site to a new <name>.bandchat.app)
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [addressInput, setAddressInput] = useState('');
  const [addressError, setAddressError] = useState('');
  const [changingAddress, setChangingAddress] = useState(false);
  const [websiteData, setWebsiteData] = useState(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deploySuccessUrl, setDeploySuccessUrl] = useState(null);

  // Config form state — band identity
  const [bandName, setBandName] = useState('');
  const [tagline, setTagline] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [genre, setGenre] = useState('');
  const [founded, setFounded] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [resendingConfirm, setResendingConfirm] = useState(false);
  // Template/genre
  const [template, setTemplate] = useState('covers');
  // Font pair — optional override. Empty string = "use the template's default
  // pairing" (template repo's vite.config.js resolves via TEMPLATE_DEFAULT_FONT_PAIR).
  const [fontPair, setFontPair] = useState('');
  // Branding
  const [primaryColor, setPrimaryColor] = useState('#ff3250');
  const [secondaryColor, setSecondaryColor] = useState('#ffc800');
  const [logoUrl, setLogoUrl] = useState('');
  const [heroImages, setHeroImages] = useState([]);
  const [mediaImages, setMediaImages] = useState([]);
  const [logoUploading, setLogoUploading] = useState(false);
  const [imageUploading, setImageUploading] = useState(false);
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

  // Advanced customizations — gated by useCustomizations as a safety toggle.
  // When false, the server strips `customizations` from the deployed-site
  // data response, restoring the "stock BandChat sync" experience without
  // discarding what the band typed in. Default false until they explicitly
  // turn it on (so existing workspaces don't suddenly render new sections).
  const [useCustomizations, setUseCustomizations] = useState(false);
  const [youtubeUrls, setYoutubeUrls] = useState([]);
  const [customLinks, setCustomLinks] = useState([]);

  const [configDirty, setConfigDirty] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [reverting, setReverting] = useState(false);

  // Template version tracking — for the "Upgrade Template" affordance.
  // A band's repo is cloned from the template at the moment of creation
  // and has no Git relationship to upstream, so it doesn't pick up template
  // updates from sync alone. We fetch both versions to decide whether to
  // show the upgrade button.
  const [templateVersion, setTemplateVersion] = useState({ band: null, latest: null });
  const [upgrading, setUpgrading] = useState(false);
  // Pending confirmation for a site-wide action: 'upgrade' | 'revert' | null
  const [confirmAction, setConfirmAction] = useState(null);

  useEffect(() => {
    loadWebsite();
  }, [workspace?.id]);

  // Deploy and Sync only start a build; the server reports 'deploying' until
  // Vercel has finished it, and the site URL 404s until the first build is
  // done. Poll so the card flips to Active (or the error banner) by itself.
  // Only status fields are merged, so the form is never re-populated.
  const isBuilding = websiteData?.websiteStatus === 'deploying';
  useEffect(() => {
    if (!isBuilding || !workspace?.id) return undefined;
    let cancelled = false;
    const timer = setInterval(async () => {
      try {
        const s = await api.getWebsiteStatus(workspace.id);
        if (cancelled || !s?.status || s.status === 'deploying') return;
        setWebsiteData(prev => (prev ? {
          ...prev,
          websiteStatus: s.status,
          websiteDeployedAt: s.deployedAt,
          websiteUrl: s.url ?? prev.websiteUrl,
        } : prev));
        if (s.status === 'active') toast.success('Your website is live');
      } catch {
        // Transient — the next tick retries.
      }
    }, 5000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [isBuilding, workspace?.id]);

  // Pull template version info once the website is loaded — needs the repo
  // to exist for the band-side lookup. Best-effort: silently leave both
  // null on failure, the upgrade UI then doesn't appear.
  useEffect(() => {
    if (!workspace?.id || !websiteData?.websiteEnabled) return;
    api.getWebsiteTemplateVersion(workspace.id)
      .then(setTemplateVersion)
      .catch(() => setTemplateVersion({ band: null, latest: null }));
  }, [workspace?.id, websiteData?.websiteEnabled]);

  function handleUpgradeTemplate() {
    setConfirmAction('upgrade');
  }

  async function doUpgradeTemplate() {
    setUpgrading(true);
    try {
      const result = await api.upgradeWebsiteTemplate(workspace.id);
      toast.success(
        `Template upgraded — ${result.filesUpdated} files updated, ${result.filesCreated} added. Site is rebuilding.`
      );
      // Refresh the version display
      const v = await api.getWebsiteTemplateVersion(workspace.id).catch(() => null);
      if (v) setTemplateVersion(v);
      await loadWebsite();
    } catch (err) {
      toast.error(err.message || 'Template upgrade failed');
    } finally {
      setUpgrading(false);
    }
  }

  async function loadWebsite() {
    if (!workspace?.id) return;
    setLoading(true);
    try {
      const data = await api.getWebsiteConfig(workspace.id);
      setWebsiteData(data);
      if (data.websiteConfig) {
        const c = data.websiteConfig;
        setBandName(c.bandName || c.band?.name || workspace.name || '');
        setTagline(c.tagline || c.band?.tagline || '');
        setDescription(c.description || c.band?.description || '');
        setLocation(c.location || c.band?.location || '');
        setGenre(c.genre || c.band?.genre || '');
        setFounded(c.founded || c.band?.founded || '');
        setContactEmail(c.contactEmail || c.emails?.info || '');
        setTemplate(c.template || c.theme?.template || 'covers');
        setFontPair(c.theme?.fontPair || '');
        setPrimaryColor(c.theme?.primaryAccent || c.primaryColor || '#ff3250');
        setSecondaryColor(c.theme?.secondaryAccent || c.secondaryColor || '#ffc800');
        setLogoUrl(c.images?.logo || '');
        setHeroImages(c.images?.heroImages || []);
        setMediaImages(c.images?.mediaImages || []);
        // Social — handle both flat and array formats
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
        // Features
        const f = c.features || {};
        setShowSongs(f.songs !== false);
        setShowArchive(f.archive !== false);
        setShowSetlists(f.setlists !== false);
        setShowTimeline(f.timeline !== false);
        setShowMedia(f.media !== false);
        setShowStats(f.stats !== false);
        setShowSongRequests(f.songRequests === true);
        setShowTrivia(f.trivia === true);
        // SEO
        setSeoTitle(c.seo?.title || '');
        setSeoDescription(c.seo?.description || '');
        // Advanced customizations
        setUseCustomizations(c.useCustomizations === true);
        setYoutubeUrls(Array.isArray(c.customizations?.youtubeUrls) ? c.customizations.youtubeUrls : []);
        setCustomLinks(Array.isArray(c.customizations?.customLinks) ? c.customizations.customLinks : []);
      } else {
        setBandName(workspace.name || '');
      }
    } catch (err) {
      toast.error('Failed to load website config');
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
      emails: {
        info: contactEmail.trim(),
      },
      social: socialArray,
      socialLinks: {
        instagram: instagram.trim(),
        facebook: facebook.trim(),
        youtube: youtube.trim(),
        spotify: spotify.trim(),
      },
      template,
      theme: {
        template,
        primaryAccent: primaryColor,
        secondaryAccent: secondaryColor,
        // Empty = inherit template's default font pair. Keep undefined (not
        // empty string) when omitted so it round-trips cleanly with omitted
        // server values; the template-side resolveFontPair handles both.
        fontPair: fontPair || undefined,
      },
      images: {
        logo: logoUrl || null,
        heroImages,
        mediaImages,
      },
      features: {
        songs: showSongs,
        archive: showArchive,
        setlists: showSetlists,
        timeline: showTimeline,
        media: showMedia,
        stats: showStats,
        songRequests: showSongRequests,
        trivia: showTrivia,
        blog: false,
        community: false,
        merch: false,
      },
      seo: {
        title: seoTitle.trim() || `${bandName.trim()} | Official Website`,
        description: seoDescription.trim() || description.trim(),
      },
      // Advanced customization layer. Preserved even when the kill switch
      // is off, so flipping back on restores everything the band entered.
      useCustomizations,
      customizations: {
        youtubeUrls: youtubeUrls.filter((u) => u && u.trim()).map((u) => u.trim()),
        customLinks: customLinks
          .filter((l) => l && l.label?.trim() && l.url?.trim())
          .map((l) => ({ label: l.label.trim(), url: l.url.trim() })),
      },
    };
  }

  async function handleSaveConfig() {
    if (!bandName.trim()) {
      toast.warning('Band name is required');
      return;
    }
    setSavingConfig(true);
    try {
      const saved = await api.updateWebsiteConfig(workspace.id, getConfig());
      toast.success(saved?.contactEmailStatus === 'sent'
        ? `Website config saved. We emailed a confirmation link to ${contactEmail.trim()}.`
        : 'Website config saved');
      setConfigDirty(false);
      await loadWebsite();
    } catch (err) {
      toast.error(err.message || 'Failed to save config');
    } finally {
      setSavingConfig(false);
    }
  }

  async function handleDeploy() {
    if (!bandName.trim()) {
      toast.warning('Band name is required');
      return;
    }
    setDeploying(true);
    try {
      await api.updateWebsiteConfig(workspace.id, getConfig());
      const result = await api.deployWebsite(workspace.id);
      setWebsiteData(result);
      setConfigDirty(false);
      setDeploySuccessUrl(result.websiteUrl);
      await loadWebsite();
    } catch (err) {
      toast.error(err.message || 'Deployment failed');
    } finally {
      setDeploying(false);
    }
  }

  // Panic-button revert: flip the kill switch, save, trigger a sync so the
  // deployed site rebuilds without the advanced customization layer. Data is
  // preserved on the band's side — flipping back ON restores everything.
  function handleRevertCustomizations() {
    setConfirmAction('revert');
  }

  // Confirmation for the two site-wide actions above (replaces window.confirm).
  function renderActionConfirm() {
    const isUpgrade = confirmAction === 'upgrade';
    return (
      <ConfirmDialog
        isOpen={confirmAction !== null}
        title={isUpgrade ? 'Upgrade Template' : 'Revert Customizations'}
        message={isUpgrade
          ? `Upgrade your site's template source from v${templateVersion.band || '?'} to v${templateVersion.latest || '?'}? ` +
            'This copies the latest template files into your site\'s repo and triggers a rebuild. ' +
            'Your config, uploaded images, and synced data are preserved.'
          : 'Revert to plain BandChat sync? Your customization data (YouTube videos, custom links) will be preserved and can be turned back on later. The deployed site will rebuild without these sections.'}
        confirmText={isUpgrade ? 'Upgrade' : 'Revert'}
        confirmVariant={isUpgrade ? 'primary' : 'danger'}
        onConfirm={() => {
          const action = confirmAction;
          setConfirmAction(null);
          if (action === 'upgrade') doUpgradeTemplate();
          else if (action === 'revert') doRevertCustomizations();
        }}
        onCancel={() => setConfirmAction(null)}
      />
    );
  }

  async function doRevertCustomizations() {
    setReverting(true);
    try {
      // Compute config with useCustomizations forced false — don't wait for
      // setState to flush before calling getConfig() (it would still use
      // the old value due to React's batched setState).
      const reverted = { ...getConfig(), useCustomizations: false };
      await api.updateWebsiteConfig(workspace.id, reverted);
      setUseCustomizations(false);
      // If the site is currently deployed, kick a rebuild. Otherwise just
      // saving is enough — the next deploy will pick up the new flag.
      if (websiteData?.websiteEnabled) {
        await api.syncWebsite(workspace.id).catch(() => {
          /* Sync failure is non-fatal — the config is saved; band can
             manually retry from the recovery banner if status went to error. */
        });
      }
      toast.success('Reverted to plain BandChat sync. Site is rebuilding.');
      await loadWebsite();
    } catch (err) {
      toast.error(err.message || 'Failed to revert');
    } finally {
      setReverting(false);
    }
  }

  async function handleSync() {
    setSyncing(true);
    try {
      // Save any pending form edits before triggering the rebuild so the
      // deployed site reflects the user's current state, not what was last
      // saved. Server-side, /sync now pushes the latest config to GitHub
      // before triggering the deploy hook (so the rebuild picks it up).
      if (bandName.trim()) {
        await api.updateWebsiteConfig(workspace.id, getConfig());
        setConfigDirty(false);
      }
      await api.syncWebsite(workspace.id);
      toast.success('Sync triggered — site is rebuilding');
      // Not loadWebsite(): that re-populates the form.
      setWebsiteData(prev => (prev ? { ...prev, websiteStatus: 'deploying' } : prev));
    } catch (err) {
      toast.error(err.message || 'Sync failed');
    } finally {
      setSyncing(false);
    }
  }

  async function handleDelete() {
    setDeleteLoading(true);
    try {
      await api.deleteWebsite(workspace.id);
      toast.success('Website deleted');
      setWebsiteData(null);
      setDeleteOpen(false);
      await loadWebsite();
    } catch (err) {
      toast.error(err.message || 'Failed to delete website');
    } finally {
      setDeleteLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <div className="animate-spin w-6 h-6 border-2 border-[var(--color-primary)] border-t-transparent rounded-full" />
      </div>
    );
  }

  // Provisioned sites keep their status card while a build is running; the
  // "Setting up" banner is for the first deploy request itself.
  const isRebuilding = !!websiteData?.websiteEnabled && isBuilding;

  // Only sites on a bandchat.app address can be moved from here.
  const SITE_SUFFIX = '.bandchat.app';
  const currentHost = (websiteData?.websiteUrl || '').replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const canChangeAddress = currentHost.endsWith(SITE_SUFFIX);
  const currentSiteName = canChangeAddress ? currentHost.slice(0, -SITE_SUFFIX.length) : '';
  const cleanedAddress = addressInput.trim().toLowerCase();
  const addressLooksValid = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(cleanedAddress) && !cleanedAddress.includes('--');

  const handleChangeAddress = async (e) => {
    e.preventDefault();
    if (!addressLooksValid || cleanedAddress === currentSiteName) return;
    setChangingAddress(true);
    setAddressError('');
    try {
      const result = await api.changeWebsiteAddress(workspace.id, cleanedAddress);
      setWebsiteData(prev => (prev ? {
        ...prev,
        websiteUrl: result.websiteUrl,
        websiteStatus: result.websiteStatus ?? prev.websiteStatus,
        websiteDeployedAt: result.websiteDeployedAt ?? prev.websiteDeployedAt,
      } : prev));
      setShowAddressForm(false);
      setAddressInput('');
      toast.success(result.oldAddressRedirects === false
        ? 'Address changed. The old address still shows the site too.'
        : 'Address changed. The old address now redirects to the new one.');
    } catch (err) {
      setAddressError(err.message || 'Could not change the address');
    } finally {
      setChangingAddress(false);
    }
  };
  const isDeployed = websiteData?.websiteEnabled && (websiteData?.websiteStatus === 'active' || isRebuilding);
  const isDeployingStatus = isBuilding && !isRebuilding;
  // "Errored but already provisioned" — a deploy got far enough to create
  // Vercel infrastructure (so websiteEnabled stuck at true + we usually have
  // a websiteUrl) but the final step failed. The server's /sync endpoint
  // gates only on `websiteEnabled`, so Sync is a valid recovery path here;
  // the original UI hid it behind status==='active' and stranded these
  // workspaces with no way forward except a heavyweight full re-deploy.
  const isErrorWithInfra = websiteData?.websiteStatus === 'error' && websiteData?.websiteEnabled;

  // Deployed state
  if (isDeployed) {
    return (
      <div className="space-y-6">
        {renderDeploySuccessModal()}
        {/* Status card */}
        <div className="bg-[var(--color-modal-card)] rounded-lg p-5 border border-[var(--color-modal-border)]">
          {isRebuilding ? (
            <div className="flex items-center gap-3 mb-3" role="status" aria-live="polite">
              <span className="animate-spin w-4 h-4 border-2 border-yellow-400 border-t-transparent rounded-full" />
              <span className="text-sm font-semibold text-yellow-300">Building…</span>
            </div>
          ) : (
            <div className="flex items-center gap-3 mb-3">
              <span className="w-3 h-3 rounded-full bg-green-500 animate-pulse" />
              <span className="text-sm font-semibold text-green-400">Active</span>
            </div>
          )}
          {isRebuilding ? (
            <span className="text-[var(--color-text-muted)] text-lg font-medium break-all">
              {websiteData.websiteUrl}
            </span>
          ) : (
            <a
              href={websiteData.websiteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[var(--color-primary)] hover:underline text-lg font-medium break-all"
            >
              {websiteData.websiteUrl}
            </a>
          )}
          {canChangeAddress && !isRebuilding && !showAddressForm && (
            <div className="mt-2">
              <button
                type="button"
                className="text-sm text-[var(--color-primary)] hover:underline min-h-[32px]"
                onClick={() => { setAddressInput(''); setAddressError(''); setShowAddressForm(true); }}
              >
                Change address
              </button>
            </div>
          )}
          {canChangeAddress && showAddressForm && (
            <form onSubmit={handleChangeAddress} className="mt-3 space-y-2">
              <label htmlFor="website-address" className="block text-sm text-[var(--color-text-secondary)]">
                New address
              </label>
              <div className="flex items-center gap-1 flex-wrap">
                <input
                  id="website-address"
                  type="text"
                  value={addressInput}
                  onChange={(e) => { setAddressInput(e.target.value); setAddressError(''); }}
                  className="modal-input flex-1 min-w-[10rem]"
                  placeholder={currentSiteName}
                  maxLength={40}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  autoFocus
                  disabled={changingAddress}
                  aria-describedby="website-address-help"
                />
                <span className="text-sm text-[var(--color-text-muted)]">{SITE_SUFFIX}</span>
              </div>
              <p id="website-address-help" className="text-xs text-[var(--color-text-muted)]">
                3–40 lowercase letters, numbers or hyphens. The current address will keep working and redirect to the new one. The site rebuilds, which takes a minute or two.
              </p>
              {addressError && <p className="text-sm text-red-400" role="alert">{addressError}</p>}
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="btn bg-[var(--color-primary)] hover:opacity-90 text-white min-h-[40px] px-4 text-sm disabled:opacity-50"
                  disabled={changingAddress || !addressLooksValid || cleanedAddress === currentSiteName}
                >
                  {changingAddress ? 'Changing…' : 'Change address'}
                </button>
                <button
                  type="button"
                  className="btn min-h-[40px] px-4 text-sm text-[var(--color-text-secondary)]"
                  onClick={() => setShowAddressForm(false)}
                  disabled={changingAddress}
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
          {isRebuilding && (
            <p className="text-xs text-[var(--color-text-muted)] mt-2">
              This usually takes a minute or two. The link opens once the build has finished.
            </p>
          )}
          {!isRebuilding && websiteData.websiteDeployedAt && (
            <p className="text-xs text-[var(--color-text-muted)] mt-2">
              Last deployed: {new Date(websiteData.websiteDeployedAt).toLocaleString()}
            </p>
          )}
          {/* Template version + upgrade affordance. Each band's repo is a
              point-in-time clone of the template, so Sync alone doesn't pull
              new template features. Compare by semver, not equality, so we
              don't offer a "downgrade" disguised as an upgrade when the band
              repo's version is locally ahead of the template. */}
          {templateVersion.band && (() => {
            const cmp = templateVersion.latest
              ? compareSemver(templateVersion.latest, templateVersion.band)
              : null;
            return (
              <div className="mt-3 pt-3 border-t border-[var(--color-modal-border)] flex items-center gap-3 flex-wrap">
                <span className="text-xs text-[var(--color-text-muted)]">
                  Template: <code className="text-[var(--color-text-secondary)]">v{templateVersion.band}</code>
                  {cmp !== null && cmp > 0 && (
                    <span className="text-yellow-400"> → upgrade available: v{templateVersion.latest}</span>
                  )}
                  {cmp === 0 && (
                    <span className="text-green-400"> · up to date</span>
                  )}
                  {cmp !== null && cmp < 0 && (
                    <span className="text-[var(--color-text-muted)]"> · ahead of template (latest published: v{templateVersion.latest})</span>
                  )}
                </span>
                {cmp !== null && cmp > 0 && (
                  <button
                    onClick={handleUpgradeTemplate}
                    disabled={upgrading}
                    className="text-xs px-3 py-1.5 rounded bg-yellow-600/20 text-yellow-300 hover:bg-yellow-600/30 disabled:opacity-50"
                  >
                    {upgrading ? 'Upgrading…' : 'Upgrade Template'}
                  </button>
                )}
              </div>
            );
          })()}
        </div>

        {/* Actions */}
        <div className="flex flex-wrap gap-3">
          {isRebuilding ? (
            <button
              disabled
              className="btn bg-[var(--color-primary)] text-white min-h-[44px] px-4 opacity-50 cursor-not-allowed"
            >
              View Site
            </button>
          ) : (
            <a
              href={websiteData.websiteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn bg-[var(--color-primary)] hover:opacity-90 text-white min-h-[44px] px-4"
            >
              View Site
            </a>
          )}
          <button
            onClick={handleSync}
            disabled={syncing || isRebuilding}
            className="btn btn-secondary min-h-[44px] px-4 disabled:opacity-50"
          >
            {syncing ? 'Syncing...' : 'Sync Now'}
          </button>
          <button
            onClick={() => setDeleteOpen(true)}
            className="btn bg-red-600/20 text-red-400 hover:bg-red-600/30 min-h-[44px] px-4"
          >
            Delete Website
          </button>
        </div>

        {/* Config form for editing */}
        <div className="border-t border-[var(--color-modal-border)] pt-6">
          <h4 className="text-sm font-semibold text-[var(--color-text-secondary)] uppercase tracking-wider mb-4">Edit Configuration</h4>
          {renderConfigForm()}
          <div className="flex gap-3 mt-4">
            <button
              onClick={handleSaveConfig}
              disabled={savingConfig || !bandName.trim()}
              className="btn bg-[var(--color-primary)] hover:opacity-90 text-white min-h-[44px] px-4"
            >
              {savingConfig ? 'Saving...' : 'Save Config'}
            </button>
            <button
              onClick={handleDeploy}
              disabled={deploying || !bandName.trim()}
              className="btn btn-secondary min-h-[44px] px-4"
            >
              {deploying ? 'Deploying...' : 'Save & Redeploy'}
            </button>
          </div>
        </div>

        <ConfirmDialog
          isOpen={deleteOpen}
          onCancel={() => setDeleteOpen(false)}
          onConfirm={handleDelete}
          title="Delete Website"
          message="This will permanently remove the website, Vercel project, and GitHub repository. This action cannot be undone."
          confirmText="Delete Website"
          confirmVariant="danger"
          loading={deleteLoading}
        />
        {renderActionConfirm()}
      </div>
    );
  }

  // Not yet deployed — show empty state + config form
  return (
    <div className="space-y-6">
      {renderDeploySuccessModal()}
      {!websiteData?.websiteConfig && !isDeployingStatus && (
        <div className="flex flex-col items-center justify-center py-8 text-center">
          <div className="text-5xl mb-4">🌐</div>
          <h3 className="text-lg font-medium text-[var(--color-text-primary)] mb-2">
            Launch Your Band Website
          </h3>
          <p className="text-[var(--color-text-muted)] max-w-md mb-4">
            Get a professional website for your band in minutes. Your website automatically stays
            in sync with your BandChat data — gigs, members, songs, setlists, and photos all
            update automatically.
          </p>
        </div>
      )}

      {isDeployingStatus && (
        <div className="bg-yellow-900/30 border border-yellow-600/50 rounded-lg p-4 flex items-center gap-3">
          <div className="animate-spin w-5 h-5 border-2 border-yellow-400 border-t-transparent rounded-full" />
          <span className="text-yellow-300 text-sm">Setting up your website... This usually takes about 60 seconds.</span>
        </div>
      )}

      {/* Recovery banner — a previous deploy errored out but the Vercel
          project + repo are likely still provisioned (websiteEnabled stays
          true through an error). The current site URL may still be live with
          stale data; Sync triggers a rebuild via the existing deploy hook.
          This is the lighter recovery path versus a full redeploy. */}
      {isErrorWithInfra && (
        <div className="bg-red-900/30 border border-red-600/50 rounded-lg p-4 space-y-3">
          <p className="text-red-300 text-sm">
            The last deploy failed. The site infrastructure is still in place
            — try Sync first to rebuild from current data. If that doesn&apos;t
            help, Retry Deploy will re-run the full deploy pipeline.
          </p>
          {websiteData?.websiteUrl && (
            <p className="text-xs text-[var(--color-text-muted)]">
              Current URL:{' '}
              <a href={websiteData.websiteUrl} target="_blank" rel="noopener noreferrer" className="text-[var(--color-primary)] hover:underline break-all">
                {websiteData.websiteUrl}
              </a>
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              onClick={handleSync}
              disabled={syncing}
              className="btn bg-[var(--color-primary)] hover:opacity-90 text-white min-h-[40px] px-4 text-sm"
            >
              {syncing ? 'Syncing...' : 'Sync Now'}
            </button>
            <button
              onClick={handleDeploy}
              disabled={deploying || !bandName.trim()}
              className="btn btn-secondary min-h-[40px] px-4 text-sm"
            >
              {deploying ? 'Deploying...' : 'Retry Deploy'}
            </button>
          </div>
        </div>
      )}

      {/* Plain error banner — used when status is 'error' but no infrastructure
          exists yet (initial deploy failed before creating the Vercel project). */}
      {websiteData?.websiteStatus === 'error' && !isErrorWithInfra && (
        <div className="bg-red-900/30 border border-red-600/50 rounded-lg p-4">
          <span className="text-red-300 text-sm">Something went wrong. We couldn&apos;t deploy your website. This is usually temporary.</span>
        </div>
      )}

      {renderConfigForm()}

      <div className="flex gap-3 flex-wrap items-center">
        {/* Save Config is always available when a website exists — it was
            previously only rendered in the "deployed and healthy" view, so
            workspaces in the errored-but-provisioned state had no path to
            persist form edits without triggering a full deploy. Form-level
            changes (band name, meta description, etc.) now save without a
            rebuild; Sync/Deploy still trigger the rebuild and use the latest
            saved config. */}
        {websiteData?.websiteEnabled && (
          <button
            onClick={handleSaveConfig}
            disabled={savingConfig || !bandName.trim()}
            className="btn bg-[var(--color-primary)] hover:opacity-90 text-white min-h-[44px] px-4"
          >
            {savingConfig ? 'Saving…' : configDirty ? 'Save Changes' : 'Save Config'}
          </button>
        )}
        {/* When the recovery banner is showing, its Sync/Retry are the primary
            CTAs — hide the bottom row's Deploy button to avoid duplicating it. */}
        {!isErrorWithInfra && (
          <button
            onClick={handleDeploy}
            disabled={deploying || !bandName.trim()}
            className="btn bg-green-600 hover:bg-green-700 text-white min-h-[44px] px-6"
          >
            {deploying ? 'Deploying...' : websiteData?.websiteConfig ? 'Deploy Website' : 'Create & Deploy Website'}
          </button>
        )}
        {configDirty && (
          <span className="text-xs text-yellow-400">Unsaved changes</span>
        )}
        {websiteData?.websiteEnabled && (
          <button
            onClick={() => setDeleteOpen(true)}
            className="btn bg-red-600/20 text-red-400 hover:bg-red-600/30 min-h-[44px] px-4 ml-auto"
          >
            Delete Website
          </button>
        )}
      </div>

      <ConfirmDialog
        isOpen={deleteOpen}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={handleDelete}
        title="Delete Website"
        message="This will permanently remove the website, Vercel project, and GitHub repository. This action cannot be undone."
        confirmText="Delete Website"
        confirmVariant="danger"
        loading={deleteLoading}
      />
      {renderActionConfirm()}
    </div>
  );

  function renderDeploySuccessModal() {
    return (
      <Modal isOpen={!!deploySuccessUrl} onClose={() => setDeploySuccessUrl(null)} maxWidth="max-w-md">
        <div className="p-8 text-center">
          <div className="text-5xl mb-4">🎉</div>
          <h3 className="text-xl font-bold text-[var(--color-text-primary)] mb-2">Website Deployed!</h3>
          <p className="text-[var(--color-text-muted)] mb-4">
            Your site is being built and will be live in a minute or two at:
          </p>
          <a
            href={deploySuccessUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[var(--color-primary)] font-semibold text-lg hover:underline break-all"
          >
            {deploySuccessUrl}
          </a>
          <p className="text-xs text-[var(--color-text-muted)] mt-4">
            The first build takes a little longer. Future updates will be faster.
          </p>
          <button
            onClick={() => setDeploySuccessUrl(null)}
            className="btn bg-[var(--color-primary)] hover:opacity-90 text-white min-h-[44px] px-6 mt-6"
          >
            Got it
          </button>
        </div>
      </Modal>
    );
  }

  function renderConfigForm() {
    const dirty = (setter) => (e) => { setter(e.target.value); setConfigDirty(true); };
    const dirtyCheck = (setter) => (e) => { setter(e.target.checked); setConfigDirty(true); };

    async function handleDropUpload(files, setter) {
      const imageFiles = [...files].filter(f => f.type.startsWith('image/'));
      if (!imageFiles.length) return;
      setImageUploading(true);
      try {
        const urls = [];
        for (const file of imageFiles) {
          const result = await api.uploadFile(file, workspace.id);
          urls.push(result.url);
        }
        setter(prev => [...prev, ...urls]);
        setConfigDirty(true);
      } catch (err) {
        toast.error('Failed to upload image(s)');
      } finally {
        setImageUploading(false);
      }
    }

    return (
      <div className="space-y-6">
        {/* Band Identity */}
        <div>
          <h4 className="text-sm font-semibold text-[var(--color-text-secondary)] uppercase tracking-wider mb-3">Band Identity</h4>
          <div className="space-y-3">
            <div>
              <label className="text-sm text-[var(--color-text-muted)] mb-1 block">Band Name *</label>
              <input type="text" value={bandName} onChange={dirty(setBandName)} className="modal-input w-full" placeholder="Your band name" maxLength={500} />
            </div>
            <div>
              <label className="text-sm text-[var(--color-text-muted)] mb-1 block">Tagline</label>
              <input type="text" value={tagline} onChange={dirty(setTagline)} className="modal-input w-full" placeholder="e.g. Tokyo's Premier Rock Covers Band" maxLength={500} />
            </div>
            <div>
              <label className="text-sm text-[var(--color-text-muted)] mb-1 block">About</label>
              <textarea value={description} onChange={dirty(setDescription)} className="modal-input w-full min-h-[80px] resize-y" placeholder="Tell people about your band" maxLength={2000} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-sm text-[var(--color-text-muted)] mb-1 block">Location</label>
                <input type="text" value={location} onChange={dirty(setLocation)} className="modal-input w-full" placeholder="Tokyo, Japan" maxLength={200} />
              </div>
              <div>
                <label className="text-sm text-[var(--color-text-muted)] mb-1 block">Genre</label>
                <input type="text" value={genre} onChange={dirty(setGenre)} className="modal-input w-full" placeholder="Rock Covers" maxLength={200} />
              </div>
              <div>
                <label className="text-sm text-[var(--color-text-muted)] mb-1 block">Founded</label>
                <input type="number" value={founded} onChange={dirty(setFounded)} className="modal-input w-full" placeholder="2024" min={1900} max={2100} />
              </div>
            </div>
          </div>
        </div>

        {/* Template / Genre */}
        <div>
          <h4 className="text-sm font-semibold text-[var(--color-text-secondary)] uppercase tracking-wider mb-3">Design Template</h4>
          <p className="text-xs text-[var(--color-text-muted)] mb-3">Choose a style that fits your band's vibe</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
            {THEMES.map((t) => (
              <button
                key={t.id}
                onClick={() => { setTemplate(t.id); setConfigDirty(true); }}
                className={`relative rounded-lg p-3 text-left transition-all border-2 ${
                  template === t.id
                    ? 'border-[var(--color-primary)] ring-1 ring-[var(--color-primary)]'
                    : 'border-transparent hover:border-[var(--color-modal-border)]'
                }`}
                style={{ background: t.bg }}
              >
                <div className="flex gap-1.5 mb-2">
                  <span className="w-4 h-4 rounded-full" style={{ background: t.accent }} />
                  <span className="w-4 h-4 rounded-full" style={{ background: t.accent2 }} />
                </div>
                <span className={`text-sm font-semibold block ${t.light ? 'text-gray-800' : 'text-white'}`}>{t.label}</span>
                <span className={`text-xs block mt-0.5 ${t.light ? 'text-gray-500' : 'text-gray-400'}`}>{t.desc}</span>
              </button>
            ))}
          </div>

          <div className="mt-4">
            <label className="text-sm text-[var(--color-text-muted)] mb-1 block">Font Pairing</label>
            <select
              value={fontPair}
              onChange={(e) => { setFontPair(e.target.value); setConfigDirty(true); }}
              className="modal-input w-full sm:w-80"
            >
              <option value="">Default for template ({FONT_PAIR_LABELS[TEMPLATE_FONT_DEFAULTS[template] || 'classic']})</option>
              <option value="classic">Classic Rock — Oswald + Inter</option>
              <option value="grunge">Grunge Typewriter — Anton + Special Elite</option>
              <option value="playful">Playful Pop — Poppins</option>
              <option value="editorial">Editorial Serif — Playfair Display + Lora</option>
              <option value="clean">Clean Modern — Bebas Neue + Inter</option>
              <option value="warm">Warm & Honest — Cabin + Merriweather</option>
              <option value="tight">Aggressive Stencil — Black Ops One + Roboto Condensed</option>
              <option value="futuristic">Futuristic — Orbitron + Space Grotesk</option>
            </select>
            <p className="text-xs text-[var(--color-text-muted)] mt-1">
              Override the typography for this site. Defaults are picked per template.
            </p>
          </div>
        </div>

        {/* Branding */}
        <div>
          <h4 className="text-sm font-semibold text-[var(--color-text-secondary)] uppercase tracking-wider mb-3">Branding</h4>
          <div className="flex gap-6 mb-4">
            <div>
              <label className="text-sm text-[var(--color-text-muted)] mb-1 block">Primary Color</label>
              <div className="flex items-center gap-2">
                <input type="color" value={primaryColor} onChange={dirty(setPrimaryColor)} className="w-10 h-10 rounded cursor-pointer border-0 p-0" />
                <input type="text" value={primaryColor} onChange={dirty(setPrimaryColor)} className="modal-input w-24 text-sm" maxLength={7} />
              </div>
            </div>
            <div>
              <label className="text-sm text-[var(--color-text-muted)] mb-1 block">Secondary Color</label>
              <div className="flex items-center gap-2">
                <input type="color" value={secondaryColor} onChange={dirty(setSecondaryColor)} className="w-10 h-10 rounded cursor-pointer border-0 p-0" />
                <input type="text" value={secondaryColor} onChange={dirty(setSecondaryColor)} className="modal-input w-24 text-sm" maxLength={7} />
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Logo Upload */}
            <div>
              <label className="text-sm text-[var(--color-text-muted)] mb-1 block">Logo</label>
              {logoUrl ? (
                <div className="relative inline-block">
                  <img src={logoUrl} alt="Logo" className="w-24 h-24 object-contain rounded-lg bg-[var(--color-modal-card)] border border-[var(--color-modal-border)]" />
                  <button
                    onClick={() => { setLogoUrl(''); setConfigDirty(true); }}
                    className="absolute -top-2 -right-2 w-6 h-6 bg-red-600 text-white rounded-full text-xs flex items-center justify-center hover:bg-red-700"
                  >
                    &times;
                  </button>
                </div>
              ) : (
                <label className={`flex items-center justify-center w-24 h-24 rounded-lg border-2 border-dashed border-[var(--color-modal-border)] cursor-pointer hover:border-[var(--color-primary)] transition-colors ${logoUploading ? 'opacity-50 pointer-events-none' : ''}`}>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setLogoUploading(true);
                      try {
                        const result = await api.uploadFile(file, workspace.id);
                        setLogoUrl(result.url);
                        setConfigDirty(true);
                      } catch (err) {
                        toast.error('Failed to upload logo');
                      } finally {
                        setLogoUploading(false);
                      }
                    }}
                  />
                  <span className="text-[var(--color-text-muted)] text-xs text-center px-2">
                    {logoUploading ? 'Uploading...' : 'Upload logo'}
                  </span>
                </label>
              )}
            </div>
            {/* Hero Images */}
            <div
              onDragOver={(e) => { e.preventDefault(); e.currentTarget.classList.add('ring-2', 'ring-[var(--color-primary)]'); }}
              onDragLeave={(e) => { e.currentTarget.classList.remove('ring-2', 'ring-[var(--color-primary)]'); }}
              onDrop={(e) => { e.preventDefault(); e.currentTarget.classList.remove('ring-2', 'ring-[var(--color-primary)]'); handleDropUpload(e.dataTransfer.files, setHeroImages); }}
              className="rounded-lg p-3 transition-all"
            >
              <label className="text-sm text-[var(--color-text-muted)] mb-1 block">Hero Images</label>
              <p className="text-xs text-[var(--color-text-muted)] mb-2">Full-width background images that rotate on the homepage. Drag & drop or click to add. Recommended: 1920x1080px.</p>
              <div className="flex flex-wrap gap-2">
                {heroImages.map((url, i) => (
                  <div key={url} className="relative">
                    <img src={url} alt={`Hero ${i + 1}`} className="w-28 h-20 object-cover rounded-lg border border-[var(--color-modal-border)]" />
                    <button
                      onClick={() => { setHeroImages(prev => prev.filter((_, j) => j !== i)); setConfigDirty(true); }}
                      className="absolute -top-2 -right-2 w-5 h-5 bg-red-600 text-white rounded-full text-xs flex items-center justify-center hover:bg-red-700"
                    >
                      &times;
                    </button>
                  </div>
                ))}
                <label className={`flex items-center justify-center w-28 h-20 rounded-lg border-2 border-dashed border-[var(--color-modal-border)] cursor-pointer hover:border-[var(--color-primary)] transition-colors ${imageUploading ? 'opacity-50 pointer-events-none' : ''}`}>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={async (e) => {
                      const files = [...(e.target.files || [])];
                      if (!files.length) return;
                      setImageUploading(true);
                      try {
                        const urls = [];
                        for (const file of files) {
                          const result = await api.uploadFile(file, workspace.id);
                          urls.push(result.url);
                        }
                        setHeroImages(prev => [...prev, ...urls]);
                        setConfigDirty(true);
                      } catch (err) {
                        toast.error('Failed to upload image(s)');
                      } finally {
                        setImageUploading(false);
                      }
                    }}
                  />
                  <span className="text-[var(--color-text-muted)] text-xs text-center px-1">
                    {imageUploading ? '...' : '+ Add'}
                  </span>
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* Contact & Social */}
        <div>
          <h4 className="text-sm font-semibold text-[var(--color-text-secondary)] uppercase tracking-wider mb-3">Contact & Social</h4>
          <div className="space-y-3">
            <div>
              <label className="text-sm text-[var(--color-text-muted)] mb-1 block">Contact Email</label>
              <input type="email" value={contactEmail} onChange={dirty(setContactEmail)} className="modal-input w-full" placeholder="bookings@yourband.com" maxLength={500} />
              {websiteData?.contactEmailVerified === false && contactEmail.trim() === (websiteData.websiteConfig?.contactEmail || '').trim() && (
                <div className="text-xs text-amber-600 dark:text-amber-400 mt-1" role="status">
                  Not confirmed yet. We emailed a confirmation link to this address; until someone opens it and confirms, messages from your website go to the workspace admins.{' '}
                  <button
                    type="button"
                    className="underline disabled:opacity-50"
                    disabled={resendingConfirm}
                    onClick={async () => {
                      setResendingConfirm(true);
                      try {
                        await api.resendContactEmailConfirmation(workspace.id);
                        toast.success('Confirmation link sent');
                      } catch (err) {
                        toast.error(err.message || 'Could not send the confirmation link');
                      } finally {
                        setResendingConfirm(false);
                      }
                    }}
                  >
                    Send again
                  </button>
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input type="url" value={instagram} onChange={dirty(setInstagram)} className="modal-input w-full" placeholder="Instagram URL" />
              <input type="url" value={facebook} onChange={dirty(setFacebook)} className="modal-input w-full" placeholder="Facebook URL" />
              <input type="url" value={youtube} onChange={dirty(setYoutube)} className="modal-input w-full" placeholder="YouTube URL" />
              <input type="url" value={spotify} onChange={dirty(setSpotify)} className="modal-input w-full" placeholder="Spotify URL" />
            </div>
          </div>
        </div>

        {/* Features */}
        <div>
          <h4 className="text-sm font-semibold text-[var(--color-text-secondary)] uppercase tracking-wider mb-3">Website Pages</h4>
          <p className="text-xs text-[var(--color-text-muted)] mb-3">Choose which pages to show on your website. Shows and About are always included.</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              ['Songs', showSongs, setShowSongs],
              ['Gig Archive', showArchive, setShowArchive],
              ['Setlists', showSetlists, setShowSetlists],
              ['Timeline', showTimeline, setShowTimeline],
              ['Media', showMedia, setShowMedia],
              ['Stats', showStats, setShowStats],
              ['Song Requests', showSongRequests, setShowSongRequests],
              ['Trivia', showTrivia, setShowTrivia],
            ].map(([label, value, setter]) => (
              <label key={label} className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={value} onChange={dirtyCheck(setter)} className="w-4 h-4 rounded accent-[var(--color-primary)]" />
                <span className="text-sm text-[var(--color-text-primary)]">{label}</span>
              </label>
            ))}
          </div>
        </div>

        {/* Media Photos */}
        <div
          onDragOver={(e) => { e.preventDefault(); e.currentTarget.classList.add('ring-2', 'ring-[var(--color-primary)]'); }}
          onDragLeave={(e) => { e.currentTarget.classList.remove('ring-2', 'ring-[var(--color-primary)]'); }}
          onDrop={(e) => { e.preventDefault(); e.currentTarget.classList.remove('ring-2', 'ring-[var(--color-primary)]'); handleDropUpload(e.dataTransfer.files, setMediaImages); }}
          className="rounded-lg p-3 transition-all"
        >
          <h4 className="text-sm font-semibold text-[var(--color-text-secondary)] uppercase tracking-wider mb-3">Media Photos</h4>
          <p className="text-xs text-[var(--color-text-muted)] mb-2">Drag & drop or click to add. Gig photos from BandChat sync automatically.</p>
          <div className="flex flex-wrap gap-2">
            {mediaImages.map((url, i) => (
              <div key={url} className="relative">
                <img src={url} alt={`Media ${i + 1}`} className="w-20 h-20 object-cover rounded-lg border border-[var(--color-modal-border)]" />
                <button
                  onClick={() => { setMediaImages(prev => prev.filter((_, j) => j !== i)); setConfigDirty(true); }}
                  className="absolute -top-2 -right-2 w-5 h-5 bg-red-600 text-white rounded-full text-xs flex items-center justify-center hover:bg-red-700"
                >
                  &times;
                </button>
              </div>
            ))}
            <label className={`flex items-center justify-center w-20 h-20 rounded-lg border-2 border-dashed border-[var(--color-modal-border)] cursor-pointer hover:border-[var(--color-primary)] transition-colors ${imageUploading ? 'opacity-50 pointer-events-none' : ''}`}>
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={async (e) => {
                  const files = [...(e.target.files || [])];
                  if (!files.length) return;
                  setImageUploading(true);
                  try {
                    const urls = [];
                    for (const file of files) {
                      const result = await api.uploadFile(file, workspace.id);
                      urls.push(result.url);
                    }
                    setMediaImages(prev => [...prev, ...urls]);
                    setConfigDirty(true);
                  } catch (err) {
                    toast.error('Failed to upload image(s)');
                  } finally {
                    setImageUploading(false);
                  }
                }}
              />
              <span className="text-[var(--color-text-muted)] text-xs text-center px-1">
                {imageUploading ? '...' : '+ Add'}
              </span>
            </label>
          </div>
        </div>

        {/* SEO */}
        <div>
          <h4 className="text-sm font-semibold text-[var(--color-text-secondary)] uppercase tracking-wider mb-3">SEO</h4>
          <div className="space-y-3">
            <div>
              <label className="text-sm text-[var(--color-text-muted)] mb-1 block">Page Title</label>
              <input type="text" value={seoTitle} onChange={dirty(setSeoTitle)} className="modal-input w-full" placeholder={`${bandName || 'Your Band'} | Official Website`} maxLength={200} />
            </div>
            <div>
              <label className="text-sm text-[var(--color-text-muted)] mb-1 block">Meta Description</label>
              <input type="text" value={seoDescription} onChange={dirty(setSeoDescription)} className="modal-input w-full" placeholder="Brief description for search engines" maxLength={300} />
            </div>
          </div>
        </div>

        {/* Advanced Customizations — gated by the useCustomizations kill
            switch. When OFF, none of these fields render on the deployed
            site; data is preserved so flipping back ON restores everything. */}
        <div className="border-t border-[var(--color-modal-border)] pt-6">
          <div className="flex items-start justify-between mb-3 gap-3 flex-wrap">
            <div>
              <h4 className="text-sm font-semibold text-[var(--color-text-secondary)] uppercase tracking-wider">Advanced Customizations</h4>
              <p className="text-xs text-[var(--color-text-muted)] mt-1">
                Optional. Embed YouTube videos and add custom links beyond what BandChat syncs automatically.
              </p>
            </div>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={useCustomizations}
                onChange={(e) => { setUseCustomizations(e.target.checked); setConfigDirty(true); }}
                className="rounded bg-[var(--color-bg-tertiary)] border-[var(--color-border)] text-[var(--color-primary)]"
              />
              <span className="text-sm text-[var(--color-text-primary)]">
                {useCustomizations ? 'Active' : 'Paused'}
              </span>
            </label>
          </div>

          {!useCustomizations && (youtubeUrls.length > 0 || customLinks.length > 0) && (
            <div className="bg-yellow-900/20 border border-yellow-600/40 rounded p-3 text-xs text-yellow-200 mb-3">
              Customizations are paused. Your YouTube videos and custom links are saved but won&apos;t appear on the deployed site. Re-enable the toggle above to restore them.
            </div>
          )}

          {useCustomizations && (
            <div className="space-y-5">
              {/* YouTube videos */}
              <div>
                <label className="text-sm text-[var(--color-text-muted)] mb-1 block">
                  YouTube videos <span className="text-[var(--color-text-muted)]">(paste full URLs)</span>
                </label>
                {youtubeUrls.map((url, i) => (
                  <div key={i} className="flex gap-2 mb-2">
                    <input
                      type="url"
                      value={url}
                      onChange={(e) => {
                        const next = [...youtubeUrls];
                        next[i] = e.target.value;
                        setYoutubeUrls(next);
                        setConfigDirty(true);
                      }}
                      className="modal-input flex-1"
                      placeholder="https://www.youtube.com/watch?v=..."
                      maxLength={500}
                    />
                    <button
                      type="button"
                      onClick={() => { setYoutubeUrls(youtubeUrls.filter((_, idx) => idx !== i)); setConfigDirty(true); }}
                      className="btn bg-red-600/20 text-red-400 hover:bg-red-600/30 px-3"
                      aria-label="Remove YouTube URL"
                    >
                      ✕
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => { setYoutubeUrls([...youtubeUrls, '']); setConfigDirty(true); }}
                  className="text-sm text-[var(--color-primary)] hover:underline"
                >
                  + Add YouTube video
                </button>
              </div>

              {/* Custom links */}
              <div>
                <label className="text-sm text-[var(--color-text-muted)] mb-1 block">
                  Custom links <span className="text-[var(--color-text-muted)]">(e.g. Bandcamp, merch store, press kit)</span>
                </label>
                {customLinks.map((link, i) => (
                  <div key={i} className="flex gap-2 mb-2">
                    <input
                      type="text"
                      value={link.label || ''}
                      onChange={(e) => {
                        const next = [...customLinks];
                        next[i] = { ...next[i], label: e.target.value };
                        setCustomLinks(next);
                        setConfigDirty(true);
                      }}
                      className="modal-input w-32"
                      placeholder="Label"
                      maxLength={60}
                    />
                    <input
                      type="url"
                      value={link.url || ''}
                      onChange={(e) => {
                        const next = [...customLinks];
                        next[i] = { ...next[i], url: e.target.value };
                        setCustomLinks(next);
                        setConfigDirty(true);
                      }}
                      className="modal-input flex-1"
                      placeholder="https://..."
                      maxLength={500}
                    />
                    <button
                      type="button"
                      onClick={() => { setCustomLinks(customLinks.filter((_, idx) => idx !== i)); setConfigDirty(true); }}
                      className="btn bg-red-600/20 text-red-400 hover:bg-red-600/30 px-3"
                      aria-label="Remove link"
                    >
                      ✕
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => { setCustomLinks([...customLinks, { label: '', url: '' }]); setConfigDirty(true); }}
                  className="text-sm text-[var(--color-primary)] hover:underline"
                >
                  + Add custom link
                </button>
              </div>

              {/* Revert (panic button) */}
              {websiteData?.websiteConfig?.useCustomizations && (
                <div className="border-t border-[var(--color-modal-border)] pt-4">
                  <button
                    type="button"
                    onClick={handleRevertCustomizations}
                    disabled={reverting}
                    className="text-sm text-yellow-400 hover:text-yellow-300 disabled:opacity-50"
                  >
                    {reverting ? 'Reverting…' : '⚠ Revert to plain BandChat sync'}
                  </button>
                  <p className="text-xs text-[var(--color-text-muted)] mt-1">
                    Pauses customizations and rebuilds the site without YouTube videos or custom links. Your data is preserved.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }
}
