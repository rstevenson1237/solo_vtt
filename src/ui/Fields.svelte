<script lang="ts">
  import { app } from '../lib/store.svelte';
  import { RULES } from '../lib/content';
  import { rulesOf, setRules } from '../lib/rules';
  import { uid, type Field } from '../lib/model';
  import Dialog from './Dialog.svelte';
  import Icon from './Icon.svelte';
  const set = (id: string, f: (x: Field) => void) => app.edit((d) => f(d.fields.find((x) => x.id === id) as Field));
  const move = (i: number, by: number) => app.edit((d) => { const [f] = d.fields.splice(i, 1); d.fields.splice(i + by, 0, f!); });
</script>
<Dialog title="Sheet fields" wide close={() => (app.dialog = '')}>
  <p class="dim">What every character and foe has on its sheet. Any rules will do: the app keeps the numbers and never judges them.</p>
  <div class="row wrap"><span id="which-rules">Rules</span><div class="seg" role="group" aria-labelledby="which-rules">{#each RULES as r}<button aria-pressed={rulesOf(app.doc) === r} title={r.hint} onclick={() => app.edit((d) => setRules(d, r.id))}>{r.label}</button>{/each}</div><span class="small dim grow">Changing them swaps the fields below and keeps any you made.</span></div>
  <div class="t">{#each app.doc.fields as f, i (f.id)}
    <div class="f"><input aria-label="Label" value={f.label} onchange={(e) => { const v = e.currentTarget.value.trim(); if (v) set(f.id, (x) => { x.label = v; }); }} />
      <select aria-label="Kind of {f.label}" value={f.type} onchange={(e) => { const v = e.currentTarget.value as Field['type']; set(f.id, (x) => { x.type = v; }); }}><option value="counter">Counter, like HP</option><option value="number">Number</option><option value="roll">Dice to roll</option><option value="dice">Action Dice, like 2/3d6</option><option value="text">Words</option></select>
      <input aria-label="Starts as" placeholder="Starts as" value={f.start} onchange={(e) => { const v = e.currentTarget.value; set(f.id, (x) => { x.start = v; }); }} />
      <select aria-label="Who has {f.label}" value={f.on ?? ''} onchange={(e) => { const v = e.currentTarget.value; set(f.id, (x) => { if (v) x.on = v as Field['on']; else delete x.on; }); }}><option value="">Everybody</option><option value="party">Party</option><option value="foe">Foes</option></select>
      <span class="row"><button class="icon" aria-label="Move {f.label} up" disabled={!i} onclick={() => move(i, -1)}><Icon name="up" size={17} /></button><button class="icon" aria-label="Move {f.label} down" disabled={i === app.doc.fields.length - 1} onclick={() => move(i, 1)}><Icon name="down" size={17} /></button><button class="icon" aria-label="Remove {f.label}" onclick={() => app.edit((d) => { d.fields = d.fields.filter((x) => x.id !== f.id); })}><Icon name="trash" size={17} /></button></span></div>{/each}</div>
  <div class="row"><button class="btn" onclick={() => app.edit((d) => { d.fields.push({ id: uid(), label: 'New field', type: 'number', start: '' }); })}><Icon name="plus" size={16} />Field</button><span class="grow"></span><button class="btn main" onclick={() => (app.dialog = '')}>Done</button></div>
</Dialog>
<style>.t { display: grid; gap: 8px; } .f { display: grid; grid-template-columns: 1.2fr 1.2fr .7fr .9fr auto; gap: 8px; } .f .row { gap: 0; } @media (max-width: 620px) { .f { grid-template-columns: 1fr 1fr; padding-bottom: 8px; border-bottom: 1px solid var(--line); } }</style>
