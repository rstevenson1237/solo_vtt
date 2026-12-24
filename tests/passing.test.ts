import { describe, expect, test } from 'vitest';
import { readBackup } from '../src/lib/backup';
import { clockText, newCampaign, newMap, type Campaign, type Place } from '../src/lib/model';
import { dots, dueIn, entering, harder, moved, passingIn, placeOf, rolled, stepOf, unitOf } from '../src/lib/passing';

const six = (word: string) => Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [n, `${word} ${n}.`]));
const place = (rating: Place['rating']): Place => ({ id: `isle/${rating}`, name: rating, rating, die: 8, rows: six('Row'), weather: six('Sky'), distance: six('Far') });
const at = (rating: Place['rating'], clock = 0): [Campaign, Place] => { const p = place(rating), m = { ...newMap('square', 'x'), region: p.id }, c = newCampaign('x', m, 'action'); c.places = [p]; c.clock = clock; return [c, p]; };

describe('time in a region', () => {
  test('the clock counts in days, watches and turns, as far as the region does', () => {
    expect(['day', 'watch', 'turn'].map((w) => clockText(1440 + 490, false, w as 'day'))).toEqual(['Day 2', 'Day 2, watch 3', 'Day 2, watch 3, turn 2']);
    expect((['SAFE', 'WILD', 'DANGEROUS'] as const).map((r) => unitOf(at(r)[0]))).toEqual(['day', 'watch', 'turn']);
    expect([stepOf(490, 'turn'), stepOf(490, 'watch'), stepOf(490, 'day')]).toEqual([10, 230, 950]);
    expect(dots(at('DANGEROUS', 490)[0])).toMatchObject({ at: 1, of: 6 }); expect(dots(at('WILD', 490)[0])).toMatchObject({ at: 2, of: 6 }); expect(dots(at('SAFE')[0]).label).toBe('Events is due');
  });
  test('only Action Dice plays by it', () => { const [c] = at('WILD'); expect(placeOf(c)?.rating).toBe('WILD'); expect(placeOf({ ...c, rules: 'dnd' })).toBeUndefined(); });
  test('a FAILURE brings Danger nearer, from 1 round to 6 again, and coming back starts at 6', () => {
    const [c, p] = at('DANGEROUS'), t = passingIn(c, p); expect(t.danger).toBe(6);
    moved(t, p, 1); expect(t.last).toEqual({ title: 'Difficulty 1, FAILURE', text: 'Danger 5: Row 5.' }); moved(t, p, 2); moved(t, p, 8); expect(t.danger).toBe(5); expect(t.last.title).toBe('Difficulty 8, SUCCESS');
    t.danger = 1; moved(t, p, 1); expect(t.danger).toBe(6); expect(entering(p.id, { ...t, danger: 2 }).danger).toBe(6);
  });
  test('in the wild Weather lasts as many days as it rolled, and a FAILURE has an Encounter and its Distance to roll', () => {
    const [c, p] = at('WILD'), t = (c.passing = passingIn(c, p)); expect(dueIn(c, p)).toBe('Weather');
    rolled(t, p, 'Weather', 2, 0); expect(t.last).toEqual({ title: 'Weather 2', text: 'Sky 2. Lasts 2 days.' }); expect(dueIn(c, p)).toBeUndefined(); c.clock = 2 * 1440; expect(dueIn(c, p)).toBe('Weather');
    rolled(t, p, 'Weather', 1, c.clock); expect(harder(t, 'Weather')).toBe(true); expect(entering('isle/E', t).weather.n).toBe(1);
    moved(t, p, 1); expect(dueIn(c, p)).toBe('Encounter'); rolled(t, p, 'Encounter', 3, c.clock); expect(t.last.text).toBe('Row 3.'); expect(dueIn(c, p)).toBe('Distance'); rolled(t, p, 'Distance', 4, c.clock); expect(t.last.text).toBe('Far 4.'); expect(dueIn(c, p)).toBeUndefined();
  });
  test('in a safe place Events comes on entering and every week, never from a FAILURE', () => {
    const [c, p] = at('SAFE'), t = (c.passing = passingIn(c, p)); expect(dueIn(c, p)).toBe('Events'); rolled(t, p, 'Events', 6, 0); moved(t, p, 1); expect(dueIn(c, p)).toBeUndefined();
    c.clock = 6 * 1440; expect(dueIn(c, p)).toBeUndefined(); c.clock = 7 * 1440; expect(dueIn(c, p)).toBe('Events');
  });
  test('a backup keeps it, and mends what is damaged', () => {
    const [c, p] = at('DANGEROUS'); c.passing = { ...entering(p.id), danger: 3 }; const back = readBackup(JSON.stringify(c)); expect([back.places, back.passing, back.maps[0]!.region]).toEqual([c.places, c.passing, p.id]);
    const bad = readBackup(JSON.stringify({ ...c, places: [{ ...p, die: 7 }, null, p], passing: { danger: 99, met: 'x' } })); expect(bad.places).toHaveLength(1); expect(bad.passing).toMatchObject({ danger: 6, met: '', weather: { n: 0 } });
  });
});
