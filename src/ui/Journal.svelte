<script lang="ts">
  import { app } from '../lib/store.svelte';
  import { parsePool } from '../lib/dice';
  import { download, fileName, journalText } from '../lib/files';
  import Icon from './Icon.svelte';
  let only = $state(false), limit = $state(200), list: HTMLDivElement;
  const all = $derived(app.doc.log.filter((e) => (!only || e.type === 'note') && !app.hushed(e))), shown = $derived(all.slice(-limit));
  const ICON = { note: 'pen', roll: 'dice', table: 'table', time: 'clock', fight: 'swords' } as const;
  $effect(() => { void app.doc.log.length; void only; if (list) list.scrollTop = list.scrollHeight; });
  function send(e?: Event) {
    e?.preventDefault(); const t = app.writing.trim(); if (!t) return;
    const r = /^\/r(?:oll)?\s+(.+)$/i.exec(t);
    if (r) { const p = parsePool(r[1]!); if (!p) { app.say('Try /r 2d6+1 or /r d20 adv.'); return; } app.rollPool(p); }
    else if (t.startsWith('/')) { app.say('The only command is /r, as in /r 2d6.'); return; }
    else app.log('note', t);
    app.writing = '';
  }
</script>
<div class="row"><label class="check grow"><input type="checkbox" bind:checked={only} />Only what I wrote</label><button class="btn plain" disabled={!app.doc.log.length} onclick={() => download(`${fileName(app.doc.name)}-journal.md`, journalText(), 'text/markdown')}><Icon name="export" size={16} />Save as text</button></div>
<div class="list" bind:this={list} role="log" aria-label="Journal">
  {#if all.length > limit}<button class="btn plain" onclick={() => (limit += 400)}>Show older</button>{/if}
  {#each shown as e, i (e.id)}
    {#if !i || shown[i - 1]!.clock !== e.clock}<p class="when small dim num">{app.clockText(e.clock)}</p>{/if}
    <div class="e {e.type}">{#if e.type !== 'note'}<Icon name={ICON[e.type]} size={16} />{/if}<p><span class="t">{e.title}</span>{#if e.text}<span class:dim={e.type === 'roll'}>{e.type !== 'roll' ? ` ${e.text}` : e.text.includes(' ') ? ` (${e.text})` : ''}</span>{/if}</p>
      <button class="icon tight del" aria-label="Delete entry" title="Delete entry" onclick={() => app.unlog(e.id)}><Icon name="x" size={14} /></button></div>
  {:else}<p class="empty">Rolls, tables and time land here by themselves. Write what happened between them.</p>{/each}
</div>
<form class="row end" onsubmit={send}><textarea rows="2" aria-label="Write in the journal" placeholder="What happens? Or /r 2d6" bind:value={app.writing} onkeydown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) send(e); }}></textarea><button class="btn main">Add</button></form>
<style>
  .list { flex: 1; min-height: 120px; overflow: auto; display: flex; flex-direction: column; gap: 4px; } .when { border-top: 1px solid var(--line); padding-top: 5px; margin-top: 5px; }
  .e { display: flex; gap: 8px; align-items: flex-start; line-height: 1.45; } .e > :global(svg) { margin-top: 3px; color: var(--dim); } .e p { flex: 1; min-width: 0; overflow-wrap: anywhere; } .e:not(.note) .t { font-weight: 600; } .note p { white-space: pre-wrap; }
  .del { opacity: 0; } .e:hover .del, .del:focus-visible { opacity: 1; } @media (pointer: coarse) { .del { opacity: .5; } } .end { align-items: flex-end; } textarea { min-height: 58px; }
</style>
