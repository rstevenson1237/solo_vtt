// Draws a map on a 2D canvas: the screen, exports and thumbnails all come through paint().
import { SITES, SYMBOLS, TERRAIN, type Look } from './content';
import type { Actor, Door, GameMap, Item, Key, Pt } from './model';
import { floorOf, groundOf, hexAt, hexCentre, hexCorners, hexKey, hexOf, itemBox, letsSight } from './geo';
import { drawGlyphs } from './hexart';

type Ctx = CanvasRenderingContext2D;
export interface View { x: number; y: number; k: number }
export interface PaintOptions {
  look: Look; w: number; h: number; view: View;
  grid?: boolean; keys?: boolean; tokens?: Actor[]; selected?: string[]; actorId?: string; turnIds?: string[];
  /** 0 to 1: how solid unexplored ground is. */
  fog?: number;
  /** Draw the walls over a picture that is itself the ground. Its own art usually shows them already. */
  walls?: boolean; images?: (src: string) => HTMLImageElement | null; onImage?: () => void;
}
const TAU = Math.PI * 2;
/** The type of the look being painted. */
export let FONT = 'Jost, sans-serif';

// ---- symbol pictures ----
const pictures = new Map<string, HTMLImageElement>();
const ART = new Map([...SYMBOLS, ...SITES].map((s) => [s.id, s.svg]));
export const artSvg = (svg: string, ink: string, fill: string, size = 160) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="-10 -10 20 20">${svg.replaceAll('{ink}', ink).replaceAll('{fill}', fill)}</svg>`;
export function picture(kind: string, ink: string, fill: string, onImage?: () => void): HTMLImageElement | null {
  const id = `${kind}|${ink}|${fill}`;
  let img = pictures.get(id);
  if (!img) {
    img = new Image();
    if (onImage) img.addEventListener('load', onImage, { once: true });
    img.src = `data:image/svg+xml,${encodeURIComponent(artSvg(ART.get(kind) ?? ART.get('trap')!, ink, fill))}`;
    pictures.set(id, img);
  } else if (!img.complete && onImage) img.addEventListener('load', onImage, { once: true });
  return img.complete && img.naturalWidth ? img : null;
}
/** Waits for every picture a map needs, so an export never misses one. */
export async function preload(map: GameMap, look: Look) {
  const kinds = [...map.items.flatMap((i) => (i.t === 'symbol' ? [i.kind] : [])), ...Object.values(map.hexes).flatMap((h) => (h.c ? [h.c] : []))];
  for (const k of new Set(kinds)) picture(k, map.kind === 'hex' ? '#14222d' : look.map.ink, map.kind === 'hex' ? '#ffffff' : look.map.floor);
  await Promise.all([...pictures.values()].map((i) => i.decode().catch(() => {})));
}

// ---- hatching ----
const hatches = new Map<string, HTMLCanvasElement>();
/** Clusters of three short strokes at odd angles, in a tile four cells wide that repeats without a seam. */
function hatch(colour: string): HTMLCanvasElement {
  let c = hatches.get(colour);
  if (c) return c;
  const T = 512, cell = T / 4, g = (c = document.createElement('canvas')).getContext('2d')!;
  c.width = c.height = T;
  g.strokeStyle = colour; g.lineWidth = cell * .05; g.lineCap = 'round';
  let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const n = 7, step = T / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const x = (i + .5 + (rnd() - .5) * .35) * step, y = (j + .5 + (rnd() - .5) * .35) * step, a = rnd() * Math.PI, len = step * .46;
    for (const ox of [-T, 0, T]) for (const oy of [-T, 0, T]) for (const k of [-1, 0, 1]) {
      const px = x + ox - Math.sin(a) * k * step * .26, py = y + oy + Math.cos(a) * k * step * .26;
      g.beginPath(); g.moveTo(px - Math.cos(a) * len, py - Math.sin(a) * len); g.lineTo(px + Math.cos(a) * len, py + Math.sin(a) * len); g.stroke();
    }
  }
  hatches.set(colour, c);
  return c;
}

const trace = (c: Ctx, pts: Pt[], close: boolean) => { pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); if (close) c.closePath(); };
const smooth = (c: Ctx, pts: Pt[]) => {
  if (pts.length < 3) { trace(c, pts, false); return; }
  c.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]!, p1 = pts[i]!, p2 = pts[i + 1]!, p3 = pts[Math.min(pts.length - 1, i + 2)]!;
    c.bezierCurveTo(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]);
  }
};

/** Draws a door across the origin, its wall running along x. One unit is a cell. */
export function drawDoor(c: Ctx, d: Pick<Door, 'kind' | 'open' | 'w'> & { a?: number }, wall: string, floor: string) {
  const h = d.w / 2, t = .13, lw = .055;
  c.lineWidth = lw; c.strokeStyle = wall; c.fillStyle = floor; c.lineCap = 'butt'; c.lineJoin = 'miter';
  const gap = () => { c.fillStyle = floor; c.fillRect(-h, -.1, d.w, .2); };
  const jambs = () => { c.fillStyle = wall; c.fillRect(-h - .03, -.12, .12, .24); c.fillRect(h - .09, -.12, .12, .24); };
  const leaf = (x: number, w: number) => { c.fillStyle = floor; c.beginPath(); c.rect(x, -t, w, t * 2); c.fill(); c.stroke(); };
  const word = (s: string) => { c.fillStyle = wall; c.font = `700 .46px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s, 0, .02); };
  if (d.kind === 'arch') { gap(); jambs(); return; }
  if (d.kind === 'window') { gap(); c.strokeRect(-h * .8, -.07, d.w * .8, .14); c.beginPath(); c.moveTo(-h * .8, 0); c.lineTo(h * .8, 0); c.stroke(); return; }
  if (d.kind === 'portcullis') { gap(); jambs(); c.fillStyle = wall; for (let i = 0; i < 5; i++) { c.beginPath(); c.arc(-h + .18 + (i * (d.w - .36)) / 4, 0, .05, 0, TAU); c.fill(); } return; }
  if (d.kind === 'secret') {
    if (d.open) { gap(); jambs(); }
    else { c.lineWidth = .1; c.beginPath(); c.moveTo(-h, 0); c.lineTo(h, 0); c.stroke(); }
    c.rotate((-(d.a ?? 0) * Math.PI) / 180);
    c.fillStyle = floor; c.beginPath(); c.arc(0, 0, .25, 0, TAU); c.fill(); word('S'); return;
  }
  gap(); jambs();
  const w = d.w - .24;
  if (d.open) { c.beginPath(); c.moveTo(-w / 2, 0); c.lineTo(-w / 2, -w * (d.kind === 'double' ? .5 : 1)); if (d.kind === 'double') { c.moveTo(w / 2, 0); c.lineTo(w / 2, -w * .5); } c.lineWidth = lw * 1.6; c.stroke(); return; }
  if (d.kind === 'double') { leaf(-w / 2, w / 2); leaf(0, w / 2); return; }
  leaf(-w / 2, w);
  if (d.kind === 'locked') { c.fillStyle = wall; c.beginPath(); c.arc(0, 0, .07, 0, TAU); c.fill(); }
  if (d.kind === 'trapped') { c.beginPath(); c.moveTo(-.1, -.09); c.lineTo(.1, .09); c.moveTo(.1, -.09); c.lineTo(-.1, .09); c.stroke(); }
  if (d.kind === 'oneway') { c.fillStyle = wall; c.beginPath(); c.moveTo(-.1, .18); c.lineTo(.1, .18); c.lineTo(0, .36); c.fill(); }
}

