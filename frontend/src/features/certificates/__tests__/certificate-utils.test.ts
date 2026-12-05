import { certificateFileName, isValidCertificateCode, verifyPath } from '../utils/certificate.utils';

describe('certificate utils', () => {
  it('verifyPath encodes the code', () => { expect(verifyPath('ABC-123')).toBe('/verify/ABC-123'); expect(verifyPath('a b')).toBe('/verify/a%20b'); });
  it('certificateFileName slugifies the course title', () => {
    expect(certificateFileName({ code: 'X1', courseTitle: 'React & Redux: The Complete Guide!' })).toBe('certificate-react-redux-the-complete-guide-X1');
    expect(certificateFileName({ code: 'X1', course: { title: 'Go' } })).toBe('certificate-go-X1');
    expect(certificateFileName({ code: 'X1' })).toBe('certificate-course-X1');
  });
  it('isValidCertificateCode accepts 6–64 safe characters', () => {
    expect(isValidCertificateCode('ABC-1234')).toBe(true);
    for (const bad of ['abc', 'has space!!', '', 'x'.repeat(65)]) expect(isValidCertificateCode(bad)).toBe(false);
  });
});
