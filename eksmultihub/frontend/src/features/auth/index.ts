// Public API of the auth feature — other features and routes import from here, never from its internals.
export { useAuth } from './hooks/use-auth';
export { useRequireAuth } from './hooks/use-require-auth';
export { useLogout } from './hooks/use-logout';
export { AuthBootstrap } from './components/auth-bootstrap';
export { AuthCallback } from './components/auth-callback';
export { BecomeInstructorPage } from './components/become-instructor-page';
export { EmailVerifyModal } from './components/email-verify-modal';
export { LoginForm } from './components/login-form';
export { RegisterForm } from './components/register-form';
export { AuthShell, Divider, FieldError, PasswordInput } from './components/auth-shell';
export { GoogleSignInButton } from './components/google-sign-in-button';
export { authApi, useGetMeQuery, useLazyGetMeQuery } from './api/auth-api';
export { clearSession, getCurrentUser, getRefreshToken, refreshSession, saveSession, updateStoredUser } from './services/session.service';
export { safeNext } from './utils/safe-next';
export type { AuthTokens, LoginRequest, RegisterRequest } from './types/auth.types';
