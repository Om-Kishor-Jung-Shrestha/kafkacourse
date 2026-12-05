'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { classValidatorResolver } from '@hookform/resolvers/class-validator';
import { getErrorMessage } from '@/infrastructure/api';
import { Icon, Spinner } from '@/shared/components/ui';
import { useHydrated } from '@/shared/hooks/use-hydrated';
import { useLoginMutation } from '../api/auth-api';
import { LoginSchema } from '../schemas/login.schema';
import { saveSession } from '../services/session.service';
import { safeNext } from '../utils/safe-next';
import { AuthShell, Divider, FieldError, PasswordInput } from './auth-shell';
import { GoogleSignInButton } from './google-sign-in-button';

// Seeded by backend/prisma/seed.ts — only shown in development builds.
const DEMO = [
  ['Learner', 'user1@multihub.dev'],
  ['Creator', 'omkishor.28471@student.trinity.edu.np'],
  ['Admin', 'luciferdrose124@gmail.com'],
  ['SuperAdmin', 'omshrestha40@gmail.com'],
];

export function LoginForm() {
  const router = useRouter();
  const sp = useSearchParams();
  const [serverError, setServerError] = useState(sp.get('error') ?? '');
  const hydrated = useHydrated();
  const [login, { isLoading }] = useLoginMutation();
  const { register, handleSubmit, setValue, formState: { errors } } = useForm<LoginSchema>({
    resolver: classValidatorResolver(LoginSchema),
    defaultValues: { email: '', password: '' },
  });

  async function onSubmit(values: LoginSchema) {
    setServerError('');
    try {
      const res = await login({ email: values.email.trim(), password: values.password }).unwrap();
      saveSession(res.accessToken, res.refreshToken, res.user);
      const admin = ['ADMIN', 'SUPERADMIN'].includes(res.user.role);
      router.push(safeNext(sp.get('next')) ?? (admin ? '/admin' : '/dashboard'));
    } catch (err) {
      setServerError(getErrorMessage(err));
    }
  }

  const next = sp.get('next');
  return (
    <AuthShell
      title="Log in to your account"
      footer={<>Don&apos;t have an account? <Link href={`/register${next ? `?next=${encodeURIComponent(next)}` : ''}`} className="text-primary font-bold hover:underline">Sign up</Link></>}
    >
      <GoogleSignInButton />
      <Divider>or continue with email</Divider>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <div>
          <label htmlFor="email" className="label">Email</label>
          <input id="email" type="email" autoComplete="email" className="input" {...register('email')} />
          <FieldError message={errors.email?.message} />
        </div>
        <div>
          <label htmlFor="password" className="label">Password</label>
          <PasswordInput id="password" autoComplete="current-password" {...register('password')} />
          <FieldError message={errors.password?.message} />
        </div>
        {serverError && <p role="alert" className="flex items-start gap-2 text-sm text-error bg-red-50 border border-red-200 p-3"><Icon name="alert" size={16} className="mt-0.5 shrink-0" />{serverError}</p>}
        <button disabled={isLoading || !hydrated} className="btn-primary w-full py-3 text-base">{isLoading ? <Spinner size={18} /> : 'Log in'}</button>
      </form>

      {process.env.NODE_ENV !== 'production' && (
        <div className="mt-6 border border-dashed border-border p-3 text-xs">
          <p className="font-bold mb-2">Demo accounts <span className="font-normal text-ink-muted">(password <code>Password123!</code>)</span></p>
          <div className="flex flex-wrap gap-1.5">
            {DEMO.map(([label, mail]) => (
              <button key={mail} type="button" onClick={() => { setValue('email', mail); setValue('password', 'Password123!'); }} className="px-2.5 py-1 border border-border hover:bg-surface font-bold">{label}</button>
            ))}
          </div>
        </div>
      )}
    </AuthShell>
  );
}
