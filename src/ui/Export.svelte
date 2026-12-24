<script lang="ts">
  import { app } from '../lib/store.svelte';
  import { LOOKS } from '../lib/content';
  import { mapBox, seenBox } from '../lib/geo';
  import { toPng } from '../lib/draw';
  import { download, fileName } from '../lib/files';
  import Dialog from './Dialog.svelte';
  const map = $derived(app.map), hex = $derived(app.map.kind === 'hex');
  let k = $state(70), grid = $state(true), keys = $state(true), tokens = $state(false), explored = $state(app.map.fog.on), look = $state(app.look.id), busy = $state(false);
  const box = $derived((explored && seenBox(map)) || mapBox(map)), w = $derived(box ? Math.ceil((box[2] - box[0] + 2.4) * k) : 0), h = $derived(box ? Math.ceil((box[3] - box[1] + 2.4) * k) : 0);
  async function go() {
    busy = true;
    try {
      const pics = new Map<string, HTMLImageElement>();
      if (map.image) { const i = new Image(); i.src = map.image.src; await i.decode(); pics.set(map.image.src, i); }
      const blob = await toPng(map, box!, k, { look: LOOKS.find((l) => l.id === look)!, grid, keys, tokens: tokens ? app.here : [], fog: explored ? 1 : 0, images: (s) => pics.get(s) ?? null });
      download(`${fileName(map.name)}.png`, blob); app.dialog = '';
    } catch (e) { app.say(e instanceof Error ? e.message : 'The picture could not be made.'); }
    busy = false;
  }
</script>
<Dialog title="Save {map.name} as a picture" close={() => (app.dialog = '')}>
  {#if box}
    <label class="field"><span>Size</span><select bind:value={k}><option value={40}>Small, 40 pixels a {hex ? 'hex side' : 'square'}</option><option value={70}>Table, 70 pixels</option><option value={140}>Print, 140 pixels</option></select></label>
    <label class="field"><span>Look</span><select bind:value={look}>{#each LOOKS as l}<option value={l.id}>{l.label}</option>{/each}</select></label>
    <div class="checks"><label class="check"><input type="checkbox" bind:checked={grid} />Grid</label><label class="check"><input type="checkbox" bind:checked={keys} />Keys</label><label class="check"><input type="checkbox" bind:checked={tokens} />Tokens</label><label class="check"><input type="checkbox" bind:checked={explored} disabled={!map.fog.on} />Only what is explored</label></div>
    <div class="row"><span class="small dim num grow">{w} × {h} pixels, PNG</span><button class="btn main" disabled={busy} onclick={go}>{busy ? 'Drawing…' : 'Save picture'}</button></div>
  {:else}<p class="empty">This map is still blank. Draw something first.</p>{/if}
</Dialog>
<style>.checks { display: grid; grid-template-columns: 1fr 1fr; }</style>
