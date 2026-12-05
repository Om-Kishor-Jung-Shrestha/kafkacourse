import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { renderWithProviders, testUser } from '@/shared/test-utils/render';
import { PasswordTab } from '../components/password-tab';

const API = 'http://api.test';
const session = { accessToken: 'a', refreshToken: 'r', user: { id: 'u1', email: 'u1@x.test', role: 'USER', hasPassword: true } };
beforeEach(() => localStorage.clear());

describe('PasswordTab — account WITHOUT a password (created with Google)', () => {
  const setup = (onChanged = jest.fn()) => ({ onChanged, ...renderWithProviders(<PasswordTab user={{ hasPassword: false }} onChanged={onChanged} />, { user: testUser() }) });

  it('shows "Set password" with NO current-password field', () => {
    setup();
    expect(screen.getByTestId('set-password-form')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /set a password/i })).toBeInTheDocument();
    expect(screen.queryByLabelText(/current password/i)).not.toBeInTheDocument();
    expect(screen.queryByTestId('change-password-form')).not.toBeInTheDocument();
  });

  it('POSTs to /password/set, stores the new session and tells the parent to refresh', async () => {
    let body: any;
    server.use(http.post(`${API}/api/auth/password/set`, async ({ request }) => { body = await request.json(); return HttpResponse.json(session, { status: 201 }); }));
    const { onChanged } = setup();
    await userEvent.type(screen.getByLabelText('New password'), 'GoodPassw0rd');
    await userEvent.type(screen.getByLabelText('Confirm new password'), 'GoodPassw0rd');
    await userEvent.click(screen.getByRole('button', { name: 'Set password' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(body).toEqual({ newPassword: 'GoodPassw0rd', confirmPassword: 'GoodPassw0rd' });
    expect(localStorage.getItem('accessToken') ?? localStorage.getItem('access_token')).toBeTruthy();
    expect(await screen.findByText(/Password set/)).toBeInTheDocument();
  });

  it('blocks a mismatched confirmation and a weak password without calling the API', async () => {
    const called = jest.fn();
    server.use(http.post(`${API}/api/auth/password/set`, () => { called(); return HttpResponse.json(session); }));
    setup();
    await userEvent.type(screen.getByLabelText('New password'), 'GoodPassw0rd');
    await userEvent.type(screen.getByLabelText('Confirm new password'), 'Different1');
    expect(screen.getByText('Passwords do not match.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Set password' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Passwords do not match.');
    await userEvent.clear(screen.getByLabelText('New password'));
    await userEvent.type(screen.getByLabelText('New password'), 'weak');
    await userEvent.clear(screen.getByLabelText('Confirm new password'));
    await userEvent.type(screen.getByLabelText('Confirm new password'), 'weak');
    await userEvent.click(screen.getByRole('button', { name: 'Set password' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Choose a stronger password.');
    expect(called).not.toHaveBeenCalled();
  });

  it('shows the server error (e.g. a password already exists)', async () => {
    server.use(http.post(`${API}/api/auth/password/set`, () => HttpResponse.json({ message: 'This account already has a password — use "Change password" instead' }, { status: 409 })));
    setup();
    await userEvent.type(screen.getByLabelText('New password'), 'GoodPassw0rd');
    await userEvent.type(screen.getByLabelText('Confirm new password'), 'GoodPassw0rd');
    await userEvent.click(screen.getByRole('button', { name: 'Set password' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/already has a password/);
  });
});

describe('PasswordTab — account WITH a password', () => {
  const setup = () => renderWithProviders(<PasswordTab user={{ hasPassword: true }} onChanged={jest.fn()} />, { user: testUser() });

  it('shows "Change password" with the current-password field and never the set form', () => {
    setup();
    expect(screen.getByTestId('change-password-form')).toBeInTheDocument();
    expect(screen.getByLabelText('Current password')).toBeInTheDocument();
    expect(screen.queryByTestId('set-password-form')).not.toBeInTheDocument();
  });

  it('PATCHes /password with the current and new password', async () => {
    let body: any;
    server.use(http.patch(`${API}/api/auth/password`, async ({ request }) => { body = await request.json(); return HttpResponse.json(session); }));
    setup();
    await userEvent.type(screen.getByLabelText('Current password'), 'Original1!');
    await userEvent.type(screen.getByLabelText('New password'), 'GoodPassw0rd');
    await userEvent.type(screen.getByLabelText('Confirm new password'), 'GoodPassw0rd');
    await userEvent.click(screen.getByRole('button', { name: 'Change password' }));
    expect(await screen.findByText(/Password changed/)).toBeInTheDocument();
    expect(body).toEqual({ currentPassword: 'Original1!', newPassword: 'GoodPassw0rd' });
  });

  it('shows "Current password is incorrect" from the API', async () => {
    server.use(http.patch(`${API}/api/auth/password`, () => HttpResponse.json({ message: 'Current password is incorrect' }, { status: 400 })));
    setup();
    await userEvent.type(screen.getByLabelText('Current password'), 'nope');
    await userEvent.type(screen.getByLabelText('New password'), 'GoodPassw0rd');
    await userEvent.type(screen.getByLabelText('Confirm new password'), 'GoodPassw0rd');
    await userEvent.click(screen.getByRole('button', { name: 'Change password' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Current password is incorrect');
  });
});
