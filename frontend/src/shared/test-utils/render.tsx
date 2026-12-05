import { render, renderHook, type RenderOptions } from '@testing-library/react';
import type { ReactElement } from 'react';
import { Provider } from 'react-redux';
import { ToastProvider } from '@/shared/components/feedback';
import type { AuthUser } from '@/shared/types/user.types';
import { makeStore, type RootState } from '@/store';
import { sessionLoaded } from '@/store/slices/auth.slice';

export const testUser = (over: Partial<AuthUser> = {}): AuthUser => ({ id: 'u1', email: 'u1@x.test', firstName: 'Ada', lastName: 'Lovelace', role: 'USER', ...over });

export interface RenderWithProvidersOptions extends Omit<RenderOptions, 'wrapper'> {
  /** Signed-in user placed in the store (`null` = signed out, still "ready"). Default: signed out. */
  user?: AuthUser | null;
  preloadedState?: Partial<RootState>;
}

/** Renders with a FRESH Redux store (+ RTK Query cache) and toasts, so tests never share state. */
export function renderWithProviders(ui: ReactElement, { user = null, preloadedState, ...options }: RenderWithProvidersOptions = {}) {
  const store = makeStore(preloadedState);
  store.dispatch(sessionLoaded(user));
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <Provider store={store}><ToastProvider>{children}</ToastProvider></Provider>
  );
  return { store, ...render(ui, { wrapper: Wrapper, ...options }) };
}

/** Standard `next/navigation` mock values. Use inside `jest.mock('next/navigation', ...)` factories (prefix variables with `mock`). */
export const makeRouterMock = () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn(), prefetch: jest.fn(), refresh: jest.fn() });

/** `renderHook` with the same providers (fresh store + toasts). Toast messages appear in `screen`. */
export function renderHookWithProviders<Result>(hook: () => Result, { user = null, preloadedState }: Pick<RenderWithProvidersOptions, 'user' | 'preloadedState'> = {}) {
  const store = makeStore(preloadedState);
  store.dispatch(sessionLoaded(user));
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <Provider store={store}><ToastProvider>{children}</ToastProvider></Provider>
  );
  return { store, ...renderHook(hook, { wrapper: Wrapper }) };
}
