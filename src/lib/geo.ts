// Geometry: shape outlines, the joined floor, snapping, hexes and lines of sight. No drawing and no state.
import ClipperLib from 'clipper-lib';
import { doorKind } from './content';
import type { Door, GameMap, Item, Pt, Shape, Wall } from './model';

export const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const S = 1000;
type Path = { X: number; Y: number }[];
const toPath = (pts: Pt[]): Path => pts.map(([x, y]) => ({ X: Math.round(x * S), Y: Math.round(y * S) }));
const fromPath = (p: Path): Pt[] => p.map((q) => [q.X / S, q.Y / S]);

// ---- outlines ----
export const rect = (a: Pt, b: Pt): Pt[] => {
  const [x0, x1] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])], [y0, y1] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])];
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
};
/** An ellipse (sides 1) or a regular polygon with flat sides up, filling the box from a to b. */
export function round(a: Pt, b: Pt, sides: number): Pt[] {
  const [p, , q] = rect(a, b) as [Pt, Pt, Pt, Pt];
  const cx = (p[0] + q[0]) / 2, cy = (p[1] + q[1]) / 2, rx = (q[0] - p[0]) / 2, ry = (q[1] - p[1]) / 2;
  const n = sides === 1 ? 48 : sides, grow = sides === 1 ? 1 : 1 / Math.cos(Math.PI / n);
  const turn = sides === 1 || sides % 2 ? -Math.PI / 2 : Math.PI / n;
  return Array.from({ length: n }, (_, i): Pt => {
    const t = turn + (i / n) * Math.PI * 2, g = sides % 2 && sides > 1 ? 1 : grow;
    return [cx + rx * g * Math.cos(t), cy + ry * g * Math.sin(t)];
  });
}
/** A band of width w along a line, square at the ends and corners, or rounded for caves. */
export function band(line: Pt[], w: number, rounded = false): Pt[] {
  const co = new ClipperLib.ClipperOffset(8, 0.03 * S), out: Path[] = [];
  const pts = line.length > 1 && line.some((p) => dist(p, line[0]!) > 1e-6) ? line : null;
  if (!pts) {
    const [x, y] = line[0]!, h = w / 2;
    return rounded ? round([x - h, y - h], [x + h, y + h], 1) : rect([x - h, y - h], [x + h, y + h]);
  }
  co.AddPath(toPath(pts), rounded ? ClipperLib.JoinType.jtRound : ClipperLib.JoinType.jtMiter,
    rounded ? ClipperLib.EndType.etOpenRound : ClipperLib.EndType.etOpenSquare);
  co.Execute(out, (w / 2) * S);
  out.sort((a, b) => Math.abs(ClipperLib.Clipper.Area(b)) - Math.abs(ClipperLib.Clipper.Area(a)));
  return out[0] ? out.slice(1).map(fromPath).reduce(joinHole, fromPath(out[0])) : rect(line[0]!, line[0]!);
}
/** A band that loops on itself has a hole, and a shape is one ring: walk in to the hole, round it, and back the same way. */
function joinHole(ring: Pt[], hole: Pt[]): Pt[] {
  let at = 0, from = 0, best = Infinity;
  ring.forEach((p, i) => hole.forEach((q, j) => { const d = dist(p, q); if (d < best) { best = d; at = i; from = j; } }));
  return [...ring.slice(0, at + 1), ...hole.slice(from), ...hole.slice(0, from + 1), ...ring.slice(at)];
}
/** Turns a smooth outline into a cave wall: even steps, each nudged in or out. The nudge depends only on the place. */
export function roughen(ring: Pt[], step = 0.4, amount = 0.13): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!, d = dist(a, b), n = Math.max(1, Math.round(d / step));
    if (d < 1e-6) continue;
    if (n === 1 && out.length && dist(out[out.length - 1]!, a) < step * 0.7) continue;
    for (let k = 0; k < n; k++) {
      const x = a[0] + ((b[0] - a[0]) * k) / n, y = a[1] + ((b[1] - a[1]) * k) / n;
      const h = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453, way = b[0] - a[0] || b[1] - a[1], r = (h - Math.floor(h) - 0.5) * 2 * amount * Math.sign(way);
      out.push([x - ((b[1] - a[1]) / d) * r, y + ((b[0] - a[0]) / d) * r]);
    }
  }
  return out.length > 2 ? out : ring;
}

