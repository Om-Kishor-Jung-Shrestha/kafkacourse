'use client';
import { useState } from 'react';
import { ErrorState } from '@/shared/components/feedback';
import { Badge, Spinner } from '@/shared/components/ui';
import { getErrorMessage } from '@/infrastructure/api';
import { useGetStorageStatusQuery, useSetStorageProviderMutation } from '../api/admin-api';
import { Icon } from '@/shared/components/ui';
import { useToast } from '@/shared/components/feedback';
import { formatBytes } from '@/shared/lib/files';
import { labelize } from '@/shared/lib/format';
interface Provider { id: 'local' | 's3' | 'cloudinary'; label: string; accepts: string; allowedCategories: string[]; configured: boolean; missing: string[]; detail: string; active: boolean }
interface Status { active: string; providers: Provider[]; envDefault: string; usage: { provider: string; category: string; files: number; bytes: number }[] }

const NOTES: Record<string, string> = {
  local: 'Files are stored on this server under /opt/application/uploads (images, videos, documents, resources) and served only through authorised, signed links.',
  s3: 'Files go to your S3 bucket and are read back through short-lived presigned URLs, so the bucket can stay private.',
  cloudinary: 'Cloudinary is a media service: only images and videos are accepted. PDF, PowerPoint, Word and other documents are rejected with a clear message.',
};
const PROVIDER_KEY: Record<string, string> = { LOCAL_FILE: 'local', S3_FILE: 's3', CLOUDINARY_FILE: 'cloudinary' };

