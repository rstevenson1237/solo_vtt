// The app's state: the open campaign, undo, saving to this browser, and what the interface is showing.
import { produce, type Draft } from 'immer';
import { createStore, del, get, keys, getMany, setMany } from 'idb-keyval';
import { LOOKS, TERRAIN, type Look, type ToolId } from './content';
import {
  clockText, newCampaign, newMap, uid, type Actor, type Campaign, type Entry, type GameMap, type Item, type Pt,
} from './model';
import { cellsBetween, hexAt, hexesWithin, hexKey, seenFrom } from './geo';
import { emptyPool, roll, rollTable, type Pool, type Result } from './dice';

const db = createStore('solo-vtt', 'campaigns');
export interface Summary { id: string; name: string; changed: number; maps: number; backedUp?: number }
type Step = Pick<Campaign, 'maps' | 'mapId' | 'actors' | 'tables' | 'clock' | 'timers' | 'fight'>;
const stepOf = (c: Campaign): Step => ({ maps: c.maps, mapId: c.mapId, actors: c.actors, tables: c.tables, clock: c.clock, timers: c.timers, fight: c.fight });

const saved = <T extends object>(key: string, start: T): T => {
  try { return { ...start, ...JSON.parse(localStorage.getItem(key) ?? '{}') }; } catch { return start; }
};
const dark = typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches;
export type Tab = 'keys' | 'party' | 'tables' | 'journal';
export type Dialog = '' | 'start' | 'export' | 'generate' | 'find' | 'help' | 'fields';

class App {
  doc = $state.raw<Campaign>(newCampaign('Untitled campaign', newMap('square', 'Level 1')));
  /** False until a campaign has been opened or started; nothing is saved before that. */
  open = $state(false);
  ready = $state(false);
  /** Showing a tour scene: nothing is written to this browser until the reader starts something of their own. */
  demo = false;

  tool = $state<ToolId>('select');
  selected = $state.raw<string[]>([]);
  actorId = $state('');
  tab = $state<Tab>('keys');
  panel = $state(typeof innerWidth === 'undefined' || innerWidth >= 1000);
  dialog = $state<Dialog>('');
  toast = $state<{ text: string; act?: { label: string; run: () => void } } | null>(null);
  status = $state<'saved' | 'saving' | 'failed'>('saved');
  /** Sees through unexplored ground for a moment. Never saved. */
  peek = $state(false);
  timersOpen = $state(false);
  /** The generator is starting a campaign, not adding a map to this one. */
  genNew = false;
  result = $state.raw<Result | null>(null);
  resultAt = $state(0);
  focusKey = $state('');
  view = $state.raw({ x: 0, y: 0, k: 36 });
  size = $state.raw({ w: 800, h: 600 });

  set = $state(saved('solo-vtt:settings', {
    look: dark ? 'parchment' : 'graph', grid: true, dice3d: true,
    snap: 'cell' as 'cell' | 'half' | 'free',
    sides: 0, width: 1, brush: 2, autoDoors: false, autoKey: false, eraseBrush: false,
    door: 'door', symbol: 'chest', symbolAngle: 0, terrain: 'forest', site: 'village', lineOf: 0,
    recent: ['plains', 'forest', 'hills', 'mountains', 'swamp', 'water'],
  }));
  pool = $state.raw<Pool>(emptyPool());

  #undo: Step[] = $state.raw([]);
  #redo: Step[] = $state.raw([]);
  #group = '';
  #timer = 0;
  #toastTimer = 0;
  #channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('solo-vtt');

