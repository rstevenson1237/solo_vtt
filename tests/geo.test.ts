import { describe, expect, test } from 'vitest';
import { band, cellsBetween, doorsAlong, doorSpot, floorOf, hexAt, hexCentre, hexDistance, hexesWithin, inFloor, rect, roughen, round, seenFrom } from '../src/lib/geo';
import { newMap, type Item, type Pt } from '../src/lib/model';

const shape = (pts: Pt[], cut = false): Item => ({ id: String(Math.random()), t: 'shape', form: 'rect', pts, ...(cut ? { cut } : {}) });
const mapOf = (...items: Item[]) => ({ ...newMap('square', 'x'), items });

describe('floor', () => {
  test('overlapping rooms join into one outline', () => expect(floorOf([shape(rect([0, 0], [4, 4])), shape(rect([3, 1], [8, 3]))])).toHaveLength(1));
  test('rooms that only share an edge join', () => expect(floorOf([shape(rect([0, 0], [4, 4])), shape(rect([4, 0], [8, 4]))])).toHaveLength(1));
  test('a cut takes floor away, and only from what was there before it', () => {
    const room = shape(rect([0, 0], [6, 6])), hole = shape(rect([2, 2], [4, 4]), true);
    expect(inFloor(floorOf([room, hole]), 3, 3)).toBe(false);
    expect(inFloor(floorOf([room, hole]), 1, 1)).toBe(true);
    expect(inFloor(floorOf([hole, room]), 3, 3)).toBe(true);
  });
  test('a ring of corridor keeps its middle solid', () => {
    const f = floorOf([shape(band([[1, 1], [9, 1], [9, 9], [1, 9], [1, 1.2]], 1))]);
    expect(inFloor(f, 5, 5)).toBe(false); expect(inFloor(f, 5, 1)).toBe(true);
  });
  test('so does a ring of cave', () => { const f = floorOf([shape(roughen(band([[1, 1], [9, 1], [9, 9], [1, 9], [1, 1.2]], 2, true)))]); expect(inFloor(f, 5, 5)).toBe(false); expect(inFloor(f, 5, 1)).toBe(true); });
  test('a round room fills its box', () => { const xs = round([0, 0], [6, 4], 1).map((p) => p[0]); expect(Math.min(...xs)).toBeCloseTo(0, 1); expect(Math.max(...xs)).toBeCloseTo(6, 1); });
});

describe('doors', () => {
  test('snap onto the nearest wall and lie along it', () => {
    const d = doorSpot(mapOf(shape(rect([0, 0], [6, 6]))), 5.8, 2.4);
    expect(d.x).toBeCloseTo(6); expect(d.y).toBeCloseTo(2.5); expect(Math.abs(d.a) % 180).toBe(90);
  });
  test('go in wherever a corridor crosses a room wall', () => {
    const line: Pt[] = [[2.5, 2.5], [12.5, 2.5]];
    const made = doorsAlong(line, 1, [shape(rect([0, 0], [5, 5])), shape(rect([10, 0], [15, 5]))]);
    expect(made.map((d) => Math.round(d.x))).toEqual([5, 10]);
  });
});

describe('corridors that only touch their rooms', () => {
  test('get a door at each end, as wide as they are', () => { const made = doorsAlong([[6, 2], [9, 2]], 2, [shape(rect([0, 0], [5, 5])), shape(rect([10, 0], [15, 5]))]); expect(made.map((d) => [Math.round(d.x), d.w])).toEqual([[5, 2], [10, 2]]); });
  test('and none where the floor is already open', () => expect(doorsAlong([[1.5, 2.5], [7.5, 2.5]], 1, [shape(rect([0, 0], [5, 5])), shape(rect([3, 0], [9, 5]))])).toEqual([]));
});

describe('sight', () => {
  const rooms = [shape(rect([0, 0], [5, 5])), shape(rect([5, 0], [10, 5]))];
  const wall: Item = { id: 'w', t: 'wall', pts: [[5, 0], [5, 5]] };
  const door = (open: boolean): Item => ({ id: 'd', t: 'door', x: 5, y: 2.5, a: 90, kind: 'door', open, w: 1 });
  test('a wall blocks it', () => { const s = seenFrom(mapOf(...rooms, wall), [2.5, 2.5], 12); expect(s).toContain('1,1'); expect(s).not.toContain('8,2'); });
  test('a shut door blocks it and an open one does not', () => {
    expect(seenFrom(mapOf(...rooms, wall, door(false)), [2.5, 2.5], 12)).not.toContain('8,2');
    expect(seenFrom(mapOf(...rooms, wall, door(true)), [2.5, 2.5], 12)).toContain('8,2');
  });
  test('it stops at its radius', () => expect(seenFrom(mapOf(shape(rect([0, 0], [30, 3]))), [1.5, 1.5], 4)).not.toContain('9,1'));
});

describe('hexes', () => {
  test('a centre belongs to its own hex', () => { for (const h of hexesWithin([0, 0], 4)) expect(hexAt(...hexCentre(h[0], h[1])).map((n) => n + 0)).toEqual(h.map((n) => n + 0)); });
  test('distance and area', () => { expect(hexDistance([0, 0], [2, -1])).toBe(2); expect(hexesWithin([3, 1], 2)).toHaveLength(19); });
});
test('a fast drag leaves no gaps', () => { const c = cellsBetween([0, 0], [7, 3]); for (let i = 1; i < c.length; i++) expect(Math.max(Math.abs(c[i]![0] - c[i - 1]![0]), Math.abs(c[i]![1] - c[i - 1]![1]))).toBeLessThanOrEqual(1); });
