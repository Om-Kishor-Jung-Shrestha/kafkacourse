import { renderCertificatePdf } from '../../../src/common/queue/pdf';
import { TASKS } from '../../../src/common/queue/cpu-tasks';

const sample = { studentName: 'Ada Lovelace', courseTitle: 'Analytical Engines (101)', instructorName: 'C. Babbage', completedOn: '2026-11-05', code: 'MH-ABCDEF1234', lessonCount: 4, totalMinutes: 35 };

describe('certificate PDF', () => {
  it('produces a structurally valid PDF (header, trailer, correct xref offsets)', () => {
    const pdf = renderCertificatePdf(sample).toString('latin1');
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf.trimEnd().endsWith('%%EOF')).toBe(true);
    const startxref = Number(/startxref\n(\d+)/.exec(pdf)![1]);
    expect(pdf.slice(startxref, startxref + 4)).toBe('xref');
    const entries = [...pdf.slice(startxref).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
    entries.forEach((off, i) => expect(pdf.slice(off).startsWith(`${i + 1} 0 obj`)).toBe(true));
    expect(pdf).toContain('Ada Lovelace');
    expect(pdf).toContain('MH-ABCDEF1234');
  });

  it('escapes PDF string delimiters and survives non-Latin text', () => {
    const pdf = renderCertificatePdf({ ...sample, studentName: 'A (B) \\ नेपाली' }).toString('latin1');
    expect(pdf).toContain('A \\(B\\) \\\\');
    expect(pdf.startsWith('%PDF')).toBe(true);
  });

  it('is exposed as a worker task returning transferable bytes', () => {
    const progress: number[] = [];
    const out = TASKS['render-certificate-pdf'](sample, (p) => progress.push(p));
    expect(out).toBeInstanceOf(Uint8Array);
    expect(progress.at(-1)).toBe(1);
  });
});
