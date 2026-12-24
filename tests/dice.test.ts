import { describe, expect, test } from 'vitest';
import { Quaternion, Euler } from 'three';
import { edgesOf, emptyPool, fitting, parsePool, poolText, readTable, roll, rollSides, rollTable, type Part, SIDES, tableText } from '../src/lib/dice';
import { shapeOf, topOf, valuesFor } from '../src/lib/dice3d';

describe('rolling', () => {
  test('the same seed gives the same dice', () => { const p = { ...emptyPool(), dice: [6, 20, 100] }; expect(roll(p, 9)).toEqual(roll(p, 9)); });
  test.each(SIDES)('a d%i covers its whole range evenly', (s) => {
    const n = Array<number>(s).fill(0), each = 400;
    for (let i = 0; i < s * each / 20; i++) for (const d of roll({ ...emptyPool(), dice: Array(20).fill(s) }, i * 7919 + s).dice) n[d.value - 1]!++;
    expect(Math.min(...n)).toBeGreaterThan(each * 0.75); expect(Math.max(...n)).toBeLessThan(each * 1.25);
  });
  test('a sum can leave out its lowest or its highest die, and offers only that', () => {
    for (let s = 1; s < 60; s++) for (const [edge, out] of [['dl', Math.min], ['dh', Math.max]] as const) {
      const r = roll({ dice: [6, 6, 6, 6], bonus: 1, mode: 'sum', edge }, s), v = r.dice.map((d) => d.value);
      expect(r.dice.filter((d) => d.dropped)).toEqual([{ sides: 6, value: out(...v), dropped: true }]); expect(r.total).toBe(v.reduce((a, b) => a + b) - out(...v) + 1);
    }
    const p = parsePool('4d6 dl')!; expect([p.edge, p.mode, poolText(p)]).toEqual(['dl', 'sum', '4d6, DL']); expect(parsePool('4d6 ind dl')).toBeNull(); expect(parsePool('3d6 ind')?.mode).toBe('each');
    expect(edgesOf(p)).toEqual(['dl', 'dh']); expect(edgesOf({ ...p, mode: 'each' })).toEqual(['adv', 'dis']); expect(edgesOf({ ...p, dice: [20] })).toEqual(['adv', 'dis']);
    expect(fitting({ ...p, mode: 'each' }).edge).toBe(''); expect(fitting(p)).toBe(p);
  });
  test('best of two keeps the higher and drops the other', () => {
    for (let s = 1; s < 60; s++) { const r = roll({ dice: [20], bonus: 2, mode: 'sum', edge: 'adv' }, s); expect(r.total).toBe(Math.max(...r.dice.map((d) => d.value)) + 2); expect(r.dice.filter((d) => d.dropped)).toHaveLength(1); }
  });
  test('both sides roll again until they differ, and every tie is kept to be shown', () => {
    let n = 0; const faces = [3, 3, 5, 5, 2, 6], one = () => ({ ...roll({ ...emptyPool(), dice: [6] }, 1), total: faces[n++]! });
    expect(rollSides(one).map((t) => [t.party.total, t.foe.total])).toEqual([[3, 3], [5, 5], [2, 6]]);
  });
  test('typed dice', () => {
    expect(parsePool('2d6+1')).toMatchObject({ dice: [6, 6], bonus: 1 });
    expect(parsePool('d20 adv')).toMatchObject({ dice: [20], edge: 'adv' });
    expect(parsePool('d%')).toMatchObject({ dice: [100] });
    for (const bad of ['', 'sword', '2d', '999d6']) expect(parsePool(bad)).toBeNull();
    expect(poolText({ dice: [6, 6], bonus: -1, mode: 'sum', edge: '' })).toBe('2d6 − 1');
  });
});

describe('tables', () => {
  const t = (id: string, name: string, text: string) => ({ ...readTable(text, name), id });
  test('weights, dice and other tables', () => {
    const loot = t('b', 'Loot', '[[2d6]] sp'), main = t('a', 'Main', '3, A chest: [[@Loot]]');
    expect(main.rows).toEqual([{ weight: 3, text: 'A chest: [[@Loot]]' }]);
    expect(rollTable(main, [main, loot], 5)).toMatch(/^A chest: \d+ sp$/);
  });
  test('a table that fits a die is read with that die, and dice inside a row are thrown too', () => {
    const main = t('a', 'Main', '3, [[2d6]] rats\nNothing'), hits: string[] = [];
    for (let seed = 1; seed < 80; seed++) {
      const thrown: Part[] = [], text = rollTable(main, [main], seed, 0, thrown);
      expect(thrown[0]!.dice[0]!.sides).toBe(4); expect(text === 'Nothing').toBe(thrown[0]!.total === 4);
      if (text !== 'Nothing') expect(text).toBe(`${thrown[1]!.total} rats`);
      hits.push(text);
    }
    expect(hits).toContain('Nothing');
    const odd: Part[] = []; rollTable(t('b', 'Odd', 'a\nb\nc'), [], 1, 0, odd); expect(odd).toHaveLength(0);
  });
  test('a table that rolls itself comes to an end', () => { const a = t('a', 'Loop', 'x [[@Loop]]'); expect(rollTable(a, [a], 1).length).toBeLessThan(200); });
  test('thousands are not weights', () => expect(readTable('1,000 gold\n10,000 gp\n2, 5,000 sp', 'x').rows).toEqual([{ weight: 1, text: '1,000 gold' }, { weight: 1, text: '10,000 gp' }, { weight: 2, text: '5,000 sp' }]));
  test('text survives the editor', () => { const s = '2, Rats\nNothing\n1, 10 torches'; expect(tableText(t('a', 'x', tableText(t('a', 'x', s))))).toBe(tableText(t('a', 'x', s))); });
});

describe('the 3D dice show the number that was rolled', () => {
  test.each([[4, 4], [6, 6], [8, 8], [10, 10], [12, 12], [20, 20]])('a d%i has %i faces', (s, n) => expect(shapeOf(s).faces).toHaveLength(n));
  test.each([4, 6, 8, 10, 12, 20])('whichever way a d%i lands', (s) => {
    const shape = shapeOf(s);
    for (let i = 0; i < 40; i++) {
      const top = topOf(shape, s, new Quaternion().setFromEuler(new Euler(i, i * 2.3, i * 0.7))).index, value = (i % s) + 1, v = valuesFor(s, top, value);
      expect(v[top]).toBe(value); expect([...v].sort((a, b) => a - b)).toEqual([...Array(s).keys()].map((x) => x + 1));
    }
  });
});
