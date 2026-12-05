'use client';
import { Icon, Spinner } from '@/shared/components/ui';
import type { SocialState } from '../types/social.types';
import { GoogleMark } from './google-mark';

export function SocialAccountsTab({ social, onManage }: { social: SocialState | null; onManage: () => void }) {
  if (!social) return <div className="py-6 flex justify-center"><Spinner /></div>;
  const g = social.google;
  return (
    <div>
      <h2 className="font-bold text-lg mb-1">Connected Accounts</h2>
      <p className="text-sm text-ink-muted mb-4">Sign-in providers linked to your MultiHub account.</p>
      <div className="border border-border rounded-lg p-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3"><GoogleMark /><div><p className="font-bold text-sm">Google</p><p className="text-xs text-ink-muted">{g.linked ? `Connected${g.email ? ` as ${g.email}` : ''}` : 'Not connected'}</p></div></div>
        <div className="flex items-center gap-3">
          {g.linked
            ? <span className="inline-flex items-center gap-1 text-xs font-bold text-success bg-green-50 px-2.5 py-1 rounded-full"><Icon name="checkCircle" size={13} />Linked</span>
            : <span className="text-xs font-bold text-ink-muted bg-gray-100 px-2.5 py-1 rounded-full">Not linked</span>}
          <button onClick={onManage} className="btn-outline py-1.5 rounded-lg">Manage</button>
        </div>
      </div>
    </div>
  );
}

