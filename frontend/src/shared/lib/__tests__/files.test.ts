import { MAX_RESOURCE_BYTES, MAX_VIDEO_BYTES, fileKind, formatBytes, isPublicUrl } from '../files';

describe('fileKind', () => {
  it.each([['a.PDF', undefined, 'pdf'], ['b.pptx', undefined, 'office'], ['c.mkv', undefined, 'video'], ['noext', 'image/png', 'image'], ['noext', null, 'other']])('%s (%s) → %s', (name, mime, kind) => {
    expect(fileKind(name, mime as string)).toBe(kind);
  });
});

describe('formatBytes', () => {
  it.each([[0, '0 B'], [512, '512 B'], [2048, '2 KB'], [5 * 1024 ** 2, '5.0 MB'], [2 * 1024 ** 3, '2.00 GB'], [null, '']])('%p → %p', (n, out) => expect(formatBytes(n as number)).toBe(out));
});

describe('isPublicUrl (Office preview needs an internet-reachable https URL)', () => {
  it.each([['https://cdn.example.com/a.docx', true], ['http://example.com/a.docx', false], ['https://localhost/a', false], ['not a url', false]])('%s → %s', (u, ok) => expect(isPublicUrl(u)).toBe(ok));
});

it('upload limits match the backend (2 GB video, 200 MB resource)', () => {
  expect(MAX_VIDEO_BYTES).toBe(2 * 1024 ** 3);
  expect(MAX_RESOURCE_BYTES).toBe(200 * 1024 ** 2);
});
