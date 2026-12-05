import type { PlayerLesson } from '../types/player.types';

type SectionLike = { lessons: PlayerLesson[] };

export const flattenLessons = (sections: SectionLike[] | null | undefined): PlayerLesson[] => (sections ?? []).flatMap((s) => s.lessons);

/** 0–1 completion. */
export const progressFraction = (doneCount: number, total: number): number => (total > 0 ? doneCount / total : 0);

export const isFinished = (doneCount: number, total: number): boolean => total > 0 && doneCount >= total;

/** Which lesson the player opens first: the one in `?lesson=`, else the first unfinished, else the first. */
export function startLessonId(lessons: PlayerLesson[], completedIds: string[], wanted?: string | null): string | null {
  return (lessons.find((l) => l.id === wanted) ?? lessons.find((l) => !completedIds.includes(l.id)) ?? lessons[0])?.id ?? null;
}

export function nextLessonId(lessons: PlayerLesson[], currentId: string | null): string | null {
  const i = lessons.findIndex((l) => l.id === currentId);
  return i >= 0 && i < lessons.length - 1 ? lessons[i + 1].id : null;
}

/** Which sections start expanded: only the one containing the current lesson. */
export function initialOpenSections(sections: { id: string; lessons: PlayerLesson[] }[], currentId: string | null): Record<string, boolean> {
  return Object.fromEntries(sections.map((s) => [s.id, s.lessons.some((l) => l.id === currentId)]));
}
