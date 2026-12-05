'use client';
import { useRef } from 'react';
import { useToast } from '@/shared/components/feedback';
import { Icon } from '@/shared/components/ui';
import { MAX_RESOURCE_BYTES, RESOURCE_ACCEPT, formatBytes } from '@/shared/lib/files';
import type { ResourceRow } from '../types/lesson.types';
import { ResourceManager } from './resource-manager';

/**
 * Resources section of the lesson editor. An existing lesson manages them live; a NEW lesson stages the picked files,
 * which are uploaded right after the lesson is saved.
 */
export function LessonResourcesField({ courseId, lessonId, resources, onChanged, staged, onStagedChange }: {
  courseId: string; lessonId?: string; resources: ResourceRow[]; onChanged: () => void; staged: File[]; onStagedChange: (files: File[]) => void;
}) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);

  if (lessonId) return <ResourceManager courseId={courseId} lessonId={lessonId} resources={resources} onChanged={onChanged} />;

  function add(files: FileList | null) {
    const ok = Array.from(files ?? []).filter((f) => f.size <= MAX_RESOURCE_BYTES || (toast.error(`${f.name} is over 200 MB`), false));
    onStagedChange([...staged, ...ok]);
  }

  return (
    <div>
      <input ref={input} type="file" multiple accept={RESOURCE_ACCEPT} className="hidden" aria-label="Choose resource files" onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
      <button type="button" onClick={() => input.current?.click()} className="btn-outline"><Icon name="upload" size={16} />Attach files (PDF, PowerPoint, Word…)</button>
      {staged.length > 0 && (
        <ul className="mt-2 divide-y divide-border border border-border text-sm">
          {staged.map((f, i) => (
            <li key={i} className="flex items-center gap-3 px-3 py-2">
              <Icon name="file" size={15} className="text-ink-muted" /><span className="flex-1 truncate">{f.name}</span><span className="text-xs text-ink-muted">{formatBytes(f.size)}</span>
              <button type="button" onClick={() => onStagedChange(staged.filter((_, j) => j !== i))} className="text-error" aria-label="Remove"><Icon name="close" size={14} /></button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-ink-muted mt-1.5">Files are uploaded when you save the lesson.</p>
    </div>
  );
}
