'use client';
import { useEffect, useState } from 'react';
import { useToast } from '@/shared/components/feedback';
import { PageSpinner } from '@/shared/components/feedback';
import { useGetMeQuery, updateStoredUser, useRequireAuth } from '@/features/auth';


import { useGetSocialQuery } from '../api/user-api';
import type { SocialState } from '../types/social.types';
import { GoogleTab } from './google-tab';
import { PasswordTab } from './password-tab';
import { ProfileTab } from './profile-tab';
import { SocialAccountsTab } from './social-accounts-tab';

type TabId = 'profile' | 'password' | 'social' | 'google';

export function AccountSettingsPage() {
  const { user, allowed } = useRequireAuth();
  const toast = useToast();
  const [tab, setTab] = useState<TabId>('profile');
  const { data: socialData, refetch: loadSocialQuery } = useGetSocialQuery(undefined, { skip: !allowed });
  const social: SocialState | null = socialData ?? null;
  const loadSocial = () => { loadSocialQuery(); };
  const { data: me } = useGetMeQuery(undefined, { skip: !allowed });
  useEffect(() => { if (me) updateStoredUser(me); }, [me]); // refresh flags (verified / hasPassword / googleLinked)

  useEffect(() => {
    if (!allowed) return;
    const hash = window.location.hash.replace('#', '');
    if (['password', 'social', 'google'].includes(hash)) setTab(hash as TabId);

    // Returning from Google's consent screen after "Connect Google"
    const sp = new URLSearchParams(window.location.search);
    const result = sp.get('google');
    if (result) {
      setTab('google');
      if (result === 'linked') toast.success('Google account connected.');
      else toast.error(sp.get('message') || 'Could not connect your Google account.');
      window.history.replaceState(null, '', '/profile#google'); // drop the one-time query string
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed]);

  if (!allowed || !user) return <PageSpinner />;

  const tabs: { id: TabId; label: string }[] = [{ id: 'profile', label: 'Profile' }, { id: 'password', label: 'Password' }, { id: 'social', label: 'Social Accounts' }, { id: 'google', label: 'Google' }];
  const goto = (id: TabId) => { setTab(id); history.replaceState(null, '', `#${id}`); };

  return (
    <div className="container-x py-8 max-w-3xl !mx-0 lg:!mx-auto">
      <h1 className="text-3xl font-bold tracking-tight">Account Settings</h1>
      <p className="text-ink-muted mt-1">Manage your profile and account preferences</p>

      <div role="tablist" aria-label="Account settings" className="grid grid-cols-2 sm:grid-cols-4 gap-1 bg-gray-100 p-1 rounded-lg mt-6">
        {tabs.map((t) => (
          <button key={t.id} role="tab" id={`tab-${t.id}`} aria-selected={tab === t.id} aria-controls={`panel-${t.id}`} onClick={() => goto(t.id)} className={`py-2.5 text-sm font-medium rounded-md transition-colors ${tab === t.id ? 'bg-white shadow-sm text-ink font-bold' : 'text-ink-muted hover:text-ink'}`}>
            {t.label}
          </button>
        ))}
      </div>

      <div className="card mt-6 p-6 rounded-lg">
        <div role="tabpanel" id="panel-profile" aria-labelledby="tab-profile" hidden={tab !== 'profile'}><ProfileTab user={user} /></div>
        <div role="tabpanel" id="panel-password" aria-labelledby="tab-password" hidden={tab !== 'password'}><PasswordTab user={user} onChanged={loadSocial} /></div>
        <div role="tabpanel" id="panel-social" aria-labelledby="tab-social" hidden={tab !== 'social'}><SocialAccountsTab social={social} onManage={() => goto('google')} /></div>
        <div role="tabpanel" id="panel-google" aria-labelledby="tab-google" hidden={tab !== 'google'}><GoogleTab social={social} user={user} reload={loadSocial} gotoPassword={() => goto('password')} /></div>
      </div>
    </div>
  );
}

