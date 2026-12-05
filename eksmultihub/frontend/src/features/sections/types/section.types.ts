export interface CurriculumLesson {
  id: string;
  title: string;
  content?: string | null;
  videoUrl?: string | null;
  durationSeconds?: number | null;
  isPublished?: boolean;
  videoAsset?: { name: string; sizeBytes?: number | null } | null;
  [key: string]: any;
}

export interface Section {
  id: string;
  title: string;
  order?: number;
  lessons: CurriculumLesson[];
  [key: string]: any;
}
