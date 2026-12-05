import { BadRequestException } from '@nestjs/common';

export type VideoPlatform = 'youtube' | 'vimeo' | 'direct';

const YOUTUBE = /^(?:www\.|m\.)?(?:youtube\.com|youtube-nocookie\.com|youtu\.be)$/i;
const VIMEO = /^(?:www\.|player\.)?vimeo\.com$/i;

/**
 * Untrusted-URL handling for pasted video links. Only http(s) is accepted; credentials-in-URL, script/data/file
 * schemes and absurd lengths are rejected. The server never FETCHES these URLs (no SSRF surface) — browsers load them:
 * YouTube/Vimeo through their embed players, anything else as a plain <video src> (no script execution).
 */
export function normalizeVideoUrl(raw: string): { url: string; platform: VideoPlatform } {
  const value = (raw ?? '').trim();
  if (!value) throw new BadRequestException('Enter a video URL');
  if (value.length > 500) throw new BadRequestException('The video URL is too long');
  let u: URL;
  try {
    u = new URL(value);
  } catch {
    throw new BadRequestException('That does not look like a valid URL');
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new BadRequestException('Only http(s) video links are allowed');
  if (u.username || u.password) throw new BadRequestException('Video links must not contain credentials');
  const platform: VideoPlatform = YOUTUBE.test(u.hostname) ? 'youtube' : VIMEO.test(u.hostname) ? 'vimeo' : 'direct';
  if (platform === 'youtube' && !/(?:watch\?v=|embed\/|shorts\/|^\/[\w-]{11}$)/.test(u.pathname + u.search) ) {
    throw new BadRequestException('That YouTube link does not point to a video');
  }
  if (platform === 'direct' && !/\.(mp4|webm|mov|m4v|ogg|m3u8)(\?|#|$)/i.test(u.pathname + u.search)) {
    throw new BadRequestException('Use a YouTube or Vimeo link, or a direct link to a video file (.mp4, .webm, .mov…)');
  }
  return { url: u.toString(), platform };
}
