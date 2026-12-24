<script lang="ts">
  import { app } from '../lib/store.svelte';
  import { LOOKS } from '../lib/content';
  import { mapBox, seenBox } from '../lib/geo';
  import { FONT, paint, preload, toPng } from '../lib/draw';
  import { download, fileName } from '../lib/files';
  import { layOut, PAPERS } from '../lib/paper';
  import { loadPictures } from '../lib/pictures';
  import { printPdf, used } from '../lib/print';
  import Dialog from './Dialog.svelte';
  const map = $derived(app.map), hex = $derived(app.map.kind === 'hex'), cell = $derived(hex ? 'hex' : 'square');
  let how = $state<'picture' | 'paper'>('picture'), k = $state(70), grid = $state(true), keys = $state(true), tokens = $state(false), explored = $state(app.map.fog.on), look = $state(app.look.id), busy = $state(''), sketch = $state<HTMLCanvasElement>();
  const box = $derived((explored && seenBox(map)) || mapBox(map, tokens ? app.here.map((a) => [a.x, a.y]) : [])), w = $derived(box ? Math.ceil((box[2] - box[0] + 2.4) * k) : 0), h = $derived(box ? Math.ceil((box[3] - box[1] + 2.4) * k) : 0);
  const say = (e: unknown, or: string) => app.say(e instanceof Error ? e.message : or);
  const paints = $derived({ look: LOOKS.find((l) => l.id === look)!, grid, keys, tokens: tokens ? app.here : [], fog: explored ? 1 : 0 });
  async function go() {
    busy = 'Drawing…';
    try { download(`${fileName(map.name)}.png`, await toPng(map, box!, k, { ...paints, images: await loadPictures(map, paints.tokens) })); app.dialog = ''; } catch (e) { say(e, 'The picture could not be made.'); }
    busy = '';
  }

  // ---- paper ----
  const american = /-(US|CA|MX|PH)\b/.test(navigator.language);
  const SIZES = [[25.4, '1 inch, for miniatures'], [30, '3 cm'], [25, '2.5 cm'], [12.7, 'Half an inch'], [10, '1 cm'], [6.35, 'A quarter inch'], [5, '5 mm']] as const;
  let paper = $state(american ? 'letter' : 'a4'), size = $state(25.4);
  /** A hex is measured flat side to flat side, and one map unit is its centre to a corner. */
  const mm = $derived(size / (hex ? Math.sqrt(3) : 1));
  const layout = $derived(box && layOut(box, mm, PAPERS.find((p) => p.id === paper)!, !hex));
  const sheets = $derived(layout ? used(layout.sheets, map, paints) : []);
  const MOST = 120;
  async function print() {
    busy = 'Drawing…';
    try {
      const inches = [25.4, 12.7, 6.35].includes(size), total = sheets.length;
      const pdf = await printPdf(map, layout!, sheets, { ...paints, images: await loadPictures(map, paints.tokens) }, inches, (n) => { busy = `Sheet ${n} of ${total}`; });
      download(`${fileName(map.name)}.pdf`, pdf); app.dialog = '';
      app.say('Print the PDF at 100%, or “actual size”, then check the ruler at the foot of a sheet.');
    } catch (e) { say(e, 'The sheets could not be made.'); }
    busy = '';
  }
  /** Shows where the cuts fall before any paper is spent. */
  $effect(() => {
    const el = sketch, l = layout, keep = new Set(sheets.map((s) => s.name)), o = paints, m = map;
    if (!el || !l?.sheets.length) return;
    let stale = false;
    void (async () => {
      const images = await loadPictures(m, o.tokens); await preload(m, o.look); if (stale) return;
      const a = l.sheets[0]!.box, b = l.sheets[l.sheets.length - 1]!.box, W = b[2] - a[0], H = b[3] - a[1], z = Math.min(456 / W, 260 / H), dpr = Math.min(2, devicePixelRatio || 1), pad = 1;
      el.width = Math.ceil((W * z + 2 * pad) * dpr); el.height = Math.ceil((H * z + 2 * pad) * dpr); el.style.width = `${el.width / dpr}px`;
      const c = el.getContext('2d')!; c.setTransform(dpr, 0, 0, dpr, 0, 0);
      paint(c, m, { ...o, images, w: W * z + 2 * pad, h: H * z + 2 * pad, view: { k: z, x: pad - a[0] * z, y: pad - a[1] * z } });
      c.textAlign = 'center'; c.textBaseline = 'middle';
      for (const { name, box: [x0, y0, x1, y1] } of l.sheets) {
        const x = pad + (x0 - a[0]) * z, y = pad + (y0 - a[1]) * z, sw = (x1 - x0) * z, sh = (y1 - y0) * z, on = keep.has(name);
        if (!on) { c.fillStyle = '#00000059'; c.fillRect(x, y, sw, sh); }
        c.strokeStyle = o.look.map.select; c.lineWidth = 1.5; c.strokeRect(x, y, sw, sh);
        if (!on || Math.min(sw, sh) < 20) continue;
        c.font = `600 12px ${FONT}`; const t = c.measureText(name).width + 10; c.fillStyle = '#16232ee0'; c.beginPath(); c.roundRect(x + 4, y + 4, t, 18, 4); c.fill(); c.fillStyle = '#ffffff'; c.fillText(name, x + 4 + t / 2, y + 14);
      }
    })();
    return () => { stale = true; };
  });
