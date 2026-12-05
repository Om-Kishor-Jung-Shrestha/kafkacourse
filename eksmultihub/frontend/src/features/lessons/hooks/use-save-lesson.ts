'use client';
import { useCallback } from 'react';
import { uploadWithProgress } from '@/infrastructure/api';
import { formatBytes, readVideoDuration } from '@/shared/lib/files';
import { useCreateLessonMutation, useUpdateLessonMutation } from '../api/lesson-api';
import type { LessonDraft, SaveLessonBody, VideoMode } from '../types/lesson.types';

export interface SaveLessonInput {
  draft: LessonDraft;
  values: { title: string; minutes: string; content: string; videoUrl: string };
  mode: VideoMode;
  video: File | null;
  staged: File[];
  onStage: (label: string) => void;
  onProgress: (fraction: number) => void;
}

/**
 * The lesson save pipeline: save the lesson → upload its video (real progress) → upload any staged resources.
 * The lesson may already exist if a later upload fails, so the caller refreshes the curriculum either way and the creator can retry.
 */
export function useSaveLesson(courseId: string) {
  const [createLesson] = useCreateLessonMutation();
  const [updateLesson] = useUpdateLessonMutation();

  return useCallback(async ({ draft, values, mode, video, staged, onStage, onProgress }: SaveLessonInput) => {
    let minutes = Number(values.minutes) || 0;
    if (video && !minutes) minutes = Math.round(((await readVideoDuration(video)) / 60) * 100) / 100; // auto-detect length

    const body: SaveLessonBody = { title: values.title.trim(), content: values.content, durationSeconds: Math.round(minutes * 60) };
    if (mode === 'link' && !video) body.videoUrl = values.videoUrl.trim(); // pasted link ('' clears it)

    onStage('Saving lesson…');
    const lesson = draft.id
      ? await updateLesson({ courseId, sectionId: draft.sectionId, lessonId: draft.id, body }).unwrap()
      : await createLesson({ courseId, sectionId: draft.sectionId, body }).unwrap();

    if (video) {
      onStage(`Uploading video (${formatBytes(video.size)})…`);
      onProgress(0);
      await uploadWithProgress(`/api/courses/${courseId}/sections/${draft.sectionId}/lessons/${lesson.id}/video`, video, { onProgress });
    }
    for (let i = 0; i < staged.length; i++) {
      onStage(`Uploading resource ${i + 1}/${staged.length}: ${staged[i].name}`);
      onProgress(0);
      await uploadWithProgress(`/api/courses/${courseId}/resources`, staged[i], {
        fields: { lessonId: lesson.id, title: staged[i].name.replace(/\.[^.]+$/, '') },
        onProgress,
      });
    }
    return lesson;
  }, [courseId, createLesson, updateLesson]);
}
