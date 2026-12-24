<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { app } from '../lib/store.svelte';
  import { entranceOf, makeDungeon, makeRegion } from '../lib/generate';
  import { newCampaign, COLOURS, uid, type GameMap } from '../lib/model';
  import { mapBox, seenFrom, hexesWithin, hexKey } from '../lib/geo';
  import { paint } from '../lib/draw';
  import Dialog from './Dialog.svelte';
  import Icon from './Icon.svelte';
  const fresh = app.genNew;
  onDestroy(() => { app.genNew = false; });
  const rand = () => Math.floor(Math.random() * 99999) + 1;
  let kind = $state<'square' | 'hex'>(untrack(() => (fresh ? 'square' : app.map.kind))), seed = $state(rand()), rooms = $state(9), caves = $state(.15), loops = $state(.3), doors = $state(.6), radius = $state(6), hide = $state(true), look = $state(false);
  let canvas = $state<HTMLCanvasElement>();
  const map = $derived.by((): GameMap | null => { try { return kind === 'hex' ? makeRegion(seed || 1, radius) : makeDungeon({ seed: seed || 1, rooms, caves, loops, doors }, fresh ? 'Level 1' : `Level ${app.doc.maps.filter((m) => m.kind === 'square').length + 1}`); } catch { return null; } });
  $effect(() => {
    if (!canvas || !map) return;
    const w = 420, h = 280, dpr = 2, b = mapBox(map)!, k = Math.min(w / (b[2] - b[0] + 2.4), h / (b[3] - b[1] + 2.4)), c = canvas.getContext('2d')!;
    canvas.width = w * dpr; canvas.height = h * dpr; c.setTransform(dpr, 0, 0, dpr, 0, 0);
    paint(c, map, { look: app.look, w, h, view: { k, x: (w - (b[0] + b[2]) * k) / 2, y: (h - (b[1] + b[3]) * k) / 2 }, keys: false, grid: k > 5 });
  });
  function use() {
    if (!map) return;
    const m: GameMap = structuredClone(map), at = kind === 'hex' ? [0, 0] as [number, number] : entranceOf(m);
    if (hide) { m.fog.on = true; for (const s of kind === 'hex' ? hexesWithin([0, 0], 1).map(hexKey) : seenFrom(m, at, m.fog.radius)) m.fog.seen[s] = 1; }
    if (fresh) {
      const c = newCampaign('Untitled campaign', m);
      c.actors = [{ id: uid(), name: 'Party', letter: 'P', color: COLOURS[3]!, side: 'party', fields: { hp: '6/6', ac: '10', hit: 'd20', init: 'd6' }, note: '', mapId: m.id, x: at[0], y: at[1] }];
      c.timers = [{ id: uid(), name: 'Torch', left: 6, every: 0 }, { id: uid(), name: 'Encounter check', left: 2, every: 2, chance: 1, table: c.tables.find((t) => /wander/i.test(t.name))?.id }];
      app.begin(c);
    } else if (hide || kind === 'square') app.enter(m); else app.addMap(m);
    app.genNew = false; app.dialog = '';
  }
  const close = () => { app.genNew = false; app.dialog = app.open ? '' : 'start'; };
</script>
<Dialog title={kind === 'hex' ? 'Make a region' : 'Make a dungeon'} wide {close}>
  <div class="two"><div class="shot">{#if map}<canvas bind:this={canvas} class:veil={hide && !look} aria-label="Preview"></canvas>{:else}<p class="empty">Nothing fits with those settings. Try fewer rooms.</p>{/if}
      {#if hide}<button class="btn veilb" onclick={() => (look = !look)}><Icon name="eye" size={16} />{look ? 'Cover it' : 'Show it (spoils it)'}</button>{/if}</div>
    <div class="set">
      <div class="seg" role="group" aria-label="Kind"><button aria-pressed={kind === 'square'} onclick={() => (kind = 'square')}>Dungeon</button><button aria-pressed={kind === 'hex'} onclick={() => (kind = 'hex')}>Hex region</button></div>
      {#if kind === 'square'}
        <label class="field"><span>Rooms: {rooms}</span><input type="range" min="3" max="24" bind:value={rooms} /></label>
        <label class="field"><span>Built, or natural caves</span><input type="range" min="0" max="1" step=".05" bind:value={caves} /></label>
        <label class="field"><span>One way through, or many loops</span><input type="range" min="0" max="1" step=".05" bind:value={loops} /></label>
        <label class="field"><span>Few doors, or many</span><input type="range" min="0" max="1" step=".05" bind:value={doors} /></label>
      {:else}<label class="field"><span>{radius} hexes from the middle to the edge</span><input type="range" min="3" max="12" bind:value={radius} /></label>{/if}
      <div class="row"><label class="field grow"><span>Seed</span><input type="number" min="1" bind:value={seed} /></label><button class="btn again" onclick={() => (seed = rand())}><Icon name="dice" size={18} />Another</button></div>
      <label class="check"><input type="checkbox" bind:checked={hide} />Hide it until I explore it</label>
    </div></div>
  <div class="row"><span class="grow"></span><button class="btn" onclick={close}>Cancel</button><button class="btn main" disabled={!map} onclick={use} data-testid="use-map">{hide ? 'Go in' : 'Use this map'}</button></div>
</Dialog>
<style>
  .two { display: grid; grid-template-columns: 420px 1fr; gap: 18px; } .shot { position: relative; border: 1px solid var(--line); border-radius: 8px; overflow: hidden; aspect-ratio: 3/2; align-self: start; background: var(--bg); } canvas { width: 100%; height: 100%; display: block; } .veil { filter: blur(14px); } .veilb { position: absolute; left: 8px; bottom: 8px; }
  .set { display: grid; gap: 10px; align-content: start; } .again { align-self: end; } @media (max-width: 760px) { .two { grid-template-columns: 1fr; } }
</style>
