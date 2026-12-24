// The app's state: the open campaign, undo, saving to this browser, and what the interface is showing.
import { produce, type Draft } from 'immer';
import { createStore, del, get, keys, getMany, setMany } from 'idb-keyval';
import { LOOKS, TERRAIN, type Look, type Table, type ToolId } from './content';
import {
  clockText, COLOURS, isWide, newCampaign, newMap, uid, type Actor, type Campaign, type Entry, type GameMap, type Item, type Passing, type Place, type Pt, TURN, WATCH,
} from './model';
import { cellsBetween, hexAt, hexesWithin, hexKey, inRing, itemBox, seenFrom } from './geo';
import { isSeen } from './draw';
import { entranceOf } from './generate';
import { joinRegion, wayIn, type Region } from './region';
import { bumped, diceText, readDice, startFields, usesActionDice } from './rules';
import { dueIn, entering, harder, moved, passingIn, placeOf, rolled, stepOf as stepOn, unitOf, type Due } from './passing';
import { march, nearestFloor, standing } from './walk';
import { D6, emptyPool, roll, rollTable, type Part, type Pool, type Result, type Throw } from './dice';

const db = createStore('solo-vtt', 'campaigns');
export interface Summary { id: string; name: string; changed: number; maps: number; backedUp?: number;
  /** The books its maps came from. */
  books?: string[] }
type Step = Pick<Campaign, 'maps' | 'mapId' | 'actors' | 'tables' | 'clock' | 'timers' | 'fight' | 'fields' | 'name' | 'rules' | 'passing'>;
const stepOf = (c: Campaign): Step => ({ maps: c.maps, mapId: c.mapId, actors: c.actors, tables: c.tables, clock: c.clock, timers: c.timers, fight: c.fight, fields: c.fields, name: c.name, rules: c.rules, passing: c.passing });

const saved = <T extends object>(key: string, start: T): T => {
  try { return { ...start, ...JSON.parse(localStorage.getItem(key) ?? '{}') }; } catch { return start; }
};
const dark = typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches;
export type Tab = 'keys' | 'party' | 'tables' | 'journal';
export type Dialog = '' | 'start' | 'export' | 'generate' | 'find' | 'help' | 'fields';

export const partyToken = (c: Campaign): Actor => ({ id: uid(), name: 'Party', letter: 'P', color: COLOURS[3]!, side: 'party', fields: startFields(c.fields, 'party'), note: '', x: 0, y: 0 });

/** The books a campaign's maps came from. */
export const booksOf = (c: Campaign) => [...new Set(c.maps.flatMap((m) => (m.source ? [m.source.split('/')[0]!] : [])))];

class App {
  doc = $state.raw<Campaign>(newCampaign('Untitled campaign', newMap('square', 'Level 1')));
  /** False until a campaign has been opened or started; nothing is saved before that. */
  open = $state(false);
  ready = $state(false);
  /** Showing a tour scene: nothing is written to this browser until the reader starts something of their own. */
  demo = $state(false);
  /** The look a tour scene asks for. The reader's own choice is left alone. */
  demoLook = $state('');
  /** What is half written in the journal, kept while other pages are open. */
  writing = $state('');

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
  /** The throws being played, one after another. Result.svelte acts them out and calls land(). */
  throws = $state.raw<Throw[]>([]);
  /** From the throw until the dice lie still. What they decided is already saved, but nothing on screen gives it away. */
  throwing = $state(false);
  throwAt = 0;
  #landed: (() => void)[] = [];
  focusKey = $state('');
  view = $state.raw({ x: 0, y: 0, k: 36 });
  size = $state.raw({ w: 800, h: 600 });

