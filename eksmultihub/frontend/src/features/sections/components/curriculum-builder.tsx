'use client';
import { useState } from 'react';
import { LessonEditor, useDeleteLessonMutation, LessonDraft, ResourceRow, draftFor } from '@/features/lessons';



import { getErrorMessage } from '@/infrastructure/api';
import { useSectionActions } from '../hooks/use-section-actions';
import { deleteSectionPrompt } from '../utils/section.utils';
import { Icon } from '@/shared/components/ui';
import { useToast, EmptyState } from '@/shared/components/feedback';
import { duration } from '@/shared/lib/format';
/** Sections → lessons. Every lesson carries its own video (uploaded or linked), notes and resources. */
export function CurriculumBuilder({ courseId, sections, resources, onChanged }: { courseId: string; sections: any[]; resources: ResourceRow[]; onChanged: () => void }) {
  const toast = useToast();
  const sectionActions = useSectionActions(courseId, onChanged);
  const [deleteLesson] = useDeleteLessonMutation();
  const [title, setTitle] = useState('');
  const [lesson, setLesson] = useState<LessonDraft | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; title: string } | null>(null);

  async function run(fn: () => Promise<unknown>, ok?: string) {
    try { await fn(); if (ok) toast.success(ok); onChanged(); } catch (e) { toast.error(getErrorMessage(e)); }
  }

  /** The editor opens INLINE in the section being edited: in place of the lesson row (edit) or at the end of the section (add). */
  const editorFor = (d: LessonDraft) => (
    <li key={`editor-${d.id ?? 'new'}`} className="px-3 sm:px-4"><LessonEditor courseId={courseId} draft={d} resources={resources} onClose={() => setLesson(null)} onSaved={onChanged} /></li>
  );

  return (
    <div>
      {sections.length === 0 && <EmptyState icon="layers" title="No sections yet" text="Sections group your lessons. Add the first one below." />}
      <div className="space-y-4">
        {sections.map((s, si) => (
          <div key={s.id} className="border border-border">
            <div className="flex items-center gap-3 px-4 py-3 bg-surface">
              <span className="font-bold text-sm text-ink-muted">Section {si + 1}</span>
              {renaming && renaming.id === s.id ? (
                <form className="flex-1 flex gap-2" onSubmit={(e) => { e.preventDefault(); sectionActions.rename(s.id, renaming.title).then((ok) => ok && setRenaming(null)); }}>
                  <input autoFocus value={renaming.title} onChange={(e) => setRenaming({ ...renaming, title: e.target.value })} className="input py-1.5" />
                  <button className="btn-dark py-1.5">Save</button><button type="button" onClick={() => setRenaming(null)} className="btn-ghost py-1.5">Cancel</button>
                </form>
              ) : (
                <>
                  <span className="font-bold flex-1 min-w-0 truncate">{s.title}</span>
                  <button type="button" onClick={() => setRenaming({ id: s.id, title: s.title })} className="p-1.5 hover:bg-white" aria-label="Rename section"><Icon name="edit" size={16} /></button>
                  <button type="button" onClick={() => confirm(deleteSectionPrompt(s)) && sectionActions.remove(s.id)} className="p-1.5 hover:bg-white text-error" aria-label="Delete section"><Icon name="trash" size={16} /></button>
                </>
              )}
            </div>
            <ul className="divide-y divide-border">
              {s.lessons.map((l: any) => {
                if (lesson && lesson.id === l.id) return editorFor(lesson);
                const count = resources.filter((r) => r.lessonId === l.id).length;
                return (
                  <li key={l.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                    <Icon name={l.videoUrl || l.videoAsset ? 'video' : 'file'} size={16} className="text-ink-muted shrink-0" />
                    <span className="flex-1 min-w-0 truncate">{l.title}</span>
                    {!l.videoUrl && !l.videoAsset && <span className="text-xs text-amber-700 hidden sm:inline">No video</span>}
                    {l.videoAsset && <span className="text-xs text-ink-muted hidden md:inline">uploaded</span>}
                    {count > 0 && <span className="text-xs text-ink-muted hidden md:inline-flex items-center gap-1"><Icon name="file" size={12} />{count}</span>}
                    {l.durationSeconds > 0 && <span className="text-ink-muted text-xs">{duration(l.durationSeconds)}</span>}
                    <button type="button" onClick={() => setLesson(draftFor(s.id, l))} className="p-1.5 hover:bg-surface" aria-label={`Edit ${l.title}`}><Icon name="edit" size={15} /></button>
                    <button type="button" onClick={() => confirm(`Delete lesson “${l.title}”?`) && run(() => deleteLesson({ courseId, sectionId: s.id, lessonId: l.id }).unwrap(), 'Lesson deleted')} className="p-1.5 hover:bg-surface text-error" aria-label={`Delete ${l.title}`}><Icon name="trash" size={15} /></button>
                  </li>
                );
              })}
              {lesson && !lesson.id && lesson.sectionId === s.id ? editorFor(lesson) : <li className="px-4 py-2.5"><button type="button" onClick={() => setLesson(draftFor(s.id))} className="text-primary font-bold text-sm hover:underline inline-flex items-center gap-1.5"><Icon name="plus" size={15} />Add lesson</button></li>}
            </ul>
          </div>
        ))}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); if (title.trim()) sectionActions.create(title).then((ok) => ok && setTitle('')); }} className="mt-5 flex gap-2">
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="New section title, e.g. “Getting started”" maxLength={200} className="input" aria-label="New section title" />
        <button disabled={!title.trim()} className="btn-dark shrink-0"><Icon name="plus" size={16} />Add section</button>
      </form>
    </div>
  );
}
