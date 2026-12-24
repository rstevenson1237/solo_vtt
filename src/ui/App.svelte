<script lang="ts">
  import { app } from '../lib/store.svelte';
  import { isWide } from '../lib/model';
  import { openLinked } from '../lib/files';
  import { toolsFor } from '../lib/content';
  import { scene } from '../lib/scenes';
  import TopBar from './TopBar.svelte';
  import Dock from './Dock.svelte';
  import Options from './Options.svelte';
  import MapView from './MapView.svelte';
  import PlayBar from './PlayBar.svelte';
  import Panel from './Panel.svelte';
  import Start from './Start.svelte';
  import Generate from './Generate.svelte';
  import Export from './Export.svelte';
  import Find from './Find.svelte';
  import Help from './Help.svelte';
  import Fields from './Fields.svelte';
  import Icon from './Icon.svelte';
  import Result from './Result.svelte';
  let before: typeof app.tool = 'select';
  /** On a phone the drawing tool is put down while the dice are out, and picked up again after. */
  function swap(to: 'draw' | 'play') { if (to === low) return; if (to === 'play') { before = app.tool; if (app.tool !== 'select') app.pick('select'); } else if (before !== 'select') app.pick(before); low = to; }
  let view = $state<MapView>(), play = $state<PlayBar>(), low = $state<'draw' | 'play'>('draw'), barHeight = $state(0);

  $effect(() => {
    const s = document.documentElement.style, l = app.look;
    for (const [k, v] of Object.entries(l.ui)) s.setProperty(`--${k}`, v);
    s.setProperty('--font', l.font); s.colorScheme = l.scheme;
  });
  $effect(() => { app.keepSettings(); });
  const query = new URLSearchParams(location.search), asked = query.get('scene'), linked = query.get('open');
  if (asked) scene(asked); else void app.start().then(() => (linked ? openLinked(linked) : undefined));

  /** Whether the field in use has been typed in. Until then Ctrl+Z belongs to the map. */
  let edited = false;
  /** Fields save when they are left; this counts as leaving. */
  const settle = () => { const el = document.activeElement; if (edited && el instanceof HTMLElement && /^(INPUT|TEXTAREA)$/.test(el.tagName)) { el.dispatchEvent(new Event('change', { bubbles: true })); edited = false; } };
  function onkeydown(e: KeyboardEvent) {
    const el = e.target as HTMLElement, typing = /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && !/^checkbox$/.test((el as HTMLInputElement).type), mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (k === 'escape' && typing && !app.dialog) { el.blur(); return; }
    if (mod && k === 'k') { e.preventDefault(); if (app.open) app.dialog = app.dialog === 'find' ? '' : 'find'; return; }
    if (app.dialog || !app.open) return;
    if (mod && k === 'z' && (!typing || !edited)) { e.preventDefault(); if (e.shiftKey) app.redo(); else app.undo(); return; }
    if (mod && k === 'y' && !typing) { e.preventDefault(); app.redo(); return; }
    if (mod && k === 'd' && !typing) { e.preventDefault(); if (app.selected.length) view?.duplicate(); return; }
    if (mod && k === 's') { e.preventDefault(); settle(); void app.save(); return; }
    if (typing || mod) return;
    if (view?.key(e)) { e.preventDefault(); return; }
    if (e.altKey) return;
    const tool = toolsFor(app.map.kind).flat().find((t) => t.key.toLowerCase() === k);
    if (tool) app.pick(tool.id);
    else if (k === 'n') app.panel = !app.panel;
    else if ('1234'.includes(k)) app.show((['keys', 'party', 'tables', 'journal'] as const)[+k - 1]!);
    else if (k === 'j') { app.show('journal'); setTimeout(() => document.querySelector<HTMLTextAreaElement>('aside form textarea')?.focus(), 30); }
    else if (k === '.') app.pass(isWide(app.map) ? 240 : 10);
    else if (k === '0') app.fit();
    else if (k === '=' || k === '+') view?.zoom(1.25); else if (k === '-') view?.zoom(.8);
    else if (k === '?') app.dialog = 'help';
    else if (k === 'enter' && app.pool.dice.length && el.tagName !== 'BUTTON') play?.rollNow();
    else return;
    e.preventDefault();
  }
</script>
<svelte:window {onkeydown} onfocusin={() => (edited = false)} oninput={() => (edited = true)} onbeforeunload={(e) => { settle(); if (app.open && !app.demo && app.status !== 'saved') { void app.save(); e.preventDefault(); } }} />
<svelte:document onvisibilitychange={() => { if (document.hidden) { settle(); if (app.status !== 'saved') void app.save(); } }} />

