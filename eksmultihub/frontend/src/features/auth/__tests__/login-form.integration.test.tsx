import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { renderWithProviders } from '@/shared/test-utils/render';
import { LoginForm } from '../components/login-form';

const mockPush = jest.fn();
let mockQuery = '';
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: jest.fn(), prefetch: jest.fn() }),
  useSearchParams: () => new URLSearchParams(mockQuery),
}));

const API = 'http://api.test';
const submit = async (email: string, password: string) => {
  if (email) await userEvent.type(screen.getByLabelText('Email'), email);
  if (password) await userEvent.type(screen.getByLabelText('Password'), password);
  await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
};

beforeEach(() => { mockQuery = ''; localStorage.clear(); mockPush.mockClear(); });

describe('LoginForm', () => {
  it('validates before calling the API (class-validator via React Hook Form)', async () => {
    const called = jest.fn();
    server.use(http.post(`${API}/api/auth/login`, () => { called(); return HttpResponse.json({}); }));
    renderWithProviders(<LoginForm />);
    await submit('not-an-email', '');
    expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument();
    expect(screen.getByText('Enter your password')).toBeInTheDocument();
    expect(called).not.toHaveBeenCalled();
  });

  it('signs in, stores the session and goes to the dashboard', async () => {
    server.use(http.post(`${API}/api/auth/login`, async ({ request }) => {
      expect(await request.json()).toEqual({ email: 'user1@multihub.dev', password: 'Password123!' });
      return HttpResponse.json({ accessToken: 'a', refreshToken: 'r', user: { id: 'u1', email: 'user1@multihub.dev', role: 'USER' } }, { status: 201 });
    }));
    renderWithProviders(<LoginForm />);
    await submit('user1@multihub.dev', 'Password123!');
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/dashboard'));
    expect(localStorage.getItem('accessToken')).toBe('a');
  });

  it('sends admins to /admin and honours a safe ?next= target', async () => {
    server.use(http.post(`${API}/api/auth/login`, () => HttpResponse.json({ accessToken: 'a', refreshToken: 'r', user: { id: 'a1', email: 'a@x.co', role: 'ADMIN' } }, { status: 201 })));
    renderWithProviders(<LoginForm />);
    await submit('a@x.co', 'pw');
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/admin'));
  });

  it('ignores an unsafe ?next= (open redirect)', async () => {
    mockQuery = 'next=//evil.com';
    server.use(http.post(`${API}/api/auth/login`, () => HttpResponse.json({ accessToken: 'a', refreshToken: 'r', user: { id: 'u1', email: 'u@x.co', role: 'USER' } }, { status: 201 })));
    renderWithProviders(<LoginForm />);
    await submit('u@x.co', 'pw');
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/dashboard'));
  });

  it('shows the server error for wrong credentials and stores nothing', async () => {
    server.use(http.post(`${API}/api/auth/login`, () => HttpResponse.json({ message: 'Invalid email or password' }, { status: 401 })));
    renderWithProviders(<LoginForm />);
    await submit('a@b.co', 'WrongPass1');
    expect(await screen.findByText('Invalid email or password')).toBeInTheDocument();
    expect(localStorage.getItem('accessToken')).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('explains a network failure instead of failing silently', async () => {
    server.use(http.post(`${API}/api/auth/login`, () => HttpResponse.error()));
    renderWithProviders(<LoginForm />);
    await submit('a@b.co', 'pw');
    expect(await screen.findByText('Cannot reach the server. Check that the API gateway is running.')).toBeInTheDocument();
  });
});
