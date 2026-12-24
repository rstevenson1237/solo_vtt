<script lang="ts">
  import { app } from '../lib/store.svelte';
  import { batchNames, COLOURS, nextLetter, uid, type Actor, type Pt } from '../lib/model';
  import { parsePool, roll } from '../lib/dice';
  import { hexAt, hexCentre } from '../lib/geo';
  import Icon from './Icon.svelte';
  import Menu from './Menu.svelte';
  import Notes from './Notes.svelte';
  let open = $state(''), many = $state(1), foe = $state('');
  const fight = $derived(app.doc.fight), party = $derived(app.doc.actors.filter((a) => a.side === 'party')), foes = $derived(app.doc.actors.filter((a) => a.side === 'foe'));
  const inFight = $derived(app.here.filter((a) => a.init !== undefined));
  const order = $derived(fight?.mode === 'each' ? [...inFight].filter((a) => !a.down).sort((a, b) => b.init! - a.init!) : []);
  const sideUp = $derived(!fight || fight.mode !== 'side' ? '' : fight.turn === 0 ? fight.first : fight.first === 'party' ? 'foe' : 'party');
  const nowId = $derived(order.length ? order[fight!.turn % order.length]!.id : '');
  const set = (id: string, f: (a: Actor) => void, group = '') => app.edit((d) => f(d.actors.find((a) => a.id === id) as Actor), group);
  $effect(() => { if (app.actorId) open = app.actorId; });
  function spot(n: number): Pt {
    const v = app.view, c: Pt = [(app.size.w / 2 - v.x) / v.k, (app.size.h / 2 - v.y) / v.k], lead = app.here.find((a) => a.side === 'party'), b = lead ? [lead.x, lead.y] as Pt : c;
    const at = (i: number): Pt => { if (app.map.kind === 'hex') { const h = hexAt(b[0], b[1]); return hexCentre(h[0] + (i % 3), h[1] + Math.floor(i / 3)); } return [Math.floor(b[0]) + .5 + (i % 3), Math.floor(b[1]) + .5 + Math.floor(i / 3)]; };
    for (let i = n; i < n + 60; i++) { const p = at(i); if (!app.here.some((a) => Math.hypot(a.x - p[0], a.y - p[1]) < .3)) return p; }
    return c;
  }
  function add(side: 'party' | 'foe', name: string, count = 1) {
    const all = app.doc.actors, fields = Object.fromEntries(app.doc.fields.map((f) => [f.id, f.type === 'counter' ? `${f.start}/${f.start}` : f.start]));
    const letters = all.map((a) => a.letter), made: Actor[] = [], colour = side === 'foe' ? COLOURS[0]! : COLOURS.slice(1).find((c) => !all.some((a) => a.color === c)) ?? COLOURS[1]!;
    for (const n of batchNames(name, count, all.map((a) => a.name))) {
      const num = /(\d+)$/.exec(n)?.[1] ?? '', first = name[0]!.toUpperCase(), want = side === 'foe' ? first + num : first;
      const letter = letters.includes(want) ? nextLetter(letters) : want; letters.push(letter);
      made.push({ id: uid(), name: n, letter, color: colour, side, fields: { ...fields }, note: '', x: 0, y: 0, ...(fight ? { init: joining(side) } : {}) });
    }
    app.edit((d) => { d.actors.push(...made); }, 'add-actors');
    made.forEach((a, i) => app.place(a.id, spot(side === 'foe' ? 3 + i : i), undefined, 'add-actors'));
    app.endGroup(); if (count === 1) { open = made[0]!.id; app.actorId = made[0]!.id; app.selected = []; app.tool = 'select'; }
  }
  /** Somebody who turns up mid-fight: their side's roll, or a roll of their own. */
  const d6 = () => roll({ dice: [6], bonus: 0, mode: 'sum', edge: '' }).total;
  const joining = (side: string) => (fight?.mode === 'side' && app.here.find((a) => a.side === side)?.init) || d6();
  function start(mode: 'side' | 'each') {
    const line: string[] = [];
    app.edit((d) => {
      const here = d.actors.filter((a) => a.mapId === d.mapId);
      if (mode === 'side') { let p = 0, f = 0; while (p === f) { p = d6(); f = d6(); } for (const a of here) a.init = a.side === 'party' ? p : f; d.fight = { mode, round: 1, turn: 0, first: p > f ? 'party' : 'foe' }; line.push(`Party ${p}, foes ${f}. ${p > f ? 'The party' : 'The foes'} go first.`); }
      else { const id = d.fields.find((x) => /init/i.test(x.label))?.id ?? ''; for (const a of here) { a.init = roll(parsePool(a.fields[id] ?? '') ?? { dice: [6], bonus: 0, mode: 'sum', edge: '' }).total; line.push(`${a.name} ${a.init}`); } d.fight = { mode, round: 1, turn: 0 }; }
    });
    app.log('fight', 'Initiative', line.join(', '));
  }
  function next() {
    app.edit((d) => { const f = d.fight!; f.turn++; if (f.turn >= (f.mode === 'side' ? 2 : Math.max(1, order.length))) { f.turn = 0; f.round++; } });
    const a = app.doc.actors.find((x) => x.id === nowId); if (a) app.lookAt(a.x, a.y);
  }
  function end() { const r = fight!.round; app.edit((d) => { delete d.fight; for (const a of d.actors) delete a.init; }); app.log('fight', 'The fight ends', `After ${r} ${r === 1 ? 'round' : 'rounds'}.`); }
  function bump(a: Actor, id: string, by: number) { const [now, max] = (a.fields[id] ?? '0').split('/'); set(a.id, (x) => { x.fields[id] = `${(+now! || 0) + by}${max !== undefined ? `/${max}` : ''}`; }, `bump-${a.id}`); }
  function rollField(a: Actor, label: string, text: string) { const p = parsePool(text); if (p) app.rollPool(p, `${a.name}, ${label}`); else app.say(`“${text}” is not dice. Try d20+1.`); }
  function remove(a: Actor) { app.edit((d) => { d.actors = d.actors.filter((x) => x.id !== a.id); }); if (app.actorId === a.id) app.actorId = ''; app.say(`${a.name} removed.`, { label: 'Undo', run: () => app.undo() }); }
