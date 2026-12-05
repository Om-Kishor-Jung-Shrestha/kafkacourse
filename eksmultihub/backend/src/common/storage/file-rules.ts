import * as path from 'path';

export const MAX_VIDEO_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB per lesson video
export const MAX_RESOURCE_BYTES = 200 * 1024 * 1024; // 200 MB per downloadable resource
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

/** Windows executables/installers — never accepted as course resources. */
const BLOCKED_EXT = new Set(['.exe', '.msi', '.bat', '.cmd', '.com', '.scr', '.pif', '.dll', '.vbs', '.lnk']);

/**
 * Types a browser would EXECUTE/render with the API's origin privileges (stored XSS if served inline).
 * They are always served as attachments, never rendered inline.
 */
const FORCE_DOWNLOAD_EXT = new Set(['.html', '.htm', '.xhtml', '.svg', '.xml', '.js', '.mjs', '.swf']);

const MIME_BY_EXT: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.odt': 'application/vnd.oasis.opendocument.text',
  '.odp': 'application/vnd.oasis.opendocument.presentation',
  '.ods': 'application/vnd.oasis.opendocument.spreadsheet',
  '.rtf': 'application/rtf',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.csv': 'text/csv',
  '.json': 'application/json',
  '.zip': 'application/zip',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.m4v': 'video/x-m4v',
  '.avi': 'video/x-msvideo',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

export function extOf(name: string): string {
  return path.extname(name ?? '').toLowerCase();
}

/** Browsers often send application/octet-stream for office files — trust the extension when it is known. */
export function resolveMime(originalName: string, reported?: string): string {
  const byExt = MIME_BY_EXT[extOf(originalName)];
  if (byExt) return byExt;
  return reported && reported !== 'application/octet-stream' ? reported : 'application/octet-stream';
}

export function isBlockedExtension(name: string): boolean {
  return BLOCKED_EXT.has(extOf(name));
}

export function mustDownload(name: string): boolean {
  return FORCE_DOWNLOAD_EXT.has(extOf(name));
}

export const isVideoMime = (m: string) => m.startsWith('video/');
export const isImageMime = (m: string) => m.startsWith('image/');
/** Cloudinary only stores images and video. */
export const isMediaMime = (m: string) => isImageMime(m) || isVideoMime(m);

/** Content-Disposition header value (RFC 5987 safe). */
export function contentDisposition(type: 'inline' | 'attachment', filename: string): string {
  const safe = filename.replace(/[\r\n"]/g, '_');
  return `${type}; filename="${safe.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

// ───────── categories, folders and validation (spec §6) ─────────
export type FileCategory = 'IMAGE' | 'VIDEO' | 'DOCUMENT' | 'RESOURCE';
export type FilePurpose = 'AVATAR' | 'COURSE_THUMBNAIL' | 'LESSON_VIDEO' | 'PROMO_VIDEO' | 'COURSE_RESOURCE' | 'CERTIFICATE';

/** Top-level directory / key prefix per category: /opt/application/uploads/{images,videos,documents,resources}. */
export const FOLDERS: Record<FileCategory, string> = { IMAGE: 'images', VIDEO: 'videos', DOCUMENT: 'documents', RESOURCE: 'resources' };

export const MAX_BYTES: Record<FileCategory, number> = {
  IMAGE: MAX_IMAGE_BYTES,
  VIDEO: MAX_VIDEO_BYTES,
  DOCUMENT: MAX_RESOURCE_BYTES,
  RESOURCE: MAX_RESOURCE_BYTES,
};

const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);
const VIDEO_EXT = new Set(['.mp4', '.webm', '.mov', '.mkv', '.m4v', '.avi']);

/**
 * Backend-side validation (never trust the browser): extension, reported MIME and size must agree with the category.
 * Returns a human-readable error, or null when the file is acceptable.
 */
export function validateFile(category: FileCategory, originalName: string, mimeType: string, size: number): string | null {
  const ext = extOf(originalName);
  if (!ext) return 'The file needs an extension (for example .pdf or .mp4).';
  if (isBlockedExtension(originalName)) return 'Executable files cannot be uploaded.';
  if (size <= 0) return 'The file is empty.';
  if (size > MAX_BYTES[category]) return `The file is too large (limit for ${category.toLowerCase()} files is ${Math.round(MAX_BYTES[category] / 1024 / 1024)} MB).`;
  if (category === 'IMAGE' && !(IMAGE_EXT.has(ext) && isImageMime(mimeType))) return 'Only PNG, JPEG, WEBP or GIF images are allowed.';
  if (category === 'VIDEO' && !(VIDEO_EXT.has(ext) && isVideoMime(mimeType))) return 'Only video files (MP4, WebM, MOV, MKV, M4V, AVI) are allowed.';
  return null;
}
