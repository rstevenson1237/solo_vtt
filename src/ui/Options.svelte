<script lang="ts">
  // The one bar that says what you are doing: the picked tool's choices, or what can be done to the thing you picked.
  import { app } from '../lib/store.svelte';
  import { DOORS, doorKind, OFTEN, SITES, SYMBOL_GROUPS, SYMBOLS, TERRAIN, TERRAIN_FAMILIES, TOOLS } from '../lib/content';
  import { boxOf, inRing } from '../lib/geo';
  import { nextKey, uid, type Key } from '../lib/model';
  import Icon from './Icon.svelte';
  import Menu from './Menu.svelte';
  import Art from './Art.svelte';
  let { act }: { act: { remove(): void; duplicate(): void; turn(by: number): void; toggleDoor(id: string): void; openItem(i: any): void } } = $props();
  const tool = $derived(TOOLS.find((t) => t.id === app.tool)!), hex = $derived(app.map.kind === 'hex');
  const picked = $derived(app.items), one = $derived(picked.length === 1 ? picked[0] : undefined);
  const actor = $derived(app.doc.actors.find((a) => a.id === app.actorId && a.mapId === app.map.id));
  const SHAPES = [[0, 'room', 'Rectangle'], [1, 'round', 'Round'], [6, 'hexagon', 'Six sides'], [8, 'octagon', 'Eight sides'], [-1, 'points', 'Point by point']] as const;
  const widths = [0.5, 1, 2, 3], brushes = $derived(hex ? [1, 2, 3] : [1, 2, 3, 5]);
  const sym = $derived(SYMBOLS.find((s) => s.id === app.set.symbol)), oftenSet = $derived(OFTEN.includes(app.set.symbol) ? OFTEN : [app.set.symbol, ...OFTEN.slice(0, -1)]);
  const NAMES: Record<string, string> = { shape: 'Room', wall: 'Wall', door: 'Door', symbol: 'Symbol', text: 'Text', pen: 'Drawing', key: 'Key', road: 'Road', river: 'River' };
  const nameOf = (i: any) => (i.t === 'shape' ? (i.cut ? 'Rock' : i.form === 'corridor' ? 'Corridor' : i.form === 'cave' ? 'Cave' : 'Room') : i.t === 'symbol' ? SYMBOLS.find((s) => s.id === i.kind)?.label : i.t === 'key' ? `Key ${i.n}${i.name ? `, ${i.name}` : ''}` : NAMES[i.t]);
  function numberIt() {
    const [x0, y0, x1, y1] = boxOf((one as any).pts), id = uid();
    app.add({ id, t: 'key', n: nextKey(app.map), name: '', note: '', x: Math.floor((x0 + x1) / 2 - .01) + .5, y: Math.floor((y0 + y1) / 2 - .01) + .5 });
    app.selected = [id]; app.show('keys'); app.focusKey = id;
  }
  const touch = matchMedia('(hover: none)').matches;
  /** Advice about keys is no use on a touch screen. */
  const plain = (s: string) => (touch ? (s.match(/[^.]+\./g) ?? [s]).filter((x) => !/\b(Alt|Shift|arrow|Enter|Esc)\b/.test(x)).join('').trim() : s);
  const hint = $derived(plain(app.tool !== 'select' ? (hex ? (tool.hintHex ?? tool.hint) : app.tool === 'erase' && app.set.eraseBrush ? 'Paint to fill with rock.' : tool.hint) : actor ? 'Drag to move. Arrow keys walk.' : picked.length ? '' : app.map.items.length || Object.keys(app.map.hexes).length ? '' : hex ? 'A blank region. Pick Terrain to start painting.' : 'A blank level. Pick Room to start drawing.'));
  /** The key already standing in the picked room. */
  const inside = $derived.by(() => { const r = one; return r?.t === 'shape' && !r.cut && r.form !== 'corridor' ? app.map.items.find((i): i is Key => i.t === 'key' && inRing(r.pts, i.x, i.y)) : undefined; });
  const setDoor = (k: string) => app.editMap((m) => { for (const i of m.items) if (i.t === 'door' && app.selected.includes(i.id)) i.kind = k; });
