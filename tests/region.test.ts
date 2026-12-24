import { describe, expect, test } from 'vitest';
import { readBackup } from '../src/lib/backup';
import { newCampaign, type Key } from '../src/lib/model';
import { isRegion, joinRegion, readRegion, wayIn } from '../src/lib/region';
import { stepTo } from '../src/lib/walk';

const room = (id: string, x: number, over = {}) => ({ id, shape: 'rect', x, y: 2, w: 6, h: 6, number: false, label: id, ...over });
const key = (code: string, x: number, to: string[] = []) => ({ code, name: `Room ${code}`, note: `**${code}**`, x, y: 5, to });
/** Two rooms that share a wall with a door in it. */
const vault = (over = {}) => ({
  format: 'setting-tabletop', version: 1, setting: 'the-isle', title: 'The Isle', region: 'HA', name: 'The Vault', rating: 'DANGEROUS', die: 'd6',
  maps: [{ id: 'HA', name: 'The Vault', cols: 20, rows: 12, scale: { per: 5, unit: 'feet' }, keys: [key('HA.1', 5, ['E.1']), key('HA.2', 11)],
    dungeon: { id: 'HA', version: 2, seed: 1, cols: 20, rows: 12, grid: { show: true }, style: { wall: 1.5 }, scale: { perCell: 5, unit: 'ft' }, rooms: [room('HA-1', 2, { exits: [{ kind: 'stairs-up', side: 'n', text: 'Up' }] }), room('HA-2', 8)], corridors: [],
      connections: [{ a: 'HA-1', b: 'HA-2', at: [8, 5], kind: 'door' }], overlay: { labels: [], symbols: [{ kind: 'chest', x: 12, y: 3 }, { kind: 'nonsense', x: 1, y: 1 }] } } }], ...over,
});
const jungle = () => ({ ...vault(), region: 'E', name: 'The Jungle', rating: 'WILD',
  maps: [{ id: 'E', name: 'The Jungle', cols: 40, rows: 20, scale: { per: .25, unit: 'miles' }, picture: '<svg xmlns="http://www.w3.org/2000/svg"></svg>', keys: [key('E.1', 8, ['HA.1']), key('E.2', 12)] }] });
const keyed = (m: { items: { t: string }[] }) => m.items.filter((i) => i.t === 'key') as Key[];

describe('regions from a setting', () => {
  test('a dungeon comes in hidden, with its rooms keyed, its marks and the wall between its rooms', () => {
    const r = readRegion(vault()), m = r.maps[0]!;
    expect([r.name, m.name, m.source, m.fog.on, m.scale]).toEqual(['HA The Vault', 'HA The Vault', 'the-isle/HA', true, { per: 5, unit: 'feet' }]);
    expect(keyed(m)).toMatchObject([{ n: 'HA.1', name: 'Room HA.1', note: '**HA.1**', x: 5, y: 5 }, { n: 'HA.2' }]);
    expect(m.items.filter((i) => i.t === 'symbol').map((i: any) => i.kind).sort()).toEqual(['chest', 'stairs-up']);
    expect(stepTo(m, [7.5, 2.5], [8.5, 2.5])).toBe('wall'); expect(stepTo(m, [7.5, 4.5], [8.5, 4.5])).toMatchObject({ t: 'door' }); expect(stepTo(m, [4.5, 4.5], [5.5, 4.5])).toBe('free');
  });
  test('a region outdoors is a picture to walk on, lined up with its squares', () => {
    const m = readRegion(jungle()).maps[0]!;
    expect(m.fog.on).toBe(false); expect(m.scale).toEqual({ per: .25, unit: 'miles' });
    expect(m.image).toMatchObject({ x: 0, y: 0, w: 40, h: 20, ground: true, locked: true }); expect(atob(m.image!.src.split(',')[1]!)).toContain('<svg');
  });
  test('keys lead to the region next door whichever comes in first, and a region comes in once', () => {
    for (const order of [[vault(), jungle()], [jungle(), vault()]]) {
      const c = newCampaign('x', readRegion(vault()).maps[0]!); c.maps = [];
      for (const j of order) expect(joinRegion(c, readRegion(j)).added).toBe(1);
      const [ha, e] = ['HA', 'E'].map((id) => c.maps.find((m) => m.source === `the-isle/${id}`)!) as [any, any];
      expect(keyed(ha)[0]!.link).toBe(e.id); expect(keyed(e)[0]!.link).toBe(ha.id); expect(keyed(ha)[1]!.link).toBeUndefined(); expect(wayIn(ha)).toEqual([5, 5]);
      expect(joinRegion(c, readRegion(vault()))).toEqual({ first: ha.id, added: 0 }); expect(c.maps).toHaveLength(2);
      c.mapId = ha.id; expect(readBackup(JSON.stringify(c)).maps).toEqual(JSON.parse(JSON.stringify(c.maps)));
    }
  });
  test('the setting\'s creatures come in with a region, and are brought up to date by the next', () => {
    const snake = (ad: string) => ({ name: 'Snake Man', ad, ma: 2, special: 'Bites.', numbers: '6', note: '*Humanoid*' }), held = vault({ creatures: [snake('2d6'), snake('9d6'), { ad: '1d6' }, null] });
    (held.maps[0]!.keys[0] as any).creatures = [{ name: 'Snake Man', count: '3-6' }, { name: 'Snake Man', count: '<b>' }];
    const r = readRegion(held), c = newCampaign('x', r.maps[0]!); c.maps = []; joinRegion(c, r);
    expect(c.creatures).toEqual([snake('2d6')]); expect(keyed(c.maps[0]!)[0]!.who).toEqual([{ name: 'Snake Man', count: '3-6' }, { name: 'Snake Man', count: '1' }]); expect(keyed(c.maps[0]!)[1]!.who).toBeUndefined();
    const back = readBackup(JSON.stringify(c)); expect([back.creatures, back.maps]).toEqual([c.creatures, JSON.parse(JSON.stringify(c.maps))]);
    joinRegion(c, readRegion({ ...jungle(), creatures: [snake('3d6')] })); expect(c.creatures).toEqual([snake('3d6')]);
    joinRegion(c, readRegion(vault())); expect(c.creatures).toHaveLength(1);
    // A map that came in before its creatures did learns who is met there, and keeps what was written on it.
    const late = newCampaign('x', r.maps[0]!); late.maps = []; joinRegion(late, readRegion(vault())); keyed(late.maps[0]!)[0]!.note = 'Mine.'; joinRegion(late, readRegion(held));
    expect(keyed(late.maps[0]!)[0]).toMatchObject({ note: 'Mine.', who: [{ count: '3-6' }, { count: '1' }] });
  });
  test('damaged and foreign files are refused, and what is sound is kept', () => {
    for (const bad of [null, {}, { format: 'solo-vtt' }]) { expect(isRegion(bad)).toBe(false); expect(() => readRegion(bad)).toThrow(); }
    expect(() => readRegion(vault({ version: 2 }))).toThrow('newer version'); expect(() => readRegion(vault({ maps: [{ id: 'x', cols: 5, rows: 5, picture: 'https://example.com/a.svg' }] }))).toThrow('no map');
    expect(readRegion(vault({ maps: [null, { id: 'q', cols: 1e9, rows: 1 }, { id: 'b', cols: 5, rows: 5, dungeon: { rooms: 7 } }, vault().maps[0]] })).maps.map((m) => m.source)).toEqual(['the-isle/HA']);
  });
});
