import { MAX_VIDEO_BYTES } from '@/shared/lib/files';
import type { LessonDraft } from '../types/lesson.types';

/** Builds the editor's draft from a backend lesson (edit) or an empty one for a section (add). */
export function draftFor(sectionId: string, lesson?: any): LessonDraft {
  if (!lesson) return { sectionId, title: '', content: '', videoUrl: '', minutes: '' };
  return {
    id: lesson.id, sectionId, title: lesson.title, content: lesson.content ?? '', videoUrl: lesson.videoUrl ?? '',
    videoFileName: lesson.videoAsset?.name ?? null, videoSizeBytes: lesson.videoAsset?.sizeBytes ?? null,
    minutes: lesson.durationSeconds ? String(+(lesson.durationSeconds / 60).toFixed(2)) : '',
  };
}

const VIDEO_EXT = /\.(mp4|webm|mov|mkv|m4v|avi)$/i;

/** null when the file is an acceptable lesson video, otherwise the message to show the creator. */
export function validateVideoFile(file: Pick<File, 'type' | 'name' | 'size'>): string | null {
  if (!file.type.startsWith('video/') && !VIDEO_EXT.test(file.name)) return 'Please choose a video file (MP4, WebM, MOV, MKV…).';
  if (file.size > MAX_VIDEO_BYTES) return 'Videos must be 2 GB or smaller.';
  return null;
}

/** Whether the editor should open on the "Video link" tab: an existing pasted link, not an uploaded file. */
export const initialVideoMode = (d: Pick<LessonDraft, 'videoUrl' | 'videoFileName'>) => (d.videoUrl && !d.videoFileName ? 'link' : 'upload');