// ---- the floor ----
/** The last few floors worked out: the one drawn, and the one walked on where a picture is the ground. */
let cache: { shapes: Shape[]; rings: Pt[][] }[] = [];
/** Every floor shape joined in drawing order, with cuts taken out. Rings wind so an even-odd fill is right. */
export function floorOf(items: Item[]): Pt[][] {
  const shapes = items.filter((i): i is Shape => i.t === 'shape');
  const had = cache.find((c) => shapes.length === c.shapes.length && shapes.every((s, i) => s === c.shapes[i]));
  if (had) return had.rings;
  let paths: Path[] = [];
  // Neighbours of the same sort are done in one pass: order only matters between floor and cut.
  for (let i = 0; i < shapes.length;) {
    const cut = !!shapes[i]!.cut, c = new ClipperLib.Clipper(), next: Path[] = [];
    if (paths.length) c.AddPaths(paths, ClipperLib.PolyType.ptSubject, true);
    for (; i < shapes.length && !!shapes[i]!.cut === cut; i++) {
      const p = toPath(shapes[i]!.pts);
      if (!ClipperLib.Clipper.Orientation(p)) p.reverse();
      c.AddPath(p, ClipperLib.PolyType.ptClip, true);
    }
    c.Execute(cut ? ClipperLib.ClipType.ctDifference : ClipperLib.ClipType.ctUnion, next,
      ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
    paths = next;
  }
  // Specks left where brush strokes just miss each other are neither room nor rock.
  paths = paths.filter((p) => Math.abs(ClipperLib.Clipper.Area(p)) > 0.2 * S * S);
  const rings = paths.map(fromPath);
  cache = [{ shapes, rings }, ...cache].slice(0, 4);
  return rings;
}
let grounds = new WeakMap<object, Shape>();
/** The floor people stand on: what is drawn, and the whole of an imported picture less any rock dug out of it. */
export function groundOf(map: GameMap): Pt[][] {
  const im = map.image;
  if (!im?.ground || map.kind === 'hex') return floorOf(map.items);
  let under = grounds.get(im);
  if (!under) grounds.set(im, (under = { id: 'ground', t: 'shape', form: 'rect', pts: rect([im.x, im.y], [im.x + im.w, im.y + im.h]) }));
  return floorOf([under, ...map.items]);
}
export function inRing(ring: Pt[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!, [xj, yj] = ring[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export const inFloor = (rings: Pt[][], x: number, y: number) => rings.reduce((n, r) => n + (inRing(r, x, y) ? 1 : 0), 0) % 2 === 1;

export type Seg = [number, number, number, number];
export const ringSegs = (ring: Pt[], closed = true): Seg[] =>
  ring.slice(0, closed ? undefined : -1).map((p, i) => { const q = ring[(i + 1) % ring.length]!; return [p[0], p[1], q[0], q[1]]; });
export function nearestOnSeg([x0, y0, x1, y1]: Seg, x: number, y: number): { p: Pt; d: number } {
  const dx = x1 - x0, dy = y1 - y0, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / l)) : 0;
  const p: Pt = [x0 + t * dx, y0 + t * dy];
  return { p, d: dist(p, [x, y]) };
}
export const lineDistance = (pts: Pt[], x: number, y: number, closed = false) =>
  Math.min(...ringSegs(pts, closed).map((s) => nearestOnSeg(s, x, y).d), pts.length === 1 ? dist(pts[0]!, [x, y]) : Infinity);

const cross = (a: Seg, b: Seg): Pt | null => {
  const d = (a[2] - a[0]) * (b[3] - b[1]) - (a[3] - a[1]) * (b[2] - b[0]);
  if (Math.abs(d) < 1e-9) return null;
  const t = ((b[0] - a[0]) * (b[3] - b[1]) - (b[1] - a[1]) * (b[2] - b[0])) / d;
  const u = ((b[0] - a[0]) * (a[3] - a[1]) - (b[1] - a[1]) * (a[2] - a[0])) / d;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + t * (a[2] - a[0]), a[1] + t * (a[3] - a[1])] : null;
};

// ---- doors ----
/**
 * Where a door goes for a pointer at (x, y): on a slanted wall if one is close, else on the nearest edge of the cell
 * under the pointer, with edges that have a wall or cross a passage winning over edges in the middle of a floor.
 * The angle is the wall's own direction, in degrees. `ok` is false where there is nothing to hang a door on.
 */
export function doorSpot(map: GameMap, x: number, y: number): { x: number; y: number; a: number; ok: boolean } {
  const rings = groundOf(map);
  const segs = outlineSegs(map);
  let slant: { d: number; x: number; y: number; a: number } | null = null;
  for (const s of segs) {
    if (Math.abs(s[0] - s[2]) < 0.01 || Math.abs(s[1] - s[3]) < 0.01) continue;
    const n = nearestOnSeg(s, x, y);
    if (n.d < 0.45 && (!slant || n.d < slant.d)) slant = { d: n.d, x: n.p[0], y: n.p[1], a: (Math.atan2(s[3] - s[1], s[2] - s[0]) * 180) / Math.PI };
  }
  if (slant) return { x: slant.x, y: slant.y, a: slant.a, ok: true };
  const edgesOf = (cx: number, cy: number) => [
    { x: cx + 0.5, y: cy, a: 0, d: y - cy }, { x: cx + 0.5, y: cy + 1, a: 0, d: cy + 1 - y },
    { x: cx, y: cy + 0.5, a: 90, d: x - cx }, { x: cx + 1, y: cy + 0.5, a: 90, d: cx + 1 - x },
  ].map((e) => {
    const across: Pt = e.a ? [0.5, 0] : [0, 0.5], along: Pt = e.a ? [0, 1] : [1, 0];
    const f = (dx: number, dy: number) => inFloor(rings, e.x + dx, e.y + dy);
    const onWall = segs.some((s) => nearestOnSeg(s, e.x, e.y).d < 0.06);
    const passage = f(across[0], across[1]) && f(-across[0], -across[1])
      && (!f(along[0] + across[0], along[1] + across[1]) || !f(along[0] - across[0], along[1] - across[1]))
      && (!f(-along[0] + across[0], -along[1] + across[1]) || !f(-along[0] - across[0], -along[1] - across[1]));
    return { ...e, ok: onWall || passage, score: e.d - (onWall ? 0.45 : passage ? 0.5 : 0) };
  });
  const cx = Math.floor(x), cy = Math.floor(y), least = <T,>(list: T[], f: (t: T) => number) => list.reduce((a, b) => (f(b) < f(a) ? b : a));
  let best = least(edgesOf(cx, cy), (e) => e.score);
  if (!best.ok) { // not at a wall: the nearest one within reach
    const reach = [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => edgesOf(cx + i, cy + j))).filter((e) => e.ok && dist([e.x, e.y], [x, y]) < 1.3);
    if (reach.length) best = least(reach, (e) => dist([e.x, e.y], [x, y]));
  }
  return { x: best.x, y: best.y, a: best.a, ok: best.ok || !rings.length };
}
/** Doors for a new corridor: one wherever its line passes through the outline of a room already on the map. */
export function doorsAlong(line: Pt[], w: number, items: Item[]): Omit<Door, 'id'>[] {
  // The band runs half its width past each end, so a corridor that only touches a room still meets its wall.
  const on = (a: Pt, b: Pt): Pt => { const d = dist(a, b) || 1, k = w / 2 + 0.05; return [a[0] + ((a[0] - b[0]) / d) * k, a[1] + ((a[1] - b[1]) / d) * k]; };
  if (line.length > 1) line = [on(line[0]!, line[1]!), ...line.slice(1, -1), on(line[line.length - 1]!, line[line.length - 2]!)];
  const edge = floorOf(items).flatMap((r) => ringSegs(r));
  const out: Omit<Door, 'id'>[] = [];
  for (const s of items) {
    if (s.t !== 'shape' || s.cut || s.form === 'corridor' || s.form === 'cave') continue;
    for (const leg of ringSegs(line, false)) for (const wall of ringSegs(s.pts)) {
      const p = cross(leg, wall);
      if (!p || !edge.some((e) => nearestOnSeg(e, p[0], p[1]).d < 0.02) || out.some((d) => dist([d.x, d.y], p) < 0.6)) continue;
      out.push({ t: 'door', x: p[0], y: p[1], a: (Math.atan2(wall[3] - wall[1], wall[2] - wall[0]) * 180) / Math.PI % 180, kind: 'door', w });
    }
  }
  return out;
}

