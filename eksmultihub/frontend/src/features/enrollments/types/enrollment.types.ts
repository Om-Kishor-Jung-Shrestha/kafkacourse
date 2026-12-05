export type EnrollmentStatus = 'ACTIVE' | 'COMPLETED' | 'REFUNDED' | string;

export interface Enrollment {
  id: string;
  courseId: string;
  status: EnrollmentStatus;
  progressPercent?: number;
  course?: { id: string; title: string; slug: string; [k: string]: any };
  [key: string]: any;
}