</script>

{#snippet snap()}
  <Menu label="Snap to grid" title="How drawing lines up with the grid">
    {#snippet button()}<span class="dim">Snap</span> {app.set.snap === 'cell' ? 'Whole' : app.set.snap === 'half' ? 'Half' : 'Off'}{/snippet}
    {#snippet children(close)}{#each [['cell', hex ? 'To the hex' : 'Whole squares'], ...(hex ? [] : [['half', 'Half squares']]), ['free', 'Off, place freely']] as [v, l]}<button class="btn plain left" aria-pressed={app.set.snap === v} onclick={() => { app.set.snap = v as any; close(); }}>{l}</button>{/each}{/snippet}
  </Menu>
{/snippet}
{#snippet sizes(list: number[], value: number, set: (n: number) => void, what: string)}
  <div class="seg" role="group" aria-label={what}>{#each list as n}<button aria-pressed={value === n} title="{n} wide" aria-label="{n} wide" onclick={() => set(n)}><i class="dot" style:width="{4 + n * 3.4}px" style:height="{4 + n * 3.4}px"></i></button>{/each}</div>
{/snippet}

<div class="options">
{#if app.tool === 'select' ? actor || picked.length : !(['key', 'pen', 'road', 'river'].includes(app.tool) || (hex && app.tool === 'erase'))}
<div class="bar float" role="toolbar" aria-label="{app.tool === 'select' ? 'Selection' : tool.label} options" data-testid="options">
  {#if app.tool === 'select'}
    {#if actor}
      <strong class="cut">{actor.name}</strong><button class="btn" onclick={() => app.show('party')}>Sheet</button>
      <button class="btn" onclick={() => { const id = actor.id; app.edit((d) => { delete d.actors.find((a) => a.id === id)!.mapId; }); app.actorId = ''; }}>Take off the map</button>
      {#if actor.side === 'party' && !app.doc.fight && app.here.filter((a) => a.side === 'party').length > 1}<label class="check" title="The others follow whoever you move"><input type="checkbox" bind:checked={app.set.together} />Party together</label>{/if}
    {:else if one}
      <strong class="cut">{nameOf(one)}</strong>
      {#if one.t === 'door'}
        <button class="btn" onclick={() => act.toggleDoor(one.id)}>{one.open ? 'Shut it' : 'Open it'}</button>
        <Menu label="Kind of door">{#snippet button()}{doorKind(one.kind).label}<Icon name="down" size={16} />{/snippet}{#snippet children(close)}{#each DOORS as d}<button class="btn plain left" aria-pressed={one.kind === d.id} onclick={() => { setDoor(d.id); close(); }}>{d.label}</button>{/each}{/snippet}</Menu>
      {:else if one.t === 'key'}<button class="btn" onclick={() => act.openItem(one)}>Notes</button>{#if one.link && app.doc.maps.some((m) => m.id === one.link)}<button class="btn" onclick={() => app.travel(one.link!)}><Icon name="link" size={16} />Go to {app.doc.maps.find((m) => m.id === one.link)!.name}</button>{/if}
      {:else if one.t === 'text'}<button class="btn" onclick={() => act.openItem(one)}>Edit words</button>
        <div class="seg" role="group" aria-label="Text size">{#each [[.4, 'S'], [.6, 'M'], [1, 'L']] as [s, l]}<button aria-pressed={one.size === s} onclick={() => app.editMap((m) => { const i = m.items.find((x) => x.id === one.id); if (i?.t === 'text') i.size = s as number; })}>{l}</button>{/each}</div>
      {:else if one.t === 'symbol'}<button class="icon" title="Turn (])" aria-label="Turn" onclick={() => act.turn(1)}><Icon name="turn" /></button>
        <div class="seg" role="group" aria-label="Symbol size">{#each [1, 2, 3] as s}<button aria-pressed={one.s === s} aria-label="{s} squares" title="{s} squares" onclick={() => app.editMap((m) => { const i = m.items.find((x) => x.id === one.id); if (i?.t === 'symbol') i.s = s; })}>{s}×</button>{/each}</div>
      {:else if inside}<button class="btn" onclick={() => act.openItem(inside!)}><Icon name="key" size={16} />Key {inside.n}</button>
      {:else if one.t === 'shape' && !one.cut && one.form !== 'corridor'}<button class="btn" onclick={numberIt}><Icon name="key" size={16} />Number it</button>{/if}
      <button class="icon" title="Duplicate (Ctrl+D)" aria-label="Duplicate" onclick={() => act.duplicate()}><Icon name="copy" /></button>
      <button class="icon" title="Delete" aria-label="Delete" onclick={() => act.remove()}><Icon name="trash" /></button>
    {:else if picked.length}
      <strong>{picked.length} things</strong><button class="icon" title="Duplicate (Ctrl+D)" aria-label="Duplicate" onclick={() => act.duplicate()}><Icon name="copy" /></button><button class="icon" title="Delete" aria-label="Delete" onclick={() => act.remove()}><Icon name="trash" /></button>
    {/if}
  {:else}
    {#if app.tool === 'room'}
      <div class="seg" role="group" aria-label="Room shape">{#each SHAPES as [n, icon, l]}<button aria-pressed={app.set.sides === n} title={l} aria-label={l} onclick={() => (app.set.sides = n)}><Icon name={icon} /></button>{/each}</div>
      {@render snap()}
      <label class="check" title="Give each new room the next number"><input type="checkbox" bind:checked={app.set.autoKey} />Number rooms</label>
    {:else if app.tool === 'corridor'}
      {@render sizes(widths, app.set.width, (n) => (app.set.width = n), 'Corridor width')}{@render snap()}
      <label class="check" title="Put a door wherever a new corridor meets a room"><input type="checkbox" bind:checked={app.set.autoDoors} />Add doors</label>
    {:else if app.tool === 'cave'}{@render sizes(brushes, app.set.brush, (n) => (app.set.brush = n), 'Brush size')}
    {:else if app.tool === 'erase' && !hex}
      <div class="seg" role="group" aria-label="Erase with"><button aria-pressed={!app.set.eraseBrush} onclick={() => (app.set.eraseBrush = false)}>Box</button><button aria-pressed={app.set.eraseBrush} onclick={() => (app.set.eraseBrush = true)}>Brush</button></div>
      {#if app.set.eraseBrush}{@render sizes(brushes, app.set.brush, (n) => (app.set.brush = n), 'Brush size')}{:else}{@render snap()}{/if}
    {:else if app.tool === 'wall' || app.tool === 'text' || app.tool === 'measure'}{@render snap()}
    {:else if app.tool === 'door'}
      <div class="tray">{#each DOORS as d}<button class="btn chip" aria-pressed={app.set.door === d.id} onclick={() => (app.set.door = d.id)}>{d.label}</button>{/each}</div>
    {:else if app.tool === 'symbol'}
      <div class="tray">{#each oftenSet as id}{@const s = SYMBOLS.find((x) => x.id === id)!}<button class="icon pick" aria-pressed={app.set.symbol === id} title={s.label} aria-label={s.label} onclick={() => app.pickSymbol(id)}><Art svg={s.svg} /></button>{/each}</div>
      <Menu label="All symbols" wide right>{#snippet button()}All<Icon name="down" size={16} />{/snippet}
        {#snippet children(close)}{#each SYMBOL_GROUPS as g}<span class="small dim">{g.label}</span><div class="grid">{#each g.items as s}<button class="cell" aria-pressed={app.set.symbol === s.id} onclick={() => { app.pickSymbol(s.id); close(); }}><Art svg={s.svg} /><span>{s.label}</span></button>{/each}</div>{/each}{/snippet}</Menu>
      <button class="icon" title="Turn {sym?.label} (])" aria-label="Turn" onclick={() => act.turn(1)}><Icon name="turn" /></button>
    {:else if app.tool === 'site'}
      <Menu label="Choose a site" wide>{#snippet button()}<Art svg={SITES.find((s) => s.id === app.set.site)!.svg} />{SITES.find((s) => s.id === app.set.site)!.label}<Icon name="down" size={16} />{/snippet}
        {#snippet children(close)}<div class="grid">{#each SITES as s}<button class="cell" aria-pressed={app.set.site === s.id} onclick={() => { app.set.site = s.id; close(); }}><Art svg={s.svg} /><span>{s.label}</span></button>{/each}</div>{/snippet}</Menu>
    {:else if app.tool === 'terrain'}
      <div class="tray">{#each app.set.recent as id}{@const t = TERRAIN.get(id)!}<button class="icon pick" aria-pressed={app.set.terrain === id} title={t.label} aria-label={t.label} onclick={() => app.terrainPicked(id)}><i class="hexsw" style:background={t.color}></i></button>{/each}</div>
      <Menu label="All terrain" wide right>{#snippet button()}{TERRAIN.get(app.set.terrain)?.label}<Icon name="down" size={16} />{/snippet}
        {#snippet children(close)}{#each TERRAIN_FAMILIES as f}<span class="small dim">{f.label}</span><div class="grid two">{#each f.items as t}<button class="cell side" aria-pressed={app.set.terrain === t.id} onclick={() => { app.terrainPicked(t.id); close(); }}><i class="hexsw" style:background={t.color}></i><span>{t.label}</span></button>{/each}</div>{/each}{/snippet}</Menu>
      {@render sizes(brushes, app.set.brush, (n) => (app.set.brush = n), 'Brush size')}
    {:else if app.tool === 'fog'}
      <label class="check"><input type="checkbox" checked={app.map.fog.on} onchange={(e) => { const on = e.currentTarget.checked; app.editMap((m) => { m.fog.on = on; }); }} />Hide unexplored</label>
      {#if app.map.fog.on}{@render sizes(brushes, app.set.brush, (n) => (app.set.brush = n), 'Brush size')}
        <label class="check" title="How far the party sees as it moves">Sight<input class="sight" type="number" min="0" max="30" value={app.map.fog.radius} onchange={(e) => { const v = Math.max(0, Math.min(30, +e.currentTarget.value || 0)); app.editMap((m) => { m.fog.radius = v; }); }} /></label>
        <button class="btn" onclick={() => { app.editMap((m) => { m.fog.seen = {}; }); app.say('Everything is hidden again.', { label: 'Undo', run: () => app.undo() }); }}>Hide all</button>{/if}
    {/if}
  {/if}
</div>
{/if}
{#if hint}<p class="hint" data-testid="hint">{hint}</p>{/if}
</div>

<style>
  .bar { display: flex; align-items: center; gap: 8px; padding: 5px 8px; min-height: 48px; max-width: 100%; }
  .bar strong { font-weight: 600; max-width: 15rem; padding-left: 4px; }
  .options { display: grid; justify-items: center; gap: 6px; max-width: 100%; }
  .hint { font-size: .9rem; font-weight: 500; padding: 1px 10px; border-radius: 99px; background: var(--panel); color: var(--dim); opacity: .94; }
  .left { justify-content: flex-start; font-weight: 400; }
  .tray { display: flex; gap: 2px; min-width: 0; } .chip { padding: 0 9px; border-color: transparent; font-weight: 400; } .pick[aria-pressed='true'] { background: var(--accent); border-color: var(--accent); }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 3px; } .grid.two { grid-template-columns: 1fr 1fr; }
  .cell { display: grid; justify-items: center; gap: 3px; padding: 6px 2px; border: 1px solid transparent; border-radius: var(--r); background: none; font-size: .82rem; line-height: 1.15; min-height: 60px; }
  .cell.side { display: flex; min-height: 34px; text-align: left; gap: 7px; padding: 3px 6px; } .cell:hover { background: var(--inset); } .cell[aria-pressed='true'] { border-color: var(--accent); background: var(--inset); }
  .hexsw { width: 26px; height: 23px; flex: none; clip-path: polygon(25% 0, 75% 0, 100% 50%, 75% 100%, 25% 100%, 0 50%); }
  .dot { border-radius: 50%; background: currentColor; display: block; } .sight { width: 58px; }
  @media (max-width: 719px) { .bar { overflow-x: auto; border-radius: 0; border-width: 1px 0; box-shadow: none; scrollbar-width: none; width: 100%; } .bar > :global(*) { flex: none; } }
</style>
