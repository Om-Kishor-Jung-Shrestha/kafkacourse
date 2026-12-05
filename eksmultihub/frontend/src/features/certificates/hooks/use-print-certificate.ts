'use client';
import { useCallback } from 'react';
import type { Certificate } from '../types/certificate.types';
import { certificateFileName } from '../utils/certificate.utils';

/** "Print / Save as PDF": the browser's print dialog, with the certificate's file name as the document title. */
export function usePrintCertificate(cert: Pick<Certificate, 'code' | 'courseTitle' | 'course'> | undefined) {
  return useCallback(() => {
    if (!cert) return;
    const previous = document.title;
    document.title = certificateFileName(cert);
    window.print();
    document.title = previous;
  }, [cert]);
}
