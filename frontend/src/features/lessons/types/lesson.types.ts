export interface LessonDraft {
  id?: string;
  sectionId: string;
  title: string;
  content: string;
  minutes: string;
  videoUrl: string; // pasted link (or the uploaded file's URL — then videoFileName is set)
  videoFileName?: string | null;
  videoSizeBytes?: number | null;
}

export type VideoMode = 'upload' | 'link';

export interface ResourceRow {
  id: string;
  lessonId: string | null;
  title: string;
  description: string | null;
  fileName: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
  previewUrl: string | null;
  downloadUrl: string | null;
}

export interface SaveLessonBody { title: string; content: string; durationSeconds: number; videoUrl?: string }
