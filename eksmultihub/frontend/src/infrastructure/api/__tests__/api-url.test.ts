import { apiUrl, assetUrl } from '../api-url';

describe('assetUrl', () => {
  it('prefixes relative stored URLs with the API host', () => expect(assetUrl('/api/files/1')).toBe('http://api.test/api/files/1'));
  it('passes absolute, data: and blob: URLs through (staged upload previews use blob:)', () => {
    expect(assetUrl('https://cdn.x/y.png')).toBe('https://cdn.x/y.png');
    expect(assetUrl('blob:abc')).toBe('blob:abc');
    expect(assetUrl('data:image/png;base64,xx')).toBe('data:image/png;base64,xx');
  });
  it('returns null for empty values', () => { expect(assetUrl(null)).toBeNull(); expect(assetUrl('')).toBeNull(); });
});

it('apiUrl builds links the browser must navigate to (Google OAuth start)', () => expect(apiUrl('/api/auth/google')).toBe('http://api.test/api/auth/google'));
