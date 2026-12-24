<script lang="ts">
  // One box that reaches everything: tools, symbols, places, people, tables, maps and commands. Dice typed here roll.
  import { app } from '../lib/store.svelte';
  import { SITES, SYMBOLS, TERRAIN, toolsFor } from '../lib/content';
  import { parsePool, poolText } from '../lib/dice';
  import { backup } from '../lib/files';
  import { isSeen } from '../lib/draw';
  import Icon from './Icon.svelte';
  interface Hit { icon: string; label: string; what: string; run: () => void; key?: string }
  let q = $state(''), at = $state(0), el: HTMLDialogElement, list = $state<HTMLElement>();
  $effect(() => { el.showModal(); });
  const hex = app.map.kind === 'hex', close = () => (app.dialog = '');
  const all: Hit[] = [
    ...toolsFor(app.map.kind).flat().map((t) => ({ icon: t.id, label: t.label, what: 'Tool', key: t.key, run: () => app.pick(t.id) })),
    ...app.map.items.flatMap((i): Hit[] => (i.t === 'key' && isSeen(app.map, i.x, i.y) ? [{ icon: 'key', label: `${i.n}. ${i.name || 'Unnamed'}`, what: 'Key', run: () => { app.selected = [i.id]; app.show('keys'); app.lookAt(i.x, i.y); } }] : [])),
    ...app.doc.actors.map((a) => ({ icon: 'party', label: a.name, what: a.side === 'party' ? 'Party' : 'Foe', run: () => { app.show('party'); app.actorId = a.id; if (a.mapId === app.map.id) app.lookAt(a.x, a.y); } })),
    ...app.doc.tables.map((t) => ({ icon: 'table', label: `Roll ${t.name}`, what: 'Table', run: async () => { app.show('journal'); app.say(await app.rollOn(t.id)); } })),
    ...app.doc.maps.filter((m) => m.id !== app.map.id).map((m) => ({ icon: 'map', label: m.name, what: 'Map', run: () => app.goTo(m.id) })),
    { icon: 'wand', label: 'Generate a map', what: 'Do', run: () => (app.dialog = 'generate') }, { icon: 'undo', label: 'Undo', what: 'Do', run: () => app.undo() }, { icon: 'redo', label: 'Redo', what: 'Do', run: () => app.redo() }, { icon: 'image', label: 'Save or print the map', what: 'Do', run: () => (app.dialog = 'export') }, { icon: 'export', label: 'Download a backup', what: 'Do', run: backup },
    { icon: 'fit', label: 'Show the whole map', what: 'Do', run: () => app.fit() }, { icon: 'eye', label: app.map.fog.on ? 'Show everything, explored or not' : 'Hide what is not explored', what: 'Do', run: () => app.editMap((m) => { m.fog.on = !m.fog.on; }) },
    { icon: 'help', label: 'Shortcuts and help', what: 'Do', run: () => (app.dialog = 'help') }, { icon: 'file', label: 'New or open campaign', what: 'Do', run: () => (app.dialog = 'start') },
    ...(hex ? [...TERRAIN.values()].map((t) => ({ icon: 'terrain', label: t.label, what: 'Terrain', run: () => { app.terrainPicked(t.id); app.pick('terrain'); } })) : SYMBOLS.map((s) => ({ icon: 'symbol', label: s.label, what: 'Symbol', run: () => { app.pickSymbol(s.id); app.pick('symbol'); } }))),
    ...(hex ? SITES.map((s) => ({ icon: 'site', label: s.label, what: 'Site', run: () => { app.set.site = s.id; app.pick('site'); } })) : []),
  ];
  const hits = $derived.by(() => {
    const s = q.trim().toLowerCase(), pool = s ? parsePool(s) : null, words = s.split(/\s+/);
    const found = all.map((h) => { const l = h.label.toLowerCase(), t = `${l} ${h.what.toLowerCase()}`; return { h, n: !words.every((w) => t.includes(w)) ? -1 : l.startsWith(s) ? 3 : l.includes(` ${s}`) ? 2 : 1 }; }).filter((x) => x.n > 0).sort((a, b) => b.n - a.n).map((x) => x.h).slice(0, 40);
    return pool ? [{ icon: 'dice', label: `Roll ${poolText(pool)}`, what: 'Dice', run: () => app.rollPool(pool) } as Hit, ...found] : found;
  });
  $effect(() => { void q; at = 0; });
  $effect(() => { list?.children[at]?.scrollIntoView({ block: 'nearest' }); });
  const go = (h?: Hit) => { if (!h) return; close(); h.run(); };
  function key(e: KeyboardEvent) { if (e.key === 'ArrowDown') { at = Math.min(hits.length - 1, at + 1); e.preventDefault(); } else if (e.key === 'ArrowUp') { at = Math.max(0, at - 1); e.preventDefault(); } else if (e.key === 'Enter') { e.preventDefault(); go(hits[at]); } }
</script>
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog bind:this={el} aria-label="Find anything" oncancel={(e) => { e.preventDefault(); close(); }} onclick={(e) => { if (e.target === el) close(); }}>
  <input type="search" bind:value={q} onkeydown={key} placeholder="A tool, a symbol, a place, a person, or 2d6+1" role="combobox" aria-expanded="true" aria-controls="hits" aria-activedescendant="hit-{at}" aria-label="Find anything" />
  <div class="hits" id="hits" role="listbox" bind:this={list}>
    {#each hits as h, i}<button id="hit-{i}" role="option" aria-selected={i === at} tabindex="-1" class:on={i === at} onclick={() => go(h)} onpointermove={() => (at = i)}><Icon name={h.icon} size={18} /><span class="grow cut">{h.label}</span>{#if h.key}<kbd>{h.key}</kbd>{/if}<span class="small dim">{h.what}</span></button>{:else}<p class="empty">Nothing by that name.</p>{/each}
  </div>
</dialog>
<style>
  dialog { border: 1px solid var(--line); border-radius: 12px; background: var(--panel); color: inherit; padding: 8px; width: min(520px, calc(100vw - 20px)); margin-top: 12vh; box-shadow: 0 12px 50px rgb(0 0 0 / .3); } dialog::backdrop { background: rgb(10 16 22 / .35); }
  input { font-size: 1.08rem; min-height: 46px; } .hits { max-height: 46vh; overflow: auto; margin-top: 6px; display: grid; } .hits button { display: flex; align-items: center; gap: 10px; min-height: 38px; padding: 0 10px; border: 0; border-radius: var(--r); background: none; text-align: left; } .hits .on { background: var(--inset); } .hits p { padding: 10px; }
  kbd { font: inherit; font-size: .82rem; border: 1px solid var(--line); border-radius: 4px; padding: 0 6px; }
</style>
