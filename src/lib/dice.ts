// Dice and tables. The seed decides every face; the 3D dice only act it out.
import { Random } from 'display-engine/core';
import type { Table } from './content';

export const SIDES = [4, 6, 8, 10, 12, 20, 100];
export interface Pool { dice: number[]; bonus: number; mode: 'sum' | 'each'; edge: '' | 'adv' | 'dis';
  /** Action Dice: each die up to a d12 reads as a success, a complication or a failure. No other rules do this. */
  banded?: boolean }
export interface Die { sides: number; value: number; dropped: boolean }
export interface Result { pool: Pool; dice: Die[]; total: number; title: string; text: string; bands: string[] }
/** One roller's share of a throw. `tag` is the letter beside the dice, so telling them apart never needs the colour. */
export interface Part extends Result { who?: string; tag?: string; colour?: string }
/** Dice thrown together, by one hand or by everybody at once. `say` is what came of it. */
export interface Throw { parts: Part[]; say: string }

export const emptyPool = (): Pool => ({ dice: [], bonus: 0, mode: 'sum', edge: '' });
export const D6: Pool = { dice: [6], bonus: 0, mode: 'sum', edge: '' };
const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]!;
const signed = (n: number) => (n ? (n < 0 ? ` − ${-n}` : ` + ${n}`) : '');

export function poolText(p: Pool): string {
  const by = new Map<number, number>();
  for (const s of p.dice) by.set(s, (by.get(s) ?? 0) + 1);
  const dice = [...by].map(([s, n]) => `${n > 1 ? n : ''}d${s}`).join(' + ');
  return dice + signed(p.bonus) + (p.mode === 'each' && p.dice.length > 1 ? ', each' : '') + (p.edge === 'adv' ? ', best of two' : p.edge === 'dis' ? ', worst of two' : '');
}
/** 4 or more succeeds, 2 or 3 comes at a cost, 1 fails. Only Action Dice are read this way. */
const band = (v: number) => (v >= 4 ? 'success' : v >= 2 ? 'complication' : 'failure');

export function roll(pool: Pool, seed = newSeed()): Result {
  const rnd = new Random(seed), dice: Die[] = [];
  const kept: number[] = [];
  for (const sides of pool.dice) {
    const a: Die = { sides, value: rnd.int(1, sides), dropped: false };
    dice.push(a);
    if (pool.edge) {
      const b: Die = { sides, value: rnd.int(1, sides), dropped: false };
      dice.push(b);
      const worse = (pool.edge === 'adv') === (a.value >= b.value) ? b : a;
      worse.dropped = true;
      kept.push(worse === a ? b.value : a.value);
    } else kept.push(a.value);
  }
  const total = kept.reduce((s, v) => s + v, pool.bonus);
  const each = pool.mode === 'each' && kept.length > 1;
  const title = each ? kept.map((v) => v + pool.bonus).join(', ') : String(total);
  const bands = pool.banded && pool.mode === 'each' ? pool.dice.map((s, i) => (s <= 12 ? band(kept[i]!) : '')) : [];
  return { pool, dice, total, title, text: poolText(pool), bands };
}

/** Both sides throw a d6 together, and again after a tie. The last throw is the one that counts. */
export function rollSides(one: () => Result = () => roll(D6)): { party: Result; foe: Result }[] {
  const out: { party: Result; foe: Result }[] = [];
  do out.push({ party: one(), foe: one() }); while (out[out.length - 1]!.party.total === out[out.length - 1]!.foe.total);
  return out;
}

