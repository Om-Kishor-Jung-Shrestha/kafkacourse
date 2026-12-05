import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { renderWithProviders, testUser } from '@/shared/test-utils/render';
import { CreatorDashboardPage } from '../components/creator-dashboard-page';

const mockReplace = jest.fn();
let mockTab: string | null = null;
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: mockReplace, prefetch: jest.fn() }),
  usePathname: () => '/creator/dashboard',
  useSearchParams: () => new URLSearchParams(mockTab ? `tab=${mockTab}` : ''),
}));

const API = 'http://api.test';
const ANALYTICS = { totalCourses: 2, publishedCourses: 1, totalEnrollments: 7, totalRevenueCents: 50000, earningsCents: 35000, commissionPercent: 30, averageRating: 4.5, reviewCount: 3, pendingPayoutCents: 1000, revenueByMonth: [], topCourses: [{ id: 'c1', title: 'Top Course', enrollments: 5, revenueCents: 40000 }] };

beforeEach(() => {
  mockTab = null; mockReplace.mockClear();
  server.use(
    http.get(`${API}/api/analytics/creator`, () => HttpResponse.json(ANALYTICS)),
    http.get(`${API}/api/courses/mine/list`, () => HttpResponse.json([{ id: 'c1', slug: 's', title: 'My first course', status: 'DRAFT', priceCents: 0, createdAt: '2026-01-01T00:00:00Z', sections: [] }])),
    http.get(`${API}/api/analytics/creator/sales`, () => HttpResponse.json({ commissionPercent: 30, sales: [{ id: 's1', paidAt: '2026-02-01T00:00:00Z', courseTitle: 'Top Course', buyer: 'Bob', amountCents: 1000, creatorShareCents: 700, status: 'COMPLETED' }] })),
    http.get(`${API}/api/payouts/me`, () => HttpResponse.json([{ id: 'p1', status: 'PENDING', amountCents: 5000, requestedAt: '2026-02-02T00:00:00Z' }])),
  );
});
const render = () => renderWithProviders(<CreatorDashboardPage />, { user: testUser({ role: 'CREATOR' }) });

describe('CreatorDashboardPage', () => {
  it('shows the headline stats above three tabs, with General Courses selected by default', async () => {
    render();
    expect(await screen.findByText('Your earnings')).toBeInTheDocument();
    const tabs = screen.getAllByRole('tab').map((t) => t.textContent);
    expect(tabs).toEqual(['General Courses', 'Sales', 'Payouts']);
    expect(screen.getByRole('tab', { name: 'General Courses' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByRole('table', { name: 'My courses' })).toBeInTheDocument();
  });

  it('switching a tab updates the URL with client-side navigation (no full page reload)', async () => {
    render();
    await userEvent.click(await screen.findByRole('tab', { name: 'Sales' }));
    expect(mockReplace).toHaveBeenCalledWith('/creator/dashboard?tab=sales', { scroll: false });
  });

  it('?tab=sales renders the Sales tab: top courses and the recent-sales table', async () => {
    mockTab = 'sales'; render();
    expect(await screen.findByRole('table', { name: 'Recent sales' })).toBeInTheDocument();
    expect(within(screen.getByRole('table', { name: 'Recent sales' })).getByText('Bob')).toBeInTheDocument();
    expect(screen.getByText('Top courses')).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'My courses' })).not.toBeInTheDocument();
  });

  it('?tab=payouts renders the Payouts tab; a pending payout disables a second request', async () => {
    mockTab = 'payouts'; render();
    expect(await screen.findByRole('table', { name: 'Payout requests' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Request payout' })).toBeDisabled();
  });

  it('an unknown ?tab= falls back to General Courses', async () => {
    mockTab = 'nope'; render();
    expect(await screen.findByRole('table', { name: 'My courses' })).toBeInTheDocument();
  });

  it('a plain learner sees "Creator access required"', async () => {
    renderWithProviders(<CreatorDashboardPage />, { user: testUser({ role: 'USER' }) });
    expect(await screen.findByText('Creator access required')).toBeInTheDocument();
  });
});
