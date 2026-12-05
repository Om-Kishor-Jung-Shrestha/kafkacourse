/**
 * Cache tags for RTK Query. A query PROVIDES tags; a mutation INVALIDATES them, so related screens refetch
 * automatically (e.g. creating a course refreshes the "My courses" table). Feature APIs reference these constants,
 * never raw strings, so a typo can't silently break invalidation.
 */
export const API_TAGS = [
  'Course', 'MyCourses', 'AdminCourses', 'Curriculum', 'Resources', 'Readiness', 'CoursePlayer',
  'Enrollment', 'Progress', 'Cart', 'Wishlist', 'Order', 'Payout', 'Coupon', 'Notification',
  'User', 'AdminUsers', 'Storage', 'Analytics', 'Review',
] as const;

export type ApiTag = (typeof API_TAGS)[number];
