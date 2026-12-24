// Newcomers: heroes, foes typed in by name, and creatures from a setting's Bestiary, each with a token on the open map.
import { app } from './store.svelte';
import { batchNames, COLOURS, kindOf, nextLetter, uid, type Actor, type Creature, type Pt } from './model';
import { diceText, readDice, startFields, vital } from './rules';
import { D6, parsePool, roll, type Part } from './dice';
import { isSeen } from './draw';
import { dist } from './geo';
import { nearestFloor, standing } from './walk';

/** The dice somebody rolls for initiative: their own field for it, or a d6. */
export const initiative = (a: { fields: Record<string, string> }) => parsePool(a.fields[app.doc.fields.find((x) => /init/i.test(x.label))?.id ?? ''] ?? '') ?? D6;

/** Where newcomers turn up: heroes by the party, foes a few steps off, always on floor that has been found. */
export function spots(side: 'party' | 'foe', n: number): Pt[] {
  const v = app.view, lead = app.here.find((a) => a.side === 'party'), mid: Pt = [(app.size.w / 2 - v.x) / v.k, (app.size.h / 2 - v.y) / v.k];
  const from = nearestFloor(app.map, lead ? [lead.x, lead.y] : mid);
  if (app.map.kind === 'hex') { const next = lead && side === 'foe' ? [from[0] + 1.5, from[1] + Math.sqrt(3) / 2] as Pt : from, near = app.here.filter((a) => dist([a.x, a.y], next) < 1).length; return standing(app.map, next, near + n, []).slice(-n); }
  return standing(app.map, from, n, app.here.map((a) => [a.x, a.y] as Pt), { far: side === 'foe' && lead ? 3 : 0, seenOnly: true });
}
/** Free floor round a place. Somewhere not found yet is only reached by peeking, and there they wait unseen. */
function round(at: Pt, n: number) {
  const m = app.map, map = isSeen(m, at[0], at[1]) ? m : { ...m, fog: { ...m.fog, on: false } };
  return standing(map, nearestFloor(map, at), n, app.here.map((a) => [a.x, a.y] as Pt), { seenOnly: true });
}

/** Adds somebody, or several of a kind. `each` is what each has of the field shown on its line: a number, dice to roll for it, or Action Dice. */
export function muster(side: 'party' | 'foe', name: string, count = 1, { each = '', creature, at }: { each?: string; creature?: Creature; at?: Pt } = {}): { made: Actor[]; rolled: boolean } {
  const all = app.doc.actors, fight = app.doc.fight, counter = vital(app.doc.fields, 'foe'), fields = { ...startFields(app.doc.fields, side), ...(creature ? creatureFields(creature) : {}) };
  const letters = all.map((a) => a.letter), made: Actor[] = [], colour = side === 'foe' ? COLOURS[0]! : COLOURS.slice(1).find((c) => !all.some((a) => a.color === c)) ?? COLOURS[1]!;
  const pool = counter?.type === 'dice' ? readDice(each) : null, dice = pool ? null : parsePool(each), life: Part[] = [], turn: Part[] = [], pic = all.find((a) => a.side === side && a.pic && kindOf(a.name) === kindOf(name))?.pic;
  const sideHas = fight?.mode === 'side' ? app.here.find((a) => a.side === side)?.init : undefined;
  for (const n of batchNames(name, count, all.map((a) => a.name))) {
    const num = /(\d+)$/.exec(n)?.[1] ?? '', first = name[0]!.toUpperCase(), want = side === 'foe' ? first + num : first;
    const letter = letters.includes(want) ? nextLetter(letters) : want; letters.push(letter);
    const as = { who: n, tag: letter, colour };
    let hits = +each || 1, init = sideHas;
    if (side === 'foe' && counter && dice) { const r = roll(dice); hits = Math.max(1, r.total); life.push({ ...r, ...as }); }
    // Somebody who turns up mid-fight has their side's roll, or a roll of their own.
    if (fight && !app.action && init === undefined) { const r = roll(initiative({ fields })); init = r.total; turn.push({ ...r, ...as }); }
    made.push({ id: uid(), name: n, letter, color: colour, side, fields: { ...fields, ...(side !== 'foe' || !counter || !each ? {} : counter.type === 'dice' ? (pool ? { [counter.id]: diceText(pool) } : {}) : { [counter.id]: `${hits}/${hits}` }) }, note: creature?.note ?? '', x: 0, y: 0, ...(pic ? { pic } : {}), ...(fight && init !== undefined ? { init } : {}) });
  }
  void app.throwDice(...[{ parts: life, say: `${counter?.label}: ${life.map((r) => r.total).join(', ')}` }, { parts: turn, say: 'Initiative' }].filter((t) => t.parts.length));
  app.edit((d) => { d.actors.push(...made); }, 'add-actors');
  const to = at ? round(at, made.length) : spots(side, made.length);
  made.forEach((a, i) => app.place(a.id, to[i] ?? at ?? to[0]!, undefined, 'add-actors', true));
  if (!at) app.endGroup();
  return { made, rolled: life.length > 0 };
}

const creatureFields = (c: Creature): Record<string, string> => { const d = readDice(c.ad); return { ...(d ? { ad: diceText(d) } : {}), ma: String(c.ma), special: c.special }; };
export const creatureCalled = (name: string) => app.doc.creatures?.find((c) => c.name.toLowerCase() === name.trim().toLowerCase());
/** How many a count such as 4 or 3-6 comes to this time. */
export function howMany(count: string): number {
  const [lo, hi] = count.split('-').map((n) => Math.max(1, Math.min(40, parseInt(n, 10) || 1))) as [number, number?];
  return hi && hi > lo ? lo + Math.floor(Math.random() * (hi - lo + 1)) : lo;
}
/** Stands the creatures a key speaks of round it. There is only one of a Named Creature, so one already in play walks over. */
export function meet(name: string, count: string, at: Pt) {
  const c = creatureCalled(name); if (!c) return;
  const undo = { label: 'Undo', run: () => app.undo() }, old = c.named && app.doc.actors.find((a) => a.side === 'foe' && a.name === c.name);
  const found = isSeen(app.map, ...at), where = found ? 'on the map' : 'there, out of sight until the party finds them';
  const wait = (ids: string[]) => { if (!found) app.edit((d) => { for (const a of d.actors) if (ids.includes(a.id)) a.waiting = true; }, 'add-actors'); app.endGroup(); };
  if (old) { app.place(old.id, round(at, 1)[0] ?? at, undefined, 'add-actors', true); wait([old.id]); app.say(`${c.name} is ${found ? 'here' : where}.`, undo); return; }
  const { made } = muster('foe', c.name, howMany(count), { creature: c, at });
  wait(made.map((a) => a.id));
  app.say(made.length > 1 ? `${made[0]!.name} to ${made.at(-1)!.name.slice(c.name.length + 1)} are ${where}.` : `${made[0]!.name} is ${where}.`, undo);
}
