export type PlayerMode = 'learn' | 'preview';

export interface PlayerLesson {
  id: string; title: string; content?: string | null; videoUrl?: string | null; durationSeconds: number;
  isPublished?: boolean; hasUploadedVideo?: boolean; [k: string]: any;
}

export interface PlayerData {
  mode: PlayerMode;
  enrollment: { id: string; [k: string]: any } | null;
  course: { id: string; title: string; slug: string; description?: string; sections: { id: string; title: string; lessons: PlayerLesson[] }[]; resources?: any[]; creator?: any; [k: string]: any };
  completedLessonIds: string[];
}

/** Which player to open: a learner's enrollment, or a creator/admin preview of a course. */
export type PlayerSource = { mode: 'learn'; enrollmentId: string } | { mode: 'preview'; courseId: string };
