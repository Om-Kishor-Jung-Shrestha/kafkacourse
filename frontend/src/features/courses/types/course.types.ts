/** Backend CourseStatus enum, verbatim. Approval/publication wording in the UI is DERIVED from this (see utils/course-status.ts). */
export type CourseStatus = 'DRAFT' | 'PENDING_REVIEW' | 'PUBLISHED' | 'REJECTED' | 'ARCHIVED';
export type CourseLevel = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED' | 'ALL_LEVELS';

export interface Course {
  id: string;
  title: string;
  slug: string;
  priceCents: number;
  status?: CourseStatus;
  category?: string;
  level?: CourseLevel;
  thumbnailUrl?: string | null;
  creatorId?: string;
  creatorName?: string;
  averageRating?: number;
  reviewCount?: number;
  enrollmentCount?: number;
  publishedAt?: string | null;
  [key: string]: any;
}

export interface CourseSearchParams {
  page?: number;
  limit?: number;
  sort?: string;
  q?: string;
  category?: string;
  level?: string;
  minPrice?: number;
  maxPrice?: number;
}

export interface CourseSearchResult { data: Course[]; total: number }

/** One row of the creator's "My courses" table (GET /api/courses/mine/list). */
export interface CreatorCourse extends Course {
  status: CourseStatus;
  createdAt?: string;
  updatedAt?: string;
  rejectionReason?: string | null;
  enrollmentCount?: number;
}

export interface AdminCourseRow {
  id: string; title: string; slug: string; status: CourseStatus; thumbnailUrl: string | null; priceCents: number;
  createdAt: string; publishedAt: string | null; enrollments: number; creatorName: string;
}
