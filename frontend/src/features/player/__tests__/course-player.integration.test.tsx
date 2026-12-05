import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { renderWithProviders, testUser } from '@/shared/test-utils/render';
import { CoursePlayer } from '../components/course-player';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), prefetch: jest.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const API = 'http://api.test';
const course = (status = 'DRAFT') => ({
  id: 'c1', title: 'Course Under Test', slug: 'cut', status, resources: [],
  sections: [{ id: 's1', title: 'Basics', lessons: [
    { id: 'l1', title: 'Welcome', durationSeconds: 60, isPublished: true, videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
    { id: 'l2', title: 'Hidden lesson', durationSeconds: 30, isPublished: false, videoUrl: 'https://youtu.be/abcdefghijk' },
  ] }],
});
const previewData = (status?: string) => ({ mode: 'preview', enrollment: null, course: course(status), completedLessonIds: [] });
const learnData = () => ({ mode: 'learn', enrollment: { id: 'e1' }, course: { ...course('PUBLISHED'), sections: [{ id: 's1', title: 'Basics', lessons: [{ id: 'l1', title: 'Welcome', durationSeconds: 60, videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }] }] }, completedLessonIds: [] });

describe('CoursePlayer — preview mode (creators / admins)', () => {
  it('shows the course in the real player with a clear "Preview mode" banner', async () => {
    server.use(http.get(`${API}/api/courses/c1/player`, () => HttpResponse.json(previewData())));
    renderWithProviders(<CoursePlayer source={{ mode: 'preview', courseId: 'c1' }} />, { user: testUser({ role: 'CREATOR' }) });
    expect(await screen.findByText('Preview mode')).toBeInTheDocument();
    expect(screen.getByText('Preview mode').closest('[role="status"]')).toHaveTextContent(/progress is not saved/i);
    expect(await screen.findAllByText('Welcome')).not.toHaveLength(0);
  });

  it('shows unpublished lessons, flagged, plus the not-published-yet status', async () => {
    server.use(http.get(`${API}/api/courses/c1/player`, () => HttpResponse.json(previewData('PENDING_REVIEW'))));
    renderWithProviders(<CoursePlayer source={{ mode: 'preview', courseId: 'c1' }} />, { user: testUser({ role: 'ADMIN' }) });
    expect(await screen.findByText('Hidden lesson')).toBeInTheDocument();
    expect(screen.getByText('Unpublished')).toBeInTheDocument();
    expect(screen.getByText('Preview mode').closest('[role="status"]')).toHaveTextContent(/pending review/i);
  });

  it('records no progress: no checkboxes, no "Mark complete", no progress bar', async () => {
    server.use(http.get(`${API}/api/courses/c1/player`, () => HttpResponse.json(previewData())));
    renderWithProviders(<CoursePlayer source={{ mode: 'preview', courseId: 'c1' }} />, { user: testUser({ role: 'CREATOR' }) });
    await screen.findAllByText('Welcome');
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Mark complete/ })).not.toBeInTheDocument();
  });

  it('the back link returns creators to the Creator Studio and admins to the Admin console', async () => {
    server.use(http.get(`${API}/api/courses/c1/player`, () => HttpResponse.json(previewData())));
    const creator = renderWithProviders(<CoursePlayer source={{ mode: 'preview', courseId: 'c1' }} />, { user: testUser({ role: 'CREATOR' }) });
    expect(await screen.findByRole('link', { name: /Creator Studio/ })).toHaveAttribute('href', '/creator/dashboard');
    creator.unmount();
    renderWithProviders(<CoursePlayer source={{ mode: 'preview', courseId: 'c1' }} />, { user: testUser({ role: 'ADMIN' }) });
    expect(await screen.findByRole('link', { name: /Admin console/ })).toHaveAttribute('href', '/admin');
  });

  it('a 403 from the backend (someone else’s course) is shown, with no content', async () => {
    server.use(http.get(`${API}/api/courses/c1/player`, () => HttpResponse.json({ message: 'You can only preview your own courses' }, { status: 403 })));
    renderWithProviders(<CoursePlayer source={{ mode: 'preview', courseId: 'c1' }} />, { user: testUser({ role: 'CREATOR', id: 'other' }) });
    expect(await screen.findByText('You can only preview your own courses')).toBeInTheDocument();
    expect(screen.queryByText('Welcome')).not.toBeInTheDocument();
  });

  it('never calls the learner endpoints in preview mode', async () => {
    const learner = jest.fn();
    server.use(
      http.get(`${API}/api/courses/c1/player`, () => HttpResponse.json(previewData())),
      http.get(`${API}/api/enrollments/:id/learn`, () => { learner(); return HttpResponse.json({}); }),
    );
    renderWithProviders(<CoursePlayer source={{ mode: 'preview', courseId: 'c1' }} />, { user: testUser({ role: 'CREATOR' }) });
    await screen.findAllByText('Welcome');
    expect(learner).not.toHaveBeenCalled();
  });
});

describe('CoursePlayer — learn mode (students keep the enrollment flow)', () => {
  it('shows progress controls and saves completion through the enrollment endpoint', async () => {
    const posted = jest.fn();
    server.use(
      http.get(`${API}/api/enrollments/e1/learn`, () => HttpResponse.json(learnData())),
      http.post(`${API}/api/enrollments/e1/lessons/l1/complete`, async ({ request }) => { posted(await request.json()); return HttpResponse.json({ completedLessonIds: ['l1'], status: 'COMPLETED' }, { status: 201 }); }),
    );
    renderWithProviders(<CoursePlayer source={{ mode: 'learn', enrollmentId: 'e1' }} />, { user: testUser() });
    expect(await screen.findByRole('button', { name: /Mark complete/ })).toBeInTheDocument();
    expect(screen.queryByText('Preview mode')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Mark complete/ }));
    await waitFor(() => expect(posted).toHaveBeenCalledWith({ completed: true }));
  });

  it('a learner opening an enrollment that is not theirs sees the 403 message', async () => {
    server.use(http.get(`${API}/api/enrollments/e9/learn`, () => HttpResponse.json({ message: 'Not your enrollment' }, { status: 403 })));
    renderWithProviders(<CoursePlayer source={{ mode: 'learn', enrollmentId: 'e9' }} />, { user: testUser() });
    expect(await screen.findByText('Not your enrollment')).toBeInTheDocument();
  });
});
