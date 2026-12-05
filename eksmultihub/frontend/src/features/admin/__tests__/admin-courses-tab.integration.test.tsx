import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { renderWithProviders, testUser } from '@/shared/test-utils/render';
import { AdminCoursesTab } from '../components/admin-courses-tab';
import { parseAdminTab } from '../hooks/use-admin-tab';

const API = 'http://api.test';
const pending = [{ id: 'p1', title: 'Needs review', slug: 'needs-review', priceCents: 0, category: 'programming', description: 'About', creator: { firstName: 'C', lastName: 'R', email: 'c@x.co' }, sections: [], createdAt: '2026-01-01T00:00:00Z' }];
const all = [
  { id: 'a1', category: 'programming', title: 'Live course', slug: 'live', status: 'PUBLISHED', thumbnailUrl: null, priceCents: 999, createdAt: '2026-01-01T00:00:00Z', publishedAt: null, enrollments: 4, creatorName: 'Jane Creator' },
  { id: 'a2', category: 'design', title: 'Secret draft', slug: 'secret', status: 'DRAFT', thumbnailUrl: null, priceCents: 0, createdAt: '2026-01-02T00:00:00Z', publishedAt: null, enrollments: 0, creatorName: 'Joe Creator' },
];
beforeEach(() => server.use(
  http.get(`${API}/api/admin/courses/pending`, () => HttpResponse.json(pending)),
  http.get(`${API}/api/admin/courses`, () => HttpResponse.json(all)),
));

describe('AdminCoursesTab', () => {
  it('the review queue offers a Preview into the course player', async () => {
    renderWithProviders(<AdminCoursesTab />, { user: testUser({ role: 'ADMIN' }) });
    expect(await screen.findByText('Needs review')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Preview course/ })).toHaveAttribute('href', '/preview/p1');
  });

  it('"All courses" lists every course in any status, each previewable', async () => {
    renderWithProviders(<AdminCoursesTab />, { user: testUser({ role: 'ADMIN' }) });
    await userEvent.click(await screen.findByRole('tab', { name: 'All courses' }));
    const table = await screen.findByRole('table', { name: 'All courses' });
    const draftRow = within(table).getByRole('row', { name: /Secret draft/ });
    expect(within(draftRow).getByText('Draft')).toBeInTheDocument();
    expect(within(draftRow).getByRole('link', { name: 'Preview Secret draft' })).toHaveAttribute('href', '/preview/a2');
    expect(within(within(table).getByRole('row', { name: /Live course/ })).getByRole('link', { name: /Page/ })).toHaveAttribute('href', '/courses/live');
  });
});

describe('parseAdminTab', () => {
  it.each([['users', 'users'], ['courses', 'courses'], ['nope', 'overview'], [null, 'overview']])('%p → %s', (v, out) => expect(parseAdminTab(v as string)).toBe(out));
});
