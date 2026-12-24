<script lang="ts">
  import { untrack } from 'svelte';
  import type { Draft } from 'immer';
  import { app } from '../lib/store.svelte';
  import { batchNames, COLOURS, kindOf, nextLetter, turnOrder, uid, type Actor, type Campaign, type Field, type Pt } from '../lib/model';
  import { bumped, declared, diceFields, diceText, fieldsFor, readDice, roundTurns, settle, startFields, turnAfter, vital, type Turn } from '../lib/rules';
  import { sheetsHere, tokenOf } from '../lib/sheets';
  import { takeSheetFiles, takeSheets } from '../lib/files';
  import { D6, parsePool, roll, rollSides, type Part, type Pool, type Throw } from '../lib/dice';
  import { warmDice } from '../lib/dicebox';
  import { dist } from '../lib/geo';
  import { tokenPicture } from '../lib/pictures';
  import { nearestFloor, standing } from '../lib/walk';
  import Icon from './Icon.svelte';
  import Menu from './Menu.svelte';
  import Notes from './Notes.svelte';
  if (app.set.dice3d) warmDice();
  let open = $state(''), openAt = $state(0), many = $state(1), foe = $state(''), hp = $state(''), picker: HTMLInputElement, picFor = '', fresh = $state.raw<string[]>([]);
  const action = $derived(app.action);
  /** Shown as numbered dots, as on the Party page's sheet. */
  const DOTTED = ['level', 'wounds', 'madness', 'luck'];
  /** While initiative is in the air the panel keeps quiet about who goes first. */
  const fight = $derived(app.doc.fight), hush = $derived(app.throwing), party = $derived(app.doc.actors.filter((a) => a.side === 'party')), foes = $derived(app.doc.actors.filter((a) => a.side === 'foe'));
  const order = $derived<Partial<Turn>[] & { a: Actor }[]>(fight?.mode !== 'each' ? [] : hush || fight.declaring ? app.here.map((a) => ({ a })) : action ? [...roundTurns(app.doc), ...app.here.filter((a) => a.init === undefined).map((a) => ({ a }))] : turnOrder(app.doc).map((a) => ({ a }))), counter = $derived(vital(app.doc.fields, 'foe'));
  /** Encounter Initiative: everybody declares a die, all roll at once, and the round runs from the highest roll down. */
  const declaring = $derived(!!fight?.declaring);
  let edge = $state<Record<string, Pool['edge']>>({}), sheetPicker: HTMLInputElement;
  const lineField = (a: Actor) => (fight && declared(app.doc.fields, a)) || vital(app.doc.fields, a.side);
  /** Sheets the Party page keeps in this browser, looked up when the menu opens. */
  let sheets = $state.raw<ReturnType<typeof sheetsHere>>([]);
  let bringing = $state(false);
  $effect(() => { if (bringing) try { sheets = sheetsHere(localStorage); } catch { sheets = []; } });
  const rolls = $derived(hush || fight?.mode !== 'side' ? '' : (['party', 'foe'] as const).map((s) => { const n = app.here.find((a) => a.side === s)?.init; return n === undefined ? '' : `${s === 'party' ? 'party' : 'foes'} ${n}`; }).filter(Boolean).join(', '));
  const sideUp = $derived(hush || !fight || fight.mode !== 'side' ? '' : fight.turn === 0 ? fight.first : fight.first === 'party' ? 'foe' : 'party');
  const nowId = $derived(!hush && fight?.mode === 'each' ? (fight.who ?? '') : '');
  const set = (id: string, f: (a: Actor) => void, group = '') => app.edit((d) => f(d.actors.find((a) => a.id === id) as Actor), group);
  $effect(() => { if (app.actorId && untrack(() => open) !== app.actorId) { open = app.actorId; openAt = 0; } });
  /** Where newcomers turn up: heroes by the party, foes a few steps off, always on floor that has been found. */
  function spots(side: 'party' | 'foe', n: number): Pt[] {
    const v = app.view, lead = app.here.find((a) => a.side === 'party'), mid: Pt = [(app.size.w / 2 - v.x) / v.k, (app.size.h / 2 - v.y) / v.k];
    const from = nearestFloor(app.map, lead ? [lead.x, lead.y] : mid);
    if (app.map.kind === 'hex') { const next = lead && side === 'foe' ? [from[0] + 1.5, from[1] + Math.sqrt(3) / 2] as Pt : from, near = app.here.filter((a) => dist([a.x, a.y], next) < 1).length; return standing(app.map, next, near + n, []).slice(-n); }
    return standing(app.map, from, n, app.here.map((a) => [a.x, a.y] as Pt), { far: side === 'foe' && lead ? 3 : 0, seenOnly: true });
  }
  function add(side: 'party' | 'foe', name: string, count = 1) {
    const all = app.doc.actors, fields = startFields(app.doc.fields, side);
    const letters = all.map((a) => a.letter), made: Actor[] = [], colour = side === 'foe' ? COLOURS[0]! : COLOURS.slice(1).find((c) => !all.some((a) => a.color === c)) ?? COLOURS[1]!;
    const each = hp.trim(), pool = counter?.type === 'dice' ? readDice(each) : null, dice = pool ? null : parsePool(each), life: Part[] = [], turn: Part[] = [], pic = all.find((a) => a.side === side && a.pic && kindOf(a.name) === kindOf(name))?.pic;
    const sideHas = fight?.mode === 'side' ? app.here.find((a) => a.side === side)?.init : undefined;
    for (const n of batchNames(name, count, all.map((a) => a.name))) {
      const num = /(\d+)$/.exec(n)?.[1] ?? '', first = name[0]!.toUpperCase(), want = side === 'foe' ? first + num : first;
      const letter = letters.includes(want) ? nextLetter(letters) : want; letters.push(letter);
      const as = { who: n, tag: letter, colour };
      let hits = +each || 1, init = sideHas;
      if (side === 'foe' && counter && dice) { const r = roll(dice); hits = Math.max(1, r.total); life.push({ ...r, ...as }); }
      // Somebody who turns up mid-fight has their side's roll, or a roll of their own.
      if (fight && !action && init === undefined) { const r = roll(initiative({ fields })); init = r.total; turn.push({ ...r, ...as }); }
      made.push({ id: uid(), name: n, letter, color: colour, side, fields: { ...fields, ...(side !== 'foe' || !counter || !each ? {} : counter.type === 'dice' ? (pool ? { [counter.id]: diceText(pool) } : {}) : full(hits)) }, note: '', x: 0, y: 0, ...(pic ? { pic } : {}), ...(fight && init !== undefined ? { init } : {}) });
    }
    if (side === 'foe' && counter?.type === 'dice' && each && !pool) app.say(`“${each}” is not Action Dice, so each has ${counter.start.split('/').pop()}. Try 4d6+1.`);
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
  /** Lays the dice of the last round aside so everybody can declare again. */
  const lay = (d: Draft<Campaign>) => { for (const a of d.actors) { delete a.init; delete a.rolls; } delete d.fight!.who; delete d.fight!.nth; d.fight!.declaring = true; };
  function encounter() { app.edit((d) => { d.fight = { mode: 'each', round: 1, turn: 0 }; lay(d); }); }
  function rollRound() {
    const parts: (Part & { id: string; best: number; each: number[] })[] = [], out: string[] = [];
    for (const a of app.here) {
      if (a.down) continue;
      const f = declared(app.doc.fields, a), d = readDice(a.fields[f?.id ?? '']);
      if (!d?.ready) { out.push(a.name); continue; }
      // A creature with Multiple Attack rolls several of its dice, each an action of its own with its own die to lose.
      const many = a.side === 'foe' ? Math.min(d.ready, Math.max(1, parseInt(a.fields.ma ?? '', 10) || 1)) : 1;
      const r = roll({ dice: Array(many).fill(d.sides), bonus: d.bonus, mode: 'each', edge: edge[a.id] ?? '' }), each = r.dice.filter((x) => !x.dropped).map((x) => x.value + d.bonus).sort((x, y) => y - x);
      parts.push({ ...r, bands: [], who: a.name, tag: a.letter, colour: a.color, id: a.id, best: each[0]!, each });
    }
    if (!parts.length) { app.say('Nobody here has dice ready to roll.'); return; }
    const n = app.doc.fight!.round; edge = {};
    app.edit((d) => {
      for (const p of parts) { const a = d.actors.find((x) => x.id === p.id)!; a.init = p.best; if (p.each.length > 1) a.rolls = p.each; }
      delete d.fight!.declaring; const [top] = roundTurns(d as Campaign); d.fight!.who = top!.a.id;
    });
    parts.sort((a, b) => b.best - a.best);
    void app.throwDice({ parts, say: `Round ${n}` });
    app.log('fight', `Round ${n}`, `${parts.map((p) => `${p.who} ${p.each.join(' and ')}`).join(', ')}.${out.length ? ` No dice: ${out.join(', ')}.` : ''}`);
  }
  /** Hands the round to a roll, or lets everybody declare again when none is left. */
  function pass(d: Draft<Campaign>, then?: Turn) {
    const f = d.fight!; delete f.nth;
    if (then) { f.who = then.a.id; if (then.nth) f.nth = then.nth; } else { f.round++; lay(d); }
  }
  function nextDown() {
    const then = turnAfter(app.doc);
    app.edit((d) => pass(d, then));
    if (then) app.lookAt(then.a.x, then.a.y);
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
    if (action && f.mode === 'each') { if (f.declaring) rollRound(); else nextDown(); return; }
    if (f.mode === 'side' && f.turn >= 1) {
      const s = sides();
      app.edit((d) => { d.fight!.turn = 0; d.fight!.round++; s.set(d); });
      void app.throwDice(...s.throws); app.log('fight', `Round ${app.doc.fight!.round}`, s.text); return;
    }
    app.edit((d) => { if (f.mode === 'side') d.fight!.turn++; else advance(d); });
    const a = app.doc.actors.find((x) => x.id === nowId); if (a) app.lookAt(a.x, a.y);
  }
  function end() { const r = fight!.round; app.edit((d) => { delete d.fight; for (const a of d.actors) { delete a.init; delete a.rolls; } }); app.log('fight', 'The fight ends', `After ${r} ${r === 1 ? 'round' : 'rounds'}.`); }
  function bump(a: Actor, id: string, by: number) { const f = app.doc.fields.find((x) => x.id === id)!; set(a.id, (x) => { x.fields[id] = bumped(f, x.fields[id] ?? '', by); fell(x, id); }, `bump-${a.id}-${id}`); }
  const fell = (x: Actor, id: string) => settle(app.doc, x, id);
  function rollField(a: Actor, label: string, text: string) { const p = parsePool(text); if (p) app.rollPool(p, `${a.name}, ${label}`); else app.say(`“${text}” is not dice. Try d20+1.`); }
  function remove(a: Actor) { app.edit((d) => { if (d.fight?.who === a.id) { if (!action) advance(d); else pass(d, turnAfter(app.doc, a.id)); } d.actors = d.actors.filter((x) => x.id !== a.id); }); if (app.actorId === a.id) app.actorId = ''; app.say(`${a.name} removed.`, { label: 'Undo', run: () => app.undo() }); }
</script>

{#snippet dots(f: Field, a: Actor, n: number, value: number, most: number, put: (v: number) => void)}
  <span class="dots" role="group" aria-label="{f.label} of {a.name}, {value} of {most}">{#each { length: n } as _, i}<button class="num" class:past={i >= most} aria-pressed={i < value} aria-label="{f.label} {i + 1}" onclick={() => put(i + 1 === value ? i : i + 1)}>{i + 1}</button>{/each}</span>
{/snippet}
{#snippet card(a: Actor, nth = 0, roll = a.init)}{@const shown = open === a.id && nth === openAt}
  <li class:open={shown} class:now={a.id === nowId && nth === (fight?.nth ?? 0)} class:down={a.down}>
    <div class="line"><button class="who" aria-expanded={shown} onclick={() => { open = shown ? '' : a.id; openAt = nth; if (open && a.mapId === app.map.id) { app.tool = 'select'; app.selected = []; app.actorId = a.id; app.lookAt(a.x, a.y); } }}>
      <span class="disc" class:sq={a.side === 'foe'} style:background-color={a.color} style:border-color={a.color}>{#if a.pic}<img src={a.pic} alt="" />{:else}{a.letter}{/if}</span><span class="cut name">{a.name}</span></button>
      {#if fight?.mode === 'each' && a.init !== undefined && !hush}<span class="num dim small" title={action ? 'Rolled' : 'Initiative'}>{roll}</span>{/if}
      {#each [lineField(a)].filter((f) => !!f) as f}<span class="hp num" title={f.label}><button class="icon tight" aria-label="{f.label} down for {a.name}" onclick={() => bump(a, f.id, -1)}><Icon name="minus" size={14} /></button><b>{hush && fresh.includes(a.id) ? '…' : a.fields[f.id] ?? '–'}</b><button class="icon tight" aria-label="{f.label} up for {a.name}" onclick={() => bump(a, f.id, 1)}><Icon name="plus" size={14} /></button></span>{/each}
    </div>
    {#if action && fight && !hush && !a.down}<div class="row declare small">
      {#if declaring}{#if diceFields(app.doc.fields, a.side).length > 1}<select aria-label="Die {a.name} declares" value={declared(app.doc.fields, a)?.id} onchange={(e) => { const v = e.currentTarget.value; set(a.id, (x) => { x.die = v; }); }}>{#each diceFields(app.doc.fields, a.side) as f}<option value={f.id}>{f.label} {a.fields[f.id]}</option>{/each}</select>{/if}
        <select aria-label="How {a.name} rolls" value={edge[a.id] ?? ''} onchange={(e) => { edge[a.id] = e.currentTarget.value as Pool['edge']; }}><option value="">Normal roll</option><option value="adv">Advantage</option><option value="dis">Disadvantage</option></select>
      {:else}<span class="dim">{declared(app.doc.fields, a)?.label}{a.init === undefined ? ', not rolled' : a.rolls ? `, roll ${nth + 1} of ${a.rolls.length}` : ''}</span>{/if}
      {#if a.fields.armor && !/^none$/i.test(a.fields.armor)}<span class="dim">{a.fields.armor} armor</span>{/if}</div>{/if}
    {#if shown}
      <div class="in">
        <div class="row"><input id="who-{a.id}" aria-label="Name" value={a.name} onchange={(e) => rename(a, e.currentTarget.value.trim())} /><input class="let" aria-label="Letters on the token" title="Letters on the token" maxlength="3" value={a.letter} onchange={(e) => { const v = e.currentTarget.value.trim(); if (v) set(a.id, (x) => { x.letter = v; x.ownLetter = true; }); }} /></div>
        <div class="fields">{#each fieldsFor(app.doc.fields, a.side) as f (f.id)}{@const d = f.type === 'dice' ? readDice(a.fields[f.id]) : null}
          {#if f.type === 'dice'}<div class="row tightrow whole"><span class="dlabel">{f.label}</span>
            {#if d && d.all <= 6}{@render dots(f, a, d.all, d.ready, d.all, (v) => bump(a, f.id, v - d.ready))}
            {:else}<button class="icon" aria-label="Lose a {f.label} die for {a.name}" title="Lose a die" onclick={() => bump(a, f.id, -1)}><Icon name="minus" size={16} /></button><button class="icon" aria-label="Recover a {f.label} die for {a.name}" title="Recover a die" onclick={() => bump(a, f.id, 1)}><Icon name="plus" size={16} /></button>{/if}<span class="grow"></span>
            <input class="pool" aria-label="{f.label} dice of {a.name}" value={a.fields[f.id] ?? ''} title="Ready of all, then the die: 2/3d6" onchange={(e) => { const v = e.currentTarget.value.trim(), n = readDice(v); if (!n) { app.say(`“${v}” is not Action Dice. Try 2/3d6.`); e.currentTarget.value = a.fields[f.id] ?? ''; return; } set(a.id, (x) => { x.fields[f.id] = diceText(n); fell(x, f.id); }); }} />
            <button class="icon" aria-label="Roll {f.label} for {a.name}" title="Roll one" onclick={() => { void app.rollAction(a, f.id, edge[a.id] ?? ''); edge[a.id] = ''; }}><Icon name="dice" /></button></div>
            {#if f.id === diceFields(app.doc.fields, a.side).at(-1)?.id}<div class="row wrap whole">{#if !fight}<div class="seg small" role="group" aria-label="Next roll for {a.name}">{#each [['adv', 'Advantage'], ['dis', 'Disadvantage']] as [v, l]}<button aria-pressed={edge[a.id] === v} onclick={() => { edge[a.id] = edge[a.id] === v ? '' : (v as Pool['edge']); }}>{l}</button>{/each}</div>{/if}<button class="btn plain small" title="Every Action Die is ready again" onclick={() => { app.readyAll(a.id); set(a.id, (x) => { const v = vital(app.doc.fields, x.side); if (v) fell(x, v.id); }); }}>Ready all</button></div>{/if}
          {:else if action && a.side === 'party' && DOTTED.includes(f.id)}{@const [now, most] = (a.fields[f.id] ?? '').split('/').map(Number)}
          <div class="row tightrow whole"><span class="dlabel">{f.label}</span>{@render dots(f, a, 9, now || 0, most ?? 9, (v) => set(a.id, (x) => { x.fields[f.id] = f.id === 'level' ? String(Math.max(1, v)) : `${v}/${most ?? ''}`; fell(x, f.id); }))}</div>
          {:else}<label class="field" class:whole={action && f.type === 'text' && f.id !== 'armor'}><span>{f.label}</span><span class="row tightrow"><input value={a.fields[f.id] ?? ''} onchange={(e) => { const v = e.currentTarget.value; set(a.id, (x) => { x.fields[f.id] = v; fell(x, f.id); }); }} />{#if f.type === 'roll'}<button class="icon" aria-label="Roll {f.label} for {a.name}" title="Roll it" onclick={() => rollField(a, f.label, a.fields[f.id] ?? '')}><Icon name="dice" /></button>{/if}</span></label>{/if}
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
  <section class="fight"><div class="row"><Icon name="swords" /><strong class="grow">Round {fight.round}{#if sideUp}: {sideUp === 'party' ? 'the party' : 'the foes'}{#if rolls}<span class="small dim rolls">Rolled: {rolls}</span>{/if}{:else if nowId}: {app.doc.actors.find((a) => a.id === nowId)?.name}{:else if hush}: rolling…{:else if declaring}: declare{/if}</strong><button class="btn plain" onclick={end}>End</button><button class="btn main" disabled={hush} onclick={next}>{declaring ? 'Roll' : 'Next'}</button></div>
    {#if action && !hush}<p class="small dim">{declaring ? 'Choose the die each one uses, then all roll at once.' : 'Highest first. In a clash the lower roll loses its die, and a tie costs both.'}</p>{/if}</section>
{/if}
{#if fight?.mode === 'each'}<section><h3>{declaring ? 'Who is fighting' : 'In order'}</h3><ul>{#each order as t (`${t.a.id}-${t.nth ?? 0}`)}{@render card(t.a, t.nth, t.roll)}{/each}</ul></section>
{:else}
<section><div class="row"><h3 class="grow">Party</h3>{#if action}<Menu label="Bring in a character" title="From setting_builder's Party page" cls="btn plain" right bind:open={bringing}>{#snippet button()}Bring in…{/snippet}{#snippet children(close)}<span class="small dim">From the Party page</span>{#each sheets as s}<button class="btn plain two" onclick={() => { takeSheets([s]); close(); }}><strong>{s.name}</strong><span class="small dim">{tokenOf(app.doc.actors, s) ? 'Bring up to date' : `Level ${s.fields.level}`}</span></button>{/each}{#if sheets.length > 1}<button class="btn plain" onclick={() => { takeSheets(sheets); close(); }}>All of them</button>{/if}<button class="btn plain" onclick={() => { sheetPicker.click(); close(); }}>An exported character…</button>{/snippet}</Menu>{/if}<button class="btn" onclick={() => add('party', 'New hero')}><Icon name="plus" size={16} />Character</button></div>
  <ul>{#each party as a (a.id)}{@render card(a)}{:else}<p class="empty">Nobody yet. Add a character and a token lands on the map.</p>{/each}</ul></section>
<section><div class="row"><h3 class="grow">Foes</h3>{#if foes.length > 1}<button class="btn plain small" onclick={() => { app.edit((d) => { d.actors = d.actors.filter((a) => a.side !== 'foe'); }); app.say('Foes cleared.', { label: 'Undo', run: () => app.undo() }); }}>Clear</button>{/if}</div>
  <ul>{#each foes as a (a.id)}{@render card(a)}{/each}</ul></section>
{/if}
<section>{#if fight?.mode === 'each'}<h3>Foes join in</h3>{/if}
  <form class="row" onsubmit={(e) => { e.preventDefault(); add('foe', foe.trim() || 'Goblin', Math.max(1, Math.min(20, many))); foe = ''; many = 1; }}><input class="many" type="number" min="1" max="20" aria-label="How many" bind:value={many} /><input aria-label="Kind of foe" placeholder="Goblin" bind:value={foe} />{#if counter}<input class={counter.type === 'dice' ? 'each' : 'many'} aria-label="{counter.label} each, a number or dice" title={counter.type === 'dice' ? 'Action Dice each, such as 4d6+1' : `${counter.label} each: a number, or dice such as 1d8`} placeholder={counter.type === 'dice' ? '1d6' : counter.label} bind:value={hp} />{/if}<button class="btn">Add</button></form></section>
<input class="sr" type="file" multiple accept=".json" tabindex="-1" aria-hidden="true" data-testid="sheet-file" bind:this={sheetPicker} onchange={(e) => takeSheetFiles(e.currentTarget)} />
<input class="sr" type="file" accept="image/*" tabindex="-1" aria-hidden="true" data-testid="token-file" bind:this={picker} onchange={(e) => picture(e.currentTarget)} />
<div class="row wrap">
  {#if !fight && action}<button class="btn" title="Encounter Initiative: everybody declares a die and all roll at once" disabled={!app.here.length} onclick={encounter}><Icon name="swords" size={17} />Start a fight</button>{:else if !fight}<Menu label="Start a fight" up>{#snippet button()}<Icon name="swords" size={17} />Start a fight{/snippet}{#snippet children(close)}<button class="btn plain two" onclick={() => { start('side'); close(); }}><strong>By side</strong><span class="small dim">One d6 for the party, one for the foes</span></button><button class="btn plain two" onclick={() => { start('each'); close(); }}><strong>One by one</strong><span class="small dim">Everyone on this map rolls initiative</span></button>{/snippet}</Menu>{/if}
  <button class="btn plain" onclick={() => (app.dialog = 'fields')}>Sheet fields…</button></div>

<style>
  section { display: grid; gap: 6px; } section + section { margin-top: 8px; } ul { list-style: none; } li { border-top: 1px solid var(--line); } li.open { background: var(--inset); margin: 0 -12px; padding: 0 12px; } li.now { box-shadow: inset 4px 0 var(--accent); margin: 0 -12px; padding: 0 12px; } li.down .name { text-decoration: line-through; opacity: .6; }
  .line { display: flex; align-items: center; gap: 6px; } .who { flex: 1; min-width: 0; display: flex; align-items: center; gap: 9px; border: 0; background: none; min-height: 44px; padding: 0; text-align: left; } .name { font-weight: 600; }
  .disc { width: 28px; height: 28px; border-radius: 50%; color: #fff; display: grid; place-items: center; font-size: .82rem; font-weight: 600; flex: none; } .disc.sq { border-radius: 5px; } .disc:has(img) { border: 2px solid; overflow: hidden; } .disc img { width: 100%; height: 100%; display: block; }
  .hp { display: inline-flex; align-items: center; } .hp b { min-width: 2.3rem; text-align: center; font-weight: 600; } .in { display: grid; gap: 9px; padding: 2px 0 12px; }
  .declare { padding: 0 0 8px 37px; flex-wrap: wrap; } .declare select { min-height: 30px; padding: 2px 6px; width: auto; }
  .whole { grid-column: 1 / -1; } .dlabel { width: 4.9rem; flex: none; font-size: .87rem; color: var(--dim); } input.pool { width: 5.4rem; flex: none; text-align: center; padding-inline: 4px; }
  .dots { display: inline-flex; gap: 2px; min-width: 0; } .dots button { width: 24px; height: 24px; flex: none; padding: 0; border-radius: 50%; border: 1px solid var(--text); background: none; font-size: .78rem; line-height: 1; } .dots [aria-pressed='true'] { background: var(--text); color: var(--panel); } .dots .past { border-style: dashed; } .dots .past:not([aria-pressed='true']) { color: var(--dim); border-color: var(--dim); }
  .each { width: 74px; }
  .fields { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; } .tightrow { gap: 2px; } .let { width: 62px; text-align: center; } .many { width: 60px; }
  .colours { display: inline-flex; gap: 5px; } .col { width: 26px; height: 26px; border-radius: 50%; border: 2px solid var(--inset); } .col[aria-pressed='true'] { box-shadow: 0 0 0 2px var(--text); }
  .fight { background: var(--inset); margin: -12px -12px 0; padding: 10px 12px; border-bottom: 1px solid var(--line); } .two { display: grid; justify-items: start; padding: 6px 10px; height: auto; white-space: normal; text-align: left; font-weight: 400; gap: 0; justify-content: start; } .rolls { display: block; font-weight: 400; }
</style>
