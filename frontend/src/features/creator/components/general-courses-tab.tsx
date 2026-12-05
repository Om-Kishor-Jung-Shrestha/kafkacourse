'use client';
import { CourseManagementTable } from '@/features/courses';
/** "General Courses" tab: the creator's course-management table. */
export function GeneralCoursesTab() {
  return (
    <section aria-labelledby="tab-courses-title">
      <h2 id="tab-courses-title" className="sr-only">General courses</h2>
      <CourseManagementTable />
    </section>
  );
}
