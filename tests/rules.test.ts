import { describe, expect, test } from 'vitest';
import { RULES } from '../src/lib/content';
import { readBackup } from '../src/lib/backup';
import { roll } from '../src/lib/dice';
import { newCampaign, newMap, type Actor } from '../src/lib/model';
import { bumped, declared, diceText, readDice, roundTurns, setRules, settle, startFields, turnAfter, vital } from '../src/lib/rules';
import { isSheetFile, readSheet, sheetsHere } from '../src/lib/sheets';

const actor = (side: Actor['side'], fields: Record<string, string>): Actor => ({ id: side, name: side, letter: 'X', color: '#23598f', side, fields, note: '', x: 0, y: 0 });
const campaign = () => newCampaign('x', newMap('square', 'y'), 'action');
/** A character as setting_builder's referee.js keeps it. */
const kept = () => ({ id: 'c1', class: 'Fighter', name: 'Maren', title: 'the Grey', level: 3, dice: { combat: { size: 'd8', pool: 3, ready: 2 }, skill: { size: 'd6', pool: 1, ready: 1 }, magic: { size: 'd4', pool: 1, ready: 0 } },
  weapons: ['Longsword', '', ''], armorType: { L: false, H: true, S: true }, wounds: 1, madness: 0, luck: 2, features: [{ name: 'Parrying (Stance)', text: '' }], conditions: ['Bloodied', ''] });

describe('Action Dice', () => {
  test('are read and written', () => {
    expect(readDice('2/3d6')).toEqual({ ready: 2, all: 3, sides: 6, bonus: 0 }); expect(diceText(readDice('4d6+1')!)).toBe('4/4d6+1'); expect(diceText(readDice('1d6-1')!)).toBe('1/1d6-1'); expect(readDice('5/3d6')!.ready).toBe(3);
    for (const bad of ['', '6', 'd6', '2/3', '1d1', '2d6+1d4']) expect(readDice(bad), bad).toBeNull();
  });
  test('are lost and recovered within the pool', () => {
    const f = RULES[1]!.fields.find((x) => x.id === 'combat')!;
    expect(bumped(f, '1/2d8', -1)).toBe('0/2d8'); expect(bumped(f, '0/2d8', -1)).toBe('0/2d8'); expect(bumped(f, '2/2d8', 1)).toBe('2/2d8');
  });
  test('show how any of them came out, but a d20 does not', () => {
    for (const s of [4, 8, 12]) { const r = roll({ dice: [s], bonus: 0, mode: 'each', edge: '', banded: true }, 5), v = r.total; expect(r.bands).toEqual([v >= 4 ? 'success' : v >= 2 ? 'complication' : 'failure']); }
    expect(roll({ dice: [20], bonus: 0, mode: 'each', edge: '', banded: true }).bands).toEqual(['']);
  });
});

