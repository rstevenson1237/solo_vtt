// The campaign behind "Look round a finished one": a small keyed vault, half explored, and the country above it.
import { band, round, rect, roughen, seenFrom } from './geo';
import { makeRegion } from './generate';
import { newCampaign, newMap, uid, type Actor, type Campaign, type Item, type Pt } from './model';

export function sampleCampaign(): Campaign {
  const map = newMap('square', 'The Sunless Vault'), items: Item[] = [];
  const room = (form: 'rect' | 'round' | 'poly', a: Pt, b: Pt, sides = 1) => items.push({ id: uid(), t: 'shape', form, pts: form === 'rect' ? rect(a, b) : round(a, b, sides) });
  const hall = (line: Pt[], w = 1) => items.push({ id: uid(), t: 'shape', form: 'corridor', line, w, pts: band(line, w) });
  const door = (x: number, y: number, a: number, kind = 'door', open = false) => items.push({ id: uid(), t: 'door', x, y, a, kind, open, w: 1 });
  const sym = (kind: string, x: number, y: number, a = 0, s = 1) => items.push({ id: uid(), t: 'symbol', kind, x, y, a, s });
  const key = (n: string, x: number, y: number, name: string, note: string, link?: string) => items.push({ id: uid(), t: 'key', n, x, y, name, note, link });

  hall([[5.5, 12.5], [11.5, 12.5]]); hall([[18.5, 12.5], [22.5, 12.5]]); hall([[14.5, 4.5], [14.5, 8.5]]);
  hall([[15.5, 15.5], [15.5, 21.5]]); hall([[25.5, 5.5], [25.5, 9.5]]); hall([[19.5, 22.5], [23.5, 22.5]]);
  hall([[27.5, 12.5], [31.5, 12.5], [31.5, 22.5], [28.5, 22.5]]);
  room('rect', [2, 10], [6, 15]); room('rect', [11, 8], [19, 17]); room('round', [22, 9], [28, 16]);
  room('rect', [12, 1], [18, 5]); room('rect', [23, 2], [28, 6]); room('poly', [23, 20], [29, 26], 8);
  items.push({ id: uid(), t: 'shape', form: 'cave', pts: roughen(band([[12.5, 21.5], [15.5, 23.5], [19, 22.5]], 4.4, true)) });
  door(6, 12.5, 90, 'double', true); door(19, 12.5, 90, 'door', true); door(14.5, 8, 0, 'locked'); door(25.5, 9.1, 0, 'secret');
  door(23, 22.5, 90, 'portcullis'); door(15.5, 17, 0, 'arch');
  sym('stairs-up', 2.6, 12.5, 180); for (const x of [13.5, 16.5]) for (const y of [10.5, 14.5]) sym('pillar', x, y);
  sym('altar', 25, 14.4, 0, 1.4); sym('statue', 24, 14.4); sym('chest', 27.4, 2.6); sym('trap', 26.5, 4.5);
  sym('barrel', 12.6, 1.6); sym('barrel', 13.5, 1.6); sym('table', 16.5, 4, 0, 1.6);
  sym('coffin', 25, 24.2, 0, 1.3); sym('coffin', 27, 24.2, 0, 1.3); sym('bones', 13, 23); sym('pool-filled', 18, 22, 0, 1.6);
  key('1', 4, 13.7, 'The Broken Stair', 'Daylight falls as far as the double doors. The left one hangs from a single hinge and **groans when moved**.\n\n- Boot prints, two days old, going in. None coming out.');
  key('2', 15, 9.2, 'Hall of Four Kings', 'Four pillars carved as kings, their faces chipped away. Whispering carries from one end of the hall to the other.\n\n- The north door is **locked**. The key is on the goblin in 3.');
  key('3', 25, 11.5, 'The Lamp Shrine', 'A round chapel around a cold altar lamp. Three goblins are arguing about who has to touch it.\n\n- Lighting the lamp opens the wall to the north.');
  key('4', 14.6, 2.7, 'Store Room', 'Lamp oil, two casks, one spoiled. A ledger lists deliveries to "the ones below".');
  key('5', 25.2, 3, 'The Hidden Tithe', 'A chest with 340 sp and a silver lamp. The flagstone in front of it is a trap.');
  key('6', 15, 23.2, 'The Seep', 'The builders broke through into a natural cave and left it. The pool is deeper than it looks.');
  key('7', 26, 22.2, 'Crypt of the Lampwrights', 'Two stone coffins. One is warm.');
  map.items = items;
  map.fog = { on: true, radius: 6, seen: {} };
  for (const p of [[4.5, 12.5], [8.5, 12.5], [12.5, 12.5], [15.5, 10.5], [16.5, 12.5]] as Pt[]) for (const s of seenFrom(map, p, 6)) map.fog.seen[s] = 1;

  const wilds = makeRegion(21, 6, 'Vale of Lamps');
  const at = Object.entries(wilds.hexes).find(([, h]) => h.c === 'dungeon')?.[0] ?? '0,0';
  const [q, r] = at.split(',').map(Number) as Pt, x = 1.5 * q, y = Math.sqrt(3) * (r + q / 2);
  wilds.items.push({ id: uid(), t: 'key', n: '1', x, y: y + .62, name: 'Vault mouth', note: 'A stair under a fallen oak, half a day from the village.', link: map.id });

  const c = newCampaign('The Lampwrights', map);
  const who = (name: string, letter: string, color: string, side: Actor['side'], p: Pt, fields: Record<string, string>, note = ''): Actor => ({ id: uid(), name, letter, color, side, fields, note, mapId: map.id, x: p[0], y: p[1] });
  c.maps.push(wilds);
  c.actors = [
    who('Maren', 'M', '#23598f', 'party', [16.5, 12.5], { hp: '7/8', ac: '14', hit: 'd20+1', init: 'd6' }, 'Fighter 1. Carries the torch.'),
    who('Osric', 'O', '#2f7d4a', 'party', [15.5, 11.5], { hp: '4/4', ac: '11', hit: 'd20', init: 'd6' }, 'Thief 1. Ten iron spikes left.'),
    who('Sister Bell', 'S', '#6d4a99', 'party', [14.5, 12.5], { hp: '5/6', ac: '13', hit: 'd20', init: 'd6' }, 'Cleric 1. Holy water, one flask.'),
    ...[1, 2, 3].map((n) => who(`Goblin ${n}`, `G${n}`, '#b3331f', 'foe', [[26.5, 13.5], [26.5, 10.5], [23.5, 10.5]][n - 1] as Pt, { hp: '3/3', ac: '12', hit: 'd20', init: 'd6' })),
  ];
  c.clock = 9 * 60 + 40;
  c.timers = [
    { id: uid(), name: 'Torch', left: 3, every: 0 },
    { id: uid(), name: 'Encounter check', left: 1, every: 2, chance: 1, table: c.tables.find((t) => t.name === 'Wandering monsters')!.id },
  ];
  const now = Date.now();
  c.log = [
    { id: uid(), at: now - 36e5, clock: 540, type: 'note', title: 'We went in at nine. Osric counted the steps: forty-one.' },
    { id: uid(), at: now - 30e5, clock: 560, type: 'roll', title: 'd6 → 5', text: '5' },
    { id: uid(), at: now - 28e5, clock: 570, type: 'table', title: 'Wandering monsters', text: 'Only a cold draught and a distant door closing.' },
    { id: uid(), at: now - 20e5, clock: 580, type: 'note', title: 'Voices to the east. More than one, and not happy with each other.' },
  ];
  return c;
}
