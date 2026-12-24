// Reads a backup file. Nothing in it is trusted: each part is rebuilt piece by piece, so a damaged file opens with
// what can be saved of it and can never stop the app from starting.
import { DOORS, doorKind, RULES, TERRAIN } from './content';
import { newCampaign, newMap, uid, type Actor, type Campaign, type Creature, type Entry, type Field, type GameMap, type Item, type Passing, type Place, type Pt, type Timer } from './model';

const num = (v: unknown, or = 0, lo = -1e5, hi = 1e5) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or);
const str = (v: unknown, or = '', most = 20_000) => (typeof v === 'string' ? v.slice(0, most) : typeof v === 'number' ? String(v) : or);
const list = (v: unknown, most = 20_000): any[] => (Array.isArray(v) ? v.slice(0, most).filter((x) => x && typeof x === 'object') : []);
/** Only a plain picture held in the file itself. Nothing here can reach the network or break out of a style. */
const PORTRAIT = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;
const colour = (v: unknown, or: string) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : or);
/** Hands out each id once; a missing or repeated one is replaced. */
const ids = () => { const used = new Set<string>(); return (v: unknown) => { let id = str(v, '', 60); if (!id || used.has(id)) id = uid(); used.add(id); return id; }; };
const points = (v: unknown): Pt[] => (Array.isArray(v) ? v.slice(0, 50_000).filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])).map((p): Pt => [num(p[0]), num(p[1])]) : []);

