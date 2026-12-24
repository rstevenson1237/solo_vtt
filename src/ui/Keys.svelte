<script lang="ts">
  import { app } from '../lib/store.svelte';
  import { isSeen } from '../lib/draw';
  import type { Key } from '../lib/model';
  import { creatureCalled, meet } from '../lib/muster';
  import Icon from './Icon.svelte';
  import Notes from './Notes.svelte';
  let query = $state(''), open = $state('');
  const sort = (a: Key, b: Key) => a.n.localeCompare(b.n, undefined, { numeric: true });
  const keys = $derived(app.map.items.filter((i): i is Key => i.t === 'key').sort(sort));
  const hidden = (k: Key) => !app.peek && !isSeen(app.map, k.x, k.y);
  const shown = $derived(keys.filter((k) => !query || (!hidden(k) && `${k.n} ${k.name} ${k.note}`.toLowerCase().includes(query.toLowerCase()))));
  const unseen = $derived(keys.filter(hidden).length);
  const set = (id: string, f: (k: Key) => void, group = '') => app.editMap((m) => f(m.items.find((i) => i.id === id) as Key), group);
  $effect(() => {
    const id = app.focusKey; if (!id) return;
    open = id; app.focusKey = ''; query = '';
    setTimeout(() => { const el = document.getElementById(`name-${id}`) as HTMLInputElement | null; el?.scrollIntoView({ block: 'nearest' }); el?.focus({ preventScroll: true }); }, 30);
  });
  $effect(() => { const s = app.selected; if (s.length === 1 && keys.some((k) => k.id === s[0])) open = s[0]!; });
  function toggle(k: Key) { open = open === k.id ? '' : k.id; if (open && !hidden(k)) { app.selected = [k.id]; app.tool = 'select'; app.lookAt(k.x, k.y); } }
  function renumber() { app.editMap((m) => { (m.items.filter((i) => i.t === 'key') as Key[]).sort(sort).forEach((k, i) => { k.n = String(i + 1); }); }); app.say('Keys renumbered from 1.', { label: 'Undo', run: () => app.undo() }); }
</script>

{#if keys.length > 5}<input type="search" aria-label="Search keys" placeholder="Search keys" bind:value={query} />{/if}
<ul>
  {#each shown.filter((k) => !hidden(k)) as k (k.id)}
    <li class:open={open === k.id}>
      {#if open !== k.id}<button class="head" aria-expanded="false" onclick={() => toggle(k)}><span class="n num">{k.n}</span>
        <span class="words"><span class="cut name" class:dim={!k.name}>{k.name || 'Unnamed'}</span>{#if k.note}<span class="cut dim small peek">{k.note.replace(/[*#]/g, '')}</span>{/if}</span></button>
      {:else}<div class="head"><button class="n num" aria-expanded="true" aria-label="Close key {k.n}" title="Close" onclick={() => toggle(k)}>{k.n}</button><input class="name" id="name-{k.id}" aria-label="Name" placeholder="Name this place" value={k.name} oninput={(e) => { const v = e.currentTarget.value; set(k.id, (x) => { x.name = v; }, `name-${k.id}`); }} /></div>{/if}
      {#if open === k.id}
        <div class="in">
            <Notes value={k.note} label="Notes for {k.name || `key ${k.n}`}" placeholder="What is here? **bold**, *italic*, - list" save={(v) => set(k.id, (x) => { x.note = v; }, `note-${k.id}`)} />
            {#if app.action && k.who?.some((w) => creatureCalled(w.name))}<div class="row wrap"><span class="small dim">Put on the map</span>{#each k.who.filter((w) => creatureCalled(w.name)) as w}<button class="btn small" title="{w.count} {w.name}, with the dice the Bestiary gives" onclick={() => meet(w.name, w.count, [k.x, k.y])}>{w.count === '1' ? '' : `${w.count} × `}{w.name}</button>{/each}</div>{/if}
            {#if app.doc.tables.length}<select class="stock" aria-label="Roll a table into these notes" value="" onchange={async (e) => { const id = e.currentTarget.value; e.currentTarget.value = ''; const got = await app.rollOn(id); if (got && keys.some((x) => x.id === k.id)) set(k.id, (x) => { x.note = x.note.trim() ? `${x.note.trimEnd()}\n\n${got}` : got; }); }}><option value="">Roll something in…</option>{#each app.doc.tables as t}<option value={t.id}>{t.name}</option>{/each}</select>{/if}
            <div class="row"><label class="row small"><span class="dim">No.</span><input class="num-in" value={k.n} onchange={(e) => { const v = e.currentTarget.value.trim(); if (v) set(k.id, (x) => { x.n = v; }); }} /></label><label class="row small grow"><span class="dim" style="white-space:nowrap">Leads to</span><select value={k.link ?? ''} onchange={(e) => { const v = e.currentTarget.value; set(k.id, (x) => { if (v) x.link = v; else delete x.link; }); }}><option value="">nowhere else</option>{#each app.doc.maps.filter((m) => m.id !== app.map.id) as m}<option value={m.id}>{m.name}</option>{/each}</select></label>
              {#if k.link && app.doc.maps.some((m) => m.id === k.link)}<button class="btn" onclick={() => app.travel(k.link!)}>Go</button>{/if}
              <button class="icon" aria-label="Delete key {k.n}" title="Delete" onclick={() => { app.selected = []; app.editMap((m) => { m.items = m.items.filter((i) => i.id !== k.id); }); app.say(`Deleted key ${k.n}.`, { label: 'Undo', run: () => app.undo() }); }}><Icon name="trash" size={17} /></button></div>
        </div>
      {/if}
    </li>
  {:else}<p class="empty">{unseen ? 'Nothing numbered that you have found yet.' : query ? 'No key matches that.' : 'No keys yet. Pick the Key tool and click a room to number it and write what is there.'}</p>{/each}
</ul>
{#if unseen && !query}<p class="small dim">There is more here than you have found. Its keys appear as you explore.</p>{/if}
<div class="row wrap foot"><button class="btn" onclick={() => { app.pick('key'); if (innerWidth < 1000) app.panel = false; }}><Icon name="plus" size={16} />Add a key</button>{#if keys.length > 1}<button class="btn plain" onclick={renumber}>Renumber</button>{/if}
  {#if app.map.fog.on}<button class="btn plain" aria-pressed={app.peek} onclick={() => (app.peek = !app.peek)} title="See the whole map and every note, for now"><Icon name="eye" size={16} />Peek</button>{/if}</div>

<style>
  ul { list-style: none; display: grid; } li { border-bottom: 1px solid var(--line); } li.open { background: var(--inset); margin: 0 -12px; padding: 0 12px; }
  .head { display: flex; align-items: center; gap: 10px; width: 100%; border: 0; background: none; padding: 7px 0; text-align: left; min-height: 44px; }
  .words { flex: 1; min-width: 0; display: grid; } input.name { background: var(--panel); } .n { border: 0; flex: none; background: var(--text); color: var(--panel); min-width: 27px; padding: 1px 6px; border-radius: 6px; text-align: center; font-weight: 600; } .open .n { background: var(--accent); color: var(--accent-text); }
  .name { font-weight: 600; } .in { display: grid; gap: 8px; padding: 0 0 12px; } .stock { width: auto; justify-self: start; } .num-in { width: 58px; } .foot { margin-top: 2px; } .peek { line-height: 1.3; }
</style>
