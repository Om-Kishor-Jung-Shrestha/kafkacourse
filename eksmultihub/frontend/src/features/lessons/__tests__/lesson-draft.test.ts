import { MAX_VIDEO_BYTES } from '@/shared/lib/files';
import { draftFor, initialVideoMode, validateVideoFile } from '../utils/lesson-draft';

describe('draftFor', () => {
  it('is empty for a new lesson in a section', () => expect(draftFor('s1')).toEqual({ sectionId: 's1', title: '', content: '', videoUrl: '', minutes: '' }));
  it('maps a backend lesson (seconds → minutes, uploaded video info)', () => {
    expect(draftFor('s1', { id: 'l1', title: 'Intro', content: 'Hi', videoUrl: '/api/files/v', durationSeconds: 450, videoAsset: { name: 'intro.mp4', sizeBytes: 99 } }))
      .toMatchObject({ id: 'l1', sectionId: 's1', title: 'Intro', minutes: '7.5', videoFileName: 'intro.mp4', videoSizeBytes: 99 });
  });
});

describe('validateVideoFile', () => {
  const f = (name: string, type: string, size = 1000) => ({ name, type, size });
  it('accepts video MIME types and known extensions (MKV often has no MIME type)', () => {
    expect(validateVideoFile(f('a.mp4', 'video/mp4'))).toBeNull();
    expect(validateVideoFile(f('a.mkv', ''))).toBeNull();
  });
  it('rejects non-video files and videos over 2 GB with a user-facing reason', () => {
    expect(validateVideoFile(f('a.pdf', 'application/pdf'))).toMatch(/choose a video file/i);
    expect(validateVideoFile(f('a.mp4', 'video/mp4', MAX_VIDEO_BYTES + 1))).toMatch(/2 GB/);
  });
});

describe('initialVideoMode', () => {
  it('opens on "link" only for a pasted link, never for an uploaded file', () => {
    expect(initialVideoMode({ videoUrl: 'https://youtu.be/x', videoFileName: null })).toBe('link');
    expect(initialVideoMode({ videoUrl: '/api/files/v', videoFileName: 'v.mp4' })).toBe('upload');
    expect(initialVideoMode({ videoUrl: '', videoFileName: null })).toBe('upload');
  });
});
