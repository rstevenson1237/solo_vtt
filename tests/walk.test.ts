import { describe, expect, test } from 'vitest';
import { doorSpot, rect } from '../src/lib/geo';
import { newMap, type Item, type Pt } from '../src/lib/model';
import { march, nearestFloor, standing, stepTo } from '../src/lib/walk';

const room = (a: Pt, b: Pt): Item => ({ id: String(a), t: 'shape', form: 'rect', pts: rect(a, b) });
const door = (open = false, kind = 'door'): Item => ({ id: 'd', t: 'door', x: 5, y: 2.5, a: 90, kind, open, w: 1 });
const map = (...items: Item[]) => ({ ...newMap('square', 'x'), items: [room([0, 0], [5, 5]), room([5, 2], [9, 3]), ...items] });

describe('steps', () => {
  test('rock stops them', () => { expect(stepTo(map(), [0.5, 0.5], [-0.5, 0.5])).toBe('wall'); expect(stepTo(map(), [0.5, 0.5], [1.5, 0.5])).toBe('free'); });
  test('a shut door is met, an open one is walked through', () => {
    expect(stepTo(map(door()), [4.5, 2.5], [5.5, 2.5])).toMatchObject({ id: 'd' });
    expect(stepTo(map(door(true)), [4.5, 2.5], [5.5, 2.5])).toBe('free'); expect(stepTo(map(door(false, 'arch')), [4.5, 2.5], [5.5, 2.5])).toBe('free');
  });
  test('the party follows in file and nobody shares a square', () => {
    const at = march({ id: 'a', x: 3, y: 0 }, [4, 0], [{ id: 'c', x: 1, y: 0 }, { id: 'b', x: 2, y: 0 }]);
    expect([...at]).toEqual([['a', [4, 0]], ['b', [3, 0]], ['c', [2, 0]]]);
  });
});
describe('newcomers', () => {
  test('stand on floor, apart, and on this side of a shut door', () => {
    const at = standing(map(door()), [2.5, 2.5], 12, [[2.5, 2.5]]);
    expect(new Set(at.map(String)).size).toBe(12); for (const [x, y] of at) { expect(x > 0 && x < 5 && y > 0 && y < 5).toBe(true); expect(String([x, y])).not.toBe('2.5,2.5'); }
  });
  test('keep to ground that has been found', () => {
    const m = map(); m.fog = { on: true, radius: 4, seen: { '1,1': 1, '2,1': 1, '3,1': 1 } };
    expect(standing(m, [1.5, 1.5], 3, [], { seenOnly: true }).map(String).sort()).toEqual(['1.5,1.5', '2.5,1.5', '3.5,1.5']);
    expect(nearestFloor(m, [40, 40])).toEqual([3.5, 1.5]);
  });
});
describe('doors want something to hang on', () => {
  test('the middle of a passage gets a door across it', () => expect(Math.abs(doorSpot(map(), 7.5, 2.5).a)).toBe(90));
  test('its side gets one in the wall', () => expect(doorSpot(map(), 7.5, 2.08)).toMatchObject({ y: 2, a: 0 }));
  test('open rock gets none', () => expect(doorSpot(map(), 30, 30).ok).toBe(false));
});
