'use client';
import { useToast } from '@/shared/components/feedback';
import { uploadWithProgress } from '@/infrastructure/api';
import { MAX_VIDEO_BYTES } from '@/shared/lib/files';
import { CurriculumBuilder } from '@/features/sections';
import { ResourceRow } from '@/features/lessons';
import { useRemovePromoVideoMutation } from '../api/creator-api';
import type { Form, Issue } from '../utils/course-form';
import { UploadField } from './upload-field';

interface Props {
  courseId?: string;
  course: any;
  form: Form;
  set: (patch: Partial<Form>) => void;
  saving: boolean;
  onCreateDraft: () => void;
  pendingPromo: File | null;
  onPendingPromoChange: (f: File | null) => void;
  sections: any[];
  resources: ResourceRow[];
  issues: Issue[];
  showErrors: boolean;
  /** Called after any change that makes cached course data stale (upload finished, lesson saved…). */
  onChanged: () => void;
}

/**
 * "Video Content" tab: the course intro video + the curriculum (sections → lessons → per-lesson video).
 * It is mounted DIRECTLY in the course page's content area when the tab is selected. Editing a lesson expands inline
 * inside the curriculum — this tab never opens a dialog, drawer or overlay.
 */
export function VideoContentTab({ courseId, course, form, set, saving, onCreateDraft, pendingPromo, onPendingPromoChange: setPendingPromo, sections, resources, issues, showErrors, onChanged }: Props) {
  const toast = useToast();
  const [removePromo] = useRemovePromoVideoMutation();
  return (
          <div className="space-y-10">
            <section>
              <h2 className="text-xl font-bold mb-1">Course intro video</h2>
              <p className="text-sm text-ink-muted mb-4">Optional. A short trailer shown on the course page. Upload a file <b>or</b> paste a YouTube / Vimeo / direct video link.</p>
              <div className="grid md:grid-cols-2 gap-6">
                <UploadField
                  kind="video" label="Upload intro video" accept="video/*,.mkv,.mov,.mp4,.webm" maxBytes={MAX_VIDEO_BYTES}
                  hint={courseId ? 'MP4, WebM, MOV or MKV up to 2 GB.' : 'MP4, WebM, MOV or MKV up to 2 GB. Uploaded automatically when you create the draft.'}
                  current={courseId ? (course?.promoVideoAsset ? { name: course.promoVideoAsset.name, sizeBytes: course.promoVideoAsset.sizeBytes, url: null } : null) : pendingPromo ? { name: pendingPromo.name, sizeBytes: pendingPromo.size, url: null } : null}
                  onUpload={async (file, onProgress) => {
                    if (!courseId) { setPendingPromo(file); onProgress(1); toast.success('Intro video ready — it will upload when you create the draft'); return; }
                    await uploadWithProgress(`/api/courses/${courseId}/promo-video`, file, { onProgress }); toast.success('Intro video uploaded'); set({ promoVideoUrl: '' }); onChanged();
                  }}
                  onRemove={courseId ? async () => { await removePromo(courseId!).unwrap(); onChanged(); } : pendingPromo ? async () => setPendingPromo(null) : undefined}
                />
                <div>
                  <label htmlFor="promo" className="label">…or intro video link</label>
                  <input id="promo" value={form.promoVideoUrl} onChange={(e) => set({ promoVideoUrl: e.target.value })} placeholder="https://www.youtube.com/watch?v=…" className="input" />
                  <p className="text-xs text-ink-muted mt-1.5">Saved with the draft. Replaces an uploaded intro video when saved.</p>
                </div>
              </div>
            </section>
            <section>
              <h2 className="text-xl font-bold mb-1">Curriculum</h2>
              <p className="text-sm text-ink-muted mb-4">Sections and lessons. Each lesson has its own video (upload or link), notes and resources.</p>
              {!courseId ? (
                <div className="border border-dashed border-border p-8 text-center">
                  <p className="font-bold">Create the draft to start adding sections and lessons</p>
                  <p className="text-sm text-ink-muted mt-1">Lessons belong to a course, so this one step needs the draft to exist. Your thumbnail and intro video above upload automatically.</p>
                  <button onClick={onCreateDraft} disabled={saving} className="btn-primary mt-4">Create draft</button>
                </div>
              ) : (
                <>
                  {issues.length > 0 && showErrors && <ul className="mb-4 text-sm text-error list-disc pl-5">{issues.map((i, k) => <li key={k}>{i.message}</li>)}</ul>}
                  <CurriculumBuilder courseId={courseId} sections={sections} resources={resources} onChanged={onChanged} />
                </>
              )}
            </section>
          </div>
  );
}
