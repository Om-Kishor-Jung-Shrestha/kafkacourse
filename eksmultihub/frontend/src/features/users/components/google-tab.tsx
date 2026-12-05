'use client';
import { useState } from 'react';
import { apiUrl, getErrorMessage } from '@/infrastructure/api';
import { updateStoredUser } from '@/features/auth';
import { useToast } from '@/shared/components/feedback';
import { Avatar, Badge, Icon, Spinner } from '@/shared/components/ui';
import { shortDate } from '@/shared/lib/format';
import { useCreateGoogleLinkTokenMutation, useUnlinkGoogleMutation } from '../api/user-api';
import type { SocialState } from '../types/social.types';
import { GoogleMark } from './google-mark';

/* ───────── Google integration: status, connected account, connect / disconnect ───────── */
export function GoogleTab({ social, user, reload, gotoPassword }: { social: SocialState | null; user: any; reload: () => void; gotoPassword: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [createLinkToken] = useCreateGoogleLinkTokenMutation();
  const [unlinkGoogle] = useUnlinkGoogleMutation();

  if (!social) return <div className="py-6 flex justify-center"><Spinner /></div>;
  const g = social.google;

  async function connect() {
    setBusy(true); setError('');
    try {
      const { linkToken } = await createLinkToken().unwrap(); // proves WHO is connecting
      window.location.href = apiUrl(`/api/auth/google?linkToken=${encodeURIComponent(linkToken)}`);
    } catch (e) { setError(getErrorMessage(e)); setBusy(false); }
  }

  async function disconnect() {
    if (!confirm('Disconnect your Google account? You will sign in with your email and password instead.')) return;
    setBusy(true); setError('');
    try {
      updateStoredUser(await unlinkGoogle().unwrap());
      toast.success('Google account disconnected.');
      reload();
    } catch (e) { setError(getErrorMessage(e)); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <GoogleMark size={48} />
        <div className="flex-1">
          <h2 className="font-bold text-lg">Google</h2>
          <p className="text-sm text-ink-muted">Sign in with one click using your Google account.</p>
        </div>
        {g.linked ? <Badge tone="green">Connected</Badge> : <Badge>Not connected</Badge>}
      </div>

      {!g.enabled && (
        <p role="note" className="text-sm bg-amber-50 border border-amber-200 text-amber-900 p-3 rounded-lg flex gap-2"><Icon name="info" size={16} className="shrink-0 mt-0.5" />Google sign-in isn&apos;t configured on this server (set <code>GOOGLE_CLIENT_ID</code> and <code>GOOGLE_CLIENT_SECRET</code> in <code>.env</code>).</p>
      )}

      {g.linked ? (
        <>
          <div className="border border-border rounded-lg p-4 flex items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {g.picture ? <img src={g.picture} alt="" referrerPolicy="no-referrer" className="w-14 h-14 rounded-full object-cover" /> : <Avatar user={user} size={56} />}
            <dl className="text-sm min-w-0">
              {g.name && <div><dt className="sr-only">Name</dt><dd className="font-bold">{g.name}</dd></div>}
              <div><dt className="sr-only">Email</dt><dd className="break-all">{g.email}</dd></div>
              {g.linkedAt && <div className="text-xs text-ink-muted mt-0.5">Connected {shortDate(g.linkedAt)}</div>}
            </dl>
          </div>
          {!social.hasPassword && (
            <p className="text-sm bg-sky-50 border border-sky-200 text-sky-900 p-3 rounded-lg">Google is currently your only way to sign in. <button onClick={gotoPassword} className="font-bold underline">Set a password</button> if you want to be able to disconnect it.</p>
          )}
          <button onClick={disconnect} disabled={busy || !g.canDisconnect} className="btn-outline rounded-lg text-error border-error hover:bg-red-50" title={g.canDisconnect ? undefined : 'Set a password first'}>{busy ? 'Working…' : 'Disconnect Google'}</button>
        </>
      ) : (
        <>
          <p className="text-sm text-ink-soft">Connect a Google account to this MultiHub account. You&apos;ll be sent to Google to choose the account, then brought back here.</p>
          <button onClick={connect} disabled={busy || !g.enabled} className="btn-outline rounded-lg w-full sm:w-auto"><GoogleMark size={22} />{busy ? 'Redirecting…' : 'Connect Google account'}</button>
        </>
      )}
      {error && <p role="alert" className="text-sm text-error bg-red-50 border border-red-200 p-3 rounded-lg">{error}</p>}
    </div>
  );
}