describe('rules', () => {
  test('D&D never reads a die as a success, a complication or a failure', () => { for (const dice of [[6], [6, 6], [20]]) expect(roll({ dice, bonus: 0, mode: 'each', edge: '' }).bands).toEqual([]); });
  test('D&D is what a campaign gets unless it asks', () => { const c = newCampaign('x', newMap('square', 'y')); expect(c.rules).toBeUndefined(); expect(c.fields.map((f) => f.id)).toEqual(['hp', 'ac', 'hit', 'init']); expect(startFields(c.fields, 'foe')).toEqual({ hp: '6/6', ac: '10', hit: 'd20', init: 'd6' }); });
  test('each side has its own sheet', () => {
    const { fields } = campaign();
    expect(startFields(fields, 'party')).toMatchObject({ combat: '1/1d6', wounds: '0/1' }); expect(startFields(fields, 'foe')).toEqual({ ad: '1/1d6', ma: '1', special: '', armor: 'None' });
    expect(vital(fields, 'party')!.id).toBe('combat'); expect(vital(fields, 'foe')!.id).toBe('ad'); expect(declared(fields, { side: 'party', die: 'skill' })!.id).toBe('skill'); expect(declared(fields, { side: 'foe', die: 'skill' })!.id).toBe('ad');
  });
  test('a creature falls with its last die; a hero only when Wounds pass Level', () => {
    const c = campaign(), foe = actor('foe', { ad: '0/2d6' }), hero = actor('party', { combat: '0/1d6', level: '1', wounds: '1/1', madness: '0/1', luck: '1/1' });
    settle(c, foe, 'ad'); expect(foe.down).toBe(true); settle(c, hero, 'combat'); expect(hero.down).toBeFalsy(); settle(c, hero, 'wounds'); expect(hero.down).toBe(false);
    hero.fields.wounds = '2/1'; settle(c, hero, 'wounds'); expect(hero.down).toBe(true); hero.fields.level = '2'; settle(c, hero, 'level'); expect(hero.fields).toMatchObject({ wounds: '2/2', madness: '0/2', luck: '1/2' }); expect(hero.down).toBe(false);
  });
  test('changing them keeps your own fields, and the old numbers for changing back', () => {
    const c = newCampaign('x', newMap('square', 'y')); c.fields.push({ id: 'mine', label: 'Mood', type: 'text', start: '' }); c.actors = [actor('party', { hp: '3/8', mine: 'grim' })];
    setRules(c, 'action'); expect(c.fields.some((f) => f.id === 'hp')).toBe(false); expect(c.fields.at(-1)!.id).toBe('mine'); expect(c.actors[0]!.fields).toMatchObject({ combat: '1/1d6', mine: 'grim' });
    setRules(c, 'dnd'); expect(c.actors[0]!.fields.hp).toBe('3/8'); expect(c.fields.map((f) => f.id)).toEqual(['hp', 'ac', 'hit', 'init', 'mine']);
  });
  test('Multiple Attack takes a turn for each die, where that die fell', () => {
    const c = campaign(), on = (a: Actor, id: string, init: number, rolls?: number[]) => ({ ...a, id, mapId: c.mapId, init, ...(rolls ? { rolls } : {}) });
    c.actors = [on(actor('party', {}), 'hero', 4), on(actor('foe', {}), 'tyrant', 6, [6, 2]), on(actor('foe', {}), 'rat', 1)]; c.fight = { mode: 'each', round: 1, turn: 0, who: 'tyrant' };
    expect(roundTurns(c).map((t) => [t.a.id, t.nth, t.roll])).toEqual([['tyrant', 0, 6], ['hero', 0, 4], ['tyrant', 1, 2], ['rat', 0, 1]]);
    expect(turnAfter(c)!.a.id).toBe('hero'); c.fight.who = 'hero'; expect(turnAfter(c)).toMatchObject({ nth: 1, roll: 2 });
    c.actors[1]!.down = true; expect(turnAfter(c)!.a.id).toBe('rat'); c.actors[1]!.down = false; expect(turnAfter(c, 'tyrant')!.a.id).toBe('rat');
    c.fight.who = 'tyrant'; c.fight.nth = 1; expect(turnAfter(c)!.a.id).toBe('rat'); c.fight.who = 'rat'; delete c.fight.nth; expect(turnAfter(c)).toBeUndefined();
  });
  test('a backup brings back the rules and a round being declared', () => {
    const c = campaign(); c.actors = [{ ...actor('party', startFields(c.fields, 'party')), die: 'skill', sheet: 'c1' }, { ...actor('foe', startFields(c.fields, 'foe')), init: 5, rolls: [5, 2] }]; c.fight = { mode: 'each', round: 2, turn: 0, first: 'party', who: 'foe', nth: 1, declaring: true };
    expect(readBackup(JSON.stringify(c))).toEqual(JSON.parse(JSON.stringify(c)));
    expect(readBackup(JSON.stringify({ ...c, rules: 'made-up' })).rules).toBeUndefined();
  });
});

describe('sheets from the Party page', () => {
  test('come in with their dice, status and armor', () => {
    const s = readSheet(kept())!;
    expect(s).toMatchObject({ ref: 'c1', name: 'Maren', fields: { combat: '2/3d8', skill: '1/1d6', magic: '0/1d4', level: '3', wounds: '1/3', madness: '0/3', luck: '2/3', armor: 'Heavy, Shield', conditions: 'Bloodied' } });
    expect(s.note).toContain('Longsword'); expect(s.note).toContain('Parrying');
  });
  test('damaged ones are mended or refused', () => {
    expect(readSheet(null)).toBeNull(); expect(readSheet({ name: 'x' })).toBeNull(); expect(isSheetFile({ kind: 'character' })).toBe(false);
    const s = readSheet({ dice: { combat: { size: 'd900', pool: 1e9, ready: -4 } }, level: 'lots', name: 7, features: 'no' })!; expect(s.name).toBe('Unnamed'); expect(s.fields).toMatchObject({ combat: '0/20d6', level: '1' });
  });
  test('are found in this browser, and nothing else is', () => {
    const all: Record<string, string> = { 'referee:the-isle': JSON.stringify({ version: 1, party: [kept(), 'junk'] }), 'referee:broken': '{', 'solo-vtt:settings': JSON.stringify({ party: [kept()] }) }, keys = Object.keys(all);
    expect(sheetsHere({ length: keys.length, key: (i) => keys[i] ?? null, getItem: (k) => all[k] ?? null }).map((s) => s.name)).toEqual(['Maren']);
  });
});