function item(i: any, id: string): Item | null {
  const pts = points(i.pts), x = num(i.x), y = num(i.y);
  switch (i.t) {
    case 'shape': {
      if (pts.length < 3) return null;
      const form = ['rect', 'round', 'poly', 'cave', 'corridor'].includes(i.form) ? i.form : 'poly', line = points(i.line);
      if (form === 'corridor' && line.length < 2) return { id, t: 'shape', form: 'poly', pts, ...(i.cut ? { cut: true } : {}) };
      return { id, t: 'shape', form, pts, ...(form === 'corridor' ? { line, w: num(i.w, 1, 0.1, 50) } : {}), ...(i.cut ? { cut: true } : {}) };
    }
    case 'wall': case 'pen': case 'road': case 'river': return pts.length > 1 ? { id, t: i.t, pts } : null;
    case 'door': return { id, t: 'door', x, y, a: num(i.a), kind: DOORS.some((d) => d.id === i.kind) ? i.kind : doorKind('').id, w: num(i.w, 1, 0.1, 50), ...(typeof i.open === 'boolean' ? { open: i.open } : {}) };
    case 'symbol': return { id, t: 'symbol', kind: str(i.kind, 'trap', 60), x, y, a: num(i.a), s: num(i.s, 1, 0.1, 50) };
    case 'text': return { id, t: 'text', x, y, text: str(i.text, '', 500), size: num(i.size, 0.6, 0.1, 20) };
    case 'key': return { id, t: 'key', n: str(i.n, '?', 12), name: str(i.name, '', 200), note: str(i.note), x, y, ...(i.link ? { link: str(i.link, '', 60) } : {}), ...(list(i.who).length ? { who: list(i.who, 20).map((w) => ({ name: str(w.name, '', 200), count: /^\d{1,3}(-\d{1,3})?$/.test(str(w.count)) ? str(w.count) : '1' })) } : {}) };
    default: return null;
  }
}
/** The creatures of a setting, each with a name of its own. */
export function creatures(v: unknown): Creature[] {
  const all = list(v, 1000).map((c): Creature => ({ name: str(c.name, '', 200).trim(), ad: str(c.ad, '1d6', 20), ma: Math.floor(num(c.ma, 1, 1, 40)), special: str(c.special, '', 2000), numbers: str(c.numbers, '1', 20), note: str(c.note), ...(c.named ? { named: true } : {}) }));
  return all.filter((c, i) => c.name && all.findIndex((x) => x.name === c.name) === i);
}
const rows = (v: any): Record<string, string> => Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [n, str(v?.[n], '', 2000)]));
/** A setting's region, or null when its rating or its die is not one there is. */
export function place(p: any): Place | null {
  if (!p || typeof p !== 'object' || !p.id || !['SAFE', 'WILD', 'DANGEROUS'].includes(p.rating) || ![4, 6, 8, 10, 12].includes(p.die)) return null;
  return { id: str(p.id, '', 200), name: str(p.name, '', 200), rating: p.rating, die: p.die, rows: rows(p.rows), weather: rows(p.weather), distance: rows(p.distance) };
}
const passing = (t: any): Passing => ({ region: str(t.region, '', 200), danger: Math.round(num(t.danger, 6, 1, 6)), events: num(t.events, 0, 0), met: t.met === 'Encounter' || t.met === 'Distance' ? t.met : '', weather: { n: Math.round(num(t.weather?.n, 0, 0, 6)), until: num(t.weather?.until, 0, 0) }, last: { title: str(t.last?.title, '', 200), text: str(t.last?.text, '', 2000) } });
/** One map, rebuilt from whatever was read. */
export function map(m: any, id: string): GameMap {
  const base = newMap(m.kind === 'hex' ? 'hex' : 'square', str(m.name, 'Map', 200) || 'Map'), own = ids(), cell = /^-?\d{1,5},-?\d{1,5}$/;
  const hexes = Object.fromEntries(Object.entries(m.hexes && typeof m.hexes === 'object' ? m.hexes : {}).slice(0, 100_000).filter(([k, h]) => cell.test(k) && h && typeof h === 'object')
    .map(([k, h]: [string, any]) => [k, { ...(TERRAIN.has(h.t) ? { t: h.t } : {}), ...(typeof h.c === 'string' ? { c: h.c.slice(0, 60) } : {}) }]).filter(([, h]) => Object.keys(h as object).length));
  const seen = Object.fromEntries(Object.keys(m.fog?.seen && typeof m.fog.seen === 'object' ? m.fog.seen : {}).filter((k) => cell.test(k)).map((k) => [k, 1 as const]));
  const im = m.image;
  return {
    ...base, id, ...(m.source ? { source: str(m.source, '', 200) } : {}), ...(m.region ? { region: str(m.region, '', 200) } : {}), hexes, items: list(m.items).map((i) => item(i, own(i.id))).filter((i): i is Item => !!i),
    scale: { per: num(m.scale?.per, base.scale.per, 0.01), unit: str(m.scale?.unit, base.scale.unit, 30) },
    fog: { on: !!m.fog?.on, radius: num(m.fog?.radius, base.fog.radius, 0, 30), seen },
    // A picture travels inside the file. A link to somewhere else is never followed.
    ...(im && typeof im === 'object' && /^data:image\//.test(String(im.src)) ? { image: { src: String(im.src), x: num(im.x), y: num(im.y), w: num(im.w, 30, 0.1), h: num(im.h, 30, 0.1), opacity: num(im.opacity, 0.6, 0, 1), locked: !!im.locked, ...(im.ground ? { ground: true } : {}), ...(im.lines ? { lines: true } : {}) } } : {}),
  };
}

export function readBackup(text: string): Campaign {
  let c: any;
  try { c = JSON.parse(text); } catch { throw new Error('That file is not a Solo VTT backup.'); }
  if (c?.format !== 'solo-vtt' || !list(c.maps).length) throw new Error('That file is not a Solo VTT backup.');
  if (c.version > 1) throw new Error('That backup was made by a newer version of Solo VTT. Reload this page and try again.');
  const mapId = ids(), maps = list(c.maps, 500).map((m) => map(m, mapId(m.id))), base = newCampaign(str(c.name, 'Campaign', 200) || 'Campaign', maps[0]!, str(c.rules, '', 60));
  const own = ids(), has = new Set(maps.map((m) => m.id));
  const tables = Array.isArray(c.tables) ? list(c.tables, 2000).map((t) => ({ id: own(t.id), name: str(t.name, 'Table', 200), rows: list(t.rows).map((r) => ({ text: str(r.text), weight: num(r.weight, 1, 0.001) })) })) : base.tables;
  const fields: Field[] = Array.isArray(c.fields) ? list(c.fields, 100).map((f) => ({ id: own(f.id), label: str(f.label, 'Field', 60), type: ['number', 'counter', 'roll', 'dice', 'text'].includes(f.type) ? f.type : 'text', start: str(f.start, '', 200), ...(f.on === 'party' || f.on === 'foe' ? { on: f.on } : {}) })) : base.fields;
  const actors = list(c.actors, 2000).map((a): Actor => ({
    id: own(a.id), name: str(a.name, 'Nobody', 200), letter: str(a.letter, '?', 3) || '?', color: colour(a.color, '#3d4a55'), side: a.side === 'foe' ? 'foe' : 'party',
    fields: Object.fromEntries(Object.entries(a.fields && typeof a.fields === 'object' ? a.fields : {}).slice(0, 200).map(([k, v]) => [k, str(v, '', 2000)])), note: str(a.note), x: num(a.x), y: num(a.y),
    ...(has.has(a.mapId) ? { mapId: a.mapId } : {}), ...(Number.isFinite(a.init) ? { init: a.init } : {}), ...(typeof a.down === 'boolean' ? { down: a.down } : {}), ...(a.waiting ? { waiting: true } : {}), ...(a.ownLetter ? { ownLetter: true } : {}), ...(a.die ? { die: str(a.die, '', 60) } : {}), ...(a.sheet ? { sheet: str(a.sheet, '', 60) } : {}), ...(Array.isArray(a.rolls) ? { rolls: a.rolls.slice(0, 40).map((n: unknown) => num(n)) } : {}), ...(typeof a.pic === 'string' && a.pic.length < 2e6 && PORTRAIT.test(a.pic) ? { pic: a.pic } : {}),
  }));
  const timers = list(c.timers, 200).map((t): Timer => ({ id: own(t.id), name: str(t.name, 'Timer', 100), left: num(t.left, 0, 0), every: num(t.every, 0, 0), ...(tables.some((b) => b.id === t.table) ? { table: t.table } : {}), ...(Number.isFinite(t.chance) ? { chance: num(t.chance, 1, 1, 6) } : {}) }));
  const log = list(c.log, 100_000).map((e): Entry => ({ id: own(e.id), at: num(e.at, 0, 0, 1e14), clock: num(e.clock, 0, 0, 1e9), type: ['note', 'roll', 'table', 'time', 'fight'].includes(e.type) ? e.type : 'note', title: str(e.title), ...(e.text ? { text: str(e.text) } : {}) }));
  const f = c.fight, fight = f && typeof f === 'object' && (f.declaring || actors.some((a) => a.init !== undefined)) ? { mode: f.mode === 'each' ? 'each' as const : 'side' as const, round: num(f.round, 1, 1), turn: num(f.turn, 0, 0, 1), first: f.first === 'foe' ? 'foe' as const : 'party' as const, ...(actors.some((a) => a.id === f.who) ? { who: f.who } : {}), ...(Number.isInteger(f.nth) && f.nth > 0 ? { nth: num(f.nth, 0, 0, 40) } : {}), ...(f.declaring ? { declaring: true } : {}) } : undefined;
  return { ...base, id: str(c.id, '', 60) || base.id, made: num(c.made, base.made, 0, 1e14), changed: num(c.changed, base.changed, 0, 1e14), ...(RULES.some((r) => r.id === c.rules) ? { rules: c.rules } : {}), ...(Number.isFinite(c.backedUp) ? { backedUp: c.backedUp } : {}),
    maps, mapId: has.has(c.mapId) ? c.mapId : maps[0]!.id, tables, fields, actors, ...(list(c.creatures).length ? { creatures: creatures(c.creatures) } : {}), ...(list(c.places).length ? { places: list(c.places, 500).map(place).filter((p): p is Place => !!p) } : {}), ...(c.passing && typeof c.passing === 'object' ? { passing: passing(c.passing) } : {}), timers, log, clock: num(c.clock, 480, 0, 1e9), ...(fight ? { fight } : {}) };
}
