// The rules a campaign is played by, and the sums each asks of a sheet. The app counts; what a roll means is the player's to say.
import { RULES, type Ruleset } from './content';
import type { Actor, Campaign, Field, Side } from './model';

export const rulesOf = (c: Pick<Campaign, 'rules'>): Ruleset => RULES.find((r) => r.id === c.rules) ?? RULES[0]!;
export const usesActionDice = (c: Pick<Campaign, 'rules'>) => rulesOf(c).id === 'action';

/** Action Dice as written on a sheet: 2/3d6 is two ready of three, 4d6+1 is four of four with 1 added in a fight. */
export interface Dice { ready: number; all: number; sides: number; bonus: number }
export function readDice(text = ''): Dice | null {
  const m = /^(\d{1,2})(?:\/(\d{1,2}))?d(\d{1,3})([+-]\d{1,2})?$/.exec(text.toLowerCase().replace(/−/g, '-').replace(/\s/g, ''));
  if (!m) return null;
  const all = +(m[2] ?? m[1]!), sides = +m[3]!;
  return sides < 2 ? null : { ready: Math.min(+m[1]!, all), all, sides, bonus: +(m[4] ?? 0) };
}
export const diceText = (d: Dice) => `${d.ready}/${d.all}d${d.sides}${d.bonus ? (d.bonus > 0 ? `+${d.bonus}` : d.bonus) : ''}`;

export const fieldsFor = (fields: Field[], side: Side) => fields.filter((f) => !f.on || f.on === side);
export const diceFields = (fields: Field[], side: Side) => fieldsFor(fields, side).filter((f) => f.type === 'dice');
/** The field that says how somebody is holding up: the first counter or dice on their sheet. */
export const vital = (fields: Field[], side: Side) => fieldsFor(fields, side).find((f) => f.type === 'counter' || f.type === 'dice');
/** The dice somebody declares in a fight: what they chose, or the first on their sheet. */
export const declared = (fields: Field[], a: Pick<Actor, 'side' | 'die'>) => { const d = diceFields(fields, a.side); return d.find((f) => f.id === a.die) ?? d[0]; };

/** What a newcomer's sheet says. */
export const startFields = (fields: Field[], side: Side): Record<string, string> =>
  Object.fromEntries(fieldsFor(fields, side).map((f) => [f.id, f.type === 'counter' && !f.start.includes('/') ? `${f.start}/${f.start}` : f.start]));

/** Counts a counter or Action Dice up or down. Dice stay between none and all of them. */
export function bumped(f: Field, text: string, by: number): string {
  if (f.type === 'dice') { const d = readDice(text); return d ? diceText({ ...d, ready: Math.max(0, Math.min(d.all, d.ready + by)) }) : text; }
  const [now, most] = (text || '0').split('/');
  return `${(+now! || 0) + by}${most !== undefined ? `/${most}` : ''}`;
}

const MEASURED = ['wounds', 'madness', 'luck'];
/** After a field changes: who is down, and the maximums that follow Level. */
export function settle(c: Pick<Campaign, 'rules' | 'fields'>, a: Actor, id: string) {
  if (usesActionDice(c)) {
    const level = parseInt(a.fields.level ?? '', 10);
    if (id === 'level' && level > 0) for (const k of MEASURED) if (a.fields[k] !== undefined) a.fields[k] = `${a.fields[k]!.split('/')[0]}/${level}`;
    // More Wounds than Level is death. With no Combat Dice left a hero still stands; the next blow is what counts.
    if (a.side === 'party') {
      if (id === 'wounds' || id === 'level') { const [now, most] = (a.fields.wounds ?? '').split('/').map(Number); if (now! >= 0 && most! >= 0) a.down = now! > most!; }
      return;
    }
  }
  const v = vital(c.fields, a.side); if (id !== v?.id) return;
  const n = v.type === 'dice' ? readDice(a.fields[id])?.ready : parseInt(a.fields[id] ?? '', 10);
  if (n !== undefined && !isNaN(n)) a.down = n <= 0;
}

/** Changes the rules. Fields you made stay, and what the old sheets said is kept in case you change back. */
export function setRules(c: Campaign, id: string) {
  const old = rulesOf(c), next = RULES.find((r) => r.id === id);
  if (!next || next === old) return;
  const own = c.fields.filter((f) => ![...old.fields, ...next.fields].some((o) => o.id === f.id));
  c.rules = next.id; c.fields = [...next.fields.map((f) => ({ ...f })), ...own]; delete c.fight;
  for (const a of c.actors) { a.fields = { ...startFields(c.fields, a.side), ...a.fields }; delete a.init; delete a.rolls; delete a.die; }
}

/** One roll in a round of Encounter Initiative: whose it is, which of theirs, and what it came to. */
export interface Turn { a: Actor; nth: number; roll: number }
/** Every roll on the open map, highest first. A creature with Multiple Attack is in it once for each die it rolled. */
export const roundTurns = (c: Campaign): Turn[] => c.actors.filter((a) => a.mapId === c.mapId && a.init !== undefined)
  .flatMap((a) => (a.rolls ?? [a.init!]).map((roll, nth) => ({ a, nth, roll }))).sort((x, y) => y.roll - x.roll);
/** The next roll to act after the one acting now, passing over whoever is down or has left. */
export function turnAfter(c: Campaign, gone = ''): Turn | undefined {
  const all = roundTurns(c), at = all.findIndex((t) => t.a.id === c.fight?.who && t.nth === (c.fight?.nth ?? 0));
  return all.slice(at + 1).find((t) => !t.a.down && t.a.id !== gone);
}
