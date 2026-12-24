// Printing to scale: how a map falls on sheets of paper, and a PDF of those sheets. All lengths here are millimetres.
import type { Box } from './geo';

export const PAPERS = [
  { id: 'letter', label: 'Letter', w: 215.9, h: 279.4 }, { id: 'a4', label: 'A4', w: 210, h: 297 },
  { id: 'legal', label: 'Legal', w: 215.9, h: 355.6 }, { id: 'tabloid', label: 'Tabloid', w: 279.4, h: 431.8 }, { id: 'a3', label: 'A3', w: 297, h: 420 },
];
/** Most printers leave a few millimetres blank, and the bottom also holds the sheet's name and ruler. */
export const MARGIN = 10, FOOT = 16;
export interface Sheet { name: string; box: Box }
export interface Layout { w: number; h: number; mm: number; cols: number; rows: number; sheets: Sheet[] }

/**
 * Splits a box of map into sheets. `mm` is how long one map unit prints. With `whole`, sheets are cut on grid lines so
 * they butt together. Whichever way up needs fewer sheets wins. Null when a single square would not fit.
 */
export function layOut(box: Box, mm: number, paper: { w: number; h: number }, whole: boolean): Layout | null {
  const b: Box = whole ? [Math.floor(box[0] + 1e-6), Math.floor(box[1] + 1e-6), Math.ceil(box[2] - 1e-6), Math.ceil(box[3] - 1e-6)] : box;
  const tries = [[paper.w, paper.h], [paper.h, paper.w]].flatMap(([w, h]): Layout[] => {
    const fit = (n: number) => (whole ? Math.floor(n / mm + 1e-6) : n / mm), pw = fit(w! - 2 * MARGIN), ph = fit(h! - MARGIN - FOOT);
    if (pw <= 0 || ph <= 0) return [];
    const cols = Math.max(1, Math.ceil((b[2] - b[0]) / pw - 1e-6)), rows = Math.max(1, Math.ceil((b[3] - b[1]) / ph - 1e-6));
    if (cols * rows > 5000) return [];
    const sheets: Sheet[] = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x = b[0] + c * pw, y = b[1] + r * ph;
      sheets.push({ name: `${letters(r)}${c + 1}`, box: [x, y, Math.min(b[2], x + pw), Math.min(b[3], y + ph)] });
    }
    return [{ w: w!, h: h!, mm, cols, rows, sheets }];
  });
  return tries.sort((p, q) => p.sheets.length - q.sheets.length)[0] ?? null;
}
const letters = (n: number): string => (n < 26 ? '' : letters(Math.floor(n / 26) - 1)) + String.fromCharCode(65 + (n % 26));

/** A PDF with one JPEG filling each page. Written out by hand: it needs nothing else from the format. */
export function pdfOf(pages: { jpeg: Uint8Array; px: [number, number] }[], w: number, h: number): Blob {
  const text = new TextEncoder(), parts: Uint8Array[] = [], at: number[] = [], pt = (mm: number) => ((mm * 72) / 25.4).toFixed(3); let size = 0;
  const put = (d: string | Uint8Array) => { const b = typeof d === 'string' ? text.encode(d) : d; parts.push(b); size += b.length; };
  const obj = (n: number, dict: string, stream?: Uint8Array) => {
    at[n] = size; put(`${n} 0 obj\n${stream ? dict.replace(/>>$/, ` /Length ${stream.length} >>`) : dict}\n`);
    if (stream) { put('stream\n'); put(stream); put('\nendstream\n'); }
    put('endobj\n');
  };
  put('%PDF-1.4\n');
  // Asks the reader not to shrink the page to fit; most honour it.
  obj(1, '<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >> >>');
  obj(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`);
  pages.forEach((p, i) => {
    const n = 3 + i * 3;
    obj(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pt(w)} ${pt(h)}] /Resources << /XObject << /M ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`);
    obj(n + 1, '<< >>', text.encode(`q ${pt(w)} 0 0 ${pt(h)} 0 0 cm /M Do Q`));
    obj(n + 2, `<< /Type /XObject /Subtype /Image /Width ${p.px[0]} /Height ${p.px[1]} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode >>`, p.jpeg);
  });
  const start = size, count = 3 + pages.length * 3;
  put(`xref\n0 ${count}\n0000000000 65535 f \n${at.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);
  return new Blob(parts as BlobPart[], { type: 'application/pdf' });
}
