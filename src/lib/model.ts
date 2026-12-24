// What a campaign is. Everything here is plain JSON: it is what the browser stores and what a backup file holds.
import type { MapKind, Table } from './content';
import { RULES, STARTER_TABLES } from './content';

/** Square maps use grid cells, hex maps use hex-widths-from-centre units. Never pixels. */
export type Pt = [number, number];
export interface Shape { id: string; t: 'shape'; form: 'rect' | 'round' | 'poly' | 'cave' | 'corridor'; cut?: boolean; pts: Pt[]; line?: Pt[]; w?: number }
export interface Wall { id: string; t: 'wall'; pts: Pt[] }
export interface Door { id: string; t: 'door'; x: number; y: number; a: number; kind: string; open?: boolean; w: number }
export interface Sym { id: string; t: 'symbol'; kind: string; x: number; y: number; a: number; s: number }
export interface Text { id: string; t: 'text'; x: number; y: number; text: string; size: number }
export interface Pen { id: string; t: 'pen'; pts: Pt[] }
export interface Key { id: string; t: 'key'; n: string; name: string; note: string; x: number; y: number; link?: string;
  /** Creatures its setting puts here, by name, and how many: 4, or 3-6. */
  who?: Met[] }
export interface Met { name: string; count: string }
/** A creature from a setting's Bestiary, or one of its Named Creatures. */
export interface Creature { name: string; ad: string; ma: number; special: string; numbers: string; note: string; named?: boolean }
export interface Line { id: string; t: 'road' | 'river'; pts: Pt[] }
export type Item = Shape | Wall | Door | Sym | Text | Pen | Key | Line;

export interface Hex { t?: string; c?: string }
export interface GameMap {
  id: string; name: string; kind: MapKind;
  scale: { per: number; unit: string };
  /** The book this map came from and its name there, as setting/id, so that opening it again finds this one. */
  source?: string;
  /** The setting's region it lies in, as setting/code. */
  region?: string;
  items: Item[];
  hexes: Record<string, Hex>;
  /** What has been explored, as "x,y" cells or "q,r" hexes. Only used while `on`. */
  fog: { on: boolean; seen: Record<string, 1>; radius: number };
  image?: { src: string; x: number; y: number; w: number; h: number; opacity: number; locked: boolean;
    /** The picture is the floor: people see and walk across it until a wall, a shut door or dug rock stops them. */
    ground?: boolean;
    /** Show the walls laid over it, which otherwise only appear while walls are being drawn. */
    lines?: boolean };
}
export type Side = 'party' | 'foe';
export type FieldType = 'number' | 'counter' | 'roll' | 'dice' | 'text';
export interface Field { id: string; label: string; type: FieldType; start: string;
  /** Only this side's sheets have it. */
  on?: Side }
export interface Actor {
  id: string; name: string; letter: string; color: string; side: Side;
  fields: Record<string, string>; note: string;
  mapId?: string; x: number; y: number; init?: number; down?: boolean;
  /** A square portrait, as a data URL. */
  pic?: string;
  /** The letters were typed by hand, so a new name leaves them alone. */
  ownLetter?: boolean;
  /** Stood in a place the party had not found, and not moved since. */
  waiting?: boolean;
  /** Which Action Dice they declare in a fight, by field. */
  die?: string;
  /** Every die they rolled this round, highest first, when there was more than one. Each is a turn of its own. */
  rolls?: number[];
  /** The Party page's id for the sheet this came from. */
  sheet?: string;
}
export interface Timer { id: string; name: string; left: number; every: number; table?: string;
  /** With a table: how many times in six the check comes up. Left out, it always does. */
  chance?: number }
