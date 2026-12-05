'use client';
import { useRef, useState } from 'react';
import { getErrorMessage, uploadWithProgress } from '@/infrastructure/api';
import { EmailVerifyModal, updateStoredUser } from '@/features/auth';

import { useToast } from '@/shared/components/feedback';
import { Avatar, Badge, Icon, Spinner } from '@/shared/components/ui';
import { fullName, labelize } from '@/shared/lib/format';
import { useUpdateProfile } from '../hooks/use-update-profile';

/* ───────── Profile ───────── */
export function ProfileTab({ user }: { user: any }) {
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(fullName({ firstName: user.firstName, lastName: user.lastName }));
  const { save: saveName, saving } = useUpdateProfile();
  const [uploading, setUploading] = useState(false);
  const [verify, setVerify] = useState(false);
  const original = fullName({ firstName: user.firstName, lastName: user.lastName });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    await saveName(name);
  }

  async function onAvatar(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) return toast.error('Please choose a JPEG, PNG or WEBP image.');
    if (f.size > 5 * 1024 * 1024) return toast.error('Image must be 5 MB or smaller.');
    setUploading(true);
    try { updateStoredUser(await uploadWithProgress('/api/auth/avatar', f)); toast.success('Photo updated'); }
    catch (err) { toast.error(getErrorMessage(err)); } finally { setUploading(false); }
  }

  return (
    <>
      <div className="flex items-start gap-5">
        <div className="relative shrink-0">
          <Avatar user={user} size={88} />
          {uploading && <span className="absolute inset-0 bg-white/70 rounded-full flex items-center justify-center"><Spinner /></span>}
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={onAvatar} />
          <button type="button" onClick={() => fileRef.current?.click()} aria-label="Change photo" className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-white border border-border shadow-card flex items-center justify-center hover:bg-surface"><Icon name="upload" size={15} /></button>
        </div>
        <div className="min-w-0">
          <p className="font-bold text-lg">{fullName(user)}</p>
          <p className="text-sm text-ink-muted break-all">{user.email}</p>
          <div className="flex gap-2 mt-2"><Badge tone="teal">{labelize(user.role)}</Badge>{user.isEmailVerified ? <Badge tone="green">Email verified</Badge> : <Badge tone="amber">Not verified</Badge>}</div>
        </div>
      </div>

      <form onSubmit={save} className="space-y-5 mt-6">
        <div><label htmlFor="fullname" className="label">Full Name</label><input id="fullname" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} className="input rounded-lg" /></div>
        <div>
          <label htmlFor="email" className="label">Email</label>
          <input id="email" value={user.email} disabled className="input rounded-lg bg-gray-50 text-ink-muted" />
          {!user.isEmailVerified && (
            <p className="text-xs mt-1.5 text-amber-900">Not verified. <button type="button" onClick={() => setVerify(true)} className="font-bold underline">Verify email</button></p>
          )}
        </div>
        <button disabled={saving || !name.trim() || name.trim() === original} className="btn-primary rounded-lg px-5">{saving ? 'Saving…' : 'Save Changes'}</button>
      </form>
      <EmailVerifyModal open={verify} email={user.email} onClose={() => setVerify(false)} onVerified={() => setVerify(false)} />
    </>
  );
}

