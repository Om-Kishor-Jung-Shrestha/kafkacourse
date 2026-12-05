import type { IconName } from '@/shared/components/ui/icon';

export type FileKind = 'pdf' | 'image' | 'video' | 'audio' | 'office' | 'text' | 'archive' | 'other';

const EXT: Record<string, FileKind> = {
  pdf: 'pdf',
  png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', webp: 'image', bmp: 'image',
  mp4: 'video', webm: 'video', mov: 'video', mkv: 'video', m4v: 'video', avi: 'video',
  mp3: 'audio', wav: 'audio', ogg: 'audio', m4a: 'audio',
  doc: 'office', docx: 'office', ppt: 'office', pptx: 'office', xls: 'office', xlsx: 'office', odt: 'office', odp: 'office', ods: 'office', rtf: 'office',
  txt: 'text', md: 'text', csv: 'text', json: 'text', log: 'text', py: 'text', js: 'text', ts: 'text', java: 'text', c: 'text', cpp: 'text', sql: 'text', yml: 'text', yaml: 'text', xml: 'text',
  zip: 'archive', rar: 'archive', '7z': 'archive', tar: 'archive', gz: 'archive',
};

export function fileKind(name: string, mime?: string | null): FileKind {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  if (EXT[ext]) return EXT[ext];
  if (mime?.startsWith('image/')) return 'image';
  if (mime?.startsWith('video/')) return 'video';
  if (mime?.startsWith('audio/')) return 'audio';
  if (mime === 'application/pdf') return 'pdf';
  if (mime?.startsWith('text/')) return 'text';
  return 'other';
}

export const KIND_ICON: Record<FileKind, IconName> = { pdf: 'file', image: 'eye', video: 'video', audio: 'film', office: 'file', text: 'file', archive: 'layers', other: 'file' };

export function formatBytes(n?: number | null): string {
  if (!n && n !== 0) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

/** Office files can only be previewed by Microsoft's viewer when the file URL is reachable from the internet. */
export function isPublicUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return /^https:/.test(u.protocol) && !/^(localhost|127\.|10\.|192\.168\.|0\.0\.0\.0)/.test(u.hostname);
  } catch { return false; }
}

/** Reads a video file's duration (seconds) in the browser, without uploading it. */
export function readVideoDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.onloadedmetadata = () => { URL.revokeObjectURL(url); resolve(Number.isFinite(v.duration) ? Math.round(v.duration) : 0); };
    v.onerror = () => { URL.revokeObjectURL(url); resolve(0); };
    v.src = url;
  });
}

export const MAX_VIDEO_BYTES = 2 * 1024 ** 3;
export const MAX_RESOURCE_BYTES = 200 * 1024 ** 2;
export const RESOURCE_ACCEPT = '.pdf,.ppt,.pptx,.doc,.docx,.xls,.xlsx,.odt,.odp,.ods,.rtf,.txt,.md,.csv,.json,.zip,image/*,video/*,audio/*';
