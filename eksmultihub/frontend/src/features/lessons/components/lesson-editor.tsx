'use client';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { classValidatorResolver } from '@hookform/resolvers/class-validator';
import { getErrorMessage } from '@/infrastructure/api';
import { useToast } from '@/shared/components/feedback';
import { ProgressBar, Spinner } from '@/shared/components/ui';
import { useRemoveLessonVideoMutation } from '../api/lesson-api';
import { useSaveLesson } from '../hooks/use-save-lesson';
import { LessonSchema } from '../schemas/lesson.schema';
import type { LessonDraft, ResourceRow, VideoMode } from '../types/lesson.types';
import { initialVideoMode } from '../utils/lesson-draft';
import { LessonResourcesField } from './lesson-resources-field';
import { VideoUploadPanel } from './video-upload-panel';

/**
 * Add / edit a lesson, rendered INLINE inside the curriculum (part of the page's normal flow — not a dialog).
 * The video can be UPLOADED (real progress bar) or LINKED (YouTube / direct URL); resources can be attached.
 * Closing is simply "stop rendering this component" — the parent clears its `editing` state via `onClose`.
 */
export function LessonEditor({ courseId, draft, resources, onClose, onSaved }: {
  courseId: string; draft: LessonDraft; resources: ResourceRow[]; onClose: () => void; onSaved: () => void;
}) {
  const toast = useToast();
  const saveLesson = useSaveLesson(courseId);
  const [removeVideo] = useRemoveLessonVideoMutation();
  const { register, handleSubmit, watch, formState: { errors } } = useForm<LessonSchema>({
    resolver: classValidatorResolver(LessonSchema),
    defaultValues: { title: draft.title, minutes: draft.minutes, content: draft.content, videoUrl: draft.videoFileName ? '' : draft.videoUrl },
  });
  const [mode, setMode] = useState<VideoMode>(initialVideoMode(draft));
  const [video, setVideo] = useState<File | null>(null);
  const [staged, setStaged] = useState<File[]>([]);
  const [uploaded, setUploaded] = useState(draft.videoFileName ? { name: draft.videoFileName, sizeBytes: draft.videoSizeBytes } : null);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState('');
  const [progress, setProgress] = useState(0);
  const title = watch('title');

  // Opening another lesson in the same slot resets the local (non-form) state.
  useEffect(() => {
    setVideo(null); setStaged([]); setProgress(0); setStage('');
    setMode(initialVideoMode(draft));
    setUploaded(draft.videoFileName ? { name: draft.videoFileName, sizeBytes: draft.videoSizeBytes } : null);
  }, [draft]);

  const lessonResources = draft.id ? resources.filter((r) => r.lessonId === draft.id) : [];

  async function onSubmit(values: LessonSchema) {
    setBusy(true);
    try {
      await saveLesson({ draft, values, mode, video, staged, onStage: setStage, onProgress: setProgress });
      toast.success(draft.id ? 'Lesson updated' : 'Lesson added');
      onSaved();
      onClose();
    } catch (err) {
      toast.error(getErrorMessage(err));
      onSaved(); // the lesson itself may already exist — refresh so the creator sees the true state and can retry the failed part
    } finally { setBusy(false); setStage(''); }
  }

  async function removeUploadedVideo() {
    if (!draft.id || !confirm('Remove the uploaded video from this lesson?')) return;
    try {
      await removeVideo({ courseId, sectionId: draft.sectionId, lessonId: draft.id }).unwrap();
      setUploaded(null);
      onSaved();
    } catch (e) { toast.error(getErrorMessage(e)); }
  }

  return (
    <section aria-label={draft.id ? 'Edit lesson' : 'Add lesson'} data-testid="lesson-editor" className="border-2 border-primary/40 bg-white p-4 sm:p-6 my-3">
      <div className="flex items-center justify-between gap-3 mb-4">
        <h3 className="text-lg font-bold">{draft.id ? 'Edit lesson' : 'Add lesson'}</h3>
        <button type="button" onClick={onClose} disabled={busy} className="text-sm font-bold text-primary hover:underline disabled:text-ink-muted">Back to curriculum</button>
      </div>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
        <div>
          <label htmlFor={`lt-${draft.id ?? 'new'}`} className="label">Title</label>
          <input id={`lt-${draft.id ?? 'new'}`} autoFocus maxLength={200} className="input" {...register('title')} />
          {errors.title && <p role="alert" className="text-xs text-error mt-1">{errors.title.message}</p>}
        </div>

        <VideoUploadPanel
          mode={mode} onModeChange={setMode} video={video} onVideoChange={setVideo}
          uploaded={uploaded} onRemoveUploaded={removeUploadedVideo}
          linkField={register('videoUrl')} linkError={errors.videoUrl?.message}
        />

        <div>
          <label htmlFor={`ld-${draft.id ?? 'new'}`} className="label">Duration (minutes)</label>
          <input id={`ld-${draft.id ?? 'new'}`} inputMode="decimal" placeholder={video ? 'Auto-detected from the video' : ''} className="input max-w-[220px]" {...register('minutes')} />
          {errors.minutes && <p role="alert" className="text-xs text-error mt-1">{errors.minutes.message}</p>}
        </div>
        <div>
          <label htmlFor={`lc-${draft.id ?? 'new'}`} className="label">Lesson notes (optional)</label>
          <textarea id={`lc-${draft.id ?? 'new'}`} rows={4} className="input" placeholder="Text shown beside the video, or the full lesson for reading lessons." {...register('content')} />
        </div>

        <div>
          <label className="label">Resources (optional)</label>
          <LessonResourcesField courseId={courseId} lessonId={draft.id} resources={lessonResources} onChanged={onSaved} staged={staged} onStagedChange={setStaged} />
        </div>

        {busy && (
          <div className="border border-border p-3 bg-surface" aria-live="polite" role="status">
            <div className="flex justify-between text-sm mb-1.5"><span className="flex items-center gap-2"><Spinner size={14} />{stage}</span>{(video || staged.length > 0) && <span>{Math.round(progress * 100)}%</span>}</div>
            <ProgressBar value={progress} />
          </div>
        )}

        <div className="flex justify-end gap-3 pt-1">
          <button type="button" onClick={onClose} disabled={busy} className="btn-outline">Cancel</button>
          <button disabled={busy || !title?.trim()} className="btn-primary">{busy ? 'Working…' : 'Save lesson'}</button>
        </div>
      </form>
    </section>
  );
}
