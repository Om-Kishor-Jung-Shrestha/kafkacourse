'use client';
import { useRef } from 'react';
import type { UseFormRegisterReturn } from 'react-hook-form';
import { useToast } from '@/shared/components/feedback';
import { Icon } from '@/shared/components/ui';
import { formatBytes } from '@/shared/lib/files';
import type { VideoMode } from '../types/lesson.types';
import { validateVideoFile } from '../utils/lesson-draft';

interface Props {
  mode: VideoMode;
  onModeChange: (m: VideoMode) => void;
  /** The file picked for upload (not uploaded until the lesson is saved). */
  video: File | null;
  onVideoChange: (f: File | null) => void;
  /** An already-uploaded video attached to the lesson. */
  uploaded?: { name: string; sizeBytes?: number | null } | null;
  onRemoveUploaded: () => void;
  /** React Hook Form registration of the "video link" input. */
  linkField: UseFormRegisterReturn;
  linkError?: string;
  linkDisabled?: boolean;
}

/**
 * The lesson's VIDEO section: upload a file (drag & drop or browse) or paste a link. It is rendered inline inside the
 * lesson editor, which itself sits inside the course page — there is no dialog, so there is nothing to open or close.
 */
export function VideoUploadPanel({ mode, onModeChange, video, onVideoChange, uploaded, onRemoveUploaded, linkField, linkError, linkDisabled }: Props) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);

  function pick(f?: File | null) {
    if (!f) return;
    const problem = validateVideoFile(f);
    if (problem) return toast.error(problem);
    onVideoChange(f);
  }

  return (
    <div data-testid="video-section">
      <label className="label" id="lesson-video-label">Lesson video</label>
      <div role="tablist" aria-labelledby="lesson-video-label" className="inline-grid grid-cols-2 gap-1 bg-gray-100 p-1 rounded-lg mb-3">
        {(['upload', 'link'] as VideoMode[]).map((m) => (
          <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => onModeChange(m)} className={`px-4 py-1.5 text-sm rounded-md ${mode === m ? 'bg-white shadow-sm font-bold' : 'text-ink-muted'}`}>{m === 'upload' ? 'Upload video' : 'Video link'}</button>
        ))}
      </div>

      {mode === 'upload' ? (
        <div>
          {uploaded && !video && (
            <div className="flex items-center gap-3 border border-border p-3 mb-3 text-sm">
              <Icon name="video" size={18} className="text-primary shrink-0" />
              <div className="flex-1 min-w-0"><p className="font-bold truncate">{uploaded.name}</p><p className="text-xs text-ink-muted">{formatBytes(uploaded.sizeBytes)} • uploaded</p></div>
              <button type="button" onClick={onRemoveUploaded} className="text-error font-bold text-xs hover:underline">Remove</button>
            </div>
          )}
          <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files?.[0]); }} className="border-2 border-dashed border-border p-6 text-center text-sm">
            <input ref={input} type="file" accept="video/*,.mkv,.mov,.mp4,.webm" className="hidden" aria-label="Choose video file" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
            <Icon name="upload" size={24} className="mx-auto text-ink-muted" />
            {video ? (
              <p className="mt-2"><b>{video.name}</b> <span className="text-ink-muted">({formatBytes(video.size)})</span> <button type="button" onClick={() => onVideoChange(null)} className="text-error text-xs font-bold ml-2 hover:underline">Remove</button></p>
            ) : (
              <p className="mt-2">{uploaded ? 'Replace the video: ' : ''}Drag a video here or <button type="button" onClick={() => input.current?.click()} className="text-primary font-bold hover:underline">choose a file</button></p>
            )}
            <p className="text-xs text-ink-muted mt-1">MP4, WebM, MOV or MKV • up to 2 GB • stored on your configured storage (Local, S3 or Cloudinary)</p>
          </div>
        </div>
      ) : (
        <div>
          <input {...linkField} disabled={linkDisabled} placeholder="https://www.youtube.com/watch?v=… or a direct .mp4 link" className="input" aria-label="Video link" />
          {linkError && <p role="alert" className="text-xs text-error mt-1">{linkError}</p>}
          <p className="text-xs text-ink-muted mt-1">YouTube links are embedded; direct video files play in the built-in player. Switching to a link replaces an uploaded video when you save.</p>
        </div>
      )}
    </div>
  );
}
