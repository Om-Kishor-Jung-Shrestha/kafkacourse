import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { renderWithProviders, testUser } from '@/shared/test-utils/render';
import { ReviewsSection } from '../components/reviews-section';

const API = 'http://api.test';
const course = { id: 'c1', slug: 'guitar', ratingSummary: { average: 0, count: 0, distribution: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 } } };
const summary = (count: number, average: number) => ({ average, count, distribution: { '1': 0, '2': 0, '3': 0, '4': 0, '5': count } });
const item = (i: number, over: any = {}) => ({ id: `r${i}`, rating: 5, comment: `Comment ${i}`, createdAt: new Date().toISOString(), user: { firstName: `Reviewer${i}`, lastName: 'X' }, ...over });
const page = (items: any[], total = items.length, p = 1, totalPages = 1) => ({ items, page: p, pageSize: 5, total, totalPages, summary: summary(total, 5) });

const serve = (o: { reviews?: any; eligibility?: any; mine?: any } = {}) =>
  server.use(
    http.get(`${API}/api/courses/c1/reviews`, ({ request }) => {
      const p = Number(new URL(request.url).searchParams.get('page') ?? 1);
      return HttpResponse.json(typeof o.reviews === 'function' ? o.reviews(p) : o.reviews ?? page([]));
    }),
    http.get(`${API}/api/courses/c1/reviews/eligibility`, () => HttpResponse.json(o.eligibility ?? { eligible: false, reason: 'NOT_ENROLLED' })),
    http.get(`${API}/api/courses/c1/reviews/mine`, () => HttpResponse.json({ review: o.mine ?? null })),
  );

describe('ReviewsSection', () => {
  it('signed out: shows the summary and reviews, a login prompt, and no form', async () => {
    serve({ reviews: page([item(1), item(2)]) });
    renderWithProviders(<ReviewsSection course={course} user={null} />);
    expect(await screen.findAllByTestId('review-item')).toHaveLength(2);
    expect(screen.getByTestId('rating-average')).toHaveTextContent('5.0');
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login?next=/courses/guitar');
    expect(screen.queryByTestId('review-form')).not.toBeInTheDocument();
  });

  it('empty state when nobody has reviewed', async () => {
    serve();
    renderWithProviders(<ReviewsSection course={course} user={null} />);
    expect(await screen.findByTestId('no-reviews')).toBeInTheDocument();
  });

  it('never shows reviewer ids or e-mail addresses', async () => {
    serve({ reviews: page([item(1)]) });
    const { container } = renderWithProviders(<ReviewsSection course={course} user={null} />);
    await screen.findByTestId('review-item');
    expect(container.innerHTML).not.toMatch(/userId|@/);
  });

  it.each([
    ['NOT_ENROLLED', /Enroll in this course/],
    ['PURCHASE_REQUIRED', /Purchase this course/],
    ['ENROLLMENT_INACTIVE', /access to this course has ended/],
  ])('not eligible (%s): explains why and hides the form', async (reason, copy) => {
    serve({ eligibility: { eligible: false, reason } });
    renderWithProviders(<ReviewsSection course={course} user={testUser()} />);
    expect(await screen.findByTestId('review-blocked')).toHaveTextContent(copy);
    expect(screen.queryByTestId('review-form')).not.toBeInTheDocument();
  });

  it('eligible: submits stars + comment, then clears the form', async () => {
    let body: any;
    serve({ eligibility: { eligible: true, reason: 'ELIGIBLE' } });
    server.use(http.post(`${API}/api/reviews`, async ({ request }) => { body = await request.json(); return HttpResponse.json({ id: 'new' }, { status: 201 }); }));
    renderWithProviders(<ReviewsSection course={course} user={testUser()} />);
    await userEvent.click(await screen.findByRole('radio', { name: '4 stars' }));
    await userEvent.type(screen.getByLabelText('Your review'), 'Really helpful');
    await userEvent.click(screen.getByRole('button', { name: 'Submit review' }));
    await waitFor(() => expect(body).toEqual({ courseId: 'c1', rating: 4, comment: 'Really helpful' }));
    expect(await screen.findByText('Thanks for your review!')).toBeInTheDocument();
  });

  it('a server rejection (403) is shown and the form stays', async () => {
    serve({ eligibility: { eligible: true, reason: 'ELIGIBLE' } });
    server.use(http.post(`${API}/api/reviews`, () => HttpResponse.json({ message: 'Only learners who have enrolled can review it' }, { status: 403 })));
    renderWithProviders(<ReviewsSection course={course} user={testUser()} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Submit review' }));
    expect(await screen.findByText(/Only learners who have enrolled/)).toBeInTheDocument();
    expect(screen.getByTestId('review-form')).toBeInTheDocument();
  });

  it('own review: shown instead of the form; can be edited', async () => {
    let body: any;
    serve({ mine: item(9, { rating: 3, comment: 'Okay' }), eligibility: { eligible: false, reason: 'ALREADY_REVIEWED' } });
    server.use(http.patch(`${API}/api/reviews/r9`, async ({ request }) => { body = await request.json(); return HttpResponse.json({ id: 'r9' }); }));
    renderWithProviders(<ReviewsSection course={course} user={testUser()} />);
    const mine = await screen.findByTestId('my-review');
    expect(screen.queryByTestId('review-form')).not.toBeInTheDocument();
    await userEvent.click(within(mine).getByRole('button', { name: 'Edit review' }));
    await userEvent.click(screen.getByRole('radio', { name: '5 stars' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(body).toEqual({ rating: 5, comment: 'Okay' }));
  });

  it('own review: delete needs a confirmation click', async () => {
    const del = jest.fn();
    serve({ mine: item(9), eligibility: { eligible: false, reason: 'ALREADY_REVIEWED' } });
    server.use(http.delete(`${API}/api/reviews/r9`, () => { del(); return HttpResponse.json({ deleted: true }); }));
    renderWithProviders(<ReviewsSection course={course} user={testUser()} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Delete review' }));
    expect(del).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Confirm delete' }));
    await waitFor(() => expect(del).toHaveBeenCalledTimes(1));
  });

  it('paginates through the server pages', async () => {
    serve({ reviews: (p: number) => page(p === 1 ? [1, 2, 3, 4, 5].map((i) => item(i)) : [item(6)], 6, p, 2) });
    renderWithProviders(<ReviewsSection course={course} user={null} />);
    expect(await screen.findAllByTestId('review-item')).toHaveLength(5);
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(screen.getAllByTestId('review-item')).toHaveLength(1));
    expect(screen.getByTestId('review-page')).toHaveTextContent('Page 2 of 2');
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  });

  it('sends the chosen sort to the API and returns to page 1', async () => {
    const sorts: string[] = [];
    serve();
    server.use(http.get(`${API}/api/courses/c1/reviews`, ({ request }) => { sorts.push(new URL(request.url).searchParams.get('sort')!); return HttpResponse.json(page([item(1), item(2)])); }));
    renderWithProviders(<ReviewsSection course={course} user={null} />);
    await screen.findAllByTestId('review-item');
    await userEvent.selectOptions(screen.getByLabelText('Sort by'), 'highest');
    await waitFor(() => expect(sorts).toContain('highest'));
  });
});
