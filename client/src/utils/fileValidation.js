/**
 * Shared file type and size validation constants and helpers.
 */

/** Maximum file size for uploads — keep in sync with server/src/routes/uploads.js */
export const MAX_IMAGE_SIZE = 15 * 1024 * 1024; // 15MB
export const MAX_AUDIO_SIZE = 500 * 1024 * 1024; // 500MB
export const MAX_VIDEO_SIZE = 500 * 1024 * 1024; // 500MB
export const MAX_DOCUMENT_SIZE = 10 * 1024 * 1024; // 10MB

/** Allowed file types */
// HEIC/HEIF included for parity with mobile uploads from iPhone camera roll.
// Most modern browsers don't render HEIC natively — mobile transcodes to JPEG
// on-device; desktop browsers that upload .heic will still reach the server.
export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/heic', 'image/heif'];
export const ALLOWED_AUDIO_TYPES = ['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/ogg', 'audio/webm', 'audio/aac', 'audio/m4a', 'audio/x-m4a', 'audio/mp4'];
export const ALLOWED_VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm', 'video/x-msvideo', 'video/x-matroska'];
export const ALLOWED_DOCUMENT_TYPES = ['application/pdf', 'application/zip', 'application/x-zip-compressed'];

export const isImageFile = (file) => file.type.startsWith('image/') || ALLOWED_IMAGE_TYPES.includes(file.type);
export const isAudioFile = (file) => file.type.startsWith('audio/') || ALLOWED_AUDIO_TYPES.includes(file.type);
export const isVideoFile = (file) => file.type.startsWith('video/') || ALLOWED_VIDEO_TYPES.includes(file.type);
export const isDocumentFile = (file) => ALLOWED_DOCUMENT_TYPES.includes(file.type) || file.name?.toLowerCase().endsWith('.zip') || file.name?.toLowerCase().endsWith('.pdf');

/**
 * Mirrors the server's fileCategory detection (uploads.js validateFileType)
 * closely enough for a client-side pre-check — the server is still the
 * authoritative gatekeeper since it validates by magic bytes, not MIME type.
 * Returns null for an unrecognized/missing type (e.g. Guitar Pro files, which
 * browsers often report as empty or 'application/octet-stream') so callers
 * can skip the pre-check and let the server's magic-byte detection decide,
 * rather than guessing wrong and blocking a valid upload.
 */
export function getMaxSizeForMimeType(mimeType) {
  if (mimeType?.startsWith('image/')) return MAX_IMAGE_SIZE;
  if (mimeType?.startsWith('audio/')) return MAX_AUDIO_SIZE;
  if (mimeType?.startsWith('video/')) return MAX_VIDEO_SIZE;
  if (mimeType === 'application/pdf' || mimeType === 'application/zip' || mimeType === 'application/x-zip-compressed') return MAX_DOCUMENT_SIZE;
  return null;
}

/**
 * Image files carried by a paste event (a screenshot, "Copy image" in a
 * browser, an image file copied in Finder/Explorer). Returns [] when the
 * paste should be left alone as text.
 *
 * Word, Excel and similar apps put a rendered picture of the selection on
 * the clipboard next to the text itself. That case is recognisable by plain
 * text arriving together with a rich-text flavour, and there the user wants
 * the text — so the picture is ignored.
 */
export function getPastedImages(event) {
  const data = event.clipboardData;
  if (!data?.items) return [];

  const types = Array.from(data.types || []);
  const isRichTextCopy = types.includes('text/plain') && (types.includes('text/html') || types.includes('text/rtf'));
  if (isRichTextCopy) return [];

  const images = [];
  for (const item of data.items) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) images.push(file);
    }
  }
  return images;
}