// ---- sight ----
export const doorSeg = (d: Door): Seg => {
  const c = Math.cos((d.a * Math.PI) / 180) * (d.w / 2), s = Math.sin((d.a * Math.PI) / 180) * (d.w / 2);
  return [d.x - c, d.y - s, d.x + c, d.y + s];
};
export const crosses = (a: Seg, b: Seg) => cross(a, b) !== null;
/** How close a door's middle comes to a step. */
export const near = (door: Seg, step: Seg) => nearestOnSeg(step, (door[0] + door[2]) / 2, (door[1] + door[3]) / 2).d;
let segCache: { items: Item[]; image: GameMap['image']; segs: Seg[] } | null = null;
/** Every line that stops people: the edges of floor and the walls. Rooms drawn on a picture keep their walls too. */
export function outlineSegs(map: GameMap): Seg[] {
  if (segCache?.items === map.items && segCache.image === map.image) return segCache.segs;
  const ground = groundOf(map), drawn = floorOf(map.items);
  const segs = [...new Set([...ground, ...drawn])].flatMap((r) => ringSegs(r)).concat(map.items.filter((i): i is Wall => i.t === 'wall').flatMap((w) => ringSegs(w.pts, false)));
  segCache = { items: map.items, image: map.image, segs };
  return segs;
}
export const letsSight = (d: Door) => doorKind(d.kind).sight === 'always' || !!d.open;
/** The cells seen from the middle of a cell, out to `radius` cells: floor edges, walls and shut doors stop sight. */
export function seenFrom(map: GameMap, from: Pt, radius: number): string[] {
  const rings = groundOf(map), ox = Math.floor(from[0]) + 0.5, oy = Math.floor(from[1]) + 0.5;
  const doors = map.items.filter((i): i is Door => i.t === 'door');
  const open = doors.filter(letsSight), shut = doors.filter((d) => !letsSight(d)).map(doorSeg);
  const near = (s: Seg) => nearestOnSeg(s, ox, oy).d <= radius + 1;
  const walls = outlineSegs(map).filter(near);
  const gap = (p: Pt) => open.some((d) => nearestOnSeg(doorSeg(d), p[0], p[1]).d < 0.12);
  const clear = (tx: number, ty: number) => {
    const ray: Seg = [ox, oy, tx, ty];
    return !shut.some((s) => cross(ray, s)) && !walls.some((s) => { const p = cross(ray, s); return p !== null && !gap(p); });
  };
  const out: string[] = [], r = Math.ceil(radius);
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (dx * dx + dy * dy > (radius + 0.5) ** 2) continue;
    const x = ox + dx, y = oy + dy;
    if ((dx === 0 && dy === 0) || (inFloor(rings, x, y) && clear(x, y))) out.push(`${x - 0.5},${y - 0.5}`);
  }
  return out;
}
/** Every cell a token crosses on a straight move, so exploring shows what was passed on the way. */
export function cellsBetween(a: Pt, b: Pt): Pt[] {
  const n = Math.max(1, Math.ceil(dist(a, b) * 2)), out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const p: Pt = [Math.floor(a[0] + ((b[0] - a[0]) * i) / n) + 0.5, Math.floor(a[1] + ((b[1] - a[1]) * i) / n) + 0.5];
    if (!out.length || dist(out[out.length - 1]!, p) > 0.1) out.push(p);
  }
  return out;
}

