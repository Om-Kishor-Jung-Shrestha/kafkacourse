'use client';

import { AuthBootstrap } from '@/features/auth';
import { useHydrateCoupon } from '@/features/payments';
import { ToastProvider } from '@/shared/components/feedback';
import { StoreProvider } from '@/store/provider';

function Hydrate() {
  useHydrateCoupon();
  return null;
}

/** Every app-wide provider, in one place: Redux store (incl. RTK Query) → auth bootstrap → toasts. */
export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <StoreProvider>
      <AuthBootstrap />
      <Hydrate />
      <ToastProvider>{children}</ToastProvider>
    </StoreProvider>
  );
}
