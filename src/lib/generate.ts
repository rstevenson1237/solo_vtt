// "Make one for me": dungeons from artgen-mapgen (the generator display-engine uses) and simple hex regions.
import { generateDungeon, layoutDungeon, newDungeon } from 'artgen-mapgen/dungeon/index.js';
import type { DungeonSpec } from 'artgen-mapgen/dungeon/spec.js';
import type { DungeonLayout } from 'artgen-mapgen/dungeon/layout.js';
import { Random } from 'display-engine/core';
import { SITES } from './content';
import { band, floorOf, groundOf, hexesWithin, inFloor, hexCentre, hexKey } from './geo';
import { newMap, uid, type GameMap, type Item, type Pt } from './model';

export interface DungeonAsk { seed: number; rooms: number; caves: number; loops: number; doors: number }
const pairs = (n: number[]): Pt[] => Array.from({ length: n.length / 2 }, (_, i) => [n[2 * i]!, n[2 * i + 1]!]);
const DOOR: Record<string, string> = { door: 'door', secret: 'secret', locked: 'locked', portcullis: 'portcullis', arch: 'arch', double: 'double' };

/** Turns an artgen dungeon into rooms, passages, inner walls and doors to draw and walk. */
export function dungeonItems(spec: DungeonSpec): { items: Item[]; at: DungeonLayout } {
  const at = layoutDungeon(spec), items: Item[] = [];
  for (const c of at.corridors) {
    const line = pairs(c.pts).filter((p, i, a) => !i || p[0] !== a[i - 1]![0] || p[1] !== a[i - 1]![1]);
    items.push({ id: uid(), t: 'shape', form: 'corridor', line, w: c.width, pts: c.outline ? pairs(c.outline) : band(line, c.width) });
  }
  for (const r of at.rooms) {
    const f = r.room.shape;
    items.push({ id: uid(), t: 'shape', form: f === 'rect' ? 'rect' : f === 'cave' ? 'cave' : f === 'circle' ? 'round' : 'poly', pts: pairs(r.outline) });
  }
  // Two floors that touch are one floor here, so the wall between them is drawn as one.
  for (const p of at.partitions) items.push({ id: uid(), t: 'wall', pts: pairs(p) });
  for (const d of at.doors) items.push({ id: uid(), t: 'door', x: d.x, y: d.y, a: d.angle + 90, kind: DOOR[d.kind] ?? 'door', w: Math.min(d.width, 1) });
  return { items, at };
}

export function makeDungeon(ask: DungeonAsk, name = 'Level 1'): GameMap {
  const side = Math.round(14 + Math.sqrt(ask.rooms) * 7);
  const spec = newDungeon('level', { cols: Math.round(side * 1.25), rows: side, seed: ask.seed });
  spec.gen = { ...spec.gen, rooms: ask.rooms, caves: ask.caves, loops: ask.loops, doors: ask.doors };
  const { items, at } = dungeonItems(generateDungeon(spec)), map = newMap('square', name);
  const rings = floorOf(items), ground = (x: number, y: number) => inFloor(rings, x, y);
  at.rooms.forEach((r, i) => {
    // The number stands above the middle where there is room, and the way in goes beside it.
    const x = Math.floor(r.cx) + .5, y = Math.floor(r.cy) + .5, up = ground(x, y - 1) ? 1 : 0;
    items.push({ id: uid(), t: 'key', n: String(r.number ?? i + 1), name: '', note: '', x, y: y - up });
    if (!i) { const side = [-1, 1].find((n) => ground(x + n, y)) ?? 0; items.push({ id: uid(), t: 'symbol', kind: 'stairs-up', x: x + side, y, a: 0, s: 1 }); }
  });
  return { ...map, items };
}
/** Where a party would walk in: beside a stair up, or the first room. */
export function entranceOf(map: GameMap): Pt {
  const stair = map.items.find((i) => i.t === 'symbol' && i.kind === 'stairs-up') as { x: number; y: number } | undefined;
  if (stair) { const rings = groundOf(map), next = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([x, y]) => inFloor(rings, stair.x + x!, stair.y + y!)); if (next) return [stair.x + next[0]!, stair.y + next[1]!]; }
  const k = map.items.find((i) => i.t === 'key');
  return k ? [k.x, k.y] : [0.5, 0.5];
}

/** An island of terrain: height and damp from smooth noise pick each hex. */
export function makeRegion(seed: number, radius: number, name = 'The wilds'): GameMap {
  const rnd = new Random(seed), map = newMap('hex', name);
  const field = () => { const waves = Array.from({ length: 5 }, () => [rnd.range(.15, .6), rnd.range(0, 6.3), rnd.range(0, 6.3)] as const);
    return ([x, y]: Pt) => waves.reduce((s, [f, a, p]) => s + Math.sin((x * Math.cos(a) + y * Math.sin(a)) * f + p), 0) / 5; };
  const height = field(), damp = field(), land: Pt[] = [];
  for (const h of hexesWithin([0, 0], radius)) {
    const p = hexCentre(h[0], h[1]), edge = Math.hypot(...p) / (radius * 1.6), up = height(p) + .35 - edge * edge * 1.1, wet = damp(p);
    const t = up < -.25 ? 'water' : up < -.12 ? (wet > .1 ? 'marsh' : 'grassland') : up > .62 ? 'mountains' : up > .42 ? (wet > .1 ? 'forested-hills' : 'hills')
      : wet > .32 ? 'forest-heavy' : wet > .08 ? 'forest' : wet < -.35 ? 'desert' : wet < -.1 ? 'plains' : 'grassland';
    map.hexes[hexKey(h)] = { t };
    if (t !== 'water') land.push(h);
  }
  for (const c of ['town', 'village', 'village', 'ruin', 'dungeon', 'tower-keep', 'cave', 'shrine']) {
    const h = rnd.pick(land);
    if (h && SITES.some((s) => s.id === c) && !map.hexes[hexKey(h)]!.c) map.hexes[hexKey(h)]!.c = c;
  }
  return map;
}
