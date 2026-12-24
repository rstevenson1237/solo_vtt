// Reads a region from a setting's own site: its maps, with every location keyed by its code and its write-up.
// setting_builder writes the file in tools/tabletop.py; a change to the format is a change to both.
import type { DungeonSpec } from 'artgen-mapgen/dungeon/spec.js';
import { creatures, map as clean, place } from './backup';
import { SYMBOLS } from './content';
import { dungeonItems, entranceOf } from './generate';
import { newMap, uid, type Campaign, type Creature, type GameMap, type Item, type Key, type Place, type Pt } from './model';

export interface Region { book: string; title: string; name: string;
  /** Each map, and by key id the maps and locations beyond it that a key leads to. */
  maps: GameMap[]; leads: Map<string, string[]>;
  /** Every creature of the setting, not only this region's. */
  creatures: Creature[];
  /** Its die and the tables time rolls there. */
  place: Place | null }
const FORMAT = 'setting-tabletop', MOST = 1000;
const list = (v: unknown): any[] => (Array.isArray(v) ? v.slice(0, 5000).filter((x) => x && typeof x === 'object') : []);
const slug = (v: unknown) => String(v ?? '').replace(/[^\w.-]+/g, '-').slice(0, 90);

export const isRegion = (j: any): boolean => !!j && typeof j === 'object' && j.format === FORMAT;

/** The marks artgen's file draws in its rooms, and each stair or shaft that leaves the map, against its wall. */
function marks(spec: any): Item[] {
  const sym = (kind: unknown, x: number, y: number): Item[] => (SYMBOLS.some((s) => s.id === kind) ? [{ id: uid(), t: 'symbol', kind: String(kind), x, y, a: 0, s: 1 }] : []);
  const wall: Record<string, (r: any) => Pt> = { n: (r) => [r.x + r.w / 2, r.y + 1], s: (r) => [r.x + r.w / 2, r.y + r.h - 1], w: (r) => [r.x + 1, r.y + r.h / 2], e: (r) => [r.x + r.w - 1, r.y + r.h / 2] };
  return [...list(spec.overlay?.symbols).flatMap((s) => sym(s.kind, s.x, s.y)),
    ...list(spec.rooms).flatMap((r) => list(r.exits).flatMap((e) => sym(e.kind, ...(wall[e.side] ?? wall.n!)(r))))];
}
const svgUrl = (svg: string) => `data:image/svg+xml;base64,${btoa(Array.from(new TextEncoder().encode(svg), (b) => String.fromCharCode(b)).join(''))}`;

export function readRegion(j: any): Region {
  if (!isRegion(j)) throw new Error('That file does not hold a region.');
  if (j.version > 1) throw new Error('That region was made for a newer version of Solo VTT. Reload this page and try again.');
  const book = slug(j.setting) || 'setting', code = String(j.region ?? ''), leads: Region['leads'] = new Map(), maps: GameMap[] = [];
  const here = place({ ...j, id: `${book}/${slug(code)}`, die: Number(/^d(\d+)$/.exec(String(j.die))?.[1]) });
  for (const m of list(j.maps).slice(0, 50)) {
    if (!(m.cols > 0 && m.rows > 0 && m.cols <= MOST && m.rows <= MOST)) continue;
    const base = newMap('square', [m.id, m.name].filter(Boolean).join(' ')), items: Item[] = [];
    if (m.dungeon) {
      try { items.push(...dungeonItems(m.dungeon as DungeonSpec).items, ...marks(m.dungeon)); } catch { continue; }
      base.fog.on = true;
    } else if (typeof m.picture === 'string' && m.picture.startsWith('<svg ')) base.image = { src: svgUrl(m.picture), x: 0, y: 0, w: m.cols, h: m.rows, opacity: 1, locked: true, ground: true };
    else continue;
    for (const k of list(m.keys)) {
      const id = uid(), to = Array.isArray(k.to) ? k.to.filter((t: unknown): t is string => typeof t === 'string').slice(0, 20) : [];
      items.push({ id, t: 'key', n: k.code, name: k.name, note: k.note, x: k.x, y: k.y, who: k.creatures });
      if (to.length) leads.set(id, to);
    }
    maps.push(clean({ ...base, scale: m.scale, items, source: `${book}/${slug(m.id)}`, ...(here ? { region: here.id } : {}) }, base.id));
  }
  if (!maps.length) throw new Error('That region holds no map that can be drawn.');
  return { book, title: String(j.title ?? '').slice(0, 200) || 'Untitled campaign', name: [code, j.name].filter(Boolean).join(' ').slice(0, 200), maps, leads, creatures: creatures(j.creatures), place: here };
}

const keysOf = (m: GameMap) => m.items.filter((i): i is Key => i.t === 'key');
/** Where the way into a map is: its first key that leads off it, or else what the map itself shows. */
export function wayIn(m: GameMap): Pt { const k = keysOf(m).find((x) => x.link) ?? keysOf(m)[0]; return k ? [k.x, k.y] : entranceOf(m); }

/** Adds the maps a campaign does not have yet, takes the setting's creatures as they are now, and joins keys to the maps they lead to, both ways. Returns the region's first map and how many came in. */
export function joinRegion(c: Campaign, r: Region): { first: string; added: number } {
  const fresh = r.maps.filter((m) => !c.maps.some((x) => x.source === m.source));
  // A map already here stays as it was left; its keys only learn who is met there now, and it which region it is in.
  for (const m of r.maps) { const old = c.maps.find((x) => x.source === m.source); if (old && m.region) old.region = m.region; }
  if (r.place) c.places = [...(c.places ?? []).filter((p) => p.id !== r.place!.id), r.place];
  for (const m of r.maps) for (const k of keysOf(m)) { const old = c.maps.find((x) => x.source === m.source)?.items.find((i): i is Key => i.t === 'key' && i.n === k.n); if (old && k.who) old.who = k.who; }
  c.maps.push(...fresh);
  if (r.creatures.length) c.creatures = [...(c.creatures ?? []).filter((x) => !r.creatures.some((y) => y.name === x.name)), ...r.creatures];
  const book = c.maps.filter((m) => m.source?.startsWith(`${r.book}/`));
  for (const m of fresh) for (const k of keysOf(m)) for (const to of r.leads.get(k.id) ?? []) {
    const there = book.find((x) => x !== m && x.source === `${r.book}/${slug(to)}`) ?? book.find((x) => x.id !== m.id && keysOf(x).some((y) => y.n === to));
    if (!there) continue;
    k.link ??= there.id;
    const back = keysOf(there).find((y) => y.n === to);
    if (back) back.link ??= m.id;
  }
  return { first: c.maps.find((m) => m.source === r.maps[0]!.source)!.id, added: fresh.length };
}
