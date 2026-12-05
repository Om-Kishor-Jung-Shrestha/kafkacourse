import type { Course } from '@/features/courses/types/course.types';

/** A cart line is the course itself (the API returns the course rows in the cart). */
export type CartItem = Course;

export interface CartSummary { count: number; subtotalCents: number; hasPaidItems: boolean; allFree: boolean }
