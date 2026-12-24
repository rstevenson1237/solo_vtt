// Files in and out: campaign backups, maps from other tools, and the journal as text.
import { app } from './store.svelte';
import { readBackup } from './backup';
import { clockText, COLOURS, newCampaign, nextLetter, uid, type Actor } from './model';
import { packed } from './pictures';
import { isSheetFile, readSheet, tokenOf, type Sheet } from './sheets';
import { setRules, startFields } from './rules';
import { nearestFloor, standing } from './walk';
import { isUvtt, readUvtt, type Imported } from './uvtt';

export function download(name: string, data: Blob | string, type = 'application/json') {
  const url = URL.createObjectURL(typeof data === 'string' ? new Blob([data], { type }) : data);
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
export const fileName = (s: string) => s.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase() || 'campaign';
export function backup() {
  app.markBackedUp();
  download(`${fileName(app.doc.name)}.solovtt.json`, JSON.stringify(app.doc));
  app.say('Backup downloaded. Keep it somewhere safe.');
}
/** What came in, and the one thing to do next. */
function arrived({ map, walls, doors, lights }: Imported) {
  const count = (n: number, one: string) => (n ? [`${n} ${one}${n === 1 ? '' : 's'}`] : []), got = [...count(walls, 'wall'), ...count(doors, 'door')].join(' and ') || 'no walls';
  app.say(`${map.name} is in, with ${got}.${lights ? ' Its lights are not used.' : ''}`, { label: 'Hide unexplored', run: () => app.editMap((m) => { m.fog.on = true; }) });
}
/** Opens a backup, or a map file from another tool. A map joins the open campaign with `add`, or else starts one. */
export async function takeFile(input: HTMLInputElement, add = false) {
  const f = input.files?.[0]; input.value = '';
  if (!f) return;
  try {
    const text = await f.text();
    let j: unknown; try { j = JSON.parse(text); } catch { throw new Error(add ? 'That file is not a Universal VTT map.' : 'That file is not a Solo VTT backup or a Universal VTT map.'); }
    if (isUvtt(j)) {
      const got = readUvtt(j, f.name.replace(/\.\w+$/, '').replace(/_/g, ' '));
      if (got.map.image) got.map.image.src = await packed(got.map.image.src).catch(() => { throw new Error('The picture inside that map file is damaged.'); });
      if (add) app.addMap(got.map); else app.begin(newCampaign(got.map.name, got.map, app.set.rules));
      arrived(got); return;
    }
    if (!add && isSheetFile(j)) {
      const s = readSheet((j as any).character);
      if (!s) throw new Error('That character could not be read.');
      if (!app.open) throw new Error('That file is a character. Start a campaign first, then bring it in from the Party page.');
      app.dialog = ''; takeSheets([s]); return;
    }
    if (add) throw new Error('That file is not a Universal VTT map.');
    const c = readBackup(text);
    // Opening a backup never overwrites the copy already here: it comes in beside it.
    if ((await app.library()).some((s) => s.id === c.id)) { c.id = uid(); c.name = `${c.name} (from backup)`; }
    app.begin(c);
  } catch (e) { app.say(e instanceof Error ? e.message : 'That file could not be read.'); }
}
export function journalText(): string {
  const kind = app.map.kind;
  return `# ${app.doc.name}\n\n` + app.doc.log.map((e) => `- **${clockText(e.clock, kind)}** ${e.title}${e.text && e.type !== 'roll' ? `: ${e.text}` : ''}`).join('\n') + '\n';
}

/** Characters from the Party page come in as tokens, or bring the tokens they already have up to date. */
export function takeSheets(sheets: Sheet[]) {
  if (!sheets.length) return;
  if (!app.action) {
    app.say('These sheets use Action Dice, and this campaign does not.', { label: 'Change the rules and bring them in', run: () => { app.edit((d) => setRules(d, 'action'), 'sheets'); takeSheets(sheets); } });
    return;
  }
  const letters = app.doc.actors.map((a) => a.letter), made: Actor[] = [], again: string[] = [];
  app.edit((d) => {
    for (const s of sheets) {
      const old = tokenOf(d.actors, s);
      if (old) { old.name = s.name; Object.assign(old.fields, s.fields); again.push(s.name); continue; }
      const first = s.name[0]!.toUpperCase(), letter = letters.includes(first) ? nextLetter(letters) : first; letters.push(letter);
      const color = COLOURS.slice(1).find((c) => ![...d.actors, ...made].some((a) => a.color === c)) ?? COLOURS[1]!;
      made.push({ id: uid(), name: s.name, letter, color, side: 'party', fields: { ...startFields(d.fields, 'party'), ...s.fields }, note: s.note, x: 0, y: 0, ...(s.ref ? { sheet: s.ref } : {}) });
    }
    d.actors.push(...made);
  }, 'sheets');
  if (made.length) {
    const lead = app.here.find((a) => a.side === 'party'), v = app.view, from = nearestFloor(app.map, lead ? [lead.x, lead.y] : [(app.size.w / 2 - v.x) / v.k, (app.size.h / 2 - v.y) / v.k]);
    const spots = standing(app.map, from, made.length, app.here.map((a) => [a.x, a.y] as [number, number]));
    made.forEach((a, i) => app.place(a.id, spots[i] ?? from, undefined, 'sheets', true));
  }
  app.endGroup();
  app.say([made.length ? `${made.map((a) => a.name).join(', ')} came in.` : '', again.length ? `${again.join(', ')} brought up to date with the sheet.` : ''].filter(Boolean).join(' '), { label: 'Undo', run: () => app.undo() });
}
export async function takeSheetFiles(input: HTMLInputElement) {
  const files = [...(input.files ?? [])], got: Sheet[] = []; input.value = '';
  for (const f of files) {
    let s: Sheet | null = null;
    try { const j = JSON.parse(await f.text()); s = isSheetFile(j) ? readSheet(j.character) : null; } catch { /* said below */ }
    if (!s) { app.say(`${f.name} is not a character from the Party page.`); return; }
    got.push(s);
  }
  takeSheets(got);
}
