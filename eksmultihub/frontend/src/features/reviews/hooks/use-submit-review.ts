'use client';
import { useCallback } from 'react';
import { getErrorMessage } from '@/infrastructure/api';
import { useToast } from '@/shared/components/feedback';
import { firstError } from '@/shared/lib/validators';
import { useCreateReviewMutation, useDeleteReviewMutation, useUpdateReviewMutation } from '../api/review-api';
import { ReviewSchema } from '../schemas/review.schema';

/** Validate → POST the review → toast. Resolves true on success so the form can reset. */
export function useSubmitReview() {
  const toast = useToast();
  const [createReview, { isLoading }] = useCreateReviewMutation();
  const submit = useCallback(async (courseId: string, rating: number, comment: string): Promise<boolean> => {
    const problem = await firstError(ReviewSchema, { rating, comment: comment.trim() || undefined });
    if (problem) { toast.error(problem); return false; }
    try {
      await createReview({ courseId, rating, comment: comment.trim() || undefined }).unwrap();
      toast.success('Thanks for your review!');
      return true;
    } catch (e) { toast.error(getErrorMessage(e)); return false; }
  }, [createReview, toast]);
  return { submit, busy: isLoading };
}

/** Edit / delete the signed-in learner's own review. Both resolve true on success. */
export function useManageReview() {
  const toast = useToast();
  const [updateReview, { isLoading: saving }] = useUpdateReviewMutation();
  const [deleteReview, { isLoading: deleting }] = useDeleteReviewMutation();
  const save = useCallback(async (id: string, courseId: string, rating: number, comment: string): Promise<boolean> => {
    const problem = await firstError(ReviewSchema, { rating, comment: comment.trim() || undefined });
    if (problem) { toast.error(problem); return false; }
    try { await updateReview({ id, courseId, rating, comment: comment.trim() }).unwrap(); toast.success('Review updated'); return true; }
    catch (e) { toast.error(getErrorMessage(e)); return false; }
  }, [updateReview, toast]);
  const remove = useCallback(async (id: string, courseId: string): Promise<boolean> => {
    try { await deleteReview({ id, courseId }).unwrap(); toast.success('Review deleted'); return true; }
    catch (e) { toast.error(getErrorMessage(e)); return false; }
  }, [deleteReview, toast]);
  return { save, remove, busy: saving || deleting };
}
