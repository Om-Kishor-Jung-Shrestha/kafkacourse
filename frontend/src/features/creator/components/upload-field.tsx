'use client';
import { useEffect, useRef, useState } from 'react';
import { Icon, ProgressBar } from '@/shared/components/ui';
import { assetUrl } from '@/infrastructure/api';
import { formatBytes } from '@/shared/lib/files';
const EXT = { image: /\.(png|jpe?g|webp)$/i, video: /\.(mp4|webm|mov|mkv|m4v|avi)$/i };

/**
 * Single-file upload with drag & drop, client-side validation, preview, real progress, error + retry, and remove.
 * (The backend validates again — client checks are only for fast feedback.)
 */
export function UploadField({ kind, label, hint, accept, maxBytes, current, disabledReason, onUpload, onRemove }: {
  kind: 'image' | 'video'; label: string; hint?: string; accept: string; maxBytes: number;
  current?: { url?: string | null; name?: string | null; sizeBytes?: number | null } | null;
  disabledReason?: string;
  onUpload: (file: File, onProgress: (fraction: number) => void) => Promise<void>;
  onRemove?: () => Promise<void>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [drag, setDrag] = useState(false);

  useEffect(() => {
    if (!file) { setPreview(null); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function pick(f?: File | null) {
    if (!f) return;
    setError('');
    if (!EXT[kind].test(f.name)) return setError(kind === 'image' ? 'Choose a PNG, JPEG or WEBP image.' : 'Choose a video file (MP4, WebM, MOV, MKV, M4V or AVI).');
    if (f.size > maxBytes) return setError(`That file is ${formatBytes(f.size)} — the limit is ${formatBytes(maxBytes)}.`);
    setFile(f);
    void start(f);
  }

  async function start(f: File) {
    setBusy(true); setProgress(0); setError('');
    try {
      await onUpload(f, setProgress);
      setFile(null);
    } catch (e: any) {
      setError(e.message ?? 'Upload failed');
    } finally { setBusy(false); }
  }

  const shownUrl = preview ?? (current?.url ? assetUrl(current.url) : null);
  const hasCurrent = !!current?.url || !!current?.name;

  return (
    <div>
      <p className="label">{label}</p>
      {disabledReason ? (
        <p className="text-sm text-ink-muted border border-dashed border-border p-4">{disabledReason}</p>
      ) : (
        <div
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files?.[0]); }}
          className={`border-2 border-dashed p-4 ${drag ? 'border-primary bg-primary-soft' : 'border-border'}`}
        >
          <input ref={input} type="file" accept={accept} className="hidden" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {shownUrl && kind === 'image' && <img src={shownUrl} alt="" className="max-h-44 mx-auto mb-3 border border-border" />}
          {shownUrl && kind === 'video' && <video src={shownUrl} controls className="max-h-52 mx-auto mb-3 bg-black" />}
          {!shownUrl && hasCurrent && kind === 'video' && <p className="text-sm text-center mb-2"><Icon name="video" size={16} className="inline mr-1.5 text-primary" /><b>{current?.name}</b>{current?.sizeBytes ? ` • ${formatBytes(current.sizeBytes)}` : ''}</p>}
          {busy ? (
            <div aria-live="polite"><div className="flex justify-between text-xs mb-1"><span>Uploading {file?.name}…</span><span>{Math.round(progress * 100)}%</span></div><ProgressBar value={progress} /></div>
          ) : (
            <div className="text-center text-sm">
              <button type="button" onClick={() => input.current?.click()} className="btn-outline"><Icon name="upload" size={16} />{hasCurrent ? 'Replace' : 'Choose file'}</button>
              {hasCurrent && onRemove && <button type="button" onClick={() => onRemove()} className="btn-ghost text-error ml-2">Remove</button>}
              <p className="text-xs text-ink-muted mt-2">or drag a file here • up to {formatBytes(maxBytes)}</p>
            </div>
          )}
          {error && (
            <p role="alert" className="text-xs text-error mt-3 text-center">{error}{file && !busy && <button type="button" onClick={() => start(file)} className="ml-2 font-bold underline">Retry</button>}</p>
          )}
        </div>
      )}
      {hint && <p className="text-xs text-ink-muted mt-1.5">{hint}</p>}
    </div>
  );
}
