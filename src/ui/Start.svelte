<script lang="ts">
  import { RULES } from '../lib/content';
  import { app, type Summary } from '../lib/store.svelte';
  import { newCampaign, newMap } from '../lib/model';
  import { sampleCampaign } from '../lib/sample';
  import { takeFile } from '../lib/files';
  import Dialog from './Dialog.svelte';
  import Icon from './Icon.svelte';
  let saved = $state.raw<Summary[]>([]), picker: HTMLInputElement, sure = $state('');
  const load = async () => { saved = await app.library(); };
  void load();
  const ago = (t: number) => { const d = Math.floor((Date.now() - t) / 864e5); return d < 1 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`; };
  const begin = (kind: 'square' | 'hex') => { app.begin(newCampaign('Untitled campaign', newMap(kind, kind === 'hex' ? 'The wilds' : 'Level 1'), app.set.rules)); if (kind === 'square') app.tool = 'room'; else app.tool = 'terrain'; };
</script>
<Dialog title={saved.length ? 'Your campaigns' : 'Draw a dungeon, then play it'} wide locked={!app.open} close={() => (app.dialog = '')}>
  {#if saved.length}
    <ul class="saved">{#each saved as s (s.id)}<li>
      <button class="btn plain open" onclick={() => (s.id === app.doc.id && app.open ? (app.dialog = '') : app.openSaved(s.id))}><strong class="cut">{s.name}</strong><span class="small dim">{s.maps} {s.maps === 1 ? 'map' : 'maps'}, changed {ago(s.changed)}. {s.backedUp ? `Backed up ${ago(s.backedUp)}.` : 'Never backed up.'}</span></button>
      {#if sure === s.id}<span class="small">Delete for good?</span><button class="btn main" onclick={async () => { await app.forget(s.id); sure = ''; await load(); }}>Delete</button><button class="btn" onclick={() => (sure = '')}>Keep</button>
      {:else}<button class="icon" aria-label="Delete {s.name}" title="Delete" onclick={() => (sure = s.id)}><Icon name="trash" size={18} /></button>{/if}
    </li>{/each}</ul>
    <h3>Start another</h3>
  {/if}
  <div class="row wrap rules"><span id="rules-label">Rules</span><div class="seg" role="group" aria-labelledby="rules-label">{#each RULES as r}<button aria-pressed={app.set.rules === r.id} title={r.hint} onclick={() => (app.set.rules = r.id)}>{r.label}</button>{/each}</div><span class="small dim grow">{RULES.find((r) => r.id === app.set.rules)?.hint}</span></div>
  <div class="ways">
    <button onclick={() => begin('square')} data-testid="start-dungeon"><Icon name="room" size={30} /><strong>Blank dungeon</strong><span class="dim">Graph paper and a pencil. Draw rooms as you find them.</span></button>
    <button onclick={() => { app.dialog = 'generate'; app.genNew = true; }} data-testid="start-generate"><Icon name="wand" size={30} /><strong>Make one for me</strong><span class="dim">A random dungeon, hidden until you explore it.</span></button>
    <button onclick={() => begin('hex')} data-testid="start-hex"><Icon name="hexagon" size={30} /><strong>Hex map</strong><span class="dim">Paint a region and travel it by the watch.</span></button>
    <button onclick={() => app.begin(sampleCampaign())} data-testid="start-sample"><Icon name="eye" size={30} /><strong>Look round a finished one</strong><span class="dim">The Sunless Vault: seven rooms, three heroes, one torch.</span></button>
  </div>
  <div class="row wrap foot"><p class="small dim grow">No account and no server. Your work is kept in this browser, so download a backup now and then.</p><button class="btn" onclick={() => picker.click()}>Open a backup or map file…</button></div>
  <input class="sr" type="file" tabindex="-1" aria-hidden="true" bind:this={picker} onchange={(e) => takeFile(e.currentTarget)} />
</Dialog>
<style>
  .ways { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; } .ways button { display: grid; grid-template-columns: auto 1fr; column-gap: 14px; row-gap: 1px; align-items: center; text-align: left; padding: 14px; border: 1px solid var(--line); border-radius: 9px; background: var(--inset); } .ways button :global(svg) { grid-row: span 2; color: var(--accent); } .ways button:hover { border-color: var(--accent); } .ways strong { font-size: 1.08rem; font-weight: 600; align-self: end; } .ways span { line-height: 1.3; align-self: start; }
  .rules { margin-bottom: 10px; } .rules .grow { min-width: 180px; }
  .saved { list-style: none; display: grid; max-height: 40vh; overflow: auto; } .saved li { display: flex; align-items: center; gap: 6px; border-bottom: 1px solid var(--line); } .open { justify-content: start; flex: 1; min-width: 0; display: grid; justify-items: start; padding: 8px; height: auto; font-weight: 400; } .open strong { font-weight: 600; max-width: 100%; } .open span { white-space: normal; text-align: left; } .foot p { min-width: 200px; }
  @media (max-width: 620px) { .ways { grid-template-columns: 1fr; } }
</style>