  set = $state(saved('solo-vtt:settings', {
    look: dark ? 'parchment' : 'graph', rules: 'dnd', grid: true, dice3d: true,
    snap: 'cell' as 'cell' | 'half' | 'free',
    sides: 0, width: 1, brush: 2, autoDoors: false, autoKey: false, eraseBrush: false, together: true,
    door: 'door', symbol: 'chest', symbolAngle: 0, terrain: 'forest', site: 'village', lineOf: 0,
    recent: ['plains', 'forest', 'hills', 'mountains', 'swamp', 'water'],
  }));
  pool = $state.raw<Pool>(emptyPool());

  #undo: Step[] = $state.raw([]);
  #redo: Step[] = $state.raw([]);
  #group = '';
  #groupAt = 0;
  #timer = 0;
  /** When the stored copy this tab works from was last changed. */
  #base = 0;
  #toastTimer = 0;
  #channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('solo-vtt');

  constructor() {
    this.#channel?.addEventListener('message', async (e) => {
      if (e.data === this.doc.id && this.open && this.status !== 'saving') {
        const c = await get<Campaign>(e.data, db);
        if (c && c.changed > this.doc.changed) { this.doc = c; this.#base = c.changed; this.#undo = []; this.#redo = []; this.say('Updated from your other tab.'); }
      }
    });
  }

  get map(): GameMap { return this.doc.maps.find((m) => m.id === this.doc.mapId) ?? this.doc.maps[0]!; }
  get look(): Look { return LOOKS.find((l) => l.id === ((this.demo && this.demoLook) || this.set.look)) ?? LOOKS[0]!; }
  get here(): Actor[] { return this.doc.actors.filter((a) => a.mapId === this.map.id); }
  /** Everybody a fight here can reach: foes set waiting out of sight stay out of it until the party finds them. */
  get facing(): Actor[] { return this.here.filter((a) => !a.waiting || isSeen(this.map, a.x, a.y)); }
  get canUndo() { return this.#undo.length > 0; }
  get canRedo() { return this.#redo.length > 0; }
  get items(): Item[] { return this.map.items.filter((i) => this.selected.includes(i.id)); }

  keepSettings() { const now = JSON.stringify(this.set); if (this.demo) return; try { localStorage.setItem('solo-vtt:settings', now); } catch { /* storage is off; settings last for this visit */ } }

  // ---- changing the campaign ----
  /** Every change goes through here. Changes with the same `group` in a row undo as one. */
  edit(change: (d: Draft<Campaign>) => void, group = '') {
    const next = produce(this.doc, (d) => { change(d); }), now = Date.now();
    if (next === this.doc) return;
    if (now - this.#groupAt > 1500) this.#group = '';
    this.#groupAt = now; this.#stale();
    if (!group || group !== this.#group) this.#undo = [...this.#undo.slice(-199), stepOf(this.doc)];
    this.#group = group; this.#redo = [];
    this.#put(next);
  }
  editMap(change: (m: Draft<GameMap>) => void, group = '') {
    const id = this.map.id;
    this.edit((d) => change(d.maps.find((m) => m.id === id)!), group);
  }
  /** An offer to undo is only good until the next change. */
  #stale() { if (this.toast?.act?.label === 'Undo') this.toast = null; }
  endGroup() { this.#group = ''; }
  undo() { this.#step('#undo'); }
  redo() { this.#step('#redo'); }
  #step(which: '#undo' | '#redo') {
    const from = which === '#undo' ? this.#undo : this.#redo, step = from[from.length - 1];
    if (!step) return;
    const now = stepOf(this.doc);
    if (which === '#undo') { this.#undo = from.slice(0, -1); this.#redo = [...this.#redo, now]; } else { this.#redo = from.slice(0, -1); this.#undo = [...this.#undo, now]; }
    this.#group = ''; this.#stale();
    const was = this.doc.mapId;
    this.#put({ ...this.doc, ...step });
    if (this.doc.mapId !== was) { this.tool = 'select'; this.peek = false; this.fit(); }
    this.selected = this.selected.filter((id) => this.map.items.some((i) => i.id === id));
  }
  #put(doc: Campaign) {
    this.doc = { ...doc, changed: Date.now() };
    if (!this.open || this.demo) return;
    this.status = 'saving';
    clearTimeout(this.#timer);
    this.#timer = window.setTimeout(() => this.save(), 500);
  }
  /** New things on the map. Whatever you draw yourself you have seen, so it is never hidden from you. */
  add(...items: Item[]) {
    this.editMap((m) => {
      m.items.push(...items);
      if (!m.fog.on) return;
      for (const i of items) {
        const [x0, y0, x1, y1] = itemBox(i);
        if (m.kind === 'hex') { const mid = hexKey(hexAt((x0 + x1) / 2, (y0 + y1) / 2)); m.fog.seen[mid] = 1; }
        else for (let x = Math.floor(x0); x < x1; x++) for (let y = Math.floor(y0); y < y1; y++) if (i.t !== 'shape' || inRing(i.pts, x + 0.5, y + 0.5)) m.fog.seen[`${x},${y}`] = 1;
      }
    });
  }
  markBackedUp() { this.#put({ ...this.doc, backedUp: Date.now() }); }

  log(type: Entry['type'], title: string, text = '') {
    this.#group = '';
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
    let c = this.doc;
    try {
      // Another tab saved a newer copy since this one was read: keep both rather than write over it.
      const there = await get<Summary>(`meta:${c.id}`, db);
      if (there && this.#base && there.changed > this.#base && this.doc.id === c.id) {
        this.doc = c = { ...this.doc, id: uid(), name: `${this.doc.name} (this tab)` };
        this.say('This campaign also changed in another tab, so this copy is kept beside it.');
      }
    } catch { /* the write below will say what is wrong */ }
    if (c.id === this.doc.id) c = this.doc;
    const meta: Summary = { id: c.id, name: c.name, changed: c.changed, maps: c.maps.length, backedUp: c.backedUp, books: booksOf(c) };
    try {
      await setMany([[c.id, c], [`meta:${c.id}`, meta]], db);
      if (this.doc.id === c.id) this.#base = c.changed;
      if (this.doc === c) this.status = 'saved';
      localStorage.setItem('solo-vtt:last', c.id);
      this.#channel?.postMessage(c.id);
    } catch {
      this.status = 'failed'; this.#timer = window.setTimeout(() => this.save(), 15_000);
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
      // Something broke in the first moments of the last visit: do not walk into the same campaign again unasked.
      const broke = localStorage.getItem('solo-vtt:broke'), last = broke ? null : localStorage.getItem('solo-vtt:last');
      localStorage.removeItem('solo-vtt:broke');
      if (broke) this.say('The last campaign did not open properly, so it was left closed.');
      const note = () => localStorage.setItem('solo-vtt:broke', '1');
      addEventListener('error', note); setTimeout(() => removeEventListener('error', note), 3000);
      const c = last ? await get<Campaign>(last, db) : undefined;
      if (c) this.load(c); else this.dialog = 'start';
    } catch { this.dialog = 'start'; }
    this.ready = true;
  }
  load(c: Campaign) {
    if (this.open && this.status !== 'saved') void this.save();
    clearTimeout(this.#timer); this.status = 'saved'; this.#base = 0; this.toast = null;
    this.doc = c; this.open = true; this.#undo = []; this.#redo = []; this.#group = '';
    this.selected = []; this.actorId = ''; this.tool = 'select'; this.dialog = ''; this.throws = []; this.land(); this.peek = false;
    this.fit();
  }
  /** Leaves the tour for good: from here on everything is the reader's own, after a reload too. */
  #own() { if (this.demo) { this.demo = false; history.replaceState(null, '', location.pathname); } }
  /** Opens a campaign that is not in storage yet, and asks the browser to keep it. */
  begin(c: Campaign) {
    this.#own();
    this.load(c);
    void this.save();
    void navigator.storage?.persist?.();
  }
  async openSaved(id: string) {
    const c = await get<Campaign>(id, db);
    if (!c) return;
    this.#own(); this.load(c); this.#base = c.changed;
    try { localStorage.setItem('solo-vtt:last', id); } catch { /* storage is off */ }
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
  pickSymbol(id: string) { if (id !== this.set.symbol) this.set.symbolAngle = 0; this.set.symbol = id; }
  /** Follows a key to another map. The party comes too if it is here, and arrives at the key that leads back. */
  travel(mapId: string) {
    const from = this.doc.mapId, to = this.doc.maps.find((m) => m.id === mapId), going = this.here.filter((a) => a.side === 'party');
    if (!to || mapId === from) return;
    if (!going.length) { this.goTo(mapId); return; }
    const back = to.items.find((i) => i.t === 'key' && i.link === from) as { x: number; y: number } | undefined;
    const at: Pt = back ? [back.x, back.y] : to.kind === 'hex' ? [0, 0] : entranceOf(to);
    this.edit((d) => { d.mapId = mapId; }, 'arrive');
    this.arrive(going.map((a) => a.id), at);
    this.selected = []; this.actorId = going[0]!.id; this.tool = 'select'; this.peek = false; this.endGroup(); this.fit();
    this.say(`The party goes to ${to.name}.`, { label: 'Undo', run: () => { this.undo(); this.fit(); } });
  }
  /** Stands people round a place on the open map, as part of the change before it. */
  arrive(ids: string[], at: Pt) {
    const spots = standing(this.map, nearestFloor(this.map, at), ids.length, this.here.filter((a) => !ids.includes(a.id)).map((a) => [a.x, a.y] as Pt));
    ids.forEach((id, i) => this.place(id, spots[i] ?? at, undefined, 'arrive', true));
  }
  goTo(mapId: string) {
    if (mapId === this.doc.mapId) return;
    this.#group = '';
    this.#put({ ...this.doc, mapId });
    this.selected = []; this.tool = 'select'; this.peek = false; this.fit();
  }
  /** Adds a generated map and walks the party in. With nobody to walk, one token stands for everyone. */
  enter(m: GameMap) {
    let going = this.here.filter((a) => a.side === 'party').map((a) => a.id);
    if (!going.length) going = this.doc.actors.filter((a) => a.side === 'party' && !a.mapId).map((a) => a.id);
    this.edit((d) => { d.maps.push(m as Draft<GameMap>); d.mapId = m.id; if (!d.actors.some((a) => a.side === 'party')) { const a = partyToken(this.doc); d.actors.push(a); going = [a.id]; } }, 'arrive');
    this.arrive(going, entranceOf(m)); this.endGroup();
    this.selected = []; this.actorId = going[0] ?? ''; this.tool = 'select'; this.fit();
  }
  /** Stands the whole party at the way into the open map, or one token for them all. */
  bring() {
    this.edit((d) => { if (!d.actors.some((a) => a.side === 'party')) d.actors.push(partyToken(this.doc)); }, 'arrive');
    const ids = this.doc.actors.filter((a) => a.side === 'party').map((a) => a.id);
    this.arrive(ids, wayIn(this.map)); this.endGroup();
    this.actorId = ids[0]!; this.tool = 'select'; this.fit();
  }
  /** Opens a region in this campaign, bringing in the maps it does not have yet. A party that stands somewhere stays there until asked. */
  openRegion(r: Region) {
    let got = { first: '', added: 0 };
    const joined = produce(this.doc, (d) => { got = joinRegion(d as Campaign, r); });
    if (got.added) this.edit((d) => { d.maps = joined.maps as Draft<GameMap>[]; d.mapId = got.first; }, 'arrive');
    this.#put({ ...this.doc, maps: joined.maps, creatures: joined.creatures, places: joined.places });
    this.goTo(got.first); this.selected = []; this.tool = 'select'; this.show('keys'); this.fit();
    const party = this.doc.actors.filter((a) => a.side === 'party'), away = party.some((a) => a.mapId) && !party.some((a) => a.mapId && r.maps.some((m) => m.source === this.doc.maps.find((x) => x.id === a.mapId)?.source));
    if (!party.some((a) => a.mapId)) this.bring(); else this.endGroup();
    this.say(`${r.name} ${got.added ? 'is in' : 'was already here, as you left it'}.${this.map.fog.on ? ' Its rooms show as the party explores.' : ''}`, away ? { label: 'Bring the party in', run: () => this.bring() } : undefined);
  }
  addMap(m: GameMap) { this.edit((d) => { d.maps.push(m as Draft<GameMap>); d.mapId = m.id; }); this.selected = []; this.tool = 'select'; this.fit(); }

  // ---- play ----
  /** Every die in the app is thrown here. Resolves when the last throw has landed. */
  throwDice(...throws: Throw[]): Promise<void> {
    this.land();
    if (!throws.some((t) => t.parts.length)) return Promise.resolve();
    this.throws = throws; this.throwAt = Date.now(); this.throwing = true;
    return new Promise((ok) => { this.#landed.push(ok); });
  }
  land() { this.throwing = false; for (const ok of this.#landed.splice(0)) ok(); }
  /** Journal lines written since the dice left the hand wait until they land. */
  hushed(e: Entry) { return this.throwing && e.at >= this.throwAt; }

  /** Whether this campaign is played with Action Dice. */
  get action() { return usesActionDice(this.doc); }
  rollPool(asked: Pool, why = ''): Result {
    // With Action Dice every die is read by itself, so a lone die or dice read one by one show how they came out.
    const pool: Pool = this.action && (asked.dice.length === 1 || asked.mode === 'each') ? { ...asked, mode: 'each', banded: true } : asked, r = roll(pool);
    void this.throwDice({ parts: [why ? { ...r, text: `${why}: ${r.text}` } : r], say: '' });
    this.log('roll', `${why || r.text} → ${r.title}`, r.dice.map((d) => `${d.dropped ? '(' : ''}${d.value}${d.dropped ? ')' : ''}`).join(' '));
    return r;
  }
  /** Rolls one of somebody's Action Dice. When it comes at a cost or fails, offers to take the die; keeping it is up to you. */
  async rollAction(a: Actor, fieldId: string, edge: Pool['edge'] = '') {
    const f = this.doc.fields.find((x) => x.id === fieldId), d = readDice(a.fields[fieldId]);
    if (!f || !d) { this.say(`“${a.fields[fieldId] ?? ''}” is not Action Dice. Try 2/3d6.`); return; }
    if (!d.ready) { this.say(`${a.name} has no ${f.label} dice ready.`); return; }
    const r = this.rollPool({ dice: [d.sides], bonus: 0, mode: 'each', edge }, `${a.name}, ${f.label}`), id = this.doc.id;
    if (r.bands[0] === 'success') return;
    await this.dry();
    if (this.doc.id === id) this.say(`${a.name} rolled ${r.title}, a ${r.bands[0]!.toUpperCase()}.`, { label: 'Lose the die', run: () => this.edit((c) => { const x = c.actors.find((y) => y.id === a.id); if (x) x.fields[fieldId] = bumped(f, x.fields[fieldId] ?? '', -1); }) });
  }
  /** Every Action Die on somebody's sheet is ready again. */
  readyAll(id: string) {
    this.edit((c) => { const a = c.actors.find((x) => x.id === id); if (!a) return; for (const f of c.fields) { const d = f.type === 'dice' && readDice(a.fields[f.id]); if (d) a.fields[f.id] = diceText({ ...d, ready: d.all }); } });
  }
  /** Resolves when nothing is in the air. */
  dry(): Promise<void> { return this.throwing ? new Promise((ok) => { this.#landed.push(ok); }) : Promise.resolve(); }
  /** Rolls a table and gives its text once any dice have landed. */
  async rollOn(tableId: string): Promise<string> {
    const t = this.doc.tables.find((x) => x.id === tableId);
    if (!t) return '';
    const parts: Part[] = [], text = rollTable(t, this.doc.tables, undefined, 0, parts), landed = this.throwDice({ parts, say: text });
    this.log('table', t.name, text);
    await landed;
    return text;
  }
  /** Time passes: timers run down, and each that ends says so once. Checks with a chance are all rolled together. */
  pass(minutes: number, { change, said: first = '' }: { change?: (d: Draft<Campaign>) => void; said?: string } = {}) {
    const turns = minutes / 10, ended: { name: string; table?: string; chance?: number }[] = [];
    this.edit((d) => {
      d.clock += minutes; change?.(d);
      for (const t of d.timers) {
        if (t.left <= 0) continue;
        t.left -= turns;
        if (t.left <= 0) { ended.push({ name: t.name, table: t.table, chance: t.chance }); t.left = t.every ? t.every - ((-t.left) % t.every) : 0; }
      }
    });
    if (!ended.length) { if (first) this.say(first, this.due && { label: `Roll ${this.due}`, run: () => { if (this.due) void this.rollDue(this.due); } }); return; }
    // A check with a chance is rolled here and now; its table is only offered when something comes of it.
    const said: string[] = first ? [first] : [], lines: [string, string][] = [], parts: Part[] = []; let table: Table | undefined;
    for (const e of ended) {
      const own = this.doc.tables.find((t) => t.id === e.table), r = own && e.chance ? roll(D6) : undefined, hit = !r || r.total <= e.chance!;
      if (r) parts.push({ ...r, who: e.name, tag: ended.length > 1 ? e.name : undefined });
      const text = !r ? 'time is up' : hit ? `${r.total} on a d6, something comes` : `${r.total} on a d6, nothing`;
      lines.push([e.name, `${text[0]!.toUpperCase()}${text.slice(1)}.`]); said.push(`${e.name}: ${text}.`);
      if (hit) table ??= own;
    }
    const landed = this.throwDice({ parts, say: '' }), id = this.doc.id;
    for (const [name, text] of lines) this.log('time', name, text);
    void landed.then(() => {
      if (this.doc.id !== id) return;
      this.say(said.join(' '), table && { label: `Roll ${table.name}`, run: () => { void this.rollOn(table!.id); this.show('journal'); } });
    });
  }
  clockText(at = this.doc.clock) { return clockText(at, isWide(this.map), this.action ? unitOf(this.doc) : undefined); }

  /** The region the open map lies in, when its die and tables are in play. */
  get spot(): Place | undefined { return placeOf(this.doc); }
  /** Changes how things stand in the open map's region as time passes, and says and writes down what came of it. */
  #tell(minutes: number, change: (t: Passing) => void, quiet = false) {
    const t: Passing = structuredClone(passingIn(this.doc, this.spot!)); change(t);
    const { title, text } = t.last, said = [title, text].filter(Boolean).join('. ');
    this.log('time', title, text);
    this.pass(minutes, { change: (d) => { d.passing = t; }, said: quiet ? '' : said });
  }
  /** One turn, watch or day goes by, whichever the open map is played in. */
  passOne() {
    const p = this.spot;
    if (p) this.pass(stepOn(this.doc.clock, unitOf(this.doc))); else this.pass(isWide(this.map) ? WATCH : TURN);
  }
  /** Throws one die for the region and gives what it shows once it lies still, unless another campaign or map was opened meanwhile. */
  async #forRegion(who: string, sides: number, over: Partial<Pool> = {}): Promise<number | null> {
    if (this.throwing) return null;
    const id = this.doc.id, map = this.doc.mapId, r = roll({ dice: [sides], bonus: 0, mode: 'each', edge: '', ...over });
    await this.throwDice({ parts: [{ ...r, text: `${who}: ${r.text}` }], say: '' });
    return this.doc.id === id && this.doc.mapId === map ? r.total : null;
  }
  /** The party acts as a group: the region's Difficulty die is rolled and, outside a SAFE region, time passes. */
  async move() {
    const p = this.spot; if (!p) return;
    const n = await this.#forRegion('Difficulty', p.die, { banded: true }); if (n === null) return;
    this.#tell(p.rating === 'SAFE' ? 0 : stepOn(this.doc.clock, unitOf(this.doc)), (t) => moved(t, p, n));
  }
  async rollDue(name: Due) {
    const p = this.spot; if (!p) return;
    const n = await this.#forRegion(name, 6, { edge: harder(passingIn(this.doc, p), name) ? 'dis' : '' }); if (n === null) return;
    this.#tell(0, (t) => rolled(t, p, name, n, this.doc.clock));
  }
  setDanger(n: number) { const p = this.spot; if (p) this.#tell(0, (t) => { t.danger = n; t.last = { title: `Danger ${n}`, text: p.rows[n] ?? '' }; }, true); }
  get due(): Due | undefined { const p = this.spot; return p && dueIn(this.doc, p); }

  /** Puts an actor somewhere on the open map, and explores what it can see. `from` is where the move began. */
  place(id: string, at: Pt, from?: Pt, group = '', quiet = false) {
    if (!quiet) this.actorId = id;
    this.edit((d) => {
      const a = d.actors.find((x) => x.id === id), m = d.maps.find((x) => x.id === d.mapId)!;
      if (!a) return;
      [a.x, a.y] = at; a.mapId = m.id; delete a.waiting;
      if (a.side !== 'party') return;
      if (m.region && d.passing?.region !== m.region && d.places?.some((p) => p.id === m.region)) d.passing = entering(m.region, d.passing as Passing);
      if (!m.fog.on) return;
      const map = this.map;
      const seen = m.kind === 'hex'
        ? hexesWithin(hexAt(at[0], at[1]), m.fog.radius).map(hexKey)
        : cellsBetween(from ?? at, at).flatMap((p) => seenFrom(map, p, m.fog.radius));
      for (const s of seen) m.fog.seen[s] = 1;
    }, group);
  }
  /** Whether moving this one moves the whole party. In a fight everybody moves alone. */
  leads(a?: Actor) { return !!a && a.side === 'party' && this.set.together && !this.doc.fight && this.here.filter((x) => x.side === 'party').length > 1; }
  /** Moves somebody. The party follows its leader: one behind another on a step, gathered round after a longer move. */
  walk(id: string, to: Pt, step = false) {
    const a = this.here.find((x) => x.id === id);
    if (!a) return;
    const from: Pt = [a.x, a.y], others = this.leads(a) ? this.here.filter((x) => x.side === 'party' && x.id !== id) : [], group = `walk-${uid()}`;
    this.place(id, to, from, group);
    if (step && this.map.kind === 'square') for (const [o, p] of march(a, to, others)) { if (o !== id) this.place(o, p, undefined, group, true); }
    else if (others.length) {
      const ids = this.map.kind === 'hex' ? [id, ...others.map((o) => o.id)] : others.map((o) => o.id);
      const taken = this.here.filter((x) => !ids.includes(x.id)).map((x) => [x.x, x.y] as Pt), spots = standing(this.map, to, ids.length, taken);
      ids.forEach((o, i) => this.place(o, spots[i] ?? to, undefined, group, true));
    }
    this.endGroup();
  }
  terrainPicked(id: string) {
    this.set.terrain = id;
    if (TERRAIN.has(id) && !this.set.recent.includes(id)) this.set.recent = [id, ...this.set.recent].slice(0, 6);
  }
}
export const app = new App();
