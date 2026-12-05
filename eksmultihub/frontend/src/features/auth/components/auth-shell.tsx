'use client';
import Link from 'next/link';
import { forwardRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { Icon } from '@/shared/components/ui';

/** Split-screen auth layout: brand panel + form (Udemy-style). */
export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer: ReactNode }) {
  return (
    <div className="grid lg:grid-cols-2 min-h-[calc(100vh-72px)]">
      <div className="hidden lg:flex bg-primary text-white flex-col justify-center px-16 xl:px-24 gap-8">
        <Link href="/" className="flex items-center gap-2 w-fit">
          <span className="w-10 h-10 bg-white text-primary inline-flex items-center justify-center font-bold text-lg">M</span>
          <span className="text-2xl font-bold">MultiHub</span>
        </Link>
        <h2 className="text-4xl font-bold tracking-tight leading-tight">Skills that move your career forward.</h2>
        <ul className="space-y-4 text-white/90">
          {['Learn at your own pace, on any device', 'Track progress lesson by lesson', 'Courses from reviewed, expert instructors'].map((t) => (
            <li key={t} className="flex items-center gap-3"><Icon name="checkCircle" size={22} />{t}</li>
          ))}
        </ul>
      </div>
      <div className="flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-[400px]">
          <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
          {subtitle && <p className="text-ink-muted mt-2">{subtitle}</p>}
          <div className="mt-8">{children}</div>
          <div className="border-t border-border mt-8 pt-5 text-center text-sm">{footer}</div>
        </div>
      </div>
    </div>
  );
}

export function Divider({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 my-5 text-xs text-ink-muted">
      <div className="flex-1 border-t border-border" />{children}<div className="flex-1 border-t border-border" />
    </div>
  );
}

/** Password field with a show/hide toggle. A forwardRef input so it plugs straight into React Hook Form's `register()`. */
export const PasswordInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function PasswordInput({ className = '', ...rest }, ref) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input ref={ref} type={show ? 'text' : 'password'} {...rest} className={`input pr-16 ${className}`} />
      <button type="button" onClick={() => setShow(!show)} className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-primary hover:underline" aria-label={show ? 'Hide password' : 'Show password'}>
        {show ? 'Hide' : 'Show'}
      </button>
    </div>
  );
});

export function FieldError({ message }: { message?: string }) {
  return message ? <p role="alert" className="text-xs text-error mt-1">{message}</p> : null;
}
