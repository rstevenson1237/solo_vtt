// What a campaign is. Everything here is plain JSON: it is what the browser stores and what a backup file holds.
import type { MapKind, Table } from './content';
import { STARTER_TABLES } from './content';

/** Square maps use grid cells, hex maps use hex-widths-from-centre units. Never pixels. */
export type Pt = [number, number];
export interface Shape { id: string; t: 'shape'; form: 'rect' | 'round' | 'poly' | 'cave' | 'corridor'; cut?: boolean; pts: Pt[]; line?: Pt[]; w?: number }
export interface Wall { id: string; t: 'wall'; pts: Pt[] }
export interface Door { id: string; t: 'door'; x: number; y: number; a: number; kind: string; open?: boolean; w: number }
export interface Sym { id: string; t: 'symbol'; kind: string; x: number; y: number; a: number; s: number }
export interface Text { id: string; t: 'text'; x: number; y: number; text: string; size: number }
export interface Pen { id: string; t: 'pen'; pts: Pt[] }
export interface Key { id: string; t: 'key'; n: string; name: string; note: string; x: number; y: number; link?: string }
export interface Line { id: string; t: 'road' | 'river'; pts: Pt[] }
export type Item = Shape | Wall | Door | Sym | Text | Pen | Key | Line;

export interface Hex { t?: string; c?: string }
export interface GameMap {
  id: string; name: string; kind: MapKind;
  scale: { per: number; unit: string };
  items: Item[];
  hexes: Record<string, Hex>;
  /** What has been explored, as "x,y" cells or "q,r" hexes. Only used while `on`. */
  fog: { on: boolean; seen: Record<string, 1>; radius: number };
  image?: { src: string; x: number; y: number; w: number; h: number; opacity: number; locked: boolean };
}
export type FieldType = 'number' | 'counter' | 'roll' | 'text';
export interface Field { id: string; label: string; type: FieldType; start: string }
export interface Actor {
  id: string; name: string; letter: string; color: string; side: 'party' | 'foe';
  fields: Record<string, string>; note: string;
  mapId?: string; x: number; y: number; init?: number; down?: boolean;
}
export interface Timer { id: string; name: string; left: number; every: number; table?: string }
export interface Entry { id: string; at: number; clock: number; type: 'note' | 'roll' | 'table' | 'time' | 'fight'; title: string; text?: string }
export interface Fight { mode: 'side' | 'each'; round: number; turn: number; first?: 'party' | 'foe' }

export interface Campaign {
  format: 'solo-vtt'; version: 1;
  id: string; name: string; made: number; changed: number; backedUp?: number;
  mapId: string; maps: GameMap[];
  actors: Actor[]; fields: Field[];
  tables: Table[];
  /** Minutes since the campaign began. */
  clock: number; timers: Timer[];
  fight?: Fight;
  log: Entry[];
}

export const uid = () => Math.random().toString(36).slice(2, 9);
export const COLOURS = ['#b3331f', '#c77812', '#2f7d4a', '#23598f', '#6d4a99', '#a8325e', '#3d4a55'];

export const newMap = (kind: MapKind, name: string): GameMap => ({
  id: uid(), name, kind, items: [], hexes: {},
  scale: kind === 'hex' ? { per: 6, unit: 'miles' } : { per: 10, unit: 'feet' },
  fog: { on: false, seen: {}, radius: kind === 'hex' ? 1 : 4 },
});

export function newCampaign(name: string, map: GameMap): Campaign {
  const now = Date.now();
  return {
    format: 'solo-vtt', version: 1, id: uid(), name, made: now, changed: now, mapId: map.id, maps: [map],
    actors: [], tables: STARTER_TABLES.map((t) => ({ ...t, id: uid() })),
    fields: [
      { id: 'hp', label: 'HP', type: 'counter', start: '6' },
      { id: 'ac', label: 'AC', type: 'number', start: '10' },
      { id: 'hit', label: 'To hit', type: 'roll', start: 'd20' },
      { id: 'init', label: 'Initiative', type: 'roll', start: 'd6' },
    ],
    clock: 8 * 60, timers: [], log: [],
  };
}

export const TURN = 10, WATCH = 240, DAY = 1440;
export function clockText(minutes: number, kind: MapKind) {
  const day = Math.floor(minutes / DAY) + 1, m = minutes % DAY;
  const time = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  return kind === 'hex' ? `Day ${day}, watch ${Math.floor(m / WATCH) + 1}` : `Day ${day}, ${time}`;
}

/** Goblin, or Goblin 1 to 3 for three; numbers already used are skipped. */
export function batchNames(name: string, count: number, taken: string[]): string[] {
  if (count === 1 && !taken.includes(name)) return [name];
  const out: string[] = [];
  for (let n = 1; out.length < count; n++) if (!taken.includes(`${name} ${n}`)) out.push(`${name} ${n}`);
  return out;
}
export function nextLetter(taken: string[]): string {
  for (let i = 0; ; i++) {
    const s = i < 26 ? String.fromCharCode(65 + i) : String.fromCharCode(65 + Math.floor(i / 26) - 1, 65 + (i % 26));
    if (!taken.includes(s)) return s;
  }
}
export function nextKey(map: GameMap): string {
  const used = map.items.flatMap((i) => (i.t === 'key' ? [parseInt(i.n, 10) || 0] : []));
  return String(Math.max(0, ...used) + 1);
}

/** Reads a backup file. Throws a sentence the user can act on. */
export function readBackup(text: string): Campaign {
  let c: any;
  try { c = JSON.parse(text); } catch { throw new Error('That file is not a Solo VTT backup.'); }
  if (c?.format !== 'solo-vtt' || !Array.isArray(c.maps) || !c.maps.length) throw new Error('That file is not a Solo VTT backup.');
  if (c.version > 1) throw new Error('That backup was made by a newer version of Solo VTT. Reload this page and try again.');
  const base = newCampaign(String(c.name || 'Campaign'), newMap('square', 'Map'));
  const known = ['shape', 'wall', 'door', 'symbol', 'text', 'pen', 'key', 'road', 'river'];
  const maps = c.maps.map((m: any) => {
    const fresh = newMap(m.kind === 'hex' ? 'hex' : 'square', 'Map'), out = { ...fresh, ...m, fog: { ...fresh.fog, ...m.fog } };
    out.items = (Array.isArray(m.items) ? m.items : []).filter((i: any) => i && known.includes(i.t));
    // A picture travels inside the file. A link to somewhere else is never followed.
    if (out.image && !String(out.image.src).startsWith('data:image/')) delete out.image;
    return out;
  });
  return { ...base, ...c, maps, mapId: maps.some((m: GameMap) => m.id === c.mapId) ? c.mapId : maps[0].id };
}
