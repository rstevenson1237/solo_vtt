import { describe, expect, test } from 'vitest';
import { seenFrom } from '../src/lib/geo';
import { readUvtt } from '../src/lib/uvtt';
import { standing, stepTo } from '../src/lib/walk';

const p = (x: number, y: number) => ({ x: x + 2, y: y + 1 });
/** Ten by six squares, split by a wall at x=5 with a door in its third square. Its origin is not nought. */
const file = (over = {}) => ({
  format: 0.3, resolution: { map_origin: { x: 2, y: 1 }, map_size: { x: 10, y: 6 }, pixels_per_grid: 70 },
  line_of_sight: [[p(5, 0), p(5, 2)], [p(5, 3), p(5, 6)]], objects_line_of_sight: [],
  portals: [{ position: p(5, 2.5), bounds: [p(5, 2), p(5, 3)], rotation: 0, closed: true, freestanding: false }],
  lights: [{}], image: 'iVBORw0KGgo=', ...over,
});

describe('Universal VTT files', () => {
  test('walls, doors and the picture land on the squares', () => {
    const { map, walls, doors, lights } = readUvtt(file(), 'Crypt');
    expect([walls, doors, lights]).toEqual([2, 1, 1]);
    expect(map.image).toMatchObject({ x: 0, y: 0, w: 10, h: 6, ground: true, src: 'data:image/png;base64,iVBORw0KGgo=' });
    expect(map.items.find((i) => i.t === 'door')).toMatchObject({ x: 5, y: 2.5, a: 90, w: 1, kind: 'door', open: false });
  });
  test('the party sees and walks across the picture until a wall or a shut door', () => {
    const { map } = readUvtt(file(), 'Crypt'), seen = seenFrom(map, [3.5, 2.5], 4);
    expect(seen).toContain('0,2'); expect(seen).toContain('4,2'); expect(seen).not.toContain('5,2');
    expect(stepTo(map, [1.5, 1.5], [2.5, 1.5])).toBe('free'); expect(stepTo(map, [4.5, 1.5], [5.5, 1.5])).toBe('wall'); expect(stepTo(map, [4.5, 2.5], [5.5, 2.5])).toMatchObject({ t: 'door' });
    expect(stepTo(map, [0.5, 0.5], [-0.5, 0.5])).toBe('wall');
    expect(standing(map, [1.5, 1.5], 40, []).every(([x]) => x < 5)).toBe(true);
    const open = { ...map, items: map.items.map((i) => (i.t === 'door' ? { ...i, open: true } : i)) };
    expect(seenFrom(open, [3.5, 2.5], 4)).toContain('6,2'); expect(stepTo(open, [4.5, 2.5], [5.5, 2.5])).toBe('free');
  });
  test('without a picture there is still a floor', () => { const { map } = readUvtt(file({ image: '' }), 'x'); expect(map.image).toBeUndefined(); expect(stepTo(map, [1.5, 1.5], [2.5, 1.5])).toBe('free'); });
  test('damaged parts are left out, what is sound is kept, and other files refused', () => {
    const { map } = readUvtt(file({ line_of_sight: [null, [p(1, 1)], [{ x: 'a', y: 1 }, p(1, 1), p(2, 2)], 7], portals: [{}, null], image: '<svg onload=x>' }), 'x');
    expect(map.items.filter((i) => i.t === 'wall')).toHaveLength(1); expect(map.items.filter((i) => i.t === 'door')).toHaveLength(0); expect(map.image).toBeUndefined();
    for (const bad of [null, {}, { resolution: {} }]) expect(() => readUvtt(bad, 'x')).toThrow('could not be used');
    expect(() => readUvtt(file({ resolution: { map_size: { x: 1e9, y: 1 }, pixels_per_grid: 1 } }), 'x')).toThrow('1,000');
  });
});
