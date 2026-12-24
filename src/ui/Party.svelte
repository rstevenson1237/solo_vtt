<script lang="ts">
  import type { Draft } from 'immer';
  import { app } from '../lib/store.svelte';
  import { batchNames, COLOURS, kindOf, nextLetter, turnOrder, uid, type Actor, type Campaign, type Pt } from '../lib/model';
  import { D6, parsePool, roll, rollSides, type Part, type Throw } from '../lib/dice';
  import { warmDice } from '../lib/dicebox';
  import { dist } from '../lib/geo';
  import { tokenPicture } from '../lib/pictures';
  import { nearestFloor, standing } from '../lib/walk';
  import Icon from './Icon.svelte';
  import Menu from './Menu.svelte';
  import Notes from './Notes.svelte';
  if (app.set.dice3d) warmDice();
  let open = $state(''), many = $state(1), foe = $state(''), hp = $state(''), picker: HTMLInputElement, picFor = '', fresh = $state.raw<string[]>([]);
  /** While initiative is in the air the panel keeps quiet about who goes first. */
  const fight = $derived(app.doc.fight), hush = $derived(app.throwing), party = $derived(app.doc.actors.filter((a) => a.side === 'party')), foes = $derived(app.doc.actors.filter((a) => a.side === 'foe'));
  const order = $derived(fight?.mode !== 'each' ? [] : hush ? app.here : turnOrder(app.doc)), counter = $derived(app.doc.fields.find((f) => f.type === 'counter'));
  const rolls = $derived(hush || fight?.mode !== 'side' ? '' : (['party', 'foe'] as const).map((s) => { const n = app.here.find((a) => a.side === s)?.init; return n === undefined ? '' : `${s === 'party' ? 'party' : 'foes'} ${n}`; }).filter(Boolean).join(', '));
  const sideUp = $derived(hush || !fight || fight.mode !== 'side' ? '' : fight.turn === 0 ? fight.first : fight.first === 'party' ? 'foe' : 'party');
  const nowId = $derived(!hush && fight?.mode === 'each' ? (fight.who ?? '') : '');
  const set = (id: string, f: (a: Actor) => void, group = '') => app.edit((d) => f(d.actors.find((a) => a.id === id) as Actor), group);
  $effect(() => { if (app.actorId) open = app.actorId; });
  /** Where newcomers turn up: heroes by the party, foes a few steps off, always on floor that has been found. */
  function spots(side: 'party' | 'foe', n: number): Pt[] {
    const v = app.view, lead = app.here.find((a) => a.side === 'party'), mid: Pt = [(app.size.w / 2 - v.x) / v.k, (app.size.h / 2 - v.y) / v.k];
    const from = nearestFloor(app.map, lead ? [lead.x, lead.y] : mid);
    if (app.map.kind === 'hex') { const next = lead && side === 'foe' ? [from[0] + 1.5, from[1] + Math.sqrt(3) / 2] as Pt : from, near = app.here.filter((a) => dist([a.x, a.y], next) < 1).length; return standing(app.map, next, near + n, []).slice(-n); }
    return standing(app.map, from, n, app.here.map((a) => [a.x, a.y] as Pt), { far: side === 'foe' && lead ? 3 : 0, seenOnly: true });
  }
  function add(side: 'party' | 'foe', name: string, count = 1) {
    const all = app.doc.actors, fields = Object.fromEntries(app.doc.fields.map((f) => [f.id, f.type === 'counter' ? `${f.start}/${f.start}` : f.start]));
    const letters = all.map((a) => a.letter), made: Actor[] = [], colour = side === 'foe' ? COLOURS[0]! : COLOURS.slice(1).find((c) => !all.some((a) => a.color === c)) ?? COLOURS[1]!;
    const each = hp.trim(), dice = parsePool(each), life: Part[] = [], turn: Part[] = [], pic = all.find((a) => a.side === side && a.pic && kindOf(a.name) === kindOf(name))?.pic;
    const sideHas = fight?.mode === 'side' ? app.here.find((a) => a.side === side)?.init : undefined;
    for (const n of batchNames(name, count, all.map((a) => a.name))) {
      const num = /(\d+)$/.exec(n)?.[1] ?? '', first = name[0]!.toUpperCase(), want = side === 'foe' ? first + num : first;
      const letter = letters.includes(want) ? nextLetter(letters) : want; letters.push(letter);
      const as = { who: n, tag: letter, colour };
      let hits = +each || 1, init = sideHas;
      if (side === 'foe' && counter && dice) { const r = roll(dice); hits = Math.max(1, r.total); life.push({ ...r, ...as }); }
      // Somebody who turns up mid-fight has their side's roll, or a roll of their own.
      if (fight && init === undefined) { const r = roll(initiative({ fields })); init = r.total; turn.push({ ...r, ...as }); }
      made.push({ id: uid(), name: n, letter, color: colour, side, fields: { ...fields, ...(side === 'foe' && counter && each ? full(hits) : {}) }, note: '', x: 0, y: 0, ...(pic ? { pic } : {}), ...(fight ? { init } : {}) });
    }
    fresh = life.length ? made.map((a) => a.id) : [];
    void app.throwDice(...[{ parts: life, say: `${counter?.label}: ${life.map((r) => r.total).join(', ')}` }, { parts: turn, say: 'Initiative' }].filter((t) => t.parts.length));
    app.edit((d) => { d.actors.push(...made); }, 'add-actors');
    const at = spots(side, made.length);
    made.forEach((a, i) => app.place(a.id, at[i]!, undefined, 'add-actors', true));
    app.endGroup(); if (count === 1) { open = made[0]!.id; app.actorId = made[0]!.id; app.selected = []; app.tool = 'select'; if (side === 'party') setTimeout(() => { const el = document.getElementById(`who-${made[0]!.id}`) as HTMLInputElement | null; el?.focus(); el?.select(); }, 30); }
  }
  /** Puts a picture on one token, and offers it to the rest of its kind. */
  async function picture(input: HTMLInputElement) {
    const f = input.files?.[0], id = picFor; input.value = '';
    if (!f) return;
    let pic: string;
    try { pic = await tokenPicture(f); } catch { app.say('That picture could not be read.'); return; }
    const a = app.doc.actors.find((x) => x.id === id); if (!a) return;
    set(id, (x) => { x.pic = pic; });
    const kin = app.doc.actors.filter((x) => x.side === a.side && x.id !== id && kindOf(x.name) === kindOf(a.name)).map((x) => x.id);
    if (kin.length) app.say(`${a.name} has a picture.`, { label: `Use it for all ${kin.length + 1}`, run: () => app.edit((d) => { for (const x of d.actors) if (kin.includes(x.id)) x.pic = pic; }) });
  }
  const full = (n: number) => ({ [counter!.id]: `${n}/${n}` });
  /** A new name brings new letters, unless they were typed by hand. */
  function rename(a: Actor, v: string) {
    if (!v || v === a.name) return;
    const taken = app.doc.actors.filter((x) => x.id !== a.id).map((x) => x.letter), num = /(\d+)$/.exec(v)?.[1] ?? '', first = v[0]!.toUpperCase(), two = first + (v[1] ?? '');
    set(a.id, (x) => { x.name = v; if (!x.ownLetter) x.letter = [first + num, two].find((l) => !taken.includes(l)) ?? nextLetter(taken); });
  }
  /** The dice somebody rolls for initiative: their own field for it, or a d6. */
  const initiative = (a: { fields: Record<string, string> }) => parsePool(a.fields[app.doc.fields.find((x) => /init/i.test(x.label))?.id ?? ''] ?? '') ?? D6;
  /** Both sides throw at once, again until they differ. Only the last throw counts, but every one is shown. */
  function sides(): { throws: Throw[]; text: string; set: (d: Draft<Campaign>) => void } {
    const all = rollSides(), { party: p, foe: f } = all[all.length - 1]!, first = p.total > f.total ? 'party' as const : 'foe' as const;
    const goes = first === 'party' ? 'The party goes first.' : 'The foes go first.';
    return {
      throws: all.map((t, i) => ({ parts: [{ ...t.party, who: 'Party', tag: 'Party', colour: COLOURS[3] }, { ...t.foe, who: 'Foes', tag: 'Foes', colour: COLOURS[0] }], say: i < all.length - 1 ? 'A tie. Both roll again.' : goes })),
      text: `${all.slice(0, -1).map((t) => `Tied at ${t.party.total}. `).join('')}Party ${p.total}, foes ${f.total}. ${goes}`,
      set: (d) => { for (const a of d.actors) if (a.mapId === d.mapId) a.init = a.side === 'party' ? p.total : f.total; d.fight!.first = first; },
    };
  }
  function start(mode: 'side' | 'each') {
    if (mode === 'side') {
      const s = sides();
      app.edit((d) => { d.fight = { mode, round: 1, turn: 0 }; s.set(d); });
      void app.throwDice(...s.throws); app.log('fight', 'Initiative', s.text); return;
    }
    const parts = app.here.map((a) => ({ ...roll(initiative(a)), who: a.name, tag: a.letter, colour: a.color, id: a.id }));
    app.edit((d) => {
      for (const p of parts) d.actors.find((a) => a.id === p.id)!.init = p.total;
      d.fight = { mode, round: 1, turn: 0, who: turnOrder(d as Campaign).find((a) => !a.down)?.id };
    });
    parts.sort((a, b) => b.total - a.total);
    void app.throwDice({ parts, say: 'Initiative' }); app.log('fight', 'Initiative', parts.map((p) => `${p.who} ${p.total}`).join(', '));
  }
  /** On to the next one standing; past the end a new round begins. */
  function advance(d: Draft<Campaign>) {
    const f = d.fight!, all = turnOrder(d as Campaign), at = all.findIndex((a) => a.id === f.who);
    for (let i = 1; i <= all.length; i++) { const n = at + i, a = all[n % all.length]!; if (!a.down) { if (n >= all.length) f.round++; f.who = a.id; return; } }
  }
  function next() {
    const f = fight!;
    if (f.mode === 'side' && f.turn >= 1) {
      const s = sides();
      app.edit((d) => { d.fight!.turn = 0; d.fight!.round++; s.set(d); });
      void app.throwDice(...s.throws); app.log('fight', `Round ${app.doc.fight!.round}`, s.text); return;
    }
    app.edit((d) => { if (f.mode === 'side') d.fight!.turn++; else advance(d); });
    const a = app.doc.actors.find((x) => x.id === nowId); if (a) app.lookAt(a.x, a.y);
  }
  function end() { const r = fight!.round; app.edit((d) => { delete d.fight; for (const a of d.actors) delete a.init; }); app.log('fight', 'The fight ends', `After ${r} ${r === 1 ? 'round' : 'rounds'}.`); }
  function bump(a: Actor, id: string, by: number) { const [now, max] = (a.fields[id] ?? '0').split('/'); set(a.id, (x) => { x.fields[id] = `${(+now! || 0) + by}${max !== undefined ? `/${max}` : ''}`; fell(x, id); }, `bump-${a.id}`); }
  /** The first counter is what keeps somebody up: at nothing they go down, above it they are up again. */
  const fell = (x: Actor, id: string) => { if (id === counter?.id) { const n = parseInt(x.fields[id] ?? '', 10); if (!isNaN(n)) x.down = n <= 0; } };
  function rollField(a: Actor, label: string, text: string) { const p = parsePool(text); if (p) app.rollPool(p, `${a.name}, ${label}`); else app.say(`“${text}” is not dice. Try d20+1.`); }
  function remove(a: Actor) { app.edit((d) => { if (d.fight?.who === a.id) advance(d); d.actors = d.actors.filter((x) => x.id !== a.id); }); if (app.actorId === a.id) app.actorId = ''; app.say(`${a.name} removed.`, { label: 'Undo', run: () => app.undo() }); }
