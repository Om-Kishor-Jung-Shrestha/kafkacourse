'use client';
import { useEffect, useState } from 'react';
import { Icon, Spinner } from '@/shared/components/ui';
import { assetUrl } from '@/infrastructure/api';
import { fileKind, formatBytes, isPublicUrl } from '@/shared/lib/files';
export interface ViewableFile {
  name: string;
  mimeType?: string | null;
  sizeBytes?: number | null;
  previewUrl: string;
  downloadUrl: string;
}

const abs = (u: string) => assetUrl(u) ?? u;

/** Full-screen viewer: inline preview where the browser can render it, plus Open-in-new-tab and Download. */
export function FileViewer({ file, onClose }: { file: ViewableFile | null; onClose: () => void }) {
  useEffect(() => {
    if (!file) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [file, onClose]);
  if (!file) return null;

  const kind = fileKind(file.name, file.mimeType);
  const src = abs(file.previewUrl);

  return (
    <div className="fixed inset-0 z-[95] bg-ink/80 flex flex-col" role="dialog" aria-modal="true" aria-label={`Preview ${file.name}`}>
      <div className="bg-ink text-white flex items-center gap-3 px-4 h-14 shrink-0">
        <p className="font-bold truncate flex-1">{file.name} <span className="font-normal text-white/60 text-sm ml-2">{formatBytes(file.sizeBytes)}</span></p>
        <a href={src} target="_blank" rel="noreferrer" className="btn bg-white/10 hover:bg-white/20 text-white px-3 py-1.5"><Icon name="eye" size={16} /><span className="hidden sm:inline">Open in new tab</span></a>
        <a href={abs(file.downloadUrl)} download={file.name} className="btn bg-white text-ink hover:bg-gray-100 px-3 py-1.5"><Icon name="download" size={16} /><span className="hidden sm:inline">Download</span></a>
        <button onClick={onClose} aria-label="Close preview" className="p-2 hover:bg-white/10"><Icon name="close" size={20} /></button>
      </div>
      <div className="flex-1 min-h-0 bg-gray-100 flex items-center justify-center overflow-auto">
        <Body kind={kind} file={file} src={src} />
      </div>
    </div>
  );
}

function Body({ kind, file, src }: { kind: ReturnType<typeof fileKind>; file: ViewableFile; src: string }) {
  if (kind === 'pdf') return <iframe src={src} title={file.name} className="w-full h-full bg-white" />;
  // eslint-disable-next-line @next/next/no-img-element
  if (kind === 'image') return <img src={src} alt={file.name} className="max-w-full max-h-full object-contain" />;
  if (kind === 'video') return <video src={src} controls className="max-w-full max-h-full bg-black" />;
  if (kind === 'audio') return <audio src={src} controls className="w-[min(90vw,520px)]" />;
  if (kind === 'text') return <TextPreview src={src} />;
  if (kind === 'office') {
    // Word / PowerPoint / Excel: Microsoft's online viewer fetches the file itself, so it only works for public https URLs.
    if (isPublicUrl(src)) return <iframe src={`https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(src)}`} title={file.name} className="w-full h-full bg-white" />;
    return <NoPreview text="Office documents can only be previewed when files are stored on S3 (a public https URL). Use Download or Open in new tab." />;
  }
  return <NoPreview text="No in-browser preview for this file type. Use Download to open it on your device." />;
}

function NoPreview({ text }: { text: string }) {
  return (
    <div className="bg-white p-10 max-w-md text-center border border-border">
      <Icon name="file" size={42} className="mx-auto text-ink-muted" />
      <p className="mt-3 text-sm text-ink-soft">{text}</p>
    </div>
  );
}

function TextPreview({ src }: { src: string }) {
  const [text, setText] = useState<string | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let cancelled = false;
    fetch(src).then(async (r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const t = await r.text();
      if (!cancelled) setText(t.length > 500_000 ? t.slice(0, 500_000) + '\n\n… (truncated — download for the full file)' : t);
    }).catch((e) => !cancelled && setErr(e.message));
    return () => { cancelled = true; };
  }, [src]);
  if (err) return <NoPreview text={`Couldn't load a text preview (${err}). Use Download instead.`} />;
  if (text === null) return <Spinner size={28} />;
  return <pre className="w-full h-full overflow-auto bg-white p-5 text-xs leading-relaxed whitespace-pre-wrap font-mono">{text}</pre>;
}
