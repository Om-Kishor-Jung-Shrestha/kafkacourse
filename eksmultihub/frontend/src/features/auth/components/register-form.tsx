'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { classValidatorResolver } from '@hookform/resolvers/class-validator';
import { getErrorMessage } from '@/infrastructure/api';
import { Icon, Spinner } from '@/shared/components/ui';
import { useHydrated } from '@/shared/hooks/use-hydrated';
import { useLoginMutation, useRegisterMutation } from '../api/auth-api';
import { RegisterSchema } from '../schemas/register.schema';
import { saveSession } from '../services/session.service';
import { evaluatePassword } from '../utils/password-rules';
import { safeNext } from '../utils/safe-next';
import { AuthShell, Divider, FieldError, PasswordInput } from './auth-shell';
import { GoogleSignInButton } from './google-sign-in-button';

export function RegisterForm() {
  const router = useRouter();
  const sp = useSearchParams();
  const [serverError, setServerError] = useState('');
  const [registerUser, { isLoading: registering }] = useRegisterMutation();
  const [login, { isLoading: loggingIn }] = useLoginMutation();
  const { register, handleSubmit, watch, formState: { errors } } = useForm<RegisterSchema>({
    resolver: classValidatorResolver(RegisterSchema),
    defaultValues: { firstName: '', lastName: '', email: '', password: '', confirm: '' },
  });
  const password = watch('password');
  const confirm = watch('confirm');

  async function onSubmit(v: RegisterSchema) {
    setServerError('');
    try {
      const email = v.email.trim();
      await registerUser({ email, password: v.password, firstName: v.firstName.trim(), lastName: v.lastName?.trim() || undefined }).unwrap();
      const res = await login({ email, password: v.password }).unwrap();
      saveSession(res.accessToken, res.refreshToken, res.user);
      router.push(safeNext(sp.get('next')) ?? '/dashboard');
    } catch (err) {
      setServerError(getErrorMessage(err));
    }
  }

  const hydrated = useHydrated();
  const loading = registering || loggingIn;
  return (
    <AuthShell title="Sign up and start learning" footer={<>Already have an account? <Link href="/login" className="text-primary font-bold hover:underline">Log in</Link></>}>
      <GoogleSignInButton />
      <Divider>or sign up with email</Divider>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="fn" className="label">First name</label>
            <input id="fn" maxLength={60} autoComplete="given-name" className="input" {...register('firstName')} />
            <FieldError message={errors.firstName?.message} />
          </div>
          <div>
            <label htmlFor="ln" className="label">Last name</label>
            <input id="ln" maxLength={60} autoComplete="family-name" className="input" {...register('lastName')} />
          </div>
        </div>
        <div>
          <label htmlFor="em" className="label">Email</label>
          <input id="em" type="email" autoComplete="email" className="input" {...register('email')} />
          <FieldError message={errors.email?.message} />
        </div>
        <div>
          <label htmlFor="pw" className="label">Password</label>
          <PasswordInput id="pw" autoComplete="new-password" {...register('password')} />
          {password && (
            <ul className="grid grid-cols-2 gap-x-3 gap-y-1 mt-2 text-xs">
              {evaluatePassword(password).map(([label, ok]) => <li key={label} className={`flex items-center gap-1.5 ${ok ? 'text-success' : 'text-ink-muted'}`}><Icon name={ok ? 'checkCircle' : 'info'} size={13} />{label}</li>)}
            </ul>
          )}
        </div>
        <div>
          <label htmlFor="pw2" className="label">Confirm password</label>
          <PasswordInput id="pw2" autoComplete="new-password" {...register('confirm')} />
          {confirm && errors.confirm ? <FieldError message={errors.confirm.message} /> : null}
        </div>
        {serverError && <p role="alert" className="flex items-start gap-2 text-sm text-error bg-red-50 border border-red-200 p-3"><Icon name="alert" size={16} className="mt-0.5 shrink-0" />{serverError}</p>}
        <button disabled={loading || !hydrated} className="btn-primary w-full py-3 text-base">{loading ? <Spinner size={18} /> : 'Sign up'}</button>
      </form>
    </AuthShell>
  );
}
