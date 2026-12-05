import { CertificatePdfInput, renderCertificatePdf } from './pdf';

/**
 * CPU-bound tasks that run INSIDE worker threads. Pure functions: JSON-ish input → output, no Nest, Prisma,
 * network or filesystem access (all I/O stays on the main thread / in BullMQ processors).
 */
export interface TaskMap {
  'render-certificate-pdf': { input: CertificatePdfInput; output: Uint8Array };
}

type Progress = (value: number) => void;

export const TASKS: { [K in keyof TaskMap]: (input: TaskMap[K]['input'], progress: Progress) => TaskMap[K]['output'] } = {
  'render-certificate-pdf': (input, progress) => {
    progress(0.1);
    const pdf = renderCertificatePdf(input);
    progress(1);
    return new Uint8Array(pdf);
  },
};
