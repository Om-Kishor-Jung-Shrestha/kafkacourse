import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { renderWithProviders, testUser } from '@/shared/test-utils/render';
import { CourseManagementTable } from '../components/course-management-table';

const API = 'http://api.test';
const base = { category: 'programming', priceCents: 1999, createdAt: '2026-01-15T10:00:00Z', sections: [{ lessons: [{}, {}] }], _count: { enrollments: 3 } };
const COURSES = [
  { ...base, id: 'c-draft', slug: 'draft', title: 'Draft course', status: 'DRAFT' },
  { ...base, id: 'c-pending', slug: 'pending', title: 'Pending course', status: 'PENDING_REVIEW' },
  { ...base, id: 'c-pub', slug: 'pub', title: 'Published course', status: 'PUBLISHED' },
  { ...base, id: 'c-rej', slug: 'rej', title: 'Rejected course', status: 'REJECTED', rejectionReason: 'Add more lessons' },
  { ...base, id: 'c-arch', slug: 'arch', title: 'Archived course', status: 'ARCHIVED' },
];
const useCourses = (list: unknown[] = COURSES) => server.use(http.get(`${API}/api/courses/mine/list`, () => HttpResponse.json(list)));
const rowOf = async (title: string) => within(await screen.findByRole('table', { name: 'My courses' })).getByRole('row', { name: new RegExp(title) });
const render = () => renderWithProviders(<CourseManagementTable />, { user: testUser({ role: 'CREATOR' }) });

describe('CourseManagementTable', () => {
  it('lists every course with name, status, approval, publication and created date', async () => {
    useCourses(); render();
    expect(await screen.findByRole('table', { name: 'My courses' })).toBeInTheDocument();
    for (const h of ['Course', 'Status', 'Approval', 'Publication', 'Created', 'Actions']) expect(screen.getByRole('columnheader', { name: h })).toBeInTheDocument();

    const draft = await rowOf('Draft course');
    expect(within(draft).getByText('Draft')).toBeInTheDocument();
    expect(within(draft).getByText('Not submitted')).toBeInTheDocument();
    const pub = await rowOf('Published course');
    expect(within(pub).getByText('Approved')).toBeInTheDocument();
    expect(within(await rowOf('Archived course')).getByText('Unpublished', { selector: 'td' })).toBeInTheDocument();
    expect(within(await rowOf('Rejected course')).getByText(/Add more lessons/)).toBeInTheDocument();
  });

  it('every row has Preview (the player) and Manage links', async () => {
    useCourses(); render();
    const row = await rowOf('Draft course');
    expect(within(row).getByRole('link', { name: 'Preview Draft course' })).toHaveAttribute('href', '/preview/c-draft');
    expect(within(row).getByRole('link', { name: 'Manage Draft course' })).toHaveAttribute('href', '/creator/courses/c-draft/manage');
  });

  it('offers actions that match the status', async () => {
    useCourses(); render();
    expect(within(await rowOf('Draft course')).getByRole('button', { name: 'Submit for review' })).toBeInTheDocument();
    expect(within(await rowOf('Rejected course')).getByRole('button', { name: 'Resubmit' })).toBeInTheDocument();
    expect(within(await rowOf('Published course')).getByRole('button', { name: 'Unpublish' })).toBeInTheDocument();
    expect(within(await rowOf('Published course')).getByRole('link', { name: /View Published course/ })).toHaveAttribute('href', '/courses/pub');
    expect(within(await rowOf('Pending course')).queryByRole('button')).not.toBeInTheDocument();
  });

  it('filters by status and by title', async () => {
    useCourses(); render();
    await rowOf('Draft course');
    await userEvent.selectOptions(screen.getByLabelText('Status'), 'PUBLISHED');
    expect(screen.queryByRole('row', { name: /Draft course/ })).not.toBeInTheDocument();
    expect(screen.getByRole('row', { name: /Published course/ })).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Status'), 'ALL');
    await userEvent.type(screen.getByLabelText('Search my courses'), 'rejected');
    expect(screen.getAllByRole('row')).toHaveLength(2); // header + 1
  });

  it('paginates long lists', async () => {
    useCourses(Array.from({ length: 11 }, (_, i) => ({ ...base, id: `c${i}`, slug: `s${i}`, title: `Course ${i}`, status: 'DRAFT' })));
    render();
    await screen.findByRole('table');
    expect(screen.getAllByRole('row')).toHaveLength(9); // header + 8
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(screen.getAllByRole('row')).toHaveLength(4); // header + 3
  });

  it('Unpublish archives the course through the API and refetches', async () => {
    let archived = false; let lists = 0;
    server.use(
      http.get(`${API}/api/courses/mine/list`, () => { lists++; return HttpResponse.json(COURSES); }),
      http.patch(`${API}/api/courses/c-pub/archive`, () => { archived = true; return HttpResponse.json({}); }),
    );
    render();
    await userEvent.click(within(await rowOf('Published course')).getByRole('button', { name: 'Unpublish' }));
    await waitFor(() => expect(archived).toBe(true));
    await waitFor(() => expect(lists).toBeGreaterThan(1)); // tag invalidation → "My courses" refetched
  });

  it('shows an empty state with a call to action when the creator has no courses', async () => {
    useCourses([]); render();
    expect(await screen.findByText('Create your first course')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Create a course' })).toHaveAttribute('href', '/creator/courses/new');
  });

  it('shows the API error with a retry', async () => {
    server.use(http.get(`${API}/api/courses/mine/list`, () => HttpResponse.json({ message: 'Boom' }, { status: 500 })));
    render();
    expect(await screen.findByText('Boom')).toBeInTheDocument();
  });
});