/** Reads "2d6+1", "d20 adv" or "3d6 each". Null when it is not dice. */
export function parsePool(text: string): Pool | null {
  const p = emptyPool();
  let rest = text.toLowerCase().replace(/\s+/g, ' ').trim();
  if (/\badv\b/.test(rest)) p.edge = 'adv'; else if (/\bdis\b/.test(rest)) p.edge = 'dis';
  if (/\beach\b/.test(rest)) p.mode = 'each';
  rest = rest.replace(/\b(adv|dis|each)\b/g, '').replace(/−/g, '-').replace(/\s/g, '').replace(/d%/g, 'd100');
  if (!/^[+-]?(\d*d\d+|\d+)([+-](\d*d\d+|\d+))*$/.test(rest)) return null;
  for (const [, sign, n, d, flat] of rest.matchAll(/([+-]?)(?:(\d*)d(\d+)|(\d+))/g)) {
    if (d) {
      const count = n ? +n : 1, sides = +d;
      if (sign === '-' || count < 1 || sides < 2 || sides > 1000 || p.dice.length + count > 40) return null;
      p.dice.push(...Array(count).fill(sides));
    } else p.bonus += (sign === '-' ? -1 : 1) * +flat!;
  }
  return p.dice.length ? p : null;
}

/**
 * Rolls a table, filling [[2d6]] with a roll and [[@Name]] with a row of another table. Every die it uses is added to
 * `thrown`. A table whose weights add up to the size of a real die is read with that die.
 */
export function rollTable(table: Table, all: Table[], seed = newSeed(), depth = 0, thrown: Part[] = []): string {
  const rnd = new Random(seed), sum = table.rows.reduce((n, r) => n + r.weight, 0);
  if (!table.rows.length || sum <= 0) return 'This table has no rows.';
  let at = rnd.next() * sum;
  if (SIDES.includes(sum) && table.rows.every((r) => Number.isInteger(r.weight))) {
    const r = roll({ ...D6, dice: [sum] }, rnd.int(0, 2 ** 31));
    thrown.push({ ...r, who: table.name }); at = r.total - 1;
  }
  const row = table.rows.find((r) => (at -= r.weight) < 0) ?? table.rows[table.rows.length - 1]!;
  return row.text.replace(/\[\[(.+?)\]\]/g, (whole, inner: string) => {
    const name = /^(?:@|table:)(.+)$/i.exec(inner)?.[1]?.trim().toLowerCase();
    if (name) {
      const next = all.find((t) => t.name.toLowerCase() === name);
      return next && depth < 6 ? rollTable(next, all, rnd.int(0, 2 ** 31), depth + 1, thrown) : whole;
    }
    const pool = parsePool(inner);
    if (!pool) return whole;
    const r = roll(pool, rnd.int(0, 2 ** 31)); thrown.push({ ...r, who: r.text });
    return String(r.total);
  });
}

/** A weight and a comma, but not the thousands in "1,000 gp". */
const WEIGHT = /^(\d+(?:\.\d+)?)\s*,(?!\d{3}\b)\s*(.+)$/;
/** Reads a table from JSON ({name, rows}) or from lines of text, each "weight,result" or just "result". */
export function readTable(text: string, name: string): Omit<Table, 'id'> {
  const clean = (rows: any[]) => rows.map((r) => (typeof r === 'string' ? { text: r, weight: 1 } : { text: String(r?.text ?? ''), weight: Number(r?.weight ?? 1) })).filter((r) => r.text && r.weight > 0);
  if (/^\s*[{[]/.test(text) && !/^\s*\[\[/.test(text)) {
    let j: any;
    try { j = JSON.parse(text); } catch { throw new Error('That table looks like JSON but could not be read.'); }
    const rows = Array.isArray(j) ? j : j.rows;
    if (!Array.isArray(rows)) throw new Error('That JSON has no "rows" list.');
    return { name: j.name || name, rows: clean(rows) };
  }
  const rows = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/^weight\s*,/i.test(l)).map((l) => {
    const m = WEIGHT.exec(l);
    return m ? { weight: +m[1]! || 1, text: m[2]!.replace(/^"(.*)"$/, '$1').replace(/""/g, '"') } : { weight: 1, text: l };
  });
  return { name, rows };
}
export const tableText = (t: Table) => t.rows.map((r) => (r.weight !== 1 || WEIGHT.test(r.text) ? `${r.weight}, ${r.text}` : r.text)).join('\n');
