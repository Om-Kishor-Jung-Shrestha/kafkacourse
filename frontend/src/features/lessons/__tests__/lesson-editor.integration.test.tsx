import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { renderWithProviders } from '@/shared/test-utils/render';
import { LessonEditor } from '../components/lesson-editor';
import { draftFor } from '../utils/lesson-draft';

const API = 'http://api.test';
const setup = (draft = draftFor('s1')) => {
  const onClose = jest.fn(); const onSaved = jest.fn();
  const view = renderWithProviders(<LessonEditor courseId="c1" draft={draft} resources={[]} onClose={onClose} onSaved={onSaved} />);
  return { onClose, onSaved, ...view };
};
const video = () => new File([new Uint8Array(32)], 'lesson.mp4', { type: 'video/mp4' });

describe('LessonEditor — inline, not a dialog', () => {
  it('renders in the page flow: no dialog role, video section visible immediately', () => {
    setup();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('lesson-editor')).toBeInTheDocument();
    expect(screen.getByTestId('video-section')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Add lesson' })).toBeInTheDocument();
  });

  it('Cancel and "Back to curriculum" just close it', async () => {
    const { onClose } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await userEvent.click(screen.getByRole('button', { name: 'Back to curriculum' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('Save is disabled until the lesson has a title', async () => {
    setup();
    expect(screen.getByRole('button', { name: 'Save lesson' })).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Title'), 'Intro');
    expect(screen.getByRole('button', { name: 'Save lesson' })).toBeEnabled();
  });

  it('creates the lesson with a pasted video link', async () => {
    let body: any;
    server.use(http.post(`${API}/api/courses/c1/sections/s1/lessons`, async ({ request }) => { body = await request.json(); return HttpResponse.json({ id: 'l1' }, { status: 201 }); }));
    const { onClose, onSaved } = setup();
    await userEvent.type(screen.getByLabelText('Title'), 'Intro');
    await userEvent.click(screen.getByRole('tab', { name: 'Video link' }));
    await userEvent.type(screen.getByLabelText('Video link'), 'https://www.youtube.com/watch?v=abc');
    await userEvent.type(screen.getByLabelText('Duration (minutes)'), '5');
    await userEvent.click(screen.getByRole('button', { name: 'Save lesson' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(body).toMatchObject({ title: 'Intro', durationSeconds: 300, videoUrl: 'https://www.youtube.com/watch?v=abc' });
    expect(onSaved).toHaveBeenCalled();
  });

  it('rejects an invalid video link without calling the API', async () => {
    const created = jest.fn();
    server.use(http.post(`${API}/api/courses/c1/sections/s1/lessons`, () => { created(); return HttpResponse.json({ id: 'l1' }); }));
    setup();
    await userEvent.type(screen.getByLabelText('Title'), 'Intro');
    await userEvent.click(screen.getByRole('tab', { name: 'Video link' }));
    await userEvent.type(screen.getByLabelText('Video link'), 'not a link');
    await userEvent.click(screen.getByRole('button', { name: 'Save lesson' }));
    expect(await screen.findByText('Enter a full link starting with https://')).toBeInTheDocument();
    expect(created).not.toHaveBeenCalled();
  });

  it('saves the lesson THEN uploads the chosen video file to it', async () => {
    const calls: string[] = [];
    server.use(
      http.post(`${API}/api/courses/c1/sections/s1/lessons`, () => { calls.push('lesson'); return HttpResponse.json({ id: 'l1' }, { status: 201 }); }),
      http.post(`${API}/api/courses/c1/sections/s1/lessons/l1/video`, () => { calls.push('video'); return HttpResponse.json({ ok: true }, { status: 201 }); }),
    );
    const { onClose } = setup();
    await userEvent.type(screen.getByLabelText('Title'), 'Intro');
    await userEvent.type(screen.getByLabelText('Duration (minutes)'), '3'); // given, so no browser-side duration probing
    fireEvent.change(screen.getByLabelText('Choose video file'), { target: { files: [video()] } });
    expect(await screen.findByText('lesson.mp4')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save lesson' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled(), { timeout: 5000 });
    expect(calls).toEqual(['lesson', 'video']);
  });

  it('rejects a non-video file with a toast and keeps the form unchanged', async () => {
    setup();
    fireEvent.change(screen.getByLabelText('Choose video file'), { target: { files: [new File(['x'], 'notes.pdf', { type: 'application/pdf' })] } });
    expect(await screen.findByText(/choose a video file/i)).toBeInTheDocument();
    expect(screen.queryByText('notes.pdf')).not.toBeInTheDocument();
  });

  it('editing an existing lesson shows its uploaded video and can remove it', async () => {
    let removed = false;
    server.use(http.delete(`${API}/api/courses/c1/sections/s1/lessons/l9/video`, () => { removed = true; return HttpResponse.json({}); }));
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    const { onSaved } = setup(draftFor('s1', { id: 'l9', title: 'Existing', videoAsset: { name: 'intro.mp4', sizeBytes: 2048 }, videoUrl: '/api/files/v' }));
    expect(screen.getByRole('heading', { name: 'Edit lesson' })).toBeInTheDocument();
    expect(screen.getByText('intro.mp4')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(removed).toBe(true));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });
});
