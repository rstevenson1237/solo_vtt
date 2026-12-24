// Where a token can stand and step. Arrow keys obey the walls; dragging never has to.
import { crosses, doorSeg, floorOf, hexAt, hexCentre, inFloor, near, outlineSegs } from './geo';
import { doorKind } from './content';
import type { Door, GameMap, Pt } from './model';

const passable = (d: Door) => !!d.open || doorKind(d.kind).id === 'arch';
const cellOf = (p: Pt): Pt => [Math.floor(p[0]) + 0.5, Math.floor(p[1]) + 0.5];

/** What stands between two neighbouring cells: nothing, a shut door, or a wall. */
export function stepTo(map: GameMap, a: Pt, b: Pt): 'free' | 'wall' | Door {
  const rings = floorOf(map.items);
  // Off the drawn floor, as on a traced picture, there is nothing to bump into.
  if (map.kind === 'hex' || !inFloor(rings, a[0], a[1])) return 'free';
  const step = [...cellOf(a), ...cellOf(b)] as [number, number, number, number], doors = map.items.filter((i): i is Door => i.t === 'door');
  const met = doors.find((d) => crosses(step, doorSeg(d)) || near(doorSeg(d), step) < 0.05);
  if (met) return passable(met) ? 'free' : met;
  if (!inFloor(rings, b[0], b[1])) return 'wall';
  return outlineSegs(map).some((s) => crosses(step, s)) ? 'wall' : 'free';
}

/** Free cells nearest to a place by walking, so nobody lands in rock or behind a shut door. */
export function standing(map: GameMap, from: Pt, count: number, taken: Pt[], opts: { far?: number; seenOnly?: boolean } = {}): Pt[] {
  if (map.kind === 'hex') {
    const c = hexCentre(...hexAt(from[0], from[1]));
    return Array.from({ length: count }, (_, i): Pt => (count === 1 ? c : [c[0] + 0.44 * Math.cos((i * 2 * Math.PI) / count - Math.PI / 2), c[1] + 0.44 * Math.sin((i * 2 * Math.PI) / count - Math.PI / 2)]));
  }
  const rings = floorOf(map.items), anyFloor = inFloor(rings, from[0], from[1]);
  const seen = new Set<string>(), queue: { p: Pt; n: number }[] = [{ p: cellOf(from), n: 0 }], good: Pt[] = [], spare: Pt[] = [];
  seen.add(String(queue[0]!.p));
  for (let i = 0; i < queue.length && i < 1500 && good.length < count; i++) {
    const { p, n } = queue[i]!;
    if (!taken.some((t) => Math.hypot(t[0] - p[0], t[1] - p[1]) < 0.6)) {
      const hidden = opts.seenOnly && map.fog.on && !map.fog.seen[`${p[0] - 0.5},${p[1] - 0.5}`];
      if (n >= (opts.far ?? 0) && !hidden) good.push(p); else spare.push(p);
    }
    for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as Pt[]) {
      const q: Pt = [p[0] + dx, p[1] + dy];
      if (seen.has(String(q)) || (anyFloor && stepTo(map, p, q) !== 'free')) continue;
      seen.add(String(q)); queue.push({ p: q, n: n + 1 });
    }
  }
  return [...good, ...spare.reverse()].slice(0, count);
}

/** The floor cell nearest to a point, explored if the map hides the rest. */
export function nearestFloor(map: GameMap, to: Pt): Pt {
  if (map.kind === 'hex') return to;
  const rings = floorOf(map.items);
  if (!rings.length) return cellOf(to);
  let best: Pt = cellOf(to), d = Infinity;
  const look = (p: Pt) => { const n = Math.hypot(p[0] - to[0], p[1] - to[1]); if (n < d && inFloor(rings, p[0], p[1])) { d = n; best = p; } };
  const seen = map.fog.on ? Object.keys(map.fog.seen) : [];
  if (seen.length) { for (const s of seen) { const [x, y] = s.split(',').map(Number) as Pt; look([x + 0.5, y + 0.5]); } if (d < Infinity) return best; }
  for (const r of rings) { const xs = r.map((p) => p[0]), ys = r.map((p) => p[1]); for (let x = Math.floor(Math.min(...xs)); x < Math.max(...xs); x++) for (let y = Math.floor(Math.min(...ys)); y < Math.max(...ys); y++) look([x + 0.5, y + 0.5]); }
  return best;
}

/** One step for a marching party: the leader goes ahead and each of the others steps where the one before stood. */
export function march(leader: { id: string; x: number; y: number }, to: Pt, others: { id: string; x: number; y: number }[]): Map<string, Pt> {
  const at = new Map<string, Pt>([[leader.id, to]]); let gap: Pt = [leader.x, leader.y];
  for (const o of [...others].sort((a, b) => Math.hypot(a.x - leader.x, a.y - leader.y) - Math.hypot(b.x - leader.x, b.y - leader.y))) { at.set(o.id, gap); gap = [o.x, o.y]; }
  return at;
}
