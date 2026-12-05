export interface Certificate {
  code: string;
  issuedAt: string;
  studentName?: string;
  courseTitle?: string;
  instructorName?: string;
  course?: { title: string; creator?: { firstName?: string | null; lastName?: string | null } };
  [key: string]: any;
}