</script>

{#snippet card(a: Actor)}
  <li class:open={open === a.id} class:now={a.id === nowId} class:down={a.down}>
    <div class="line"><button class="who" aria-expanded={open === a.id} onclick={() => { open = open === a.id ? '' : a.id; if (open && a.mapId === app.map.id) { app.tool = 'select'; app.selected = []; app.actorId = a.id; app.lookAt(a.x, a.y); } }}>
      <span class="disc" class:sq={a.side === 'foe'} style:background-color={a.color} style:border-color={a.color}>{#if a.pic}<img src={a.pic} alt="" />{:else}{a.letter}{/if}</span><span class="cut name">{a.name}</span></button>
      {#if fight?.mode === 'each' && a.init !== undefined && !hush}<span class="num dim small" title="Initiative">{a.init}</span>{/if}
      {#each app.doc.fields.filter((f) => f.type === 'counter').slice(0, 1) as f}<span class="hp num" title={f.label}><button class="icon tight" aria-label="{f.label} down for {a.name}" onclick={() => bump(a, f.id, -1)}><Icon name="minus" size={14} /></button><b>{hush && fresh.includes(a.id) ? '…' : a.fields[f.id] ?? '–'}</b><button class="icon tight" aria-label="{f.label} up for {a.name}" onclick={() => bump(a, f.id, 1)}><Icon name="plus" size={14} /></button></span>{/each}
    </div>
    {#if open === a.id}
      <div class="in">
        <div class="row"><input id="who-{a.id}" aria-label="Name" value={a.name} onchange={(e) => rename(a, e.currentTarget.value.trim())} /><input class="let" aria-label="Letters on the token" title="Letters on the token" maxlength="3" value={a.letter} onchange={(e) => { const v = e.currentTarget.value.trim(); if (v) set(a.id, (x) => { x.letter = v; x.ownLetter = true; }); }} /></div>
        <div class="fields">{#each app.doc.fields as f (f.id)}
          <label class="field"><span>{f.label}</span><span class="row tightrow"><input value={a.fields[f.id] ?? ''} onchange={(e) => { const v = e.currentTarget.value; set(a.id, (x) => { x.fields[f.id] = v; fell(x, f.id); }); }} />{#if f.type === 'roll'}<button class="icon" aria-label="Roll {f.label} for {a.name}" title="Roll it" onclick={() => rollField(a, f.label, a.fields[f.id] ?? '')}><Icon name="dice" /></button>{/if}</span></label>
        {/each}</div>
        <Notes value={a.note} label="Notes on {a.name}" placeholder="Gear, spells, wounds…" save={(v) => set(a.id, (x) => { x.note = v; }, `anote-${a.id}`)} />
        <div class="row"><button class="btn" onclick={() => { picFor = a.id; picker.click(); }}><Icon name="image" size={17} />{a.pic ? 'Change picture…' : 'Picture…'}</button>{#if a.pic}<button class="btn plain" onclick={() => set(a.id, (x) => { delete x.pic; })}>Remove picture</button>{/if}</div>
        <div class="row wrap"><span class="colours" role="group" aria-label="Colour">{#each COLOURS as c, i}<button class="col" aria-label="Colour {i + 1}" aria-pressed={a.color === c} style:background={c} onclick={() => set(a.id, (x) => { x.color = c; })}></button>{/each}</span>
          <label class="check"><input type="checkbox" checked={!!a.down} onchange={(e) => { const v = e.currentTarget.checked; set(a.id, (x) => { x.down = v; }); }} />Down</label></div>
        <div class="row">{#if a.mapId !== app.map.id}<button class="btn" onclick={() => { app.selected = []; app.tool = 'select'; app.place(a.id, spots(a.side, 1)[0]!); }}>Place on this map</button>{/if}<span class="grow"></span><button class="icon" title="Remove" aria-label="Remove {a.name}" onclick={() => remove(a)}><Icon name="trash" size={17} /></button></div>
      </div>
    {/if}
  </li>
{/snippet}

{#if fight}
  <section class="fight"><div class="row"><Icon name="swords" /><strong class="grow">Round {fight.round}{#if sideUp}: {sideUp === 'party' ? 'the party' : 'the foes'}{#if rolls}<span class="small dim rolls">Rolled: {rolls}</span>{/if}{:else if nowId}: {app.doc.actors.find((a) => a.id === nowId)?.name}{:else if hush}: rolling…{/if}</strong><button class="btn plain" onclick={end}>End</button><button class="btn main" disabled={hush} onclick={next}>Next</button></div></section>
{/if}
{#if fight?.mode === 'each'}<section><h3>In order</h3><ul>{#each order as a (a.id)}{@render card(a)}{/each}</ul></section>
{:else}
<section><div class="row"><h3 class="grow">Party</h3><button class="btn" onclick={() => add('party', 'New hero')}><Icon name="plus" size={16} />Character</button></div>
  <ul>{#each party as a (a.id)}{@render card(a)}{:else}<p class="empty">Nobody yet. Add a character and a token lands on the map.</p>{/each}</ul></section>
<section><div class="row"><h3 class="grow">Foes</h3>{#if foes.length > 1}<button class="btn plain small" onclick={() => { app.edit((d) => { d.actors = d.actors.filter((a) => a.side !== 'foe'); }); app.say('Foes cleared.', { label: 'Undo', run: () => app.undo() }); }}>Clear</button>{/if}</div>
  <ul>{#each foes as a (a.id)}{@render card(a)}{/each}</ul></section>
{/if}
<section>{#if fight?.mode === 'each'}<h3>Foes join in</h3>{/if}
  <form class="row" onsubmit={(e) => { e.preventDefault(); add('foe', foe.trim() || 'Goblin', Math.max(1, Math.min(20, many))); foe = ''; many = 1; }}><input class="many" type="number" min="1" max="20" aria-label="How many" bind:value={many} /><input aria-label="Kind of foe" placeholder="Goblin" bind:value={foe} />{#if counter}<input class="many" aria-label="{counter.label} each, a number or dice" title="{counter.label} each: a number, or dice such as 1d8" placeholder={counter.label} bind:value={hp} />{/if}<button class="btn">Add</button></form></section>
<input class="sr" type="file" accept="image/*" tabindex="-1" aria-hidden="true" data-testid="token-file" bind:this={picker} onchange={(e) => picture(e.currentTarget)} />
<div class="row wrap">
  {#if !fight}<Menu label="Start a fight" up>{#snippet button()}<Icon name="swords" size={17} />Start a fight{/snippet}{#snippet children(close)}<button class="btn plain two" onclick={() => { start('side'); close(); }}><strong>By side</strong><span class="small dim">One d6 for the party, one for the foes</span></button><button class="btn plain two" onclick={() => { start('each'); close(); }}><strong>One by one</strong><span class="small dim">Everyone on this map rolls initiative</span></button>{/snippet}</Menu>{/if}
  <button class="btn plain" onclick={() => (app.dialog = 'fields')}>Sheet fields…</button></div>

<style>
  section { display: grid; gap: 6px; } section + section { margin-top: 8px; } ul { list-style: none; } li { border-top: 1px solid var(--line); } li.open { background: var(--inset); margin: 0 -12px; padding: 0 12px; } li.now { box-shadow: inset 4px 0 var(--accent); margin: 0 -12px; padding: 0 12px; } li.down .name { text-decoration: line-through; opacity: .6; }
  .line { display: flex; align-items: center; gap: 6px; } .who { flex: 1; min-width: 0; display: flex; align-items: center; gap: 9px; border: 0; background: none; min-height: 44px; padding: 0; text-align: left; } .name { font-weight: 600; }
  .disc { width: 28px; height: 28px; border-radius: 50%; color: #fff; display: grid; place-items: center; font-size: .82rem; font-weight: 600; flex: none; } .disc.sq { border-radius: 5px; } .disc:has(img) { border: 2px solid; overflow: hidden; } .disc img { width: 100%; height: 100%; display: block; }
  .hp { display: inline-flex; align-items: center; } .hp b { min-width: 2.3rem; text-align: center; font-weight: 600; } .in { display: grid; gap: 9px; padding: 2px 0 12px; }
  .fields { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; } .tightrow { gap: 2px; } .let { width: 62px; text-align: center; } .many { width: 60px; }
  .colours { display: inline-flex; gap: 5px; } .col { width: 26px; height: 26px; border-radius: 50%; border: 2px solid var(--inset); } .col[aria-pressed='true'] { box-shadow: 0 0 0 2px var(--text); }
  .fight { background: var(--inset); margin: -12px -12px 0; padding: 10px 12px; border-bottom: 1px solid var(--line); } .two { display: grid; justify-items: start; padding: 6px 10px; height: auto; white-space: normal; text-align: left; font-weight: 400; gap: 0; justify-content: start; } .rolls { display: block; font-weight: 400; }
</style>
