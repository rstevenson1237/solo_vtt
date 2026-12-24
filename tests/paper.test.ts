import { expect, test } from 'vitest';
import { FOOT, layOut, MARGIN, PAPERS, pdfOf } from '../src/lib/paper';

test.each(PAPERS)('one-inch squares on $label: whole squares, nothing missed, nothing off the page', (paper) => {
  const l = layOut([-0.5, 2, 26, 21], 25.4, paper, true)!, area = l.sheets.reduce((n, s) => n + (s.box[2] - s.box[0]) * (s.box[3] - s.box[1]), 0);
  expect(area).toBe(27 * 19); expect(l.sheets).toHaveLength(l.cols * l.rows); expect(new Set(l.sheets.map((s) => s.name)).size).toBe(l.sheets.length);
  for (const { box } of l.sheets) { expect(box.every(Number.isInteger)).toBe(true); expect((box[2] - box[0]) * 25.4).toBeLessThanOrEqual(l.w - 2 * MARGIN); expect((box[3] - box[1]) * 25.4).toBeLessThanOrEqual(l.h - MARGIN - FOOT); }
});
test('paper is turned when that saves sheets, and an oversize square is refused', () => {
  expect(layOut([0, 0, 9, 5], 25.4, PAPERS[0]!, true)).toMatchObject({ w: 279.4, cols: 1, rows: 1 });
  expect(layOut([0, 0, 9, 5], 500, PAPERS[0]!, true)).toBeNull();
});
test('the PDF states the true page size, and its index points at its parts', async () => {
  const bytes = new Uint8Array(await pdfOf([{ jpeg: new Uint8Array([255, 216, 255, 217]), px: [1, 1] }], 215.9, 279.4).arrayBuffer()), text = new TextDecoder('latin1').decode(bytes);
  expect(text).toContain('/MediaBox [0 0 612.000 792.000]');
  const at = +/startxref\n(\d+)/.exec(text)![1]!; expect(text.slice(at, at + 4)).toBe('xref');
  [...text.slice(at).matchAll(/^(\d{10}) 00000 n/gm)].forEach((m, i) => expect(text.slice(+m[1]!).startsWith(`${i + 1} 0 obj`)).toBe(true));
});
