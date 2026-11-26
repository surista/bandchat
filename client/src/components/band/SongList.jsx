import { isSafeUrl } from '../../utils/urlSafety';
import React, { useState, useEffect, useCallback, useMemo, memo } from 'react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import SongForm from './SongForm';
import ConfirmDialog from '../common/ConfirmDialog';
import ContextMenu from '../common/ContextMenu';
import ActionDropdown from '../common/ActionDropdown';
import useLongPress from '../../hooks/useLongPress';
import Modal from '../common/Modal';
import Skeleton from '../common/Skeleton';
import ErrorMessage from '../common/ErrorMessage';
import { clickableProps } from '../../utils/a11y';

function PracticeIndicator({ songId, practiceSummary }) {
  const stat = practiceSummary?.songStats?.find(s => s.songId === songId);
  if (!stat?.lastPracticedAt) return null;
  const days = Math.floor((Date.now() - new Date(stat.lastPracticedAt).getTime()) / (1000 * 60 * 60 * 24));
  return (
    <span className="text-xs text-[var(--color-text-muted)]">
      {days === 0 ? 'Practiced today' : `Practiced ${days}d ago`}
    </span>
  );
}

const SongCard = memo(function SongCard({ song, onEdit, onDelete, onContextMenu, onTap, practiceSummary, isPlaying, onTogglePlay }) {
  const longPress = useLongPress({
    onLongPress: (pos) => onContextMenu(pos),
    onTap: () => onTap(),
  });

  return (
    <div
      className="bg-[var(--color-bg-secondary)] rounded-lg p-4 hover:bg-[var(--color-bg-tertiary)] transition-colors border border-[var(--color-border)] group cursor-pointer"
      {...longPress}
    >
      <div className="flex items-start justify-between mb-2">
        <div className="flex-1 min-w-0">
          <h3 className="text-[var(--color-text-primary)] font-medium truncate">{song.title}</h3>
          {song.artist && (
            <p className="text-[var(--color-text-muted)] text-sm truncate">{song.artist}</p>
          )}
          {song.shortName && (
            <p className="text-[var(--color-text-muted)] text-xs truncate">aka "{song.shortName}"</p>
          )}
        </div>
        <div className="hidden sm:flex gap-1 ml-2 opacity-0 group-hover:opacity-100 transition-opacity">
          <button
            onClick={(e) => { e.stopPropagation(); onEdit(); }}
            className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]"
            title="Edit"
            aria-label="Edit song"
          >
            ✏️
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); onDelete(); }}
            className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center text-[var(--color-text-muted)] hover:text-red-400"
            title="Delete"
            aria-label="Delete song"
          >
            🗑️
          </button>
        </div>
        <ActionDropdown actions={[
          { label: 'Edit', icon: '✏️', onClick: onEdit },
          { label: 'Delete', icon: '🗑️', onClick: onDelete, danger: true },
        ]} />
      </div>

      <div className="flex flex-wrap gap-2 text-xs">
        {song.key && (
          <span className="px-2 py-1 rounded" style={{ color: 'var(--color-badge-key)', backgroundColor: 'color-mix(in srgb, var(--color-badge-key) 15%, transparent)' }}>
            Key: {song.key}
          </span>
        )}
        {song.bpm && (
          <span className="px-2 py-1 rounded" style={{ color: 'var(--color-badge-bpm)', backgroundColor: 'color-mix(in srgb, var(--color-badge-bpm) 15%, transparent)' }}>
            {song.bpm} BPM
          </span>
        )}
        {song.duration && (
          <span className="px-2 py-1 bg-[var(--color-bg-tertiary)] text-[var(--color-text-secondary)] rounded">
            {Math.floor(song.duration / 60)}:{String(song.duration % 60).padStart(2, '0')}
          </span>
        )}
      </div>

      {song.hasAudio && (
        <div className="mt-2">
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onTogglePlay(); }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-purple-500/15 text-purple-400 hover:bg-purple-500/25 text-sm font-medium transition-colors cursor-pointer"
            title={isPlaying ? 'Hide player' : 'Play audio'}
            aria-expanded={isPlaying}
            aria-label={isPlaying ? 'Hide audio player' : `Play audio for ${song.title}`}
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2z" /></svg>
            {isPlaying ? 'Hide Audio' : '▶ Audio'}
          </button>
          {isPlaying && song.audioUrl && isSafeUrl(song.audioUrl) && (
            <audio src={song.audioUrl} controls preload="metadata" className="w-full mt-2" style={{ height: 36 }} aria-label={`Audio player for ${song.title}`} />
          )}
        </div>
      )}

      {(song.youtubeUrl || song.spotifyUrl) && (
        <div className="flex gap-2 mt-3">
          {song.youtubeUrl && isSafeUrl(song.youtubeUrl) && (
            <a href={song.youtubeUrl} target="_blank" rel="noopener noreferrer" className="text-red-400 hover:text-red-300 text-sm">
              YouTube
            </a>
          )}
          {song.spotifyUrl && isSafeUrl(song.spotifyUrl) && (
            <a href={song.spotifyUrl} target="_blank" rel="noopener noreferrer" className="text-green-400 hover:text-green-300 text-sm">
              Spotify
            </a>
          )}
        </div>
      )}

      {song._count && song._count.setlistSongs > 0 && (
        <div className="mt-3 pt-3 border-t border-[var(--color-border)] text-xs text-[var(--color-text-muted)]">
          In {song._count.setlistSongs} setlist{song._count.setlistSongs !== 1 ? 's' : ''}
        </div>
      )}

      {practiceSummary && (
        <div className={`${song._count?.setlistSongs > 0 ? 'mt-1' : 'mt-3 pt-3 border-t border-[var(--color-border)]'}`}>
          <PracticeIndicator songId={song.id} practiceSummary={practiceSummary} />
        </div>
      )}
    </div>
  );
});

