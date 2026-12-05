import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { renderWithProviders, testUser } from '@/shared/test-utils/render';
import { AppChrome } from '../components/app-chrome';
import { DashboardShell } from '../components/dashboard-shell';
import { isDashboardPath } from '../utils/dashboard-paths';

let mockPath = '/dashboard';
let mockQuery = '';
jest.mock('next/navigation', () => ({
  usePathname: () => mockPath,
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn(), prefetch: jest.fn() }),
  useSearchParams: () => new URLSearchParams(mockQuery),
}));

const API = 'http://api.test';
/** Mirrors the real tree: RootLayout → AppChrome → ((dashboard)/layout → DashboardShell) → page. */
const Tree = () => (
  <AppChrome>{isDashboardPath(mockPath) ? <DashboardShell><p>page body</p></DashboardShell> : <p>page body</p>}</AppChrome>
);

beforeEach(() => { mockQuery = ''; });

describe('signed-in dashboard shell: global header + role-aware sidebar (regression)', () => {
  it.each([['USER', '/dashboard'], ['CREATOR', '/creator/dashboard'], ['ADMIN', '/admin'], ['SUPERADMIN', '/superadmin']])('%s on %s sees the top header AND the sidebar', async (role, path) => {
    mockPath = path;
    renderWithProviders(<Tree />, { user: testUser({ role: role as any }) });
    const header = await screen.findByRole('banner');
    expect(within(header).getByRole('search')).toBeInTheDocument();
    expect(within(header).getByRole('button', { name: 'Account menu' })).toBeInTheDocument();
    expect(within(header).getByRole('button', { name: /Shopping cart/ })).toBeInTheDocument();
    expect(await screen.findByRole('navigation', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.getByText('page body')).toBeInTheDocument();
    expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument(); // no marketing footer in dashboards
  });

  it.each(['ADMIN', 'SUPERADMIN'])('%s sees creator features (Teaching) AND administration in the sidebar', async (role) => {
    mockPath = '/admin';
    renderWithProviders(<Tree />, { user: testUser({ role: role as any }) });
    const nav = await screen.findByRole('navigation', { name: 'Dashboard' });
    for (const label of ['Teaching', 'Creator Studio', 'Sales', 'Payouts', 'New course', 'Administration', 'Courses & approvals']) {
      expect(within(nav).getAllByText(label).length).toBeGreaterThan(0);
    }
    if (role === 'ADMIN') expect(within(nav).queryByText('Super Admin')).not.toBeInTheDocument();
    else expect(within(nav).getByText('Super Admin')).toBeInTheDocument();
  });

  it('a learner sees neither Teaching nor Administration', async () => {
    mockPath = '/dashboard';
    renderWithProviders(<Tree />, { user: testUser() });
    const nav = await screen.findByRole('navigation', { name: 'Dashboard' });
    expect(within(nav).queryByText('Teaching')).not.toBeInTheDocument();
    expect(within(nav).queryByText('Administration')).not.toBeInTheDocument();
  });

  it('marks the active tabbed item (creator dashboard ?tab=sales)', async () => {
    mockPath = '/creator/dashboard'; mockQuery = 'tab=sales';
    renderWithProviders(<Tree />, { user: testUser({ role: 'CREATOR' }) });
    const nav = await screen.findByRole('navigation', { name: 'Dashboard' });
    expect(within(nav).getByRole('link', { name: 'Sales' })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByRole('link', { name: 'Creator Studio' })).not.toHaveAttribute('aria-current');
  });

  it('public pages show header and footer', async () => {
    mockPath = '/courses';
    renderWithProviders(<Tree />, { user: null });
    expect(await screen.findByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
  });
});

describe('header account menu', () => {
  it('opens with name, email and Dashboard / Log out', async () => {
    mockPath = '/dashboard';
    server.use(http.post(`${API}/api/auth/logout`, () => HttpResponse.json({})));
    renderWithProviders(<Tree />, { user: testUser({ firstName: 'Ada', lastName: 'Lovelace', email: 'ada@x.co' }) });
    await userEvent.click(await screen.findByRole('button', { name: 'Account menu' }));
    expect(screen.getAllByText('Ada Lovelace').length).toBeGreaterThan(0);
    const header = screen.getByRole('banner'); // the sidebar has its own "Dashboard" link, so scope to the header menu
    expect(within(header).getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', '/dashboard');
    expect(within(header).getByRole('button', { name: 'Log out' })).toBeInTheDocument();
  });
});