export interface Entry { id: string; at: number; clock: number; type: 'note' | 'roll' | 'table' | 'time' | 'fight'; title: string; text?: string }
/** A setting's region, and what passing time rolls there: rows is its d6 table of Events, Encounters or Danger. */
export interface Place { id: string; name: string; rating: 'SAFE' | 'WILD' | 'DANGEROUS'; die: number; rows: Record<string, string>; weather: Record<string, string>; distance: Record<string, string> }
/** How things stand in the region the party is in. `events` is the day Events was last rolled in this stay, and `met` what a FAILURE in the wild has still to roll. */
export interface Passing { region: string; danger: number; events: number; met: '' | 'Encounter' | 'Distance'; weather: { n: number; until: number }; last: { title: string; text: string } }
export interface Fight { mode: 'side' | 'each'; round: number; turn: number; first?: 'party' | 'foe';
  /** Whose turn it is when everybody acts alone. */
  who?: string;
  /** Which of that one's rolls is acting, for a creature with Multiple Attack. */
  nth?: number;
  /** Encounter Initiative, before the round's dice are thrown. */
  declaring?: boolean }

export interface Campaign {
  format: 'solo-vtt'; version: 1;
  /** Which of content/rules.kdl it is played by. Left out, the first. */
  rules?: string;
  id: string; name: string; made: number; changed: number; backedUp?: number;
  mapId: string; maps: GameMap[];
  actors: Actor[]; fields: Field[];
  tables: Table[];
  /** The creatures of the setting its regions came from. */
  creatures?: Creature[];
  places?: Place[];
  passing?: Passing;
  /** Minutes since the campaign began. */
  clock: number; timers: Timer[];
  fight?: Fight;
  log: Entry[];
}

/** Everybody on the open map with an initiative, highest first. */
export const turnOrder = (c: Campaign): Actor[] => c.actors.filter((a) => a.mapId === c.mapId && a.init !== undefined).sort((a, b) => b.init! - a.init!);
export const uid = () => Math.random().toString(36).slice(2, 9);
export const COLOURS = ['#b3331f', '#c77812', '#2f7d4a', '#23598f', '#6d4a99', '#a8325e', '#3d4a55'];

export const newMap = (kind: MapKind, name: string): GameMap => ({
  id: uid(), name, kind, items: [], hexes: {},
  scale: kind === 'hex' ? { per: 6, unit: 'miles' } : { per: 10, unit: 'feet' },
  fog: { on: false, seen: {}, radius: kind === 'hex' ? 1 : 4 },
});

export function newCampaign(name: string, map: GameMap, rules = ''): Campaign {
  const now = Date.now(), set = RULES.find((r) => r.id === rules) ?? RULES[0]!;
  return {
    format: 'solo-vtt', version: 1, ...(set !== RULES[0] ? { rules: set.id } : {}), id: uid(), name, made: now, changed: now, mapId: map.id, maps: [map],
    actors: [], tables: STARTER_TABLES.map((t) => ({ ...t, id: uid() })),
    fields: set.fields.map((f) => ({ ...f })),
    clock: 8 * 60, timers: [], log: [],
  };
}

export const TURN = 10, WATCH = 240, DAY = 1440;
/** Ground crossed by the watch, not by the turn: hexes, and squares measured in miles. */
export const isWide = (m: GameMap) => m.kind === 'hex' || /^(mi|mile|miles|km)$/i.test(m.scale.unit.trim());
/** `words` counts in days, watches and turns, as setting_builder does, down to the one named. */
export function clockText(minutes: number, wide: boolean, words?: 'day' | 'watch' | 'turn') {
  const day = Math.floor(minutes / DAY) + 1, m = minutes % DAY;
  const time = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  if (words) return `Day ${day}${words !== 'day' ? `, watch ${Math.floor(m / WATCH) + 1}` : ''}${words === 'turn' ? `, turn ${Math.floor((m % WATCH) / TURN) + 1}` : ''}`;
  return wide ? `Day ${day}, watch ${Math.floor(m / WATCH) + 1}` : `Day ${day}, ${time}`;
}

/** Goblin, or Goblin 1 to 3 for three; numbers already used are skipped. */
export function batchNames(name: string, count: number, taken: string[]): string[] {
  if (count === 1 && !taken.includes(name)) return [name];
  const out: string[] = [];
  for (let n = 1; out.length < count; n++) if (!taken.includes(`${name} ${n}`)) out.push(`${name} ${n}`);
  return out;
}
/** Goblin 3 is a Goblin. */
export const kindOf = (name: string) => name.replace(/\s*\d+$/, '').trim().toLowerCase();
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
