import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { renderWithProviders, testUser } from '@/shared/test-utils/render';
import { CourseWorkspace } from '../components/course-workspace';

const mockReplace = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: mockReplace, back: jest.fn(), prefetch: jest.fn() }),
  usePathname: () => '/creator/courses/new',
  useSearchParams: () => new URLSearchParams(),
}));

const API = 'http://api.test';
const render = () => renderWithProviders(<CourseWorkspace />, { user: testUser({ role: 'CREATOR' }) });
const fileInput = (c: HTMLElement) => c.querySelector('input[type="file"]') as HTMLInputElement;
const png = () => new File([new Uint8Array(10)], 'cover.png', { type: 'image/png' });
beforeEach(() => mockReplace.mockClear());

describe('New course: uploads no longer require a saved draft first (regression)', () => {
  it('lets the creator pick a thumbnail before the draft exists — no "save your draft first" wall', async () => {
    const { container } = render();
    expect(screen.queryByText(/Save your draft first/i)).not.toBeInTheDocument();
    fireEvent.change(fileInput(container), { target: { files: [png()] } });
    expect(await screen.findAllByText(/Thumbnail ready/)).not.toHaveLength(0);
  });

  it('creates the draft, THEN uploads the staged thumbnail to it, then opens the saved course', async () => {
    const calls: string[] = [];
    server.use(
      http.post(`${API}/api/courses`, () => { calls.push('create'); return HttpResponse.json({ id: 'course-1' }, { status: 201 }); }),
      http.post(`${API}/api/courses/course-1/thumbnail`, () => { calls.push('thumbnail'); return HttpResponse.json({ ok: true }, { status: 201 }); }),
    );
    const { container } = render();
    await userEvent.type(screen.getByLabelText(/Course title/), 'Modern React');
    fireEvent.change(fileInput(container), { target: { files: [png()] } });
    await screen.findAllByText(/Thumbnail ready/);
    await userEvent.click(screen.getByRole('button', { name: 'Create draft' }));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/creator/courses/course-1/manage'), { timeout: 5000 });
    expect(calls).toEqual(['create', 'thumbnail']);
  });

  it('refuses to create a draft without a title and calls no API', async () => {
    const created = jest.fn();
    server.use(http.post(`${API}/api/courses`, () => { created(); return HttpResponse.json({ id: 'x' }, { status: 201 }); }));
    render();
    await userEvent.click(screen.getByRole('button', { name: 'Create draft' }));
    expect(created).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
