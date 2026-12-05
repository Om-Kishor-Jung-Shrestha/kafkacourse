'use client';
import { useRef, useState } from 'react';
import { getErrorMessage, uploadWithProgress } from '@/infrastructure/api';
import { FileViewer, type ViewableFile } from '@/features/player';
import { useDeleteResourceMutation, useUpdateResourceMutation } from '../api/lesson-api';
import type { ResourceRow } from '../types/lesson.types';
import { Icon, ProgressBar, Spinner } from '@/shared/components/ui';
import { useToast } from '@/shared/components/feedback';
import { KIND_ICON, MAX_RESOURCE_BYTES, RESOURCE_ACCEPT, fileKind, formatBytes } from '@/shared/lib/files';
interface Staged { file: File; title: string; description: string; progress: number; state: 'ready' | 'uploading' | 'error'; error?: string }

const stem = (n: string) => n.replace(/\.[^.]+$/, '');

/**
 * Learning resources (PDF, PowerPoint, Word, Excel, ZIP, images…) for a lesson (lessonId) or the whole course.
 * Pick files → give each a title and optional description → upload with real progress, validation and retry.
 */
export function ResourceManager({ courseId, lessonId, resources, onChanged }: { courseId: string; lessonId?: string; resources: ResourceRow[]; onChanged: () => void }) {
  const toast = useToast();
  const [updateResource] = useUpdateResourceMutation();
  const [deleteResource] = useDeleteResourceMutation();
  const input = useRef<HTMLInputElement>(null);
  const [staged, setStaged] = useState<Staged[]>([]);
  const [viewing, setViewing] = useState<ViewableFile | null>(null);
  const [dragging, setDragging] = useState(false);
  const [editing, setEditing] = useState<{ id: string; title: string; description: string } | null>(null);

  function stage(files: FileList | File[]) {
    const next: Staged[] = [];
    for (const file of Array.from(files)) {
      if (file.size > MAX_RESOURCE_BYTES) { toast.error(`${file.name}: files must be 200 MB or smaller.`); continue; }
      if (file.size === 0) { toast.error(`${file.name} is empty.`); continue; }
      next.push({ file, title: stem(file.name), description: '', progress: 0, state: 'ready' });
    }
    setStaged((s) => [...s, ...next]);
  }

  const patchStaged = (i: number, patch: Partial<Staged>) => setStaged((s) => s.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  async function uploadOne(i: number) {
    const item = staged[i];
    if (!item.title.trim()) return patchStaged(i, { error: 'A title is required', state: 'error' });
    patchStaged(i, { state: 'uploading', progress: 0, error: undefined });
    try {
      await uploadWithProgress(`/api/courses/${courseId}/resources`, item.file, {
        fields: { title: item.title.trim(), description: item.description.trim(), ...(lessonId ? { lessonId } : {}) },
        onProgress: (p) => patchStaged(i, { progress: p }),
      });
      setStaged((s) => s.filter((_, j) => j !== i));
      toast.success(`${item.title} uploaded`);
      onChanged();
    } catch (e) {
      patchStaged(i, { state: 'error', error: getErrorMessage(e) }); // kept in the list so it can be retried
    }
  }

  async function saveEdit() {
    if (!editing) return;
    try {
      await updateResource({ courseId, resourceId: editing.id, title: editing.title, description: editing.description }).unwrap();
      setEditing(null);
      onChanged();
    } catch (e) { toast.error(getErrorMessage(e)); }
  }

  async function remove(r: ResourceRow) {
    if (!confirm(`Delete “${r.title}”?`)) return;
    try { await deleteResource({ courseId, resourceId: r.id }).unwrap(); onChanged(); } catch (e) { toast.error(getErrorMessage(e)); }
  }

  return (
    <div>
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); if (e.dataTransfer.files.length) stage(e.dataTransfer.files); }}
        className={`border-2 border-dashed p-4 text-center text-sm transition-colors ${dragging ? 'border-primary bg-primary-soft' : 'border-border'}`}
      >
        <input ref={input} type="file" multiple accept={RESOURCE_ACCEPT} className="hidden" onChange={(e) => { if (e.target.files) stage(e.target.files); e.target.value = ''; }} />
        <Icon name="upload" size={20} className="mx-auto text-ink-muted" />
        <p className="mt-1">Drag files here or <button type="button" onClick={() => input.current?.click()} className="text-primary font-bold hover:underline">browse</button></p>
        <p className="text-xs text-ink-muted mt-0.5">PDF, PowerPoint, Word, Excel, ZIP, images… up to 200 MB each</p>
      </div>

      {staged.map((s, i) => (
        <div key={i} className="mt-3 border border-border p-3 space-y-2 bg-surface">
          <div className="flex items-center gap-2 text-sm"><Icon name={KIND_ICON[fileKind(s.file.name, s.file.type)]} size={16} className="text-ink-muted" /><span className="flex-1 truncate font-bold">{s.file.name}</span><span className="text-xs text-ink-muted">{formatBytes(s.file.size)}</span>
            {s.state !== 'uploading' && <button type="button" onClick={() => setStaged((x) => x.filter((_, j) => j !== i))} aria-label="Remove" className="text-ink-muted hover:text-error"><Icon name="close" size={15} /></button>}</div>
          <input value={s.title} onChange={(e) => patchStaged(i, { title: e.target.value })} disabled={s.state === 'uploading'} placeholder="Resource title" aria-label="Resource title" maxLength={200} className="input py-2" />
          <textarea value={s.description} onChange={(e) => patchStaged(i, { description: e.target.value })} disabled={s.state === 'uploading'} placeholder="Description (optional)" aria-label="Resource description" rows={2} maxLength={1000} className="input py-2" />
          {s.state === 'uploading' && <div><div className="flex justify-between text-xs mb-1"><span className="flex items-center gap-1.5"><Spinner size={12} />Uploading…</span><span>{Math.round(s.progress * 100)}%</span></div><ProgressBar value={s.progress} /></div>}
          {s.error && <p role="alert" className="text-xs text-error">{s.error}</p>}
          {s.state !== 'uploading' && <button type="button" onClick={() => uploadOne(i)} className="btn-primary py-1.5">{s.state === 'error' ? 'Retry upload' : 'Upload'}</button>}
        </div>
      ))}

      {resources.length > 0 && (
        <ul className="mt-3 divide-y divide-border border border-border">
          {resources.map((r) => (
            <li key={r.id} className="px-3 py-2.5 text-sm">
              {editing?.id === r.id ? (
                <div className="space-y-2">
                  <input value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} aria-label="Title" className="input py-1.5" />
                  <textarea value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} aria-label="Description" rows={2} className="input py-1.5" />
                  <div className="flex gap-2"><button type="button" onClick={saveEdit} className="btn-dark py-1.5">Save</button><button type="button" onClick={() => setEditing(null)} className="btn-ghost py-1.5">Cancel</button></div>
                </div>
              ) : (
                <div className="flex items-start gap-3">
                  <Icon name={KIND_ICON[fileKind(r.fileName ?? r.title, r.mimeType)]} size={16} className="text-ink-muted shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <p className="font-bold truncate">{r.title}</p>
                    {r.description && <p className="text-xs text-ink-soft mt-0.5">{r.description}</p>}
                    <p className="text-xs text-ink-muted mt-0.5">{r.fileName}{r.sizeBytes ? ` • ${formatBytes(r.sizeBytes)}` : ''}</p>
                  </div>
                  {r.previewUrl && r.downloadUrl && <button type="button" onClick={() => setViewing({ name: r.fileName ?? r.title, mimeType: r.mimeType, sizeBytes: r.sizeBytes, previewUrl: r.previewUrl!, downloadUrl: r.downloadUrl! })} className="p-1.5 hover:bg-white" aria-label={`Preview ${r.title}`}><Icon name="eye" size={15} /></button>}
                  <button type="button" onClick={() => setEditing({ id: r.id, title: r.title, description: r.description ?? '' })} className="p-1.5 hover:bg-white" aria-label={`Edit ${r.title}`}><Icon name="edit" size={15} /></button>
                  <button type="button" onClick={() => remove(r)} className="p-1.5 hover:bg-white text-error" aria-label={`Delete ${r.title}`}><Icon name="trash" size={15} /></button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <FileViewer file={viewing} onClose={() => setViewing(null)} />
    </div>
  );
}
