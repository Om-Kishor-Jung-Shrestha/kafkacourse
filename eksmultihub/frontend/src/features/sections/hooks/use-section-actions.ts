'use client';
import { useCallback } from 'react';
import { getErrorMessage } from '@/infrastructure/api';
import { useToast } from '@/shared/components/feedback';
import { firstError } from '@/shared/lib/validators';
import { useCreateSectionMutation, useDeleteSectionMutation, useRenameSectionMutation } from '../api/section-api';
import { SectionSchema } from '../schemas/section.schema';

/** Section create / rename / delete with validation and toasts. Each action resolves true on success. */
export function useSectionActions(courseId: string, onChanged: () => void) {
  const toast = useToast();
  const [createSection] = useCreateSectionMutation();
  const [renameSection] = useRenameSectionMutation();
  const [deleteSection] = useDeleteSectionMutation();

  const run = useCallback(async (fn: () => Promise<unknown>, success?: string): Promise<boolean> => {
    try { await fn(); if (success) toast.success(success); onChanged(); return true; } catch (e) { toast.error(getErrorMessage(e)); return false; }
  }, [toast, onChanged]);

  const guarded = useCallback(async (title: string, fn: () => Promise<unknown>, success?: string): Promise<boolean> => {
    const problem = await firstError(SectionSchema, { title: title.trim() });
    if (problem) { toast.error(problem); return false; }
    return run(fn, success);
  }, [run, toast]);

  return {
    create: (title: string) => guarded(title, () => createSection({ courseId, title: title.trim() }).unwrap()),
    rename: (sectionId: string, title: string) => guarded(title, () => renameSection({ courseId, sectionId, title: title.trim() }).unwrap()),
    remove: (sectionId: string) => run(() => deleteSection({ courseId, sectionId }).unwrap(), 'Section deleted'),
  };
}
