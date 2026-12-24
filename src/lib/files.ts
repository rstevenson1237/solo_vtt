// Files in and out: campaign backups, maps from other tools, and the journal as text.
import { app } from './store.svelte';
import { readBackup } from './backup';
import { clockText, newCampaign, uid } from './model';
import { packed } from './pictures';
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
      if (add) app.addMap(got.map); else app.begin(newCampaign(got.map.name, got.map));
      arrived(got); return;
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
