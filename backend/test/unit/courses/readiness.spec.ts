import { evaluateReadiness } from '../../../src/modules/course/course-readiness';
import { normalizeVideoUrl } from '../../../src/common/validation/video-url';
import { courseData } from '../../../src/modules/course/course-fields';

const ready = () => ({
  title: 'Modern React', subtitle: 'Build real apps fast', description: 'x'.repeat(60), category: 'programming', level: 'BEGINNER', language: 'en',
  thumbnailUrl: '/api/files/t', learningOutcomes: ['Build things'], benefits: ['Portfolio'],
  sections: [{ title: 'Intro', lessons: [{ title: 'Hello', videoUrl: 'https://youtu.be/abcdefghijk' }] }], resourceCount: 1,
});

describe('course readiness (server-side publish validation)', () => {
  it('a complete course is ready, with no issues', () => {
    const r = evaluateReadiness(ready());
    expect(r).toMatchObject({ ready: true, issues: [] });
  });
  it('a bare draft reports every missing required item, grouped by Creator Studio tab', () => {
    const r = evaluateReadiness({ title: 'Hey', sections: [] });
    expect(r.ready).toBe(false);
    const tabs = new Set(r.issues.map((i) => i.tab));
    expect(tabs).toEqual(new Set(['basic', 'objectives', 'video']));
    expect(r.issues.map((i) => i.field)).toEqual(expect.arrayContaining(['title', 'subtitle', 'description', 'category', 'level', 'language', 'thumbnail', 'learningOutcomes', 'sections']));
  });
  it('needs at least one lesson and one lesson with a video', () => {
    expect(evaluateReadiness({ ...ready(), sections: [{ title: 'S', lessons: [] }] }).issues.map((i) => i.message).join(' ')).toMatch(/no lessons/);
    expect(evaluateReadiness({ ...ready(), sections: [{ title: 'S', lessons: [{ title: 'L', content: 'text only' }] }] }).issues.map((i) => i.field)).toContain('video');
  });
  it('an uploaded video (asset) counts as a video', () => {
    expect(evaluateReadiness({ ...ready(), sections: [{ title: 'S', lessons: [{ title: 'L', videoAssetId: 'a1' }] }] }).ready).toBe(true);
  });
  it('optional items only produce non-blocking warnings', () => {
    const r = evaluateReadiness({ ...ready(), benefits: [], resourceCount: 0 });
    expect(r.ready).toBe(true);
    expect(r.warnings.length).toBeGreaterThan(0);
  });
});

describe('normalizeVideoUrl (untrusted URL handling)', () => {
  it('accepts YouTube, Vimeo and direct video files over http(s)', () => {
    expect(normalizeVideoUrl('https://www.youtube.com/watch?v=abcdefghijk').platform).toBe('youtube');
    expect(normalizeVideoUrl('https://youtu.be/abcdefghijk').platform).toBe('youtube');
    expect(normalizeVideoUrl('https://vimeo.com/123456').platform).toBe('vimeo');
    expect(normalizeVideoUrl('https://cdn.example.com/a/b.mp4?x=1').platform).toBe('direct');
  });
  it.each([
    ['javascript:alert(1)'], ['data:text/html,<script>1</script>'], ['file:///etc/passwd'], ['ftp://x/y.mp4'],
    ['https://user:pass@example.com/a.mp4'], ['not a url'], [''], ['https://example.com/page.html'], ['https://youtube.com/channel/UC123'],
  ])('rejects %s', (bad) => expect(() => normalizeVideoUrl(bad)).toThrow());
  it('rejects absurdly long URLs', () => expect(() => normalizeVideoUrl(`https://example.com/${'a'.repeat(600)}.mp4`)).toThrow(/too long/));
});

describe('courseData (draft saving)', () => {
  it('only touches fields that were sent; trims and keeps list order', () => {
    const d = courseData({ title: 'T', prerequisites: [' a ', '', 'b'], learningOutcomes: ['x'], tags: [' React ', 'Node'], promoVideoUrl: '' });
    expect(d).toEqual({ title: 'T', prerequisites: ['a', 'b'], learningOutcomes: ['x'], tags: ['react', 'node'], promoVideoUrl: null });
    expect(d).not.toHaveProperty('description');
  });
  it('validates a pasted promo link', () => {
    expect(() => courseData({ promoVideoUrl: 'javascript:alert(1)' })).toThrow();
  });
});
