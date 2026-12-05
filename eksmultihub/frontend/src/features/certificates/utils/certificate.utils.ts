import type { Certificate } from '../types/certificate.types';

/** Public verification link printed on / shared with the certificate. */
export const verifyPath = (code: string): string => `/verify/${encodeURIComponent(code)}`;

/** A safe file name for "Save as PDF" / downloads. */
export function certificateFileName(cert: Pick<Certificate, 'code' | 'courseTitle' | 'course'>): string {
  const title = (cert.courseTitle ?? cert.course?.title ?? 'course').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return `certificate-${title || 'course'}-${cert.code}`;
}

export const isValidCertificateCode = (code: string): boolean => /^[A-Za-z0-9-]{6,64}$/.test(code.trim());
