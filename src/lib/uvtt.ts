// Reads Universal VTT files (.dd2vtt, .df2vtt, .uvtt), as made by Dungeondraft, Dungeon Alchemist and others.
// The picture becomes the floor, sight lines become walls, and portals become doors. Lights are left out.
import { dist, rect } from './geo';
import { newMap, uid, type GameMap, type Item, type Pt } from './model';

export interface Imported { map: GameMap; walls: number; doors: number; lights: number }
const MOST = 20_000;
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : NaN);
const list = (v: unknown): any[] => (Array.isArray(v) ? v.slice(0, MOST) : []);
const KINDS: [string, string][] = [['iVBOR', 'png'], ['/9j/', 'jpeg'], ['UklGR', 'webp']];

export const isUvtt = (j: any): boolean => !!j && typeof j === 'object' && !!j.resolution?.map_size && num(j.resolution.pixels_per_grid) > 0;

export function readUvtt(j: any, name: string): Imported {
  const wrong = (why: string) => new Error(`That map file could not be used: ${why}.`);
  if (!isUvtt(j)) throw wrong('it does not say how big the map is');
  const w = num(j.resolution.map_size.x), h = num(j.resolution.map_size.y), ox = num(j.resolution.map_origin?.x) || 0, oy = num(j.resolution.map_origin?.y) || 0;
  if (!(w > 0 && h > 0 && w <= 1000 && h <= 1000)) throw wrong('its size is not between 1 and 1,000 squares');
  // Places are in squares, counted from the file's own origin.
  const point = (p: any): Pt | null => { const x = num(p?.x) - ox, y = num(p?.y) - oy; return Number.isNaN(x + y) || Math.abs(x) > 1e4 || Math.abs(y) > 1e4 ? null : [x, y]; };
  const map = newMap('square', name.slice(0, 200) || 'Imported map'), walls: Item[] = [], doors: Item[] = [];
  map.scale = { per: 5, unit: 'feet' };
  for (const line of [...list(j.line_of_sight), ...list(j.objects_line_of_sight)].slice(0, MOST)) {
    const pts = list(line).map(point).filter((p): p is Pt => !!p).filter((p, i, a) => !i || dist(p, a[i - 1]!) > 1e-3);
    if (pts.length > 1) walls.push({ id: uid(), t: 'wall', pts });
  }
  for (const p of list(j.portals)) {
    const [a, b] = list(p?.bounds).map(point), wide = a && b ? dist(a, b) : 1;
    const at = a && b ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as Pt : point(p?.position);
    if (!at || wide < 0.05) continue;
    const turn = a && b ? Math.atan2(b[1] - a[1], b[0] - a[0]) : num(p?.rotation) || 0;
    doors.push({ id: uid(), t: 'door', x: at[0], y: at[1], a: ((turn * 180) / Math.PI + 360) % 180, w: Math.min(50, wide), kind: wide > 1.5 ? 'double' : 'door', open: p?.closed === false });
  }
  const raw = typeof j.image === 'string' ? j.image.replace(/^data:[^,]*,/, '').replace(/\s/g, '') : '', kind = KINDS.find(([start]) => raw.startsWith(start))?.[1];
  if (kind && /^[A-Za-z0-9+/=]+$/.test(raw)) map.image = { src: `data:image/${kind};base64,${raw}`, x: 0, y: 0, w, h, opacity: 1, locked: true, ground: true };
  // With no picture there is still a floor to walk on.
  else map.items.push({ id: uid(), t: 'shape', form: 'rect', pts: rect([0, 0], [w, h]) });
  map.items.push(...walls, ...doors);
  return { map, walls: walls.length, doors: doors.length, lights: list(j.lights).length };
}