/** Paints a map. Order, bottom to top: rock, image, floor, grid, walls, marks, unexplored ground, tokens, selection. */
export function paint(c: Ctx, map: GameMap, o: PaintOptions) {
  FONT = o.look.font;
  const { look: { map: col }, view: v, w, h } = o, dpr = c.getTransform().a, k = v.k;
  const sel = new Set(o.selected);
  const X0 = -v.x / k, Y0 = -v.y / k, X1 = (w - v.x) / k, Y1 = (h - v.y) / k;
  const world = () => c.setTransform(dpr * k, 0, 0, dpr * k, dpr * v.x, dpr * v.y);
  const screen = () => c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const px = 1 / k;
  screen(); c.globalAlpha = 1; c.setLineDash([]);
  c.fillStyle = map.kind === 'hex' ? o.look.map.fog : col.rock; c.fillRect(0, 0, w, h);
  world();
  if (map.image) {
    const img = o.images?.(map.image.src);
    if (img) { c.globalAlpha = map.image.opacity; c.drawImage(img, map.image.x, map.image.y, map.image.w, map.image.h); c.globalAlpha = 1; }
  }
  if (map.image?.ground && map.kind === 'square') {
    const { x, y, w: iw, h: ih } = map.image;
    c.save(); c.beginPath(); c.rect(x, y, iw, ih); c.clip();
    // Rock dug out of the picture covers it.
    c.beginPath(); c.rect(x, y, iw, ih); for (const r of groundOf(map)) trace(c, r, true); c.fillStyle = col.rock; c.fill('evenodd');
    if (o.grid && k > 9) { c.globalAlpha = .4; gridLines(c, Math.max(x, X0), Math.max(y, Y0), Math.min(x + iw, X1), Math.min(y + ih, Y1), col.grid, px); c.globalAlpha = 1; }
    c.restore();
  }
  const seenHexes = map.kind === 'hex' ? visibleHexes(X0, Y0, X1, Y1) : [];
  if (map.kind === 'square') {
    const floor = new Path2D();
    for (const r of floorOf(map.items)) { r.forEach((p, i) => (i ? floor.lineTo(p[0], p[1]) : floor.moveTo(p[0], p[1]))); floor.closePath(); }
    c.lineJoin = 'round';
    // A faint grid on the rock shows where to draw. Left out when tiny.
    if (o.grid && k > 9 && !map.image) { c.globalAlpha = .28; gridLines(c, X0, Y0, X1, Y1, col.grid, px); c.globalAlpha = 1; }
    if (col.hatch) {
      const p = c.createPattern(hatch(col.hatch), 'repeat')!;
      p.setTransform(new DOMMatrix().scale(4 / 512));
      c.strokeStyle = col.rock; c.lineWidth = 1.5; if (!map.image) c.stroke(floor);
      c.strokeStyle = p; c.lineWidth = 1.5; c.stroke(floor);
    }
    c.strokeStyle = col.wall; c.lineWidth = .2; c.stroke(floor);
    c.fillStyle = col.floor; if (map.image) c.globalAlpha = .8; c.fill(floor, 'evenodd'); c.globalAlpha = 1;
    if (o.grid && k > 6) { c.save(); c.clip(floor, 'evenodd'); gridLines(c, X0, Y0, X1, Y1, col.grid, Math.max(px, .025)); c.restore(); }
    c.strokeStyle = col.wall; c.lineWidth = .1; c.stroke(floor);
  } else {
    for (const [q, r] of seenHexes) {
      const t = TERRAIN.get(map.hexes[hexKey([q, r])]?.t ?? '');
      c.beginPath(); trace(c, hexCorners(q, r), true);
      if (t) { c.fillStyle = t.color; c.fill(); }
      if (o.grid) { c.strokeStyle = t ? '#00000038' : col.grid; c.lineWidth = Math.max(px * .8, .02); c.stroke(); }
      if (t && k > 9) { const [x, y] = hexCentre(q, r); c.save(); c.translate(x, y); drawGlyphs(c, t.glyphs, .8, t.ink); c.restore(); }
    }
  }

  type Of<T, I = Item> = I extends { t: infer U } ? (T extends U ? I : never) : never;
  const by = <T extends Item['t']>(t: T) => map.items.filter((i) => i.t === t) as unknown as Of<T>[];
  for (const l of [...by('river'), ...by('road')]) {
    const river = l.t === 'river';
    c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); smooth(c, l.pts); c.strokeStyle = river ? '#ffffffb0' : '#fff8e8c0'; c.lineWidth = river ? .3 : .24; c.stroke();
    c.beginPath(); smooth(c, l.pts); c.strokeStyle = river ? '#2f74a3' : '#6b4a2a'; c.lineWidth = river ? .17 : .1; if (!river) c.setLineDash([.28, .2]); c.stroke(); c.setLineDash([]);
  }
  c.strokeStyle = col.wall; c.lineWidth = .16; c.lineCap = 'square'; c.lineJoin = 'miter';
  if (wallsShow(map, o.walls)) for (const i of by('wall')) { c.beginPath(); trace(c, i.pts, false); c.stroke(); }
  for (const i of by('symbol')) {
    const img = picture(i.kind, col.ink, col.floor, o.onImage);
    if (img) { c.save(); c.translate(i.x, i.y); c.rotate((i.a * Math.PI) / 180); c.drawImage(img, -i.s / 2, -i.s / 2, i.s, i.s); c.restore(); }
  }
  for (const i of by('door')) { c.save(); c.translate(i.x, i.y); c.rotate((i.a * Math.PI) / 180); drawDoor(c, i, col.wall, col.floor); c.restore(); }
  if (map.kind === 'hex') for (const [q, r] of seenHexes) {
    const site = map.hexes[hexKey([q, r])]?.c;
    const img = site && picture(site, '#14222d', '#ffffff', o.onImage);
    if (img) { const [x, y] = hexCentre(q, r); c.fillStyle = '#ffffffd9'; c.beginPath(); c.arc(x, y, .5, 0, TAU); c.fill(); c.drawImage(img, x - .42, y - .42, .84, .84); }
  }
  c.strokeStyle = col.ink; c.lineWidth = .08; c.lineCap = 'round'; c.lineJoin = 'round';
  for (const i of by('pen')) { c.beginPath(); smooth(c, i.pts); c.stroke(); }
  for (const i of by('text')) {
    c.font = `500 ${i.size}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    c.strokeStyle = map.kind === 'hex' ? '#ffffffcc' : col.floor; c.lineWidth = i.size * .28; c.strokeText(i.text, i.x, i.y);
    c.fillStyle = col.ink; c.fillText(i.text, i.x, i.y);
  }
  if (o.keys !== false) for (const i of by('key')) drawKey(c, i, k, sel.has(i.id) ? col.select : col.ink, map.kind === 'hex' ? '#ffffff' : col.floor, map.image?.ground ? 5 : 1.7);

  if (map.fog.on && (o.fog ?? 1) > 0) cover(c, map, o, dpr);
  world();
  if (o.tokens) drawTokens(c, map, o, px);
  if (sel.size) {
    c.strokeStyle = col.select; c.lineWidth = 2 * px; c.lineJoin = 'round';
    for (const i of map.items) if (sel.has(i.id)) outline(c, i, px);
  }
  screen();
}

function gridLines(c: Ctx, x0: number, y0: number, x1: number, y1: number, colour: string, width: number) {
  c.beginPath();
  for (let x = Math.floor(x0); x <= x1; x++) { c.moveTo(x, y0); c.lineTo(x, y1); }
  for (let y = Math.floor(y0); y <= y1; y++) { c.moveTo(x0, y); c.lineTo(x1, y); }
  c.strokeStyle = colour; c.lineWidth = width; c.stroke();
}
export function visibleHexes(x0: number, y0: number, x1: number, y1: number): Pt[] {
  const out: Pt[] = [], R3 = Math.sqrt(3);
  for (let q = Math.floor((x0 - 1) / 1.5); q <= Math.ceil((x1 + 1) / 1.5); q++)
    for (let r = Math.floor(y0 / R3 - q / 2 - 1); r <= Math.ceil(y1 / R3 - q / 2 + 1); r++) out.push([q, r]);
  return out;
}
/** Keys keep a readable size on screen when the map is far away. */
/** Keys grow as the map shrinks, by up to `most`: further on a picture, whose squares are many and small. */
function drawKey(c: Ctx, i: Key, k: number, ink: string, paper: string, most: number) {
  const s = Math.min(most, Math.max(1, (most > 2 ? 24 : 29) / k));
  c.save(); c.translate(i.x, i.y); c.scale(s, s); c.translate(-i.x, -i.y);
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = `600 .5px ${FONT}`;
  const w = Math.max(.62, c.measureText(i.n).width + .26);
  c.fillStyle = ink; c.beginPath(); c.roundRect(i.x - w / 2, i.y - .31, w, .62, .16); c.fill();
  c.fillStyle = paper; c.fillText(i.n, i.x, i.y + .03);
  if (i.name && k > 19) {
    c.font = `500 .36px ${FONT}`; c.lineJoin = 'round'; c.lineWidth = .14; c.strokeStyle = paper; c.fillStyle = ink;
    c.strokeText(i.name, i.x, i.y + .56); c.fillText(i.name, i.x, i.y + .56);
  }
  c.restore();
}
let coverCanvas: HTMLCanvasElement | null = null;
/** Unexplored ground is plain paper: the map seems to draw itself as the party goes. */
function cover(c: Ctx, map: GameMap, o: PaintOptions, dpr: number) {
  const f = (coverCanvas ??= document.createElement('canvas')), W = Math.ceil(o.w * dpr), H = Math.ceil(o.h * dpr);
  if (f.width !== W || f.height !== H) { f.width = W; f.height = H; }
  const g = f.getContext('2d')!, k = o.view.k * dpr;
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over';
  g.fillStyle = o.look.map.fog; g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'destination-out'; g.setTransform(k, 0, 0, k, o.view.x * dpr, o.view.y * dpr);
  g.beginPath();
  for (const s of Object.keys(map.fog.seen)) {
    const [x, y] = hexOf(s);
    if (map.kind === 'hex') trace(g, hexCorners(x, y, 1.04), true); else g.roundRect(x - .42, y - .42, 1.84, 1.84, .3);
  }
  g.fill();
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = o.fog ?? 1; c.drawImage(f, 0, 0); c.globalAlpha = 1;
}
/** Whether walls are drawn, and so can be picked. */
export const wallsShow = (map: GameMap, asked = false) => !map.image?.ground || !!map.image.lines || asked;
export const isSeen = (map: GameMap, x: number, y: number) =>
  !map.fog.on || !!map.fog.seen[map.kind === 'hex' ? hexKey(hexAt(x, y)) : `${Math.floor(x)},${Math.floor(y)}`];

function drawTokens(c: Ctx, map: GameMap, o: PaintOptions, px: number) {
  for (const a of o.tokens!) {
    if (a.side === 'foe' && (o.fog ?? 1) > .9 && !isSeen(map, a.x, a.y)) continue;
    const r = .4;
    c.globalAlpha = a.down ? .45 : 1;
    if (a.id === o.actorId || o.turnIds?.includes(a.id)) { c.beginPath(); c.arc(a.x, a.y, r + .1, 0, TAU); c.fillStyle = o.look.map.select; c.fill(); }
    c.beginPath();
    // The party is round and foes are square, so sides never depend on colour alone.
    if (a.side === 'party') c.arc(a.x, a.y, r, 0, TAU); else c.roundRect(a.x - r * .92, a.y - r * .92, r * 1.84, r * 1.84, .1);
    c.fillStyle = a.color; c.fill();
    const pic = a.pic && o.images?.(a.pic);
    if (pic) {
      // The colour stays as a ring round the picture.
      const s = r - .055; c.save(); c.beginPath();
      if (a.side === 'party') c.arc(a.x, a.y, s, 0, TAU); else c.roundRect(a.x - s * .92, a.y - s * .92, s * 1.84, s * 1.84, .07);
      c.clip(); c.drawImage(pic, a.x - s, a.y - s, s * 2, s * 2); c.restore();
      c.beginPath(); if (a.side === 'party') c.arc(a.x, a.y, r, 0, TAU); else c.roundRect(a.x - r * .92, a.y - r * .92, r * 1.84, r * 1.84, .1);
    }
    c.lineWidth = .05; c.strokeStyle = '#ffffff'; c.stroke();
    c.lineWidth = px; c.strokeStyle = '#000000aa'; c.stroke();
    if (pic) {
      // The letters move to a corner, so three goblins with one face can be told apart.
      c.font = `600 .24px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
      const w = Math.max(.3, c.measureText(a.letter).width + .14), x = a.x + r - w / 2 + .06, y = a.y + r - .1;
      c.fillStyle = a.color; c.beginPath(); c.roundRect(x - w / 2, y - .15, w, .3, .1); c.fill(); c.lineWidth = .025; c.strokeStyle = '#ffffff'; c.stroke();
      c.fillStyle = '#ffffff'; c.fillText(a.letter, x, y + .015);
    } else { c.fillStyle = '#ffffff'; c.font = `600 ${a.letter.length > 2 ? .3 : a.letter.length > 1 ? .38 : .5}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(a.letter, a.x, a.y + .03); }
    if (a.down) { c.strokeStyle = o.look.map.select; c.lineWidth = .08; c.beginPath(); c.moveTo(a.x - .28, a.y - .28); c.lineTo(a.x + .28, a.y + .28); c.stroke(); }
    c.globalAlpha = 1;
  }
}
function outline(c: Ctx, i: Item, px: number) {
  c.beginPath();
  if (i.t === 'shape') { if (i.cut) c.setLineDash([6 * px, 4 * px]); trace(c, i.pts, true); }
  else if ('pts' in i) trace(c, i.pts, false);
  else { const [x0, y0, x1, y1] = itemBox(i), m = 3 * px; c.roundRect(x0 - m, y0 - m, x1 - x0 + 2 * m, y1 - y0 + 2 * m, 4 * px); }
  c.stroke(); c.setLineDash([]);
}

/** The map as a picture, `k` pixels to a cell, with a margin of one. */
export async function toPng(map: GameMap, box: [number, number, number, number], k: number, o: Omit<PaintOptions, 'w' | 'h' | 'view'>): Promise<Blob> {
  await document.fonts.ready; await preload(map, o.look);
  const m = 1.2, w = Math.ceil((box[2] - box[0] + 2 * m) * k), h = Math.ceil((box[3] - box[1] + 2 * m) * k);
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
  const c = canvas.getContext('2d')!; c.setTransform(1, 0, 0, 1, 0, 0);
  paint(c, map, { ...o, w, h, view: { k, x: (m - box[0]) * k, y: (m - box[1]) * k } });
  return new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('That picture is too large for this browser. Choose a smaller size.'))), 'image/png'));
}
