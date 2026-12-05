import { clock, duration, fullName, initials, labelize, money, moneyPlain, timeAgo, vimeoId, youtubeId } from '../format';

describe('money', () => {
  it.each([[0, 'Free'], [null, 'Free'], [undefined, 'Free'], [4999, '$49.99'], [100, '$1.00']])('money(%p) → %s', (cents, out) => {
    expect(money(cents as number)).toBe(out);
  });
  it('moneyPlain never says "Free"', () => expect(moneyPlain(0)).toBe('$0.00'));
});

describe('duration', () => {
  it.each([[0, ''], [null, ''], [300, '5m'], [3725, '1h 2m'], [7200, '2h'], [20, '1m'], [-50, '']])('duration(%p) → %p', (s, out) => {
    expect(duration(s as number)).toBe(out);
  });
});

describe('clock', () => {
  it.each([[125, '2:05'], [59, '0:59'], [3600, '60:00']])('clock(%p) → %s', (s, out) => expect(clock(s)).toBe(out));
});

describe('timeAgo', () => {
  beforeEach(() => { jest.useFakeTimers(); jest.setSystemTime(new Date('2026-01-31T12:00:00Z')); });
  afterEach(() => jest.useRealTimers());
  it.each([
    ['2026-01-31T11:59:30Z', 'just now'], ['2026-01-31T11:55:00Z', '5 min ago'], ['2026-01-31T09:00:00Z', '3 h ago'], ['2026-01-29T12:00:00Z', '2 d ago'],
  ])('%s → %s', (iso, out) => expect(timeAgo(iso)).toBe(out));
});

describe('names', () => {
  it('fullName joins first/last, falls back to email, tolerates null', () => {
    expect(fullName({ firstName: 'Ada', lastName: 'Lovelace' })).toBe('Ada Lovelace');
    expect(fullName({ email: 'a@b.co' })).toBe('a@b.co');
    expect(fullName(null)).toBe('');
  });
  it('initials', () => {
    expect(initials({ firstName: 'ada', lastName: 'lovelace' })).toBe('AL');
    expect(initials(undefined)).toBe('?');
  });
  it('labelize', () => expect(labelize('data-science')).toBe('Data Science'));
});

describe('video ids', () => {
  it.each([
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'], ['https://youtu.be/dQw4w9WgXcQ', 'dQw4w9WgXcQ'], ['https://example.com/v.mp4', null],
  ])('youtubeId(%s)', (url, id) => expect(youtubeId(url)).toBe(id));
  it.each([['https://vimeo.com/123456', '123456'], ['https://player.vimeo.com/video/987', '987'], ['https://x.com', null]])('vimeoId(%s)', (url, id) => expect(vimeoId(url)).toBe(id));
});
