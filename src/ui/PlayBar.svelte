<script lang="ts">
  // Dice and time, always in reach. Rolling options appear only once there are dice to roll.
  import { app } from '../lib/store.svelte';
  import { EDGES, edgesOf, emptyPool, fitting, SIDES } from '../lib/dice';
  import { dots, passingIn, unitOf, weatherNow, type Due } from '../lib/passing';
  import { isWide, TURN, uid, WATCH, DAY } from '../lib/model';
  import Icon from './Icon.svelte';
  import Menu from './Menu.svelte';
  import { warmDice } from '../lib/dicebox';
  const pool = $derived(app.pool), wide = $derived(isWide(app.map));
  const spot = $derived(app.spot), unit = $derived(app.action ? unitOf(app.doc) : wide ? 'watch' : 'turn'), pips = $derived(app.action ? dots(app.doc) : null);
  const now = $derived(spot && passingIn(app.doc, spot)), due = $derived(app.due), offered = $derived<Due[]>(spot?.rating === 'SAFE' ? ['Events'] : ['Weather', 'Encounter', 'Distance']), weather = $derived(spot ? weatherNow(app.doc, spot) : '');
  const SHAPE: Record<number, string> = { 4: '12,3 22,20 2,20', 6: '4,4 20,4 20,20 4,20', 8: '12,2 21,12 12,22 3,12', 10: '12,2 21,10 21,14 12,22 3,14 3,10', 12: '12,2 21.500,9 18,20 6,20 2.500,9', 20: '12,2 20.700,7 20.700,17 12,22 3.300,17 3.300,7', 100: '12,2 21,10 21,14 12,22 3,14 3,10' };
  const groups = $derived([...new Set(pool.dice)].sort((a, b) => a - b).map((s) => ({ s, n: pool.dice.filter((d) => d === s).length })));
  const add = (s: number) => { if (app.set.dice3d) warmDice(); if (pool.dice.length < 20) app.pool = fitting({ ...pool, dice: [...pool.dice, s] }); };
  const drop = (s: number) => { const i = pool.dice.lastIndexOf(s); app.pool = fitting({ ...pool, dice: pool.dice.filter((_, n) => n !== i) }); };
  export function rollNow() { if (!pool.dice.length) return; const p = pool; app.pool = emptyPool(); app.rollPool(p); }
  const timer = (id: string, f: (t: any) => void) => app.edit((d) => f(d.timers.find((t) => t.id === id)), `timer-${id}`);
</script>

