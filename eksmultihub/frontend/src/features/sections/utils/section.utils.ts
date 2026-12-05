import type { Section } from '../types/section.types';

type SectionLike = { lessons?: { durationSeconds?: number | null }[] | null };

export const countLessons = (sections: SectionLike[] | null | undefined): number => (sections ?? []).reduce((n, s) => n + (s.lessons?.length ?? 0), 0);

/** Total length (seconds) of one section's lessons. */
export const sectionSeconds = (section: SectionLike): number => (section.lessons ?? []).reduce((sum, l) => sum + (l.durationSeconds ?? 0), 0);

/** Total length (seconds) of a whole curriculum. */
export const totalSeconds = (sections: SectionLike[] | null | undefined): number => (sections ?? []).reduce((sum, s) => sum + sectionSeconds(s), 0);

/** The confirm text before deleting a section (names what will be lost). */
export const deleteSectionPrompt = (s: Pick<Section, 'title' | 'lessons'>): string => `Delete section “${s.title}” and its ${s.lessons.length} lesson${s.lessons.length === 1 ? '' : 's'}?`;
