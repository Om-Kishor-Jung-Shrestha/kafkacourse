// Form model of the Creator Studio course workspace: shape, defaults, and the (de)serialisation to/from the API.

export type TabId = 'basic' | 'prerequisites' | 'objectives' | 'requirements' | 'video' | 'resources' | 'review';
export interface Issue { tab: TabId; field: string; message: string }

export const TABS: { id: TabId; label: string }[] = [
  { id: 'basic', label: 'Basic Information' },
  { id: 'prerequisites', label: 'Prerequisites' },
  { id: 'objectives', label: 'Objectives & Benefits' },
  { id: 'requirements', label: 'Requirements' },
  { id: 'video', label: 'Video Content' },
  { id: 'resources', label: 'Learning Resources' },
  { id: 'review', label: 'Review & Publish' },
];

export interface Form {
  title: string; subtitle: string; description: string; category: string; subcategory: string; level: string; language: string;
  price: string; estimatedMinutes: string; tags: string[]; promoVideoUrl: string;
  prerequisites: string[]; learningOutcomes: string[]; benefits: string[]; requirements: string[];
}

export const EMPTY: Form = { title: '', subtitle: '', description: '', category: 'programming', subcategory: '', level: 'BEGINNER', language: 'en', price: '0', estimatedMinutes: '', tags: [], promoVideoUrl: '', prerequisites: [], learningOutcomes: [], benefits: [], requirements: [] };

export const fromCourse = (c: any): Form => ({
  title: c.title ?? '', subtitle: c.subtitle ?? '', description: c.description ?? '', category: c.category ?? 'programming', subcategory: c.subcategory ?? '',
  level: c.level ?? 'BEGINNER', language: c.language ?? 'en', price: String((c.priceCents ?? 0) / 100), estimatedMinutes: c.estimatedDurationMinutes ? String(c.estimatedDurationMinutes) : '',
  tags: c.tags ?? [], promoVideoUrl: c.promoVideoUrl ?? '', prerequisites: c.prerequisites ?? [], learningOutcomes: c.learningOutcomes ?? [], benefits: c.benefits ?? [], requirements: c.requirements ?? [],
});

export const toPayload = (f: Form) => ({
  title: f.title.trim(), subtitle: f.subtitle.trim(), description: f.description.trim(), category: f.category, subcategory: f.subcategory.trim(),
  level: f.level, language: f.language, priceCents: Math.round((Number(f.price) || 0) * 100),
  ...(f.estimatedMinutes ? { estimatedDurationMinutes: Math.round(Number(f.estimatedMinutes)) } : {}),
  tags: f.tags, promoVideoUrl: f.promoVideoUrl.trim(),
  prerequisites: f.prerequisites.map((x) => x.trim()).filter(Boolean), learningOutcomes: f.learningOutcomes.map((x) => x.trim()).filter(Boolean),
  benefits: f.benefits.map((x) => x.trim()).filter(Boolean), requirements: f.requirements.map((x) => x.trim()).filter(Boolean),
});
