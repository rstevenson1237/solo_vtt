import { describe, expect, test } from 'vitest';
import { contrast } from 'display-engine/ui';
import { DOORS, LOOKS, OFTEN, SITES, STARTER_TABLES, SYMBOLS, TERRAIN, TOOLS, toolsFor } from '../src/lib/content';
import { entranceOf, makeDungeon, makeRegion } from '../src/lib/generate';
import { floorOf, inFloor } from '../src/lib/geo';
import { batchNames, clockText, newCampaign, newMap, nextKey, readBackup } from '../src/lib/model';
import { sampleCampaign } from '../src/lib/sample';

describe('content', () => {
  test('no two tools share a key on the same map, and none takes a global one', () => {
    for (const kind of ['square', 'hex'] as const) { const k = toolsFor(kind).flat().map((t) => t.key); expect(new Set(k).size).toBe(k.length); for (const x of ['N', 'J', '1', '2', '3', '4']) expect(k).not.toContain(x); }
    expect(TOOLS.every((t) => t.hint)).toBe(true);
  });
  test('every symbol, site and terrain has its drawing', () => {
    for (const s of [...SYMBOLS, ...SITES]) expect(s.svg, s.id).toMatch(/</);
    for (const id of OFTEN) expect(SYMBOLS.some((s) => s.id === id), id).toBe(true);
    expect(TERRAIN.size).toBeGreaterThan(40); expect(DOORS.length).toBeGreaterThan(5); expect(STARTER_TABLES.every((t) => t.rows.length)).toBe(true);
  });
  test.each(LOOKS)('$label is readable', ({ ui }) => {
    const n = (c: string) => parseInt(c.slice(1), 16);
    for (const [a, b] of [['text', 'panel'], ['text', 'inset'], ['dim', 'panel'], ['dim', 'inset'], ['accent-text', 'accent'], ['panel', 'text']] as const) expect(contrast(n(ui[a]!), n(ui[b]!)), `${a} on ${b}`).toBeGreaterThanOrEqual(4.5);
  });
});

describe('maps made for you', () => {
  const ask = { seed: 12, rooms: 9, caves: 0.2, loops: 0.3, doors: 0.6 };
  const bare = (m: object) => JSON.stringify(m).replace(/"id":"[^"]*"/g, '');
  test('the same seed gives the same dungeon', () => expect(bare(makeDungeon(ask))).toBe(bare(makeDungeon(ask))));
  test('you start on the floor, whatever the settings', () => {
    for (let seed = 1; seed <= 25; seed++) { const m = makeDungeon({ seed, rooms: 3 + (seed % 20), caves: (seed % 5) / 4, loops: (seed % 3) / 2, doors: (seed % 4) / 3 }); expect(inFloor(floorOf(m.items), ...entranceOf(m)), `seed ${seed}`).toBe(true); }
  });
  test('regions use known terrain', () => { const m = makeRegion(4, 6); expect(Object.keys(m.hexes)).toHaveLength(127); for (const h of Object.values(m.hexes)) expect(TERRAIN.has(h.t!), h.t).toBe(true); });
});

describe('campaigns', () => {
  test('a backup comes back whole', () => { const c = sampleCampaign(); expect(readBackup(JSON.stringify(c))).toEqual(JSON.parse(JSON.stringify(c))); });
  test('a wrong or newer file is refused in plain words', () => {
    for (const s of ['', '{}', 'not json', '{"format":"solo-vtt","maps":[]}']) expect(() => readBackup(s)).toThrow('not a Solo VTT backup');
    expect(() => readBackup(JSON.stringify({ ...newCampaign('x', newMap('square', 'y')), version: 99 }))).toThrow('newer version');
  });
  test('a backup cannot make the browser fetch a picture from elsewhere', () => {
    const c: any = sampleCampaign(); c.maps[0].image = { src: 'https://example.com/a.png', x: 0, y: 0, w: 1, h: 1, opacity: 1 }; c.maps[0].items.push({ t: 'nonsense' });
    const m = readBackup(JSON.stringify(c)).maps[0]!; expect(m.image).toBeUndefined(); expect(m.items.some((i: any) => i.t === 'nonsense')).toBe(false);
  });
  test('names, numbers and clocks', () => {
    expect(batchNames('Goblin', 3, ['Goblin 1'])).toEqual(['Goblin 2', 'Goblin 3', 'Goblin 4']);
    expect(nextKey({ ...newMap('square', 'x'), items: [{ id: 'a', t: 'key', n: '4', name: '', note: '', x: 0, y: 0 }] })).toBe('5');
    expect(clockText(580, 'square')).toBe('Day 1, 09:40'); expect(clockText(1440 + 480, 'hex')).toContain('Day 2');
  });
});
