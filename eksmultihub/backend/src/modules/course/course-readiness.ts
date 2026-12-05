/**
 * Single source of truth for "is this course ready to be submitted for review?".
 * Used by GET /courses/:id/readiness (live checklist in Creator Studio) AND re-checked server-side on submit,
 * so a client can never bypass validation.
 */
export type StudioTab = 'basic' | 'prerequisites' | 'objectives' | 'requirements' | 'video' | 'resources' | 'review';

export interface ReadinessIssue {
  tab: StudioTab;
  field: string;
  message: string;
}

export interface ReadinessInput {
  title?: string | null;
  subtitle?: string | null;
  description?: string | null;
  category?: string | null;
  level?: string | null;
  language?: string | null;
  thumbnailUrl?: string | null;
  thumbnailAssetId?: string | null;
  learningOutcomes?: string[];
  benefits?: string[];
  promoVideoUrl?: string | null;
  promoVideoAssetId?: string | null;
  sections: { title: string; lessons: { title: string; videoUrl?: string | null; videoAssetId?: string | null; content?: string | null }[] }[];
  resourceCount?: number;
}

export function evaluateReadiness(c: ReadinessInput): { ready: boolean; issues: ReadinessIssue[]; warnings: ReadinessIssue[] } {
  const issues: ReadinessIssue[] = [];
  const warnings: ReadinessIssue[] = [];
  const need = (tab: StudioTab, field: string, message: string) => issues.push({ tab, field, message });
  const hint = (tab: StudioTab, field: string, message: string) => warnings.push({ tab, field, message });

  if ((c.title ?? '').trim().length < 5) need('basic', 'title', 'Give the course a title of at least 5 characters.');
  if ((c.subtitle ?? '').trim().length < 10) need('basic', 'subtitle', 'Add a short description (at least 10 characters).');
  if ((c.description ?? '').trim().length < 50) need('basic', 'description', 'The detailed description needs at least 50 characters.');
  if (!(c.category ?? '').trim()) need('basic', 'category', 'Choose a category.');
  if (!c.level) need('basic', 'level', 'Choose a difficulty level.');
  if (!(c.language ?? '').trim()) need('basic', 'language', 'Choose the course language.');
  if (!c.thumbnailUrl && !c.thumbnailAssetId) need('basic', 'thumbnail', 'Upload a course thumbnail image.');

  if (!(c.learningOutcomes ?? []).some((x) => x.trim())) need('objectives', 'learningOutcomes', 'Add at least one learning objective.');

  const lessons = c.sections.flatMap((s) => s.lessons);
  if (c.sections.length === 0) need('video', 'sections', 'Add at least one section.');
  else if (lessons.length === 0) need('video', 'lessons', 'Add at least one lesson.');
  else if (!lessons.some((l) => l.videoUrl || l.videoAssetId)) need('video', 'video', 'At least one lesson needs a video (upload a file or paste a link).');
  for (const s of c.sections) {
    if (s.lessons.length === 0) need('video', 'sections', `Section “${s.title}” has no lessons.`);
    for (const l of s.lessons) if (!l.videoUrl && !l.videoAssetId && !(l.content ?? '').trim()) need('video', 'lessons', `Lesson “${l.title}” has neither a video nor notes.`);
  }

  if (!(c.benefits ?? []).some((x) => x.trim())) hint('objectives', 'benefits', 'Listing the benefits helps learners decide to enroll.');
  if (!c.promoVideoUrl && !c.promoVideoAssetId) hint('video', 'promo', 'A short intro video noticeably improves conversion.');
  if (!c.resourceCount) hint('resources', 'resources', 'No downloadable resources attached (optional).');

  return { ready: issues.length === 0, issues, warnings };
}
