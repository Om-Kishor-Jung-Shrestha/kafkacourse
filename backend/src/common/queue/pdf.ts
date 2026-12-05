/**
 * Minimal, dependency-free PDF writer (one A4-landscape page, Helvetica) used for certificates.
 * Pure + synchronous so it can run inside a worker thread. Text is WinAnsi/Latin-1 — characters outside it
 * (e.g. Devanagari) are replaced with "?" (a full Unicode renderer such as PDFKit + an embedded font is the upgrade path).
 */
const W = 842; // A4 landscape, points
const H = 595;

const esc = (s: string) => s.replace(/[^\x20-\x7e\xa0-\xff]/g, '?').replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

/** Rough Helvetica width (avg 0.52em) — good enough for centring. */
const textWidth = (s: string, size: number) => s.length * size * 0.52;

function centered(text: string, y: number, size: number, bold = false): string {
  const x = Math.max(40, (W - textWidth(text, size)) / 2);
  return `BT /${bold ? 'F2' : 'F1'} ${size} Tf ${x.toFixed(1)} ${y} Td (${esc(text)}) Tj ET`;
}

export interface CertificatePdfInput {
  studentName: string;
  courseTitle: string;
  instructorName: string;
  completedOn: string; // already formatted
  code: string;
  lessonCount?: number;
  totalMinutes?: number;
}

export function renderCertificatePdf(i: CertificatePdfInput): Buffer {
  const lines: string[] = [];
  lines.push('0.059 0.463 0.431 RG 6 w 30 30 782 535 re S'); // outer border (teal)
  lines.push('0.059 0.463 0.431 RG 1 w 40 40 762 515 re S');
  lines.push('0.11 0.11 0.12 rg');
  lines.push(centered('MULTIHUB', 515, 20, true));
  lines.push(centered('CERTIFICATE OF COMPLETION', 470, 14));
  lines.push(centered('This certifies that', 400, 14));
  lines.push(centered(i.studentName, 350, 34, true));
  lines.push(centered('has successfully completed the course', 305, 14));
  lines.push(centered(i.courseTitle.length > 70 ? i.courseTitle.slice(0, 67) + '...' : i.courseTitle, 262, 24, true));
  if (i.instructorName) lines.push(centered(`Instructor: ${i.instructorName}`, 225, 13));
  const meta = [i.completedOn && `Completed on ${i.completedOn}`, i.lessonCount ? `${i.lessonCount} lessons` : '', i.totalMinutes ? `${i.totalMinutes} min` : ''].filter(Boolean).join('  |  ');
  if (meta) lines.push(centered(meta, 195, 12));
  lines.push(centered(`Certificate no. ${i.code}`, 90, 11));
  const content = lines.join('\n');

  const objects: string[] = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>`,
    `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  ];

  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((body, idx) => {
    offsets.push(Buffer.byteLength(out, 'latin1'));
    out += `${idx + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) out += `${String(off).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
