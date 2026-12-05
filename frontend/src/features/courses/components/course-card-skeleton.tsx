'use client';

export function CourseCardSkeleton() {
  return (
    <div>
      <div className="skeleton aspect-video" />
      <div className="skeleton h-4 mt-3 w-11/12" />
      <div className="skeleton h-3 mt-2 w-1/2" />
      <div className="skeleton h-3 mt-2 w-2/3" />
      <div className="skeleton h-4 mt-3 w-1/4" />
    </div>
  );
}