// ---- hexes (flat top, axial, circumradius 1) ----
const R3 = Math.sqrt(3);
export const hexCentre = (q: number, r: number): Pt => [1.5 * q, R3 * (r + q / 2)];
export function hexAt(x: number, y: number): Pt {
  const q = (2 / 3) * x, r = (-1 / 3) * x + (R3 / 3) * y, s = -q - r;
  let rq = Math.round(q), rr = Math.round(r); const rs = Math.round(s);
  const dq = Math.abs(rq - q), dr = Math.abs(rr - r), ds = Math.abs(rs - s);
  if (dq > dr && dq > ds) rq = -rr - rs; else if (dr > ds) rr = -rq - rs;
  return [rq + 0, rr + 0];
}
export const hexKey = (h: Pt) => `${h[0]},${h[1]}`;
export const hexOf = (key: string) => key.split(',').map(Number) as Pt;
export const hexCorners = (q: number, r: number, k = 1): Pt[] => {
  const [cx, cy] = hexCentre(q, r);
  return Array.from({ length: 6 }, (_, i): Pt => [cx + k * Math.cos((i * Math.PI) / 3), cy + k * Math.sin((i * Math.PI) / 3)]);
};
export const hexDistance = (a: Pt, b: Pt) => (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[0] + a[1] - b[0] - b[1])) / 2;
export function hexesWithin(h: Pt, n: number): Pt[] {
  const out: Pt[] = [];
  for (let q = -n; q <= n; q++) for (let r = Math.max(-n, -q - n); r <= Math.min(n, -q + n); r++) out.push([h[0] + q, h[1] + r]);
  return out;
}