</script>

{#snippet card(a: Actor)}
  <li class:open={open === a.id} class:now={a.id === nowId} class:down={a.down}>
    <div class="line"><button class="who" aria-expanded={open === a.id} onclick={() => { open = open === a.id ? '' : a.id; if (open && a.mapId === app.map.id) { app.tool = 'select'; app.selected = []; app.actorId = a.id; app.lookAt(a.x, a.y); } }}>
      <span class="disc" class:sq={a.side === 'foe'} style:background={a.color}>{a.letter}</span><span class="cut name">{a.name}</span></button>
      {#if fight?.mode === 'each' && a.init !== undefined}<span class="num dim small" title="Initiative">{a.init}</span>{/if}
      {#each app.doc.fields.filter((f) => f.type === 'counter').slice(0, 1) as f}<span class="hp num" title={f.label}><button class="icon tight" aria-label="{f.label} down for {a.name}" onclick={() => bump(a, f.id, -1)}><Icon name="minus" size={14} /></button><b>{a.fields[f.id] ?? '–'}</b><button class="icon tight" aria-label="{f.label} up for {a.name}" onclick={() => bump(a, f.id, 1)}><Icon name="plus" size={14} /></button></span>{/each}
    </div>
    {#if open === a.id}
      <div class="in">
        <div class="row"><input aria-label="Name" value={a.name} onchange={(e) => { const v = e.currentTarget.value.trim(); if (v) set(a.id, (x) => { x.name = v; }); }} /><input class="let" aria-label="Letters on the token" title="Letters on the token" maxlength="3" value={a.letter} onchange={(e) => { const v = e.currentTarget.value.trim(); if (v) set(a.id, (x) => { x.letter = v; }); }} /></div>
        <div class="fields">{#each app.doc.fields as f (f.id)}
          <label class="field"><span>{f.label}</span><span class="row tightrow"><input value={a.fields[f.id] ?? ''} onchange={(e) => { const v = e.currentTarget.value; set(a.id, (x) => { x.fields[f.id] = v; }); }} />{#if f.type === 'roll'}<button class="icon" aria-label="Roll {f.label} for {a.name}" title="Roll it" onclick={() => rollField(a, f.label, a.fields[f.id] ?? '')}><Icon name="dice" /></button>{/if}</span></label>
        {/each}</div>
        <Notes value={a.note} label="Notes on {a.name}" placeholder="Gear, spells, wounds…" save={(v) => set(a.id, (x) => { x.note = v; }, `anote-${a.id}`)} />
        <div class="row wrap"><span class="colours" role="group" aria-label="Colour">{#each COLOURS as c, i}<button class="col" aria-label="Colour {i + 1}" aria-pressed={a.color === c} style:background={c} onclick={() => set(a.id, (x) => { x.color = c; })}></button>{/each}</span>
          <label class="check"><input type="checkbox" checked={!!a.down} onchange={(e) => { const v = e.currentTarget.checked; set(a.id, (x) => { x.down = v; }); }} />Down</label></div>
        <div class="row">{#if a.mapId !== app.map.id}<button class="btn" onclick={() => app.place(a.id, spot(0))}>Place on this map</button>{/if}<span class="grow"></span><button class="icon" title="Remove" aria-label="Remove {a.name}" onclick={() => remove(a)}><Icon name="trash" size={17} /></button></div>
      </div>
    {/if}
  </li>
{/snippet}

{#if fight}
  <section class="fight"><div class="row"><Icon name="swords" /><strong class="grow">Round {fight.round}{#if sideUp}: {sideUp === 'party' ? 'the party' : 'the foes'}{:else if nowId}: {app.doc.actors.find((a) => a.id === nowId)?.name}{/if}</strong><button class="btn plain" onclick={end}>End</button><button class="btn main" onclick={next}>Next</button></div></section>
{/if}
{#if fight?.mode === 'each'}<section><h3>In order</h3><ul>{#each [...order, ...inFight.filter((a) => a.down)] as a (a.id)}{@render card(a)}{/each}</ul></section>
{:else}
<section><div class="row"><h3 class="grow">Party</h3><button class="btn" onclick={() => add('party', 'New hero')}><Icon name="plus" size={16} />Character</button></div>
  <ul>{#each party as a (a.id)}{@render card(a)}{:else}<p class="empty">Nobody yet. Add a character and a token lands on the map.</p>{/each}</ul></section>
<section><div class="row"><h3 class="grow">Foes</h3>{#if foes.length > 1}<button class="btn plain small" onclick={() => { app.edit((d) => { d.actors = d.actors.filter((a) => a.side !== 'foe'); }); app.say('Foes cleared.', { label: 'Undo', run: () => app.undo() }); }}>Clear</button>{/if}</div>
  <ul>{#each foes as a (a.id)}{@render card(a)}{/each}</ul></section>
{/if}
<section>{#if fight?.mode === 'each'}<h3>Foes join in</h3>{/if}
  <form class="row" onsubmit={(e) => { e.preventDefault(); add('foe', foe.trim() || 'Goblin', Math.max(1, Math.min(20, many))); foe = ''; many = 1; }}><input class="many" type="number" min="1" max="20" aria-label="How many" bind:value={many} /><input aria-label="Kind of foe" placeholder="Goblin" bind:value={foe} /><button class="btn">Add</button></form></section>
<div class="row wrap">
  {#if !fight}<Menu label="Start a fight" up>{#snippet button()}<Icon name="swords" size={17} />Start a fight{/snippet}{#snippet children(close)}<button class="btn plain two" onclick={() => { start('side'); close(); }}><strong>By side</strong><span class="small dim">One d6 for the party, one for the foes</span></button><button class="btn plain two" onclick={() => { start('each'); close(); }}><strong>One by one</strong><span class="small dim">Everyone on this map rolls initiative</span></button>{/snippet}</Menu>{/if}
  <button class="btn plain" onclick={() => (app.dialog = 'fields')}>Sheet fields…</button></div>

<style>
  section { display: grid; gap: 6px; } section + section { margin-top: 8px; } ul { list-style: none; } li { border-top: 1px solid var(--line); } li.open { background: var(--inset); margin: 0 -12px; padding: 0 12px; } li.now { box-shadow: inset 4px 0 var(--accent); margin: 0 -12px; padding: 0 12px; } li.down .name { text-decoration: line-through; opacity: .6; }
  .line { display: flex; align-items: center; gap: 6px; } .who { flex: 1; min-width: 0; display: flex; align-items: center; gap: 9px; border: 0; background: none; min-height: 44px; padding: 0; text-align: left; } .name { font-weight: 600; }
  .disc { width: 28px; height: 28px; border-radius: 50%; color: #fff; display: grid; place-items: center; font-size: .82rem; font-weight: 600; flex: none; } .disc.sq { border-radius: 5px; }
  .hp { display: inline-flex; align-items: center; } .hp b { min-width: 2.3rem; text-align: center; font-weight: 600; } .in { display: grid; gap: 9px; padding: 2px 0 12px; }
  .fields { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; } .tightrow { gap: 2px; } .let { width: 62px; text-align: center; } .many { width: 60px; }
  .colours { display: inline-flex; gap: 5px; } .col { width: 26px; height: 26px; border-radius: 50%; border: 2px solid var(--inset); } .col[aria-pressed='true'] { box-shadow: 0 0 0 2px var(--text); }
  .fight { background: var(--inset); margin: -12px -12px 0; padding: 10px 12px; border-bottom: 1px solid var(--line); } .two { display: grid; justify-items: start; padding: 6px 10px; height: auto; white-space: normal; text-align: left; font-weight: 400; gap: 0; }
</style>