</script>
<Dialog title="Save or print {map.name}" close={() => (app.dialog = '')}>
  {#if box}
    <div class="seg how" role="group" aria-label="What to make"><button aria-pressed={how === 'picture'} onclick={() => (how = 'picture')}>Picture</button><button aria-pressed={how === 'paper'} onclick={() => (how = 'paper')}>Print to scale</button></div>
    {#if how === 'picture'}
      <label class="field"><span>Size</span><select bind:value={k}><option value={40}>Small, 40 pixels a {hex ? 'hex side' : 'square'}</option><option value={70}>Table, 70 pixels</option><option value={140}>Large, 140 pixels</option></select></label>
    {:else}
      <div class="two"><label class="field"><span>One {cell} is{hex ? ' (flat to flat)' : ''}</span><select bind:value={size}>{#each SIZES as [v, l]}<option value={v}>{l}</option>{/each}</select></label>
        <label class="field"><span>Paper</span><select bind:value={paper}>{#each PAPERS as p}<option value={p.id}>{p.label}</option>{/each}</select></label></div>
    {/if}
    <label class="field"><span>Look</span><select bind:value={look}>{#each LOOKS as l}<option value={l.id}>{l.label}</option>{/each}</select></label>
    <div class="two"><label class="check"><input type="checkbox" bind:checked={grid} />Grid</label><label class="check"><input type="checkbox" bind:checked={keys} />Keys</label><label class="check"><input type="checkbox" bind:checked={tokens} />Tokens</label><label class="check"><input type="checkbox" bind:checked={explored} disabled={!map.fog.on} />Only what is explored</label></div>
    {#if how === 'picture'}
      <div class="row"><span class="small dim num grow">{w} × {h} pixels, PNG</span><button class="btn main" disabled={!!busy} onclick={go}>{busy || 'Save picture'}</button></div>
    {:else}
      {#if layout && layout.sheets.length <= 400}<canvas bind:this={sketch} aria-hidden="true"></canvas>{/if}
      <div class="row"><span class="small dim num grow" data-testid="sheets">{#if !layout}That size does not fit the paper.{:else if sheets.length > MOST}{sheets.length} sheets is too many. Choose a smaller size or larger paper.{:else}{sheets.length} {sheets.length === 1 ? 'sheet' : 'sheets'}, {layout.w > layout.h ? 'sideways' : 'upright'}{layout.sheets.length > sheets.length ? `. ${layout.sheets.length - sheets.length} blank left out` : ''}{/if}</span>
        <button class="btn main" disabled={!!busy || !sheets.length || sheets.length > MOST} onclick={print}>{busy || 'Save PDF to print'}</button></div>
    {/if}
  {:else}<p class="empty">This map is still blank. Draw something first.</p>{/if}
</Dialog>
<style>.two { display: grid; grid-template-columns: 1fr 1fr; gap: 0 10px; } .how { justify-self: start; } canvas { max-width: 100%; justify-self: center; border-radius: 4px; }</style>
