'use client';
import { useMemo, useState } from 'react';
import { getErrorMessage } from '@/infrastructure/api';
import { saveSession } from '@/features/auth';
import { useToast } from '@/shared/components/feedback';
import { Icon } from '@/shared/components/ui';
import { useChangePasswordMutation, useSetPasswordMutation } from '../api/user-api';

export const PASSWORD_RULES: [string, (v: string) => boolean][] = [
  ['8+ characters', (v) => v.length >= 8],
  ['Uppercase', (v) => /[A-Z]/.test(v)],
  ['Lowercase', (v) => /[a-z]/.test(v)],
  ['Number', (v) => /\d/.test(v)],
];

/**
 * Account → Password.
 *  • Account WITHOUT a local password (created with Google): the "Set password" form — new password + confirmation, no current password.
 *  • Account WITH a local password: the "Change password" form — current password + new password + confirmation.
 * The backend enforces the same split (POST /auth/password/set vs PATCH /auth/password); this component only chooses which form to show.
 */
export function PasswordTab({ user, onChanged }: { user: any; onChanged: () => void }) {
  return user.hasPassword ? <ChangePasswordForm onChanged={onChanged} /> : <SetPasswordForm onChanged={onChanged} />;
}

function useNewPasswordFields() {
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const rules = useMemo(() => PASSWORD_RULES.map(([label, test]) => [label, test(next)] as [string, boolean]), [next]);
  return { next, setNext, confirm, setConfirm, rules, strong: rules.every(([, ok]) => ok) };
}

function NewPasswordFields({ f, idPrefix }: { f: ReturnType<typeof useNewPasswordFields>; idPrefix: string }) {
  return (
    <>
      <div>
        <label htmlFor={`${idPrefix}-new`} className="label">New password</label>
        <input id={`${idPrefix}-new`} type="password" value={f.next} onChange={(e) => f.setNext(e.target.value)} autoComplete="new-password" required aria-describedby={`${idPrefix}-rules`} className="input rounded-lg" />
        {f.next && (
          <ul id={`${idPrefix}-rules`} className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs">
            {f.rules.map(([l, ok]) => <li key={l} className={`flex items-center gap-1 ${ok ? 'text-success' : 'text-ink-muted'}`}><Icon name={ok ? 'checkCircle' : 'info'} size={12} />{l}</li>)}
          </ul>
        )}
      </div>
      <div>
        <label htmlFor={`${idPrefix}-confirm`} className="label">Confirm new password</label>
        <input id={`${idPrefix}-confirm`} type="password" value={f.confirm} onChange={(e) => f.setConfirm(e.target.value)} autoComplete="new-password" required className="input rounded-lg" />
        {f.confirm && f.next !== f.confirm && <p role="status" className="text-xs text-error mt-1">Passwords do not match.</p>}
      </div>
    </>
  );
}

function ErrorBox({ message }: { message: string }) {
  return message ? <p role="alert" className="text-sm text-error bg-red-50 border border-red-200 p-3 rounded-lg">{message}</p> : null;
}

/* ───────── OAuth-only account: SET a first password ───────── */
function SetPasswordForm({ onChanged }: { onChanged: () => void }) {
  const toast = useToast();
  const f = useNewPasswordFields();
  const [setPassword, { isLoading: busy }] = useSetPasswordMutation();
  const [error, setError] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!f.strong) return setError('Choose a stronger password.');
    if (f.next !== f.confirm) return setError('Passwords do not match.');
    try {
      const res = await setPassword({ newPassword: f.next, confirmPassword: f.confirm }).unwrap();
      saveSession(res.accessToken, res.refreshToken, res.user); // other devices were signed out; this one continues
      f.setNext(''); f.setConfirm('');
      onChanged(); // the account now has a password → the tab switches to "Change password"
      toast.success('Password set. You can now log in with your email and password too — Google sign-in still works.');
    } catch (err) { setError(getErrorMessage(err)); }
  }

  return (
    <form onSubmit={submit} className="space-y-4" aria-labelledby="set-password-title" data-testid="set-password-form">
      <div className="bg-sky-50 border border-sky-200 text-sky-900 p-4 rounded-lg flex gap-3">
        <Icon name="shield" size={18} className="shrink-0 mt-0.5" />
        <div>
          <h3 id="set-password-title" className="font-bold text-sm">Set a password for your account</h3>
          <p className="text-xs mt-0.5">You signed up with Google, so there is no password yet. Add one to also log in with your email. Google sign-in keeps working.</p>
        </div>
      </div>
      <NewPasswordFields f={f} idPrefix="sp" />
      <ErrorBox message={error} />
      <button disabled={busy} className="btn-primary rounded-lg px-5">{busy ? 'Setting password…' : 'Set password'}</button>
    </form>
  );
}

/* ───────── Account with a password: CHANGE it ───────── */
function ChangePasswordForm({ onChanged }: { onChanged: () => void }) {
  const toast = useToast();
  const f = useNewPasswordFields();
  const [current, setCurrent] = useState('');
  const [changePassword, { isLoading: busy }] = useChangePasswordMutation();
  const [error, setError] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!f.strong) return setError('Choose a stronger password.');
    if (f.next !== f.confirm) return setError('Passwords do not match.');
    try {
      const res = await changePassword({ currentPassword: current, newPassword: f.next }).unwrap();
      saveSession(res.accessToken, res.refreshToken, res.user);
      onChanged();
      setCurrent(''); f.setNext(''); f.setConfirm('');
      toast.success('Password changed — other devices were signed out.');
    } catch (err) { setError(getErrorMessage(err)); }
  }

  return (
    <form onSubmit={submit} className="space-y-4" aria-label="Change password" data-testid="change-password-form">
      <div>
        <label htmlFor="cp-current" className="label">Current password</label>
        <input id="cp-current" type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required className="input rounded-lg" />
      </div>
      <NewPasswordFields f={f} idPrefix="cp" />
      <ErrorBox message={error} />
      <button disabled={busy} className="btn-primary rounded-lg px-5">{busy ? 'Saving…' : 'Change password'}</button>
    </form>
  );
}