<div class="play float" class:region={!!spot} role="toolbar" aria-label="Dice and time">
  {#if pool.dice.length}
    <div class="pool float pop">
      {#each groups as g}<button class="btn die" title="Take one away" aria-label="{g.n} d{g.s}, take one away" onclick={() => drop(g.s)}>{g.n}d{g.s === 100 ? '%' : g.s}<Icon name="x" size={13} /></button>{/each}
      <div class="seg" role="group" aria-label="Bonus"><button aria-label="Bonus down" onclick={() => (app.pool = { ...pool, bonus: pool.bonus - 1 })}><Icon name="minus" size={15} /></button><button class="num" title="Back to no bonus" aria-label="Bonus {pool.bonus}, reset" onclick={() => (app.pool = { ...pool, bonus: 0 })}>{pool.bonus < 0 ? '−' : '+'}{Math.abs(pool.bonus)}</button><button aria-label="Bonus up" onclick={() => (app.pool = { ...pool, bonus: pool.bonus + 1 })}><Icon name="plus" size={15} /></button></div>
      <div class="seg" role="group" aria-label="Dice that count">{#each edgesOf(pool) as v}<button aria-pressed={pool.edge === v} title={EDGES[v].hint} aria-label={EDGES[v].hint} onclick={() => (app.pool = { ...pool, edge: pool.edge === v ? '' : v })}>{EDGES[v].label}</button>{/each}</div>
      {#if pool.dice.length > 1}<div class="seg" role="group" aria-label="Read the dice">{#each [['sum', 'Sum', 'Add the dice together'], ['each', 'Ind', 'Read the dice one by one']] as [v, l, hint]}<button aria-pressed={pool.mode === v} title={hint} aria-label={hint} onclick={() => (app.pool = fitting({ ...pool, mode: v as any }))}>{l}</button>{/each}</div>{/if}
      <button class="icon" aria-label="Clear the dice" title="Clear" onclick={() => (app.pool = emptyPool())}><Icon name="x" /></button>
    </div>
  {/if}

  <div class="dice">
    {#each SIDES as s}<button class="d" title="Add a d{s === 100 ? '%' : s}. Double-click to roll it at once." aria-label="Add d{s}" data-testid="d{s}" onclick={() => add(s)} ondblclick={() => { drop(s); rollNow(); }}><svg viewBox="0 0 24 24" width="33" height="33" aria-hidden="true"><polygon points={SHAPE[s]} /><text x="12" y={s === 4 ? 17.500 : 15.500}>{s === 100 ? '%' : s}</text></svg></button>{/each}
    <button class="btn main roll" disabled={!pool.dice.length || app.throwing} onclick={rollNow} data-testid="roll">Roll</button>
  </div>
  <span class="sep"></span>
  <div class="time">
    {#each app.doc.timers.slice(0, 2) as t (t.id)}
      <button class="btn plain timer num" class:low={t.left <= 1} title="{t.name}: {t.left} {t.left === 1 ? 'turn' : 'turns'} left" onclick={() => (app.timersOpen = true)}><span class="cut">{t.name}</span><span class="short">{t.name.split(' ')[0]}</span> <b>{t.left}</b></button>
    {/each}
    <Menu label="Clock and timers" cls="btn plain" up right wide bind:open={app.timersOpen}>
      {#snippet button()}<Icon name="clock" size={18} /><span class="num">{app.clockText()}</span>{#if pips}<span class="pips" role="img" title={pips.label} aria-label={pips.label}>{#each { length: pips.of } as _, i}<i class:on={i <= pips.at}></i>{/each}</span>{/if}{/snippet}
      {#snippet children()}
        <div class="row wrap">{#each [['Turn', TURN], ['Hour', 60], ['Watch', WATCH], ['Day', DAY]] as [l, m]}<button class="btn" onclick={() => app.pass(m as number)}>+ {l}</button>{/each}</div>
        <p class="small dim">A turn is 10 minutes. Timers count in turns.</p>
        {#each app.doc.timers as t (t.id)}
          <div class="card">
            <div class="row"><input aria-label="Timer name" value={t.name} onchange={(e) => { const v = e.currentTarget.value.trim(); if (v) timer(t.id, (x) => (x.name = v)); }} /><button class="icon" aria-label="Remove {t.name}" title="Remove" onclick={() => app.edit((d) => { d.timers = d.timers.filter((x) => x.id !== t.id); })}><Icon name="trash" size={17} /></button></div>
            <div class="row small"><label class="row">Left <input class="n" type="number" min="0" value={t.left} onchange={(e) => { const v = Math.max(0, +e.currentTarget.value || 0); timer(t.id, (x) => (x.left = v)); }} /></label>
              <label class="row" title="0 means it runs once">Again every <input class="n" type="number" min="0" value={t.every} onchange={(e) => { const v = Math.max(0, +e.currentTarget.value || 0); timer(t.id, (x) => (x.every = v)); }} /></label></div>
            <label class="row small"><span style="white-space:nowrap">Then offer</span><select value={t.table ?? ''} onchange={(e) => { const v = e.currentTarget.value; timer(t.id, (x) => (x.table = v || undefined)); }}><option value="">nothing</option>{#each app.doc.tables as b}<option value={b.id}>{b.name}</option>{/each}</select></label>
            {#if t.table}<label class="row small">if a d6 rolls <input class="n" aria-label="Comes up on this or less on a d6" type="number" min="1" max="6" value={t.chance ?? 6} onchange={(e) => { const v = Math.max(1, Math.min(6, Math.round(+e.currentTarget.value) || 1)); timer(t.id, (x) => (x.chance = v)); }} /> or less</label>{/if}
          </div>
        {:else}<p class="empty">No timers. Add a torch and you will be told when it goes out.</p>{/each}
        <div class="row wrap"><button class="btn" onclick={() => app.edit((d) => { d.timers.push({ id: uid(), name: 'Torch', left: 6, every: 0 }); })}><Icon name="plus" size={16} />Torch</button>
          <button class="btn" onclick={() => app.edit((d) => { d.timers.push({ id: uid(), name: 'Lantern', left: 24, every: 0 }); })}><Icon name="plus" size={16} />Lantern</button>
          <button class="btn" onclick={() => app.edit((d) => { d.timers.push({ id: uid(), name: 'Encounter check', left: 2, every: 2, chance: 1, table: d.tables.find((t) => /wander|encounter/i.test(t.name))?.id }); })}><Icon name="plus" size={16} />Repeating check</button></div>
      {/snippet}
    </Menu>
    {#if spot && now}
      <Menu label={spot.rating === 'DANGEROUS' ? `Danger ${now.danger}` : spot.name} title="How things stand in {spot.name}" cls="btn plain" up right wide>
        {#snippet button()}{#if spot.rating === 'DANGEROUS'}<span class="num">Danger {now.danger}</span>{:else}<span class="cut where">{spot.name}</span>{/if}{/snippet}
        {#snippet children(close)}
          <div><strong>{spot.name}</strong> <span class="small dim">{spot.rating}, d{spot.die}</span></div>
          {#if now.last.title}<p><strong>{now.last.title}.</strong> {now.last.text}</p>{/if}
          {#if weather && !now.last.title.startsWith('Weather')}<p class="small dim">{weather}</p>{/if}
          {#if spot.rating === 'DANGEROUS'}{#if !now.last.text.startsWith('Danger') && !now.last.title.startsWith('Danger')}<p>{spot.rows[now.danger]}</p>{/if}
            <div class="row"><span class="small dim">Danger die</span><div class="seg" role="group" aria-label="Danger die">{#each [6, 5, 4, 3, 2, 1] as n}<button class="num" aria-pressed={n === now.danger} aria-label="Set Danger to {n}" onclick={() => app.setDanger(n)}>{n}</button>{/each}</div></div>
          {:else}<div class="row wrap">{#each offered as name}<button class="btn" disabled={app.throwing} onclick={() => { close(); void app.rollDue(name); }}>Roll {name}</button>{/each}</div>{/if}
        {/snippet}
      </Menu>
      {#if due}<button class="btn due" disabled={app.throwing} title="The {due} table is due" onclick={() => app.rollDue(due)}>Roll {due}</button>{/if}
    {/if}
    <button class="btn" title="Pass one {unit} (.)" disabled={!!spot && app.throwing} onclick={() => app.passOne()} data-testid="pass">+1 {unit}</button>
    {#if spot}<button class="btn main" disabled={app.throwing} title={spot.rating === 'SAFE' ? 'Roll the Difficulty die; no time passes' : `Roll the Difficulty die, and a ${unit} passes`} onclick={() => app.move()}>Move d{spot.die}</button>{/if}
  </div>
</div>

<style>
  .play { position: relative; display: flex; align-items: center; gap: 4px; padding: 5px 7px; max-width: 100%; }
  .dice, .time { display: flex; align-items: center; gap: 1px; min-width: 0; } .time { gap: 4px; }
  .d { border: 0; background: none; padding: 2px; border-radius: var(--r); min-height: var(--hit); display: grid; place-items: center; }
  .d:hover { background: var(--inset); } .d polygon { fill: var(--inset); stroke: var(--text); stroke-width: 1.3; stroke-linejoin: round; } .d:hover polygon { fill: var(--panel); stroke: var(--accent); }
  .d text { font: 600 8.500px var(--font); text-anchor: middle; fill: var(--text); }
  .roll { margin-left: 6px; }
  .timer { font-weight: 400; padding: 0 7px; max-width: 9.5rem; min-width: 0; } .timer b { font-weight: 700; } .timer.low { color: var(--accent); }
  .pool { position: absolute; left: 50%; bottom: calc(100% + 8px); translate: -50% 0; }
  .pool { display: flex; gap: 6px; padding: 6px; align-items: center; width: max-content; max-width: calc(100vw - 16px); }
  .die { padding: 0 8px; gap: 3px; }
  .card { border: 1px solid var(--line); border-radius: var(--r); padding: 8px; display: grid; gap: 6px; } .n { width: 64px; }
  @container (max-width: 790px) { .pool { flex-wrap: wrap; justify-content: center; max-width: calc(100cqw + 20px); gap: 4px; } .pool .seg button { padding-inline: 6px; } .play { flex-wrap: wrap; justify-content: center; row-gap: 0; } .play > .sep { display: none; } }
  .play.region { flex-direction: column; gap: 0; } .region > .sep { display: none; } .region .time { flex-wrap: wrap; justify-content: center; } .where { max-width: 9rem; } .due { border-color: var(--accent); color: var(--accent); }
  .pips { display: inline-flex; gap: 3px; margin-left: 2px; } .pips i { width: 6px; height: 6px; border-radius: 50%; border: 1px solid var(--dim); } .pips i.on { background: var(--text); border-color: var(--text); }
  .short { display: none; } @media (max-width: 1180px) { .timer .cut { display: none; } .short { display: inline; } }
  @media (max-width: 719px) {
    .play { flex-direction: column; border: 0; box-shadow: none; border-radius: 0; width: 100%; padding: 4px 8px; } .play > .sep { display: none; }
    .dice, .time { width: 100%; justify-content: space-between; }  .d { padding: 0; min-height: 40px; } .d svg { width: 30px; height: 30px; }
    .pool { flex-wrap: wrap; width: calc(100vw - 16px); justify-content: center; }
  }
</style>
