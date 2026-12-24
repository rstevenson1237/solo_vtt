// Draws a map onto sheets of paper at a true size, and gathers them into a PDF.
import { FONT, paint, preload, visibleHexes, type PaintOptions } from './draw';
import { hexCorners, hexKey, itemBox, seenBox, boxOf, type Box } from './geo';
import type { GameMap } from './model';
import { MARGIN, pdfOf, type Layout, type Sheet } from './paper';

type Look = Omit<PaintOptions, 'w' | 'h' | 'view'>;
/** Drawn a little past the cut, so a sheet trimmed a hair off shows no white. */
const BLEED = 3;
const meets = (a: Box, b: Box) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

/** Sheets with nothing on them are not worth the paper. */
export function used(sheets: Sheet[], map: GameMap, o: Look): Sheet[] {
  const im = map.image, things: Box[] = [...map.items.filter((i) => !(i.t === 'shape' && i.cut)).map(itemBox), ...(im ? [[im.x, im.y, im.x + im.w, im.y + im.h] as Box] : []), ...(o.tokens ?? []).map((a): Box => [a.x - 0.4, a.y - 0.4, a.x + 0.4, a.y + 0.4])];
  const hidden = map.fog.on && (o.fog ?? 1) > 0;
  return sheets.filter(({ box }) => {
    if (hidden && !seenOn(map, box)) return false;
    if (things.some((t) => meets(t, box))) return true;
    return map.kind === 'hex' && visibleHexes(...box).some(([q, r]) => map.hexes[hexKey([q, r])] && meets(boxOf(hexCorners(q, r)), box));
  });
}
function seenOn(map: GameMap, box: Box): boolean {
  const all = seenBox(map); if (!all || !meets(all, box)) return false;
  if (map.kind === 'hex') return visibleHexes(...box).some(([q, r]) => map.fog.seen[hexKey([q, r])] && meets(boxOf(hexCorners(q, r)), box));
  for (let x = Math.floor(box[0]); x < box[2]; x++) for (let y = Math.floor(box[1]); y < box[3]; y++) if (map.fog.seen[`${x},${y}`]) return true;
  return false;
}

/** One PDF page a sheet: the map, cut marks, the sheet's name, and a ruler to check the printer against. */
export async function printPdf(map: GameMap, layout: Layout, sheets: Sheet[], o: Look, inches: boolean, said: (done: number) => void): Promise<Blob> {
  await document.fonts.ready; await preload(map, o.look);
  const dots = (sheets.length > 40 ? 150 : 200) / 25.4, page = document.createElement('canvas'), part = document.createElement('canvas');
  page.width = Math.round(layout.w * dots); page.height = Math.round(layout.h * dots);
  const c = page.getContext('2d')!, pages: { jpeg: Uint8Array; px: [number, number] }[] = [];
  for (const [i, { name, box: [x0, y0, x1, y1] }] of sheets.entries()) {
    const k = layout.mm * dots, w = (x1 - x0) * layout.mm, h = (y1 - y0) * layout.mm;
    part.width = Math.round((w + 2 * BLEED) * dots); part.height = Math.round((h + 2 * BLEED) * dots);
    const g = part.getContext('2d')!; g.setTransform(1, 0, 0, 1, 0, 0);
    paint(g, map, { ...o, w: part.width, h: part.height, view: { k, x: BLEED * dots - x0 * k, y: BLEED * dots - y0 * k } });
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#ffffff'; c.fillRect(0, 0, page.width, page.height);
    c.drawImage(part, Math.round((MARGIN - BLEED) * dots), Math.round((MARGIN - BLEED) * dots));
    c.setTransform(dots, 0, 0, dots, 0, 0);
    // Cut marks at the corners, over the bleed: dark on a light halo so they show on any look.
    for (const [colour, width] of [['#ffffff', 0.7], ['#000000', 0.2]] as const) {
      c.strokeStyle = colour; c.lineWidth = width; c.lineCap = 'butt'; c.beginPath();
      for (const [x, sx] of [[MARGIN, -1], [MARGIN + w, 1]] as const) for (const [y, sy] of [[MARGIN, -1], [MARGIN + h, 1]] as const) { c.moveTo(x + sx * 0.6, y); c.lineTo(x + sx * 5, y); c.moveTo(x, y + sy * 0.6); c.lineTo(x, y + sy * 5); }
      c.stroke();
    }
    const foot = layout.h - 7.5, rule = inches ? 25.4 : 30, label = inches ? '1 inch' : '3 cm', right = layout.w - MARGIN;
    c.fillStyle = '#000000'; c.strokeStyle = '#000000'; c.lineWidth = 0.25; c.textBaseline = 'middle';
    c.beginPath(); c.moveTo(right - rule, foot - 1.2); c.lineTo(right - rule, foot + 1.2); c.moveTo(right - rule, foot); c.lineTo(right, foot); c.moveTo(right, foot - 1.2); c.lineTo(right, foot + 1.2); c.stroke();
    c.font = `400 3px ${FONT}`; c.textAlign = 'right'; c.fillText(`${label} when printed at full size`, right - rule - 2, foot);
    const room = layout.w - 2 * MARGIN - rule - 2 - c.measureText(`${label} when printed at full size`).width - 4;
    c.textAlign = 'left'; c.font = `600 4px ${FONT}`; c.fillText(name, MARGIN, foot);
    const after = c.measureText(name).width + 2.5; c.font = `400 3px ${FONT}`; c.fillText(map.name, MARGIN + after, foot, Math.max(5, room - after));
    const blob = await new Promise<Blob>((ok, no) => page.toBlob((b) => (b ? ok(b) : no(new Error('This browser ran out of room for that many sheets. Choose a smaller size.'))), 'image/jpeg', 0.9));
    pages.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), px: [page.width, page.height] });
    said(i + 1);
  }
  return pdfOf(pages, layout.w, layout.h);
}