/** Storage provider configuration for Admins and Super Admins. Switching affects NEW uploads only. */
export function StorageSettings() {
  const toast = useToast();
  const { data: status, error: queryError, refetch, isFetching } = useGetStorageStatusQuery();
  const [setProvider] = useSetStorageProviderMutation();
  const [busy, setBusy] = useState<string | null>(null);
  const [helpFor, setHelpFor] = useState<string | null>(null);
  const error = queryError ? getErrorMessage(queryError) : '';

  async function choose(p: Provider) {
    if (!confirm(`Switch new uploads to ${p.label}? Existing files stay where they are and keep working.`)) return;
    setBusy(p.id);
    try {
      await setProvider(p.id).unwrap();
      toast.success(`New uploads now go to ${p.label}.`);
    } catch (e) { toast.error(getErrorMessage(e)); } finally { setBusy(null); }
  }

  if (error) return <ErrorState message={error} onRetry={() => refetch()} />;
  if (!status) return <div className="py-10 flex justify-center"><Spinner size={28} /></div>;

  const usageFor = (id: string) => (status as Status).usage.filter((u) => (PROVIDER_KEY[u.provider] ?? u.provider) === id);

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-bold">Storage provider</h2>
        <p className="text-sm text-ink-muted mt-1">Where <b>new</b> uploads (avatars, thumbnails, videos, resources) are stored. Default from <code>STORAGE_PROVIDER</code>: <b>{(status as Status).envDefault}</b>.</p>
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        {(status as Status).providers.map((p) => (
          <div key={p.id} className={`border p-5 flex flex-col ${p.active ? 'border-primary bg-primary-soft/40' : 'border-border'}`}>
            <div className="flex items-start justify-between gap-2">
              <h3 className="font-bold text-lg">{p.label}</h3>
              {p.active ? <Badge tone="teal">Active</Badge> : p.configured ? <Badge tone="green">Configured</Badge> : <Badge tone="amber">Not configured</Badge>}
            </div>
            <p className="text-sm font-bold mt-1">{p.accepts}</p>
            <p className="text-xs text-ink-muted mt-2 flex-1">{NOTES[p.id]}</p>
            {p.detail && <p className="text-xs mt-3 font-mono break-all text-ink-soft">{p.detail}</p>}
            {!p.configured && <p className="text-xs text-warning mt-3 flex gap-1.5"><Icon name="alert" size={14} className="shrink-0 mt-0.5" />Missing: {p.missing.join(', ')}</p>}
            {/* Always clickable (except the active one): an unconfigured provider opens a how-to panel instead of a dead button. */}
            <button
              onClick={() => (p.configured ? choose(p) : setHelpFor(helpFor === p.id ? null : p.id))}
              disabled={p.active || busy !== null}
              className={`mt-4 ${p.active ? 'btn-outline' : p.configured ? 'btn-primary' : 'btn-outline'}`}
            >
              {busy === p.id ? <Spinner size={16} /> : p.active ? 'Currently in use' : p.configured ? 'Use this provider' : helpFor === p.id ? 'Hide setup steps' : 'How to configure'}
            </button>
            {!p.configured && helpFor === p.id && (
              <div className="mt-3 border border-border bg-surface p-3 text-xs space-y-2" role="region" aria-label={`${p.label} setup`}>
                <p className="font-bold">The server did not receive: <span className="font-mono">{p.missing.join(', ')}</span></p>
                <ol className="list-decimal pl-4 space-y-1 text-ink-soft">
                  <li><b>Docker:</b> put the variables in the file named exactly <code>.env</code> next to <code>docker-compose.yml</code> (or in <code>backend/.env</code>) — not a .md/.txt copy, and not in a different folder than the one you run <code>docker compose</code> from.</li>
                  <li>Re-create the backend so it reads them: <code>docker compose up -d --force-recreate backend</code> (a plain restart does not re-read <code>.env</code>).</li>
                  <li><b>Running locally (no Docker):</b> put them in <code>backend/.env</code> and restart <code>npm run start:dev</code>. The frontend never needs these keys.</li>
                  <li>Then press <b>Re-check</b> below.</li>
                </ol>
                <button onClick={() => refetch()} disabled={isFetching} className="btn-outline text-xs">{isFetching ? <Spinner size={14} /> : 'Re-check'}</button>
              </div>
            )}
          </div>
        ))}
      </div>

      <div>
        <h3 className="font-bold mb-3">What each provider accepts</h3>
        <div className="border border-border overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface text-left"><tr><th className="px-4 py-3 font-bold">File type</th>{(status as Status).providers.map((p) => <th key={p.id} className="px-4 py-3 font-bold">{p.label}</th>)}</tr></thead>
            <tbody className="divide-y divide-border">
              {[['IMAGE', 'Images (avatars, thumbnails)'], ['VIDEO', 'Videos (lessons, intro)'], ['RESOURCE', 'Documents & other resources (PDF, PowerPoint, Word, ZIP…)'], ['DOCUMENT', 'Generated documents (certificates)']].map(([cat, label]) => (
                <tr key={cat}><td className="px-4 py-2.5">{label}</td>{(status as Status).providers.map((p) => <td key={p.id} className="px-4 py-2.5">{p.allowedCategories.includes(cat) ? <span className="text-success font-bold">✓ Yes</span> : <span className="text-ink-muted">✗ No</span>}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <h3 className="font-bold mb-3">Stored files</h3>
        {status.usage.length === 0 ? <p className="text-sm text-ink-muted">No files stored yet.</p> : (
          <div className="border border-border overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface text-left"><tr>{['Provider', 'Category', 'Files', 'Size'].map((h) => <th key={h} className="px-4 py-3 font-bold">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-border">
                {status.providers.flatMap((p) => usageFor(p.id).map((u) => <tr key={`${p.id}-${u.category}`}><td className="px-4 py-2.5">{p.label}</td><td className="px-4 py-2.5">{labelize(u.category)}</td><td className="px-4 py-2.5">{u.files}</td><td className="px-4 py-2.5">{formatBytes(u.bytes)}</td></tr>))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs text-ink-muted mt-2">Each file remembers the provider it was stored on, so switching providers never breaks existing lessons, resources or images.</p>
      </div>
    </div>
  );
}