function SongList({ workspaceId, workspaceName, onSelectSong, prefillSong = null }) {
  const toast = useToast();
  const [songs, setSongs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  // `prefillSong` ({ title, url }) comes from "Add to Song Library" on a link
  // preview: open the Add Song form straight away with those values filled in.
  // Read once on mount; cleared when the form closes so a later "Add Song"
  // starts blank.
  const [showForm, setShowForm] = useState(() => !!prefillSong);
  const [formPrefill, setFormPrefill] = useState(prefillSong);
  const [editingSong, setEditingSong] = useState(null);
  const [formInitialTab, setFormInitialTab] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('title');
  const [viewMode, setViewMode] = useState('cards'); // 'cards' or 'compact'
  const [showBulkImport, setShowBulkImport] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [bulkImporting, setBulkImporting] = useState(false);
  const [bulkResults, setBulkResults] = useState(null);
  const [metadataConfigured, setMetadataConfigured] = useState(false);
  const [fetchMetadata, setFetchMetadata] = useState(true);
  const [enriching, setEnriching] = useState(false);
  const [enrichResults, setEnrichResults] = useState(null);
  const [deleteSongId, setDeleteSongId] = useState(null);
  const [contextMenu, setContextMenu] = useState(null); // { songId, x, y }
  const [showEnrichConfirm, setShowEnrichConfirm] = useState(null); // count of songs needing data
  const [practiceSummary, setPracticeSummary] = useState(null);
  const [playingSongId, setPlayingSongId] = useState(null); // single active audio player across all views

  useEffect(() => {
    loadSongs();
    api.getPracticeSummary(workspaceId).then(setPracticeSummary).catch(() => {});
  }, [workspaceId]);

  const loadSongs = async () => {
    try {
      setLoading(true);
      const data = await api.getSongs(workspaceId);
      setSongs(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveSong = async (songData) => {
    try {
      if (editingSong) {
        const updated = await api.updateSong(editingSong.id, songData);
        setSongs(prev => prev.map(s => s.id === updated.id ? { ...s, ...updated } : s));
      } else {
        const created = await api.createSong(workspaceId, songData);
        setSongs(prev => [...prev, { ...created, hasAudio: false, audioUrl: null }]);
      }
      setShowForm(false);
      setEditingSong(null);
      setFormPrefill(null);
    } catch (err) {
      throw err;
    }
  };

  const handleDeleteSong = async (songId) => {
    try {
      await api.deleteSong(songId);
      setSongs(prev => prev.filter(s => s.id !== songId));
      setDeleteSongId(null);
    } catch (err) {
      toast.error(err.message);
      setDeleteSongId(null);
    }
  };

  const parseBulkText = (text) => {
    const lines = text.split('\n').filter(line => line.trim());
    return lines.map(line => {
      // Try different separators: " - ", " | ", tab, or just the title
      // Support format: "Title - ShortName - Artist" or "Title - Artist" or just "Title"
      let title, shortName, artist;

      if (line.includes(' - ')) {
        const parts = line.split(' - ').map(s => s.trim());
        if (parts.length >= 3) {
          // Title - ShortName - Artist
          title = parts[0];
          shortName = parts[1];
          artist = parts.slice(2).join(' - '); // In case artist has " - " in it
        } else {
          // Title - Artist
          [title, artist] = parts;
          shortName = null;
        }
      } else if (line.includes(' | ')) {
        const parts = line.split(' | ').map(s => s.trim());
        if (parts.length >= 3) {
          [title, shortName, artist] = parts;
        } else {
          [title, artist] = parts;
          shortName = null;
        }
      } else if (line.includes('\t')) {
        const parts = line.split('\t').map(s => s.trim());
        if (parts.length >= 3) {
          [title, shortName, artist] = parts;
        } else {
          [title, artist] = parts;
          shortName = null;
        }
      } else {
        title = line.trim();
        shortName = null;
        artist = null;
      }

      return { title, shortName: shortName || null, artist: artist || null };
    }).filter(song => song.title);
  };

  const handleBulkImport = async () => {
    const songsToImport = parseBulkText(bulkText);

    if (songsToImport.length === 0) {
      toast.warning('No valid songs found. Enter one song per line in format: "Title - Artist"');
      return;
    }

    setBulkImporting(true);
    setBulkResults(null);

    try {
      const results = await api.bulkImportSongs(workspaceId, songsToImport, fetchMetadata);
      setBulkResults(results);

      // Add created songs to the list
      if (results.created.length > 0) {
        setSongs(prev => [...prev, ...results.created]);
      }
    } catch (err) {
      toast.error('Import failed: ' + err.message);
    } finally {
      setBulkImporting(false);
    }
  };

  const handleEnrichSongs = async () => {
    // Count songs with missing data
    const songsNeedingData = songs.filter(s =>
      !s.bpm || !s.key || !s.duration || !s.youtubeUrl || !s.spotifyUrl
    );

    if (songsNeedingData.length === 0) {
      toast('All songs already have complete metadata!');
      return;
    }

    setShowEnrichConfirm(songsNeedingData.length);
  };

  const doEnrichSongs = async () => {
    setShowEnrichConfirm(null);
    setEnriching(true);
    setEnrichResults(null);

    try {
      const results = await api.enrichSongs(workspaceId);
      setEnrichResults(results);

      // Reload songs to get updated data
      if (results.updated > 0) {
        await loadSongs();
      }
    } catch (err) {
      toast.error('Enrich failed: ' + err.message);
    } finally {
      setEnriching(false);
    }
  };

  const filteredSongs = useMemo(() => songs
    .filter(song => {
      const query = searchQuery.toLowerCase();
      return song.title.toLowerCase().includes(query) ||
        (song.artist && song.artist.toLowerCase().includes(query)) ||
        (song.shortName && song.shortName.toLowerCase().includes(query));
    })
    .sort((a, b) => {
      if (sortBy === 'title') return a.title.localeCompare(b.title);
      if (sortBy === 'artist') return (a.artist || '').localeCompare(b.artist || '');
      if (sortBy === 'recent') return new Date(b.createdAt) - new Date(a.createdAt);
      return 0;
    }), [songs, searchQuery, sortBy]);

  const handlePrintSongs = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      toast.warning('Please allow popups for this site to print');
      return;
    }

    const songsToExport = filteredSongs;
    const totalSeconds = songsToExport.reduce((sum, s) => sum + (s.duration || 0), 0);
    const totalDuration = totalSeconds > 0
      ? `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, '0')}`
      : null;

    const escapeHtml = (str) => {
      if (!str) return '';
      return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    };

    const rowsHtml = songsToExport.map((song, i) => `
      <tr>
        <td class="num">${i + 1}</td>
        <td class="title">${escapeHtml(song.title)}${song.shortName ? ` <span class="aka">(${escapeHtml(song.shortName)})</span>` : ''}</td>
        <td class="artist">${escapeHtml(song.artist || '')}</td>
        <td class="key">${escapeHtml(song.key || '')}</td>
        <td class="bpm">${song.bpm || ''}</td>
        <td class="duration">${song.duration ? `${Math.floor(song.duration / 60)}:${String(song.duration % 60).padStart(2, '0')}` : ''}</td>
      </tr>`).join('');

    const dateStr = new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    const bandName = workspaceName || '';

    const html = `<!DOCTYPE html>
<html>
<head>
  <title>${escapeHtml(bandName || 'Songs')} - Song List</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    @page { margin: 12mm; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      padding: 20px;
      color: #111;
      background: #fff;
    }
    .header {
      text-align: center;
      margin-bottom: 20px;
      padding-bottom: 14px;
      border-bottom: 3px solid #222;
    }
    .band-name {
      font-size: 32px;
      font-weight: 800;
      letter-spacing: 2px;
      text-transform: uppercase;
      margin-bottom: 2px;
    }
    .header-divider {
      width: 60px;
      height: 3px;
      background: #0891b2;
      margin: 8px auto;
      border-radius: 2px;
    }
    .header h1 {
      font-size: 20px;
      font-weight: 600;
      margin-bottom: 2px;
    }
    .header .date {
      font-size: 13px;
      color: #666;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 20px;
    }
    th {
      text-align: left;
      padding: 8px 6px;
      border-bottom: 2px solid #333;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: #555;
    }
    td {
      padding: 6px;
      border-bottom: 1px solid #e5e5e5;
      font-size: 13px;
    }
    .num { width: 30px; text-align: center; color: #888; }
    .title { font-weight: 600; }
    .aka { font-weight: 400; font-style: italic; color: #888; font-size: 12px; }
    .artist { color: #555; }
    .key { text-align: center; width: 70px; }
    .bpm { text-align: center; width: 50px; }
    .duration { text-align: right; width: 50px; color: #888; }
    .footer {
      text-align: center;
      padding-top: 12px;
      border-top: 3px solid #222;
      font-size: 12px;
      color: #666;
    }
    @media print {
      body { padding: 0; }
      tr { break-inside: avoid; }
      thead { display: table-header-group; }
    }
  </style>
</head>
<body>
  <div class="header">
    ${bandName ? `<div class="band-name">${escapeHtml(bandName)}</div><div class="header-divider"></div>` : ''}
    <h1>Song List</h1>
    <div class="date">${escapeHtml(dateStr)}${searchQuery ? ` &mdash; filtered by "${escapeHtml(searchQuery)}"` : ''}</div>
  </div>
  <table>
    <thead>
      <tr>
        <th>#</th>
        <th>Title</th>
        <th>Artist</th>
        <th>Key</th>
        <th>BPM</th>
        <th style="text-align:right">Time</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div class="footer">
    ${songsToExport.length} song${songsToExport.length !== 1 ? 's' : ''}${totalDuration ? ` &bull; ${totalDuration} total` : ''}
  </div>
</body>
</html>`;

    try {
      printWindow.document.write(html);
      printWindow.document.close();
      // Trigger print from the opener's own script context rather than an
      // inline <script> in the written HTML — an about:blank popup written
      // via document.write inherits the opener's CSP, which has no
      // 'unsafe-inline'.
      printWindow.onload = () => {
        printWindow.print();
        printWindow.onafterprint = () => printWindow.close();
      };
    } catch (err) {
      printWindow.close();
      toast.warning('Could not generate print preview');
    }
  };

  // Memoized callbacks for SongCard to prevent unnecessary re-renders
  const handleEditSong = useCallback((song) => {
    setFormInitialTab('details');
    setEditingSong(song);
    setShowForm(true);
  }, []);

  const handleViewSong = useCallback((song) => {
    setFormInitialTab(song.hasAudio ? 'attachments' : 'details');
    setEditingSong(song);
    setShowForm(true);
  }, []);

  const confirmDeleteSong = useCallback((songId) => {
    setDeleteSongId(songId);
  }, []);

  const handleContextMenu = useCallback((songId, pos) => {
    setContextMenu({ songId, ...pos });
  }, []);

  if (loading) {
    return (
      <div className="h-full flex flex-col p-4">
        <div className="flex items-center justify-between mb-4">
          <Skeleton className="h-8 w-24" />
          <div className="flex gap-3">
            <Skeleton className="h-10 w-48" />
            <Skeleton className="h-10 w-24" />
          </div>
        </div>
        <div className="space-y-2">
          {[1, 2, 3, 4, 5].map(i => (
            <Skeleton.Card key={i} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col">
      {/* Header. lg:pr-32 clears WorkspaceView's floating "Split right"
          button (absolute top-2 right-2, lg+ only) — see StagePlotCreator.jsx
          for the same fix and why it's needed. */}
      <div className="flex-shrink-0 p-4 lg:pr-32 border-b border-[var(--color-border)]">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold text-[var(--color-text-primary)]">Songs</h2>
          <div className="flex gap-2 flex-wrap justify-end">
            <button
              onClick={async () => {
                setBulkText('');
                setBulkResults(null);
                setShowBulkImport(true);
                // Check if metadata service is configured
                try {
                  const status = await api.getMetadataStatus();
                  setMetadataConfigured(status.configured);
                  setFetchMetadata(status.configured);
                } catch (err) {
                  console.error('Metadata status check failed:', err);
                  setMetadataConfigured(false);
                  setFetchMetadata(false);
                }
              }}
              className="btn btn-secondary"
            >
              Bulk Import
            </button>
            <button
              onClick={handleEnrichSongs}
              disabled={enriching || songs.length === 0}
              className="btn btn-secondary"
              title="Fetch missing BPM, key, duration, and links for existing songs"
            >
              {enriching ? 'Fetching...' : 'Fetch Missing Data'}
            </button>
            <button
              onClick={() => {
                setEditingSong(null);
                setFormInitialTab(null);
                setShowForm(true);
              }}
              className="btn bg-green-600 hover:bg-green-700 text-white"
            >
              + Add Song
            </button>
          </div>
        </div>
        <div className="flex gap-3">
          <input
            type="text"
            placeholder="Search songs..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="flex-1 px-3 py-2 bg-[var(--color-bg-tertiary)] border border-[var(--color-border)] rounded text-[var(--color-text-primary)] placeholder-gray-400"
            aria-label="Search songs"
          />
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="px-3 py-2 bg-[var(--color-bg-tertiary)] border border-[var(--color-border)] rounded text-[var(--color-text-primary)]"
          >
            <option value="title">Sort by Title</option>
            <option value="artist">Sort by Artist</option>
            <option value="recent">Sort by Recent</option>
          </select>
          <div className="flex border border-[var(--color-border)] rounded overflow-hidden">
            <button
              onClick={() => setViewMode('cards')}
              className={`px-2.5 py-2 text-sm ${viewMode === 'cards' ? 'bg-[var(--color-bg-tertiary)] text-[var(--color-text-primary)]' : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]'}`}
              title="Card view"
              aria-label="Card view"
            >
              ▦
            </button>
            <button
              onClick={() => setViewMode('mini')}
              className={`px-2.5 py-2 text-sm ${viewMode === 'mini' ? 'bg-[var(--color-bg-tertiary)] text-[var(--color-text-primary)]' : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]'}`}
              title="Mini card view"
              aria-label="Mini card view"
            >
              ▤
            </button>
            <button
              onClick={() => setViewMode('compact')}
              className={`px-2.5 py-2 text-sm ${viewMode === 'compact' ? 'bg-[var(--color-bg-tertiary)] text-[var(--color-text-primary)]' : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]'}`}
              title="Compact list view"
              aria-label="Compact list view"
            >
              ☰
            </button>
          </div>
          <button
            onClick={handlePrintSongs}
            disabled={filteredSongs.length === 0}
            className="btn btn-secondary"
            title="Print / export PDF"
          >
            Print
          </button>
        </div>
      </div>

      {/* Song Grid */}
      <div className="flex-1 overflow-y-auto p-4">
        {error && <ErrorMessage message={error} onRetry={loadSongs} />}

        {enrichResults && (
          <div className="bg-blue-900/50 border border-blue-500 text-blue-200 px-4 py-3 rounded mb-4">
            <div className="flex justify-between items-start">
              <div>
                <strong>Metadata fetch complete:</strong> Updated {enrichResults.updated} of {enrichResults.processed} songs
                {enrichResults.details.length > 0 && (
                  <ul className="mt-2 text-sm max-h-32 overflow-y-auto">
                    {enrichResults.details.slice(0, 10).map((d, i) => (
                      <li key={i}>
                        {d.title}: {d.fieldsUpdated.join(', ')}
                      </li>
                    ))}
                    {enrichResults.details.length > 10 && (
                      <li className="text-blue-400">...and {enrichResults.details.length - 10} more</li>
                    )}
                  </ul>
                )}
              </div>
              <button
                onClick={() => setEnrichResults(null)}
                className="text-blue-400 hover:text-blue-200"
              >
                &times;
              </button>
            </div>
          </div>
        )}

        {filteredSongs.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="text-5xl mb-4">{searchQuery ? '🔍' : '🎵'}</div>
            <h3 className="text-lg font-medium text-[var(--color-text-primary)] mb-2">
              {searchQuery ? 'No songs found' : 'No songs yet'}
            </h3>
            <p className="text-[var(--color-text-muted)] max-w-sm mb-4">
              {searchQuery
                ? 'Try a different search term or clear your filters.'
                : 'Build your repertoire by adding songs one at a time, or use Bulk Import to add many at once.'}
            </p>
            {!searchQuery && (
              <div className="flex gap-2">
                <button
                  onClick={() => { setEditingSong(null); setFormInitialTab(null); setShowForm(true); }}
                  className="btn bg-green-600 hover:bg-green-700 text-white"
                >
                  + Add Song
                </button>
                <button
                  onClick={async () => {
                    setBulkText('');
                    setBulkResults(null);
                    setShowBulkImport(true);
                    try {
                      const status = await api.getMetadataStatus();
                      setMetadataConfigured(status.configured);
                      setFetchMetadata(status.configured);
                    } catch {
                      setMetadataConfigured(false);
                      setFetchMetadata(false);
                    }
                  }}
                  className="btn btn-secondary"
                >
                  Bulk Import
                </button>
              </div>
            )}
          </div>
        ) : viewMode === 'mini' ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2">
            {filteredSongs.map(song => (
              <div
                key={song.id}
                className="bg-[var(--color-bg-secondary)] rounded-md px-3 py-2.5 hover:bg-[var(--color-bg-tertiary)] transition-colors border border-[var(--color-border)] cursor-pointer group"
                {...clickableProps(() => handleViewSong(song))}
                aria-label={`View ${song.title}`}
              >
                <div className="flex items-start justify-between gap-1">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-[var(--color-text-primary)] truncate">{song.title}</div>
                    {song.artist && (
                      <div className="text-xs text-[var(--color-text-muted)] truncate">{song.artist}</div>
                    )}
                  </div>
                  <div className="hidden sm:flex gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex-shrink-0">
                    <button
                      onClick={(e) => { e.stopPropagation(); handleEditSong(song); }}
                      className="p-1 text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] text-xs"
                      title="Edit"
                      aria-label="Edit song"
                    >
                      ✏️
                    </button>
                    <button
                      onClick={(e) => { e.stopPropagation(); confirmDeleteSong(song.id); }}
                      className="p-1 text-[var(--color-text-muted)] hover:text-red-400 text-xs"
                      title="Delete"
                      aria-label="Delete song"
                    >
                      🗑️
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1 mt-1.5 text-[10px]">
                  {song.key && (
                    <span className="px-1.5 py-0.5 rounded" style={{ color: 'var(--color-badge-key)', backgroundColor: 'color-mix(in srgb, var(--color-badge-key) 15%, transparent)' }}>
                      {song.key}
                    </span>
                  )}
                  {song.bpm && (
                    <span className="px-1.5 py-0.5 rounded" style={{ color: 'var(--color-badge-bpm)', backgroundColor: 'color-mix(in srgb, var(--color-badge-bpm) 15%, transparent)' }}>
                      {song.bpm}
                    </span>
                  )}
                  {song.duration && (
                    <span className="px-1.5 py-0.5 bg-[var(--color-bg-tertiary)] text-[var(--color-text-secondary)] rounded">
                      {Math.floor(song.duration / 60)}:{String(song.duration % 60).padStart(2, '0')}
                    </span>
                  )}
                  {song.hasAudio && (
                    <span className="px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-400">
                      ♫
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : viewMode === 'compact' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b-2 border-[var(--color-border)]">
                  <th className="text-left py-2 px-2 text-xs uppercase tracking-wide text-[var(--color-text-muted)] font-medium w-8">#</th>
                  <th className="text-left py-2 px-2 text-xs uppercase tracking-wide text-[var(--color-text-muted)] font-medium">Title</th>
                  <th className="text-left py-2 px-2 text-xs uppercase tracking-wide text-[var(--color-text-muted)] font-medium">Artist</th>
                  <th className="text-center py-2 px-2 text-xs uppercase tracking-wide text-[var(--color-text-muted)] font-medium w-16">Key</th>
                  <th className="text-center py-2 px-2 text-xs uppercase tracking-wide text-[var(--color-text-muted)] font-medium w-16">BPM</th>
                  <th className="text-right py-2 px-2 text-xs uppercase tracking-wide text-[var(--color-text-muted)] font-medium w-16">Time</th>
                  <th className="w-16"></th>
                </tr>
              </thead>
              <tbody>
                {filteredSongs.map((song, i) => (
                  <React.Fragment key={song.id}>
                  <tr
                    className="border-b border-[var(--color-border)] hover:bg-[var(--color-bg-tertiary)] transition-colors group cursor-pointer"
                    onClick={() => handleViewSong(song)}
                  >
                    <td className="py-2 px-2 text-[var(--color-text-muted)]">{i + 1}</td>
                    <td className="py-2 px-2">
                      {/* Real button so the row's "view song" action is reachable by
                          keyboard without turning the <tr> itself into a control. */}
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); handleViewSong(song); }}
                        className="text-[var(--color-text-primary)] font-medium text-left hover:underline"
                      >
                        {song.title}
                      </button>
                      {song.shortName && (
                        <span className="text-[var(--color-text-muted)] text-xs italic ml-1.5">({song.shortName})</span>
                      )}
                      {song.hasAudio && song.audioUrl && isSafeUrl(song.audioUrl) && (
                        <button
                          onClick={(e) => { e.stopPropagation(); setPlayingSongId(prev => prev === song.id ? null : song.id); }}
                          className="inline-flex items-center justify-center ml-2 p-2 -m-1 text-purple-400 hover:text-purple-300 transition-colors"
                          title={playingSongId === song.id ? 'Close audio player' : 'Play audio'}
                          aria-label={playingSongId === song.id ? 'Close audio player' : `Play audio for ${song.title}`}
                          aria-expanded={playingSongId === song.id}
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2z" /></svg>
                        </button>
                      )}
                    </td>
                    <td className="py-2 px-2 text-[var(--color-text-secondary)]">{song.artist || ''}</td>
                    <td className="py-2 px-2 text-center text-[var(--color-text-secondary)]">{song.key || ''}</td>
                    <td className="py-2 px-2 text-center text-[var(--color-text-secondary)]">{song.bpm || ''}</td>
                    <td className="py-2 px-2 text-right text-[var(--color-text-muted)]">
                      {song.duration ? `${Math.floor(song.duration / 60)}:${String(song.duration % 60).padStart(2, '0')}` : ''}
                    </td>
                    <td className="py-2 px-2">
                      <div className="flex gap-1 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                        <button
                          onClick={() => handleEditSong(song)}
                          className="p-1 text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]"
                          title="Edit"
                          aria-label="Edit song"
                        >
                          ✏️
                        </button>
                        <button
                          onClick={() => confirmDeleteSong(song.id)}
                          className="p-1 text-[var(--color-text-muted)] hover:text-red-400"
                          title="Delete"
                          aria-label="Delete song"
                        >
                          🗑️
                        </button>
                      </div>
                    </td>
                  </tr>
                  {playingSongId === song.id && song.audioUrl && isSafeUrl(song.audioUrl) && (
                    <tr>
                      <td colSpan={7} className="py-2 px-2 bg-purple-500/5">
                        <div className="flex flex-wrap items-center gap-2 sm:gap-3" aria-live="polite">
                          <span className="text-xs text-purple-400 font-medium truncate max-w-[200px]">Now playing: {song.title}</span>
                          <audio src={song.audioUrl} controls preload="metadata" className="flex-1 min-w-[150px]" style={{ height: 32 }} aria-label={`Audio player for ${song.title}`} />
                          <button onClick={() => setPlayingSongId(null)} className="text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] text-sm p-2 -m-1" title="Close player" aria-label="Close audio player">✕</button>
                        </div>
                      </td>
                    </tr>
                  )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
            <div className="text-center text-xs text-[var(--color-text-muted)] mt-3 pt-3 border-t border-[var(--color-border)]">
              {filteredSongs.length} song{filteredSongs.length !== 1 ? 's' : ''}
              {(() => {
                const total = filteredSongs.reduce((sum, s) => sum + (s.duration || 0), 0);
                return total > 0 ? ` · ${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')} total` : '';
              })()}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredSongs.map(song => (
              <SongCard
                key={song.id}
                song={song}
                practiceSummary={practiceSummary}
                isPlaying={playingSongId === song.id}
                onTogglePlay={() => setPlayingSongId(prev => prev === song.id ? null : song.id)}
                onTap={() => handleViewSong(song)}
                onEdit={() => handleEditSong(song)}
                onDelete={() => confirmDeleteSong(song.id)}
                onContextMenu={(pos) => handleContextMenu(song.id, pos)}
              />
            ))}
          </div>
        )}
      </div>

      {/* Song Form Modal */}
      {showForm && (
        <SongForm
          song={editingSong}
          workspaceId={workspaceId}
          initialTab={formInitialTab}
          prefill={editingSong ? null : formPrefill}
          onSave={handleSaveSong}
          onClose={() => {
            setShowForm(false);
            setEditingSong(null);
            setFormInitialTab(null);
            setFormPrefill(null);
          }}
        />
      )}

      {/* Bulk Import Modal */}
      <Modal
        isOpen={showBulkImport}
        onClose={() => setShowBulkImport(false)}
        title="Bulk Import Songs"
        maxWidth="max-w-2xl"
      >
            <div className="p-6">

              {!bulkResults ? (
                <>
                  <p className="text-[var(--color-text-secondary)] mb-4">
                    Paste your song list below. One song per line in any of these formats:
                  </p>
                  <ul className="text-sm text-[var(--color-text-muted)] mb-4 space-y-1">
                    <li>• <code className="bg-[var(--color-bg-tertiary)] px-1 rounded">Full Title - Short Name - Artist</code></li>
                    <li>• <code className="bg-[var(--color-bg-tertiary)] px-1 rounded">Title - Artist</code></li>
                    <li>• <code className="bg-[var(--color-bg-tertiary)] px-1 rounded">Title</code> (no artist)</li>
                  </ul>

                  <textarea
                    value={bulkText}
                    onChange={(e) => setBulkText(e.target.value)}
                    placeholder="Enter songs here...

Example:
Even Flow - Flow - Pearl Jam
Bohemian Rhapsody - Queen
Hotel California - Eagles"
                    className="w-full h-64 px-3 py-2 border border-[var(--color-border)] rounded text-[var(--color-text-primary)] bg-[var(--color-bg-tertiary)] font-mono text-sm"
                    disabled={bulkImporting}
                  />

                  <div className="flex items-center justify-between mt-3">
                    <div className="text-sm text-[var(--color-text-muted)]">
                      {parseBulkText(bulkText).length} songs detected
                    </div>

                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={fetchMetadata}
                        onChange={(e) => setFetchMetadata(e.target.checked)}
                        disabled={bulkImporting}
                        className="w-4 h-4 rounded"
                      />
                      <span className="text-sm text-[var(--color-text-secondary)]">
                        <span className="text-green-600">●</span> Auto-fill metadata (BPM, key, duration, links)
                      </span>
                    </label>
                  </div>

                  {bulkImporting && fetchMetadata && (
                    <div className="mt-3 p-3 bg-blue-900/30 border border-blue-500/50 rounded text-sm text-blue-300">
                      Fetching metadata (BPM, key, duration, YouTube, Spotify)... This may take a moment.
                    </div>
                  )}

                  <div className="flex gap-2 justify-end mt-6">
                    <button
                      type="button"
                      onClick={() => setShowBulkImport(false)}
                      className="btn btn-secondary"
                      disabled={bulkImporting}
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleBulkImport}
                      disabled={bulkImporting || !bulkText.trim()}
                      className="btn bg-green-600 hover:bg-green-700 text-white disabled:opacity-50"
                    >
                      {bulkImporting ? 'Importing...' : 'Import Songs'}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="space-y-4">
                    {bulkResults.created.length > 0 && (
                      <div className="bg-green-900/30 border border-green-500/50 rounded-lg p-4">
                        <h4 className="font-medium text-green-300 mb-2">
                          {bulkResults.created.length} songs imported successfully
                          {bulkResults.metadataMatches > 0 && (
                            <span className="font-normal text-green-400 ml-2">
                              ({bulkResults.metadataMatches} with metadata)
                            </span>
                          )}
                        </h4>
                        <ul className="text-sm text-green-200 max-h-32 overflow-y-auto">
                          {bulkResults.created.map((song, i) => (
                            <li key={i} className="flex items-center gap-2">
                              <span>{song.title}{song.artist && ` - ${song.artist}`}</span>
                              {song.bpm && <span className="text-xs bg-green-800 text-green-200 px-1 rounded">BPM</span>}
                              {song.key && <span className="text-xs bg-green-800 text-green-200 px-1 rounded">Key</span>}
                              {song.duration && <span className="text-xs bg-green-800 text-green-200 px-1 rounded">Dur</span>}
                              {song.youtubeUrl && <span className="text-xs bg-red-800 text-red-200 px-1 rounded">YT</span>}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {bulkResults.skipped.length > 0 && (
                      <div className="bg-yellow-900/30 border border-yellow-500/50 rounded-lg p-4">
                        <h4 className="font-medium text-yellow-300 mb-2">
                          {bulkResults.skipped.length} songs skipped (already exist)
                        </h4>
                        <ul className="text-sm text-yellow-200 max-h-32 overflow-y-auto">
                          {bulkResults.skipped.map((song, i) => (
                            <li key={i}>{song.title}{song.artist && ` - ${song.artist}`}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {bulkResults.errors.length > 0 && (
                      <div className="bg-red-900/30 border border-red-500/50 rounded-lg p-4">
                        <h4 className="font-medium text-red-300 mb-2">
                          {bulkResults.errors.length} errors
                        </h4>
                        <ul className="text-sm text-red-200 max-h-32 overflow-y-auto">
                          {bulkResults.errors.map((err, i) => (
                            <li key={i}>{err.song?.title || 'Unknown'}: {err.error}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  <div className="flex gap-2 justify-end mt-6">
                    <button
                      onClick={() => {
                        setBulkText('');
                        setBulkResults(null);
                      }}
                      className="btn btn-secondary"
                    >
                      Import More
                    </button>
                    <button
                      onClick={() => setShowBulkImport(false)}
                      className="btn bg-green-600 hover:bg-green-700 text-white"
                    >
                      Done
                    </button>
                  </div>
                </>
              )}
            </div>
      </Modal>

      <ConfirmDialog
        isOpen={deleteSongId !== null}
        title="Delete Song"
        message="Delete this song? It will be removed from all setlists."
        confirmText="Delete"
        confirmVariant="danger"
        onConfirm={() => handleDeleteSong(deleteSongId)}
        onCancel={() => setDeleteSongId(null)}
      />

      <ConfirmDialog
        isOpen={showEnrichConfirm !== null}
        title="Fetch Metadata"
        message={`Fetch missing metadata for ${showEnrichConfirm} songs? This may take a while.`}
        confirmText="Fetch"
        onConfirm={doEnrichSongs}
        onCancel={() => setShowEnrichConfirm(null)}
      />

      <ContextMenu
        isOpen={contextMenu !== null}
        position={contextMenu || { x: 0, y: 0 }}
        onClose={() => setContextMenu(null)}
        items={[
          {
            label: 'Edit Song',
            icon: '✏️',
            onClick: () => {
              const song = songs.find(s => s.id === contextMenu?.songId);
              if (song) handleEditSong(song);
            }
          },
          {
            label: 'Delete Song',
            icon: '🗑️',
            variant: 'danger',
            onClick: () => setDeleteSongId(contextMenu?.songId)
          }
        ]}
      />
    </div>
  );
}

export default SongList;