<div class="app">
  <TopBar />
  <main class:panel={app.panel}>
    <div class="stage">
      <MapView bind:this={view} />
      <div class="dock" class:off={low !== 'draw'}><Dock /></div>
      <div class="opts" class:off={low !== 'draw'}>{#if view}<Options act={view} />{/if}</div>
      <div class="zoom float"><button class="icon" aria-label="Zoom out" title="Zoom out (-)" onclick={() => view?.zoom(.8)}><Icon name="minus" size={17} /></button><button class="icon" aria-label="Show the whole map" title="Show the whole map (0)" onclick={() => app.fit()}><Icon name="fit" size={17} /></button><button class="icon" aria-label="Zoom in" title="Zoom in (+)" onclick={() => view?.zoom(1.25)}><Icon name="plus" size={17} /></button></div>
      {#if app.peek && app.map.fog.on}<button class="btn peek" onclick={() => (app.peek = false)}><Icon name="eye" size={17} />Peeking at the whole map. Stop</button>{/if}
      <div class="playbar" class:off={low !== 'play'} bind:clientHeight={barHeight}><PlayBar bind:this={play} /></div>
      <div class="news" class:pooled={app.pool.dice.length > 0} style:--bar="{barHeight}px">
        {#if app.toast}<div class="toast pop" role="status" data-testid="toast"><span>{app.toast.text}</span>{#if app.toast.act}<button onclick={() => { const a = app.toast?.act; app.toast = null; a?.run(); }}>{app.toast.act.label}</button>{/if}</div>{/if}
        <Result />
      </div>
      <div class="lowtabs" role="group" aria-label="Draw or play"><button aria-pressed={low === 'draw'} onclick={() => swap('draw')}><Icon name="pen" size={18} />Draw</button><button aria-pressed={low === 'play'} onclick={() => swap('play')}><Icon name="dice" size={18} />Dice and time</button></div>
    </div>
    {#if app.panel}<div class="side"><Panel /></div>{/if}
  </main>
  {#if app.dialog === 'start'}<Start />{:else if app.dialog === 'generate'}<Generate />{:else if app.dialog === 'export'}<Export />{:else if app.dialog === 'find'}<Find />{:else if app.dialog === 'help'}<Help />{:else if app.dialog === 'fields'}<Fields />{/if}
</div>

<style>
  .app { height: 100dvh; display: flex; flex-direction: column; } main { flex: 1; min-height: 0; display: flex; } .stage { position: relative; flex: 1; min-width: 0; overflow: hidden; }
  .side { width: 344px; flex: none; border-left: 1px solid var(--line); z-index: 20; }
  .dock { position: absolute; left: 10px; top: 10px; bottom: 62px; display: flex; align-items: flex-start; pointer-events: none; } .dock > :global(*) { pointer-events: auto; max-height: 100%; }
  .opts { position: absolute; top: 10px; left: 84px; right: 10px; display: flex; justify-content: center; pointer-events: none; z-index: 12; } .opts :global(.bar) { pointer-events: auto; }
  .playbar { position: absolute; bottom: 10px; left: 130px; right: 10px; display: flex; justify-content: center; pointer-events: none; z-index: 11; } .playbar > :global(*) { pointer-events: auto; }
  @media (min-width: 720px) { .playbar { container-type: inline-size; } }
  .zoom { position: absolute; left: 10px; bottom: 10px; display: flex; } .peek { position: absolute; right: 10px; top: 10px; background: var(--accent); color: var(--accent-text); border: 0; z-index: 13; } .peek:hover { background: var(--accent) !important; }
  /* What just happened, stacked over the dice bar, and over the notebook where that covers the map. */
  .news { position: absolute; left: 130px; right: 10px; bottom: calc(var(--bar) + 18px); display: flex; flex-direction: column; align-items: center; gap: 8px; z-index: 30; pointer-events: none; } .news.pooled { bottom: calc(var(--bar) + 76px); }
  .toast { pointer-events: auto; background: var(--text); color: var(--panel); border-radius: 8px; padding: 9px 14px; display: flex; gap: 14px; align-items: center; max-width: min(560px, 100%); box-shadow: var(--lift); } .toast button { border: 0; background: none; font-weight: 600; text-decoration: underline; text-underline-offset: 3px; white-space: nowrap; min-height: 28px; color: inherit; }
  .lowtabs { display: none; }
  @media (max-width: 999px) { .side { position: absolute; right: 0; top: 48px; bottom: 0; box-shadow: var(--lift); } }
  @media (max-width: 719px) {
    main { flex-direction: column; } .side { left: 0; width: auto; border: 0; } .stage { display: flex; flex-direction: column; }
    .stage > :global(.host) { position: relative !important; inset: auto !important; flex: 1; }
    .dock, .opts, .playbar { position: static; pointer-events: auto; } .dock { order: 3; border-top: 1px solid var(--line); background: var(--panel); } .opts { order: 2; flex-direction: column; } .playbar { order: 4; position: relative; inset: 0; background: var(--panel); border-top: 1px solid var(--line); } .off { display: none; }
    .zoom { display: none; } .news { left: 8px; right: 8px; bottom: calc(var(--bar) + 60px); } .news.pooled { bottom: calc(var(--bar) + 150px); }
    .lowtabs { order: 5; display: grid; grid-template-columns: 1fr 1fr; background: var(--panel); border-top: 1px solid var(--line); padding-bottom: env(safe-area-inset-bottom); } .lowtabs button { min-height: 44px; border: 0; background: none; display: inline-flex; align-items: center; justify-content: center; gap: 7px; font-weight: 500; color: var(--dim); } .lowtabs button[aria-pressed='true'] { color: var(--text); box-shadow: inset 0 3px var(--accent); }
  }
</style>
