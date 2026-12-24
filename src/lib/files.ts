// Files in and out: campaign backups and the journal as text.
import { app } from './store.svelte';
import { clockText, readBackup, uid } from './model';

export function download(name: string, data: Blob | string, type = 'application/json') {
  const url = URL.createObjectURL(typeof data === 'string' ? new Blob([data], { type }) : data);
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
export const fileName = (s: string) => s.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase() || 'campaign';
export function backup() {
  app.edit((d) => { d.backedUp = Date.now(); }, 'backup'); app.endGroup();
  download(`${fileName(app.doc.name)}.solovtt.json`, JSON.stringify(app.doc));
  app.say('Backup downloaded. Keep it somewhere safe.');
}
export async function takeFile(input: HTMLInputElement) {
  const f = input.files?.[0]; input.value = '';
  if (!f) return;
  try {
    const c = readBackup(await f.text());
    // Opening a backup never overwrites the copy already here: it comes in beside it.
    if ((await app.library()).some((s) => s.id === c.id)) { c.id = uid(); c.name = `${c.name} (from backup)`; }
    app.begin(c);
  } catch (e) { app.say(e instanceof Error ? e.message : 'That file could not be read.'); }
}
export function journalText(): string {
  const kind = app.map.kind;
  return `# ${app.doc.name}\n\n` + app.doc.log.map((e) => `- **${clockText(e.clock, kind)}** ${e.title}${e.text && e.type !== 'roll' ? `: ${e.text}` : ''}`).join('\n') + '\n';
}
