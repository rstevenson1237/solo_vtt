<script lang="ts">
  // Acts out every throw in turn, whoever asked for it, and shows what came up once the dice lie still.
  import { untrack } from 'svelte';
  import { app } from '../lib/store.svelte';
  import { SIDES, type Part, type Throw } from '../lib/dice';
  import { diceBox } from '../lib/dicebox';
  import Icon from './Icon.svelte';
  let shown = $state.raw<Throw | null>(null), hide = 0;
  const wait = (ms: number) => new Promise<null>((ok) => setTimeout(ok, ms, null));
  const lone = $derived(shown && shown.parts.length === 1 && !shown.parts[0]!.who ? shown.parts[0]! : null);

  $effect(() => {
    const throws = app.throws;
    clearTimeout(hide); shown = null;
    if (!throws.length) return;
    let stale = false;
    const flat = untrack(() => !app.set.dice3d) || matchMedia('(prefers-reduced-motion: reduce)').matches;
    void (async () => {
      for (const [i, t] of throws.entries()) {
        // No dice in 3D, a slow download or a hidden tab must never hold up the result.
        if (!flat && t.parts.some((p) => p.dice.some((d) => SIDES.includes(d.sides)))) try {
          const box = await Promise.race([diceBox(), wait(4000)]);
          if (stale) return;
          shown = null;
          const ui = untrack(() => app.look.ui);
          if (box) await Promise.race([box.throwDice(t.parts, ui.accent!, ui['accent-text']!), wait(9000)]);
        } catch { /* no 3D here */ }
        if (stale) return;
        if (!flat || i === throws.length - 1) shown = t;
        if (!flat && i < throws.length - 1) await wait(1300);
        if (stale) return;
      }
      app.land();
      hide = window.setTimeout(() => (shown = null), 7000);
    })();
    return () => { stale = true; clearTimeout(hide); };
  });
  const names = $derived((app.action ? { success: 'SUCCESS', complication: 'COMPLICATION', failure: 'FAILURE' } : { success: 'Success', complication: 'At a cost', failure: 'Failure' }) as Record<string, string>);
</script>

{#snippet faces(r: Part)}{#each r.dice as d}<span class="face num" class:dropped={d.dropped}>{d.value}<small>d{d.sides}</small></span>{/each}{#if r.pool.bonus}<span class="num">{r.pool.bonus > 0 ? '+' : '−'} {Math.abs(r.pool.bonus)}</span>{/if}{/snippet}
{#if shown}
  <div class="result float pop" role="status" data-testid="result">
    {#if lone}
      <strong class="num total">{lone.title}</strong>
      <div class="grow"><span class="small dim">{lone.text}</span>
        <div class="row faces">{@render faces(lone)}</div>
        {#if lone.bands.some(Boolean)}<div class="row wrap">{#each lone.bands.filter(Boolean) as b}<span class="band {b}">{names[b]}</span>{/each}</div>{/if}
      </div>
    {:else}
      <div class="grow many">
        {#if shown.say}<p class="say">{shown.say}</p>{/if}
        <ul class:pair={shown.parts.length === 2}>{#each shown.parts as p}<li><span class="chip" style:background={p.colour ?? 'var(--text)'}></span><span class="cut who">{p.who}</span><b class="num">{p.title}</b>{#if p.dice.length > 1 || p.pool.bonus}<span class="row faces">{@render faces(p)}</span>{/if}</li>{/each}</ul>
      </div>
    {/if}
    <button class="icon tight" aria-label="Close result" onclick={() => (shown = null)}><Icon name="x" size={16} /></button>
  </div>
{/if}

<style>
  .result { display: flex; gap: 14px; align-items: center; padding: 10px 8px 10px 16px; min-width: 250px; max-width: min(520px, 100%); pointer-events: auto; }
  .total { font-size: 2.6rem; line-height: 1; font-weight: 600; max-width: 11rem; overflow-wrap: anywhere; } .faces { flex-wrap: wrap; gap: 4px; margin-top: 2px; }
  .face { border: 1px solid var(--line); background: var(--inset); border-radius: 4px; padding: 0 6px; font-weight: 600; } .face small { font-weight: 400; color: var(--dim); margin-left: 3px; } .dropped { opacity: .5; text-decoration: line-through; }
  .band { font-size: .85rem; font-weight: 600; margin-top: 4px; padding: 0 7px; border-radius: 4px; } .success { background: #bfe8cc; color: #174f2b; } .complication { background: #f0dfa8; color: #574205; } .failure { background: #f2b9bd; color: #6f1d25; }
  .many { display: grid; gap: 6px; } .say { font-weight: 600; max-height: 6rem; overflow: auto; }
  ul { list-style: none; display: flex; flex-wrap: wrap; gap: 4px 16px; max-height: 30vh; overflow: auto; } li { display: flex; align-items: center; gap: 6px; min-width: 0; } .chip { width: 11px; height: 11px; border-radius: 3px; flex: none; } .who { max-width: 11rem; } b { font-size: 1.15rem; } .pair b { font-size: 1.9rem; line-height: 1.1; } li .faces { margin: 0; }
</style>