// ---- items ----
export type Box = [number, number, number, number];
export function boxOf(pts: Pt[]): Box {
  let b: Box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of pts) b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)];
  return b;
}
export const itemBox = (i: Item): Box => 'pts' in i ? boxOf(i.pts)
  : i.t === 'symbol' ? [i.x - i.s / 2, i.y - i.s / 2, i.x + i.s / 2, i.y + i.s / 2]
  : i.t === 'text' ? [i.x - i.text.length * i.size * 0.26, i.y - i.size * 0.6, i.x + i.text.length * i.size * 0.26, i.y + i.size * 0.6]
  : [i.x - 0.5, i.y - 0.5, i.x + 0.5, i.y + 0.5];
export function moveItem(i: Item, dx: number, dy: number) {
  const m = (p: Pt): Pt => [p[0] + dx, p[1] + dy];
  if ('pts' in i) { i.pts = i.pts.map(m); if (i.t === 'shape' && i.line) i.line = i.line.map(m); } else { i.x += dx; i.y += dy; }
}
/** The box round everything on a map, for "show it all" and for export. */
/** The box round what the party has explored. */
export function seenBox(map: GameMap): Box | null {
  const pts = Object.keys(map.fog.seen).flatMap((s): Pt[] => { const p = hexOf(s); return map.kind === 'hex' ? hexCorners(p[0], p[1]) : [p, [p[0] + 1, p[1] + 1]]; });
  return pts.length ? boxOf(pts) : null;
}
export function mapBox(map: GameMap, tokens: Pt[] = []): Box | null {
  const pts: Pt[] = [...tokens];
  for (const i of map.items) if (!(i.t === 'shape' && i.cut)) { const b = itemBox(i); pts.push([b[0], b[1]], [b[2], b[3]]); }
  for (const k of Object.keys(map.hexes)) { const [q, r] = hexOf(k); pts.push(...hexCorners(q, r)); }
  if (map.image) pts.push([map.image.x, map.image.y], [map.image.x + map.image.w, map.image.y + map.image.h]);
  return pts.length ? boxOf(pts) : null;
}