  constructor() {
    this.#channel?.addEventListener('message', async (e) => {
      if (e.data === this.doc.id && this.open && this.status !== 'saving') {
        const c = await get<Campaign>(e.data, db);
        if (c && c.changed > this.doc.changed) { this.doc = c; this.#undo = []; this.#redo = []; this.say('Updated from your other tab.'); }
      }
    });
  }

  get map(): GameMap { return this.doc.maps.find((m) => m.id === this.doc.mapId) ?? this.doc.maps[0]!; }
  get look(): Look { return LOOKS.find((l) => l.id === this.set.look) ?? LOOKS[0]!; }
  get here(): Actor[] { return this.doc.actors.filter((a) => a.mapId === this.map.id); }
  get canUndo() { return this.#undo.length > 0; }
  get canRedo() { return this.#redo.length > 0; }
  get items(): Item[] { return this.map.items.filter((i) => this.selected.includes(i.id)); }

  keepSettings() { const now = JSON.stringify(this.set); if (this.demo) return; try { localStorage.setItem('solo-vtt:settings', now); } catch { /* storage is off; settings last for this visit */ } }

  // ---- changing the campaign ----
  /** Every change goes through here. Changes with the same `group` in a row undo as one. */
  edit(change: (d: Draft<Campaign>) => void, group = '') {
    const next = produce(this.doc, change);
    if (next === this.doc) return;
    if (!group || group !== this.#group) this.#undo = [...this.#undo.slice(-199), stepOf(this.doc)];
    this.#group = group; this.#redo = [];
    this.#put(next);
  }
  editMap(change: (m: Draft<GameMap>) => void, group = '') {
    const id = this.map.id;
    this.edit((d) => change(d.maps.find((m) => m.id === id)!), group);
  }
  endGroup() { this.#group = ''; }
  undo() { this.#step('#undo'); }
  redo() { this.#step('#redo'); }
  #step(which: '#undo' | '#redo') {
    const from = which === '#undo' ? this.#undo : this.#redo, step = from[from.length - 1];
    if (!step) return;
    const now = stepOf(this.doc);
    if (which === '#undo') { this.#undo = from.slice(0, -1); this.#redo = [...this.#redo, now]; } else { this.#redo = from.slice(0, -1); this.#undo = [...this.#undo, now]; }
    this.#group = '';
    this.#put({ ...this.doc, ...step });
    this.selected = this.selected.filter((id) => this.map.items.some((i) => i.id === id));
  }
  #put(doc: Campaign) {
    this.doc = { ...doc, changed: Date.now() };
    if (!this.open || this.demo) return;
    this.status = 'saving';
    clearTimeout(this.#timer);
    this.#timer = window.setTimeout(() => this.save(), 500);
  }
  add(...items: Item[]) { this.editMap((m) => { m.items.push(...items); }); }

  log(type: Entry['type'], title: string, text = '') {
    this.#put(produce(this.doc, (d) => { d.log.push({ id: uid(), at: Date.now(), clock: d.clock, type, title, text }); }));
  }

  unlog(id: string) { this.#put(produce(this.doc, (d) => { d.log = d.log.filter((e) => e.id !== id); })); }

  say(text: string, act?: { label: string; run: () => void }) {
    this.toast = { text, act };
    clearTimeout(this.#toastTimer);
    this.#toastTimer = window.setTimeout(() => { this.toast = null; }, act ? 8000 : 4000);
  }

  // ---- storage ----
  async save() {
    clearTimeout(this.#timer);
    if (!this.open || this.demo) return;
    const c = this.doc, meta: Summary = { id: c.id, name: c.name, changed: c.changed, maps: c.maps.length, backedUp: c.backedUp };
    try {
      await setMany([[c.id, c], [`meta:${c.id}`, meta]], db);
      if (this.doc === c) this.status = 'saved';
      localStorage.setItem('solo-vtt:last', c.id);
      this.#channel?.postMessage(c.id);
    } catch {
      this.status = 'failed';
      this.say('This browser would not save the campaign. Download a backup so you do not lose it.');
    }
  }
  async library(): Promise<Summary[]> {
    try {
      const metas = (await keys<string>(db)).filter((k) => k.startsWith('meta:'));
      return ((await getMany(metas, db)) as Summary[]).filter(Boolean).sort((a, b) => b.changed - a.changed);
    } catch { return []; }
  }
  async start() {
    try {
      const last = localStorage.getItem('solo-vtt:last'), c = last ? await get<Campaign>(last, db) : undefined;
      if (c) this.load(c); else this.dialog = 'start';
    } catch { this.dialog = 'start'; }
    this.ready = true;
  }
  load(c: Campaign) {
    if (this.open && this.status !== 'saved') void this.save();
    this.doc = c; this.open = true; this.#undo = []; this.#redo = []; this.#group = '';
    this.selected = []; this.actorId = ''; this.tool = 'select'; this.dialog = ''; this.result = null; this.peek = false;
    this.fit();
  }
  /** Opens a campaign that is not in storage yet, and asks the browser to keep it. */
  begin(c: Campaign) {
    this.demo = false;
    this.load(c);
    void this.save();
    void navigator.storage?.persist?.();
  }
  async openSaved(id: string) {
    const c = await get<Campaign>(id, db);
    if (c) { this.demo = false; this.load(c); }
  }
  async forget(id: string) {
    await del(id, db); await del(`meta:${id}`, db);
    if (id === this.doc.id) { this.open = false; this.doc = newCampaign('Untitled campaign', newMap('square', 'Level 1')); this.dialog = 'start'; }
  }

  // ---- looking round ----
  fit: () => void = () => {};
  lookAt: (x: number, y: number) => void = () => {};
  pick(tool: ToolId) { this.tool = tool; if (tool !== 'select') { this.selected = []; } if (tool === 'fog' && !this.map.fog.on) this.say('Exploring is off, so the whole map shows.', { label: 'Hide unexplored', run: () => this.editMap((m) => { m.fog.on = true; }) }); }
  show(tab: Tab) { this.tab = tab; this.panel = true; }
  goTo(mapId: string) {
    if (mapId === this.doc.mapId) return;
    this.#put({ ...this.doc, mapId });
    this.selected = []; this.tool = 'select'; this.peek = false; this.fit();
  }
  addMap(m: GameMap) { this.edit((d) => { d.maps.push(m as Draft<GameMap>); d.mapId = m.id; }); this.selected = []; this.tool = 'select'; this.fit(); }

  // ---- play ----
  rollPool(pool: Pool, why = ''): Result {
    const r = roll(pool);
    this.result = why ? { ...r, text: `${why}: ${r.text}` } : r;
    this.resultAt = Date.now();
    this.log('roll', `${why || r.text} → ${r.title}`, r.dice.map((d) => `${d.dropped ? '(' : ''}${d.value}${d.dropped ? ')' : ''}`).join(' '));
    return r;
  }
  rollOn(tableId: string) {
    const t = this.doc.tables.find((x) => x.id === tableId);
    if (!t) return '';
    const text = rollTable(t, this.doc.tables);
    this.log('table', t.name, text);
    return text;
  }
  /** Time passes: timers run down, and each that ends says so once. */
  pass(minutes: number) {
    const turns = minutes / 10, ended: { name: string; table?: string }[] = [];
    this.edit((d) => {
      d.clock += minutes;
      for (const t of d.timers) {
        if (t.left <= 0) continue;
        t.left -= turns;
        if (t.left <= 0) { ended.push({ name: t.name, table: t.table }); t.left = t.every ? t.every - ((-t.left) % t.every) : 0; }
      }
    });
    for (const e of ended) this.log('time', e.name, 'Time is up.');
    const first = ended.find((e) => e.table && this.doc.tables.some((t) => t.id === e.table)) ?? ended[0];
    if (!first) return;
    const table = this.doc.tables.find((t) => t.id === first.table);
    this.say(`${ended.map((e) => e.name).join(' and ')}: time is up.`, table && { label: `Roll ${table.name}`, run: () => { this.rollOn(table.id); this.show('journal'); this.toast = null; } });
  }
  clockText(at = this.doc.clock) { return clockText(at, this.map.kind); }

  /** Puts an actor somewhere on the open map, and explores what it can see. `from` is where the move began. */
  place(id: string, at: Pt, from?: Pt, group = '') {
    this.edit((d) => {
      const a = d.actors.find((x) => x.id === id), m = d.maps.find((x) => x.id === d.mapId)!;
      if (!a) return;
      [a.x, a.y] = at; a.mapId = m.id;
      if (!m.fog.on || a.side !== 'party') return;
      const map = this.map;
      const seen = m.kind === 'hex'
        ? hexesWithin(hexAt(at[0], at[1]), m.fog.radius).map(hexKey)
        : cellsBetween(from ?? at, at).flatMap((p) => seenFrom(map, p, m.fog.radius));
      for (const s of seen) m.fog.seen[s] = 1;
    }, group);
  }
  terrainPicked(id: string) {
    this.set.terrain = id;
    if (TERRAIN.has(id) && !this.set.recent.includes(id)) this.set.recent = [id, ...this.set.recent].slice(0, 6);
  }
}
export const app = new App();
