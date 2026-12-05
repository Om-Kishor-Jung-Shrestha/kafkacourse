import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/shared/test-utils/render';
import { CurriculumBuilder } from '../components/curriculum-builder';

const sections = [
  { id: 's1', title: 'Getting started', lessons: [{ id: 'l1', title: 'Welcome', durationSeconds: 60, videoUrl: 'https://youtu.be/abc' }, { id: 'l2', title: 'Setup', durationSeconds: 120 }] },
  { id: 's2', title: 'Advanced', lessons: [] },
];
const setup = () => renderWithProviders(<CurriculumBuilder courseId="c1" sections={sections} resources={[]} onChanged={jest.fn()} />);

describe('CurriculumBuilder — lesson / video editing happens inline in the page', () => {
  it('"Add lesson" expands the editor inside that section — no dialog, no overlay', async () => {
    setup();
    await userEvent.click(screen.getAllByRole('button', { name: /Add lesson/ })[1]); // section 2
    const editor = screen.getByTestId('lesson-editor');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('video-section')).toBeInTheDocument();
    // it is part of the section's own list (a <li> of the page), and it replaced THAT section's "Add lesson" button only
    expect(editor.closest('li')).not.toBeNull();
    expect(editor.closest('ul')).not.toBeNull();
    expect(screen.getAllByRole('button', { name: /Add lesson/ })).toHaveLength(1);
  });

  it('editing a lesson swaps that row for the editor in place and keeps the other lessons visible', async () => {
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'Edit Welcome' }));
    expect(screen.getByRole('heading', { name: 'Edit lesson' })).toBeInTheDocument();
    expect(screen.getByDisplayValue('Welcome')).toBeInTheDocument();
    expect(screen.getByText('Setup')).toBeInTheDocument(); // sibling lesson still listed
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('closing the editor returns the lesson row', async () => {
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'Edit Welcome' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByTestId('lesson-editor')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit Welcome' })).toBeInTheDocument();
  });

  it('only one editor is open at a time', async () => {
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'Edit Welcome' }));
    await userEvent.click(screen.getByRole('button', { name: 'Edit Setup' }));
    expect(screen.getAllByTestId('lesson-editor')).toHaveLength(1);
    expect(screen.getByDisplayValue('Setup')).toBeInTheDocument();
  });
});
