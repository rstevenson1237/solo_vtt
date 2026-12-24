<script lang="ts">
  import { app } from '../lib/store.svelte';
  import { readTable, tableText } from '../lib/dice';
  import { uid } from '../lib/model';
  import Icon from './Icon.svelte';
  import { warmDice } from '../lib/dicebox';
  if (app.set.dice3d) warmDice();
  let editing = $state(''), last = $state<Record<string, string>>({}), picker: HTMLInputElement;
  const set = (id: string, f: (t: any) => void) => app.edit((d) => f(d.tables.find((t) => t.id === id)), `table-${id}`);
  function add() { const id = uid(); app.edit((d) => { d.tables.push({ id, name: 'New table', rows: [] }); }); editing = id; }
  async function take(e: Event) {
    const input = e.currentTarget as HTMLInputElement, files = [...(input.files ?? [])]; input.value = '';
    for (const f of files) try { const t = readTable(await f.text(), f.name.replace(/\.\w+$/, '')); app.edit((d) => { d.tables.push({ ...t, id: uid() }); }); app.say(`Added ${t.name}.`); } catch (x) { app.say(x instanceof Error ? x.message : 'That table could not be read.'); }
  }
</script>
<ul>
  {#each app.doc.tables as t (t.id)}
    <li>
      <div class="row"><button class="btn grow roll" onclick={async () => { last[t.id] = ''; last[t.id] = await app.rollOn(t.id); }}><Icon name="dice" size={18} /><span class="cut">{t.name}</span></button><button class="icon" aria-label="Edit {t.name}" title="Edit" aria-pressed={editing === t.id} onclick={() => (editing = editing === t.id ? '' : t.id)}><Icon name="pen" size={17} /></button></div>
      {#if last[t.id]}<p class="out pop" role="status">{last[t.id]}</p>{/if}
      {#if editing === t.id}<div class="edit">
        <input aria-label="Table name" value={t.name} onchange={(e) => { const v = e.currentTarget.value.trim(); if (v) set(t.id, (x) => (x.name = v)); }} />
        <textarea rows="8" aria-label="Rows, one to a line" placeholder="One result to a line" value={tableText(t)} onchange={(e) => { try { const r = readTable(e.currentTarget.value, t.name); set(t.id, (x) => (x.rows = r.rows)); } catch (x) { app.say((x as Error).message); } }}></textarea>
        <p class="small dim">One result to a line. Start a line with <b>3,</b> to make it three times as likely. <b>[[2d6]]</b> rolls dice and <b>[[@Treasure]]</b> rolls another table.</p>
        <button class="btn" onclick={() => { app.edit((d) => { d.tables = d.tables.filter((x) => x.id !== t.id); }); app.say(`Deleted ${t.name}.`, { label: 'Undo', run: () => app.undo() }); }}><Icon name="trash" size={16} />Delete table</button></div>{/if}
    </li>
  {:else}<p class="empty">No tables. Write one, or bring in a CSV or JSON file.</p>{/each}
</ul>
<div class="row wrap"><button class="btn" onclick={add}><Icon name="plus" size={16} />Table</button><button class="btn plain" onclick={() => picker.click()}>Bring in a file…</button></div>
<input class="sr" type="file" multiple accept=".csv,.json,.txt" tabindex="-1" aria-hidden="true" bind:this={picker} onchange={take} />
<style>ul { list-style: none; display: grid; gap: 8px; } .roll { justify-content: flex-start; } .out { margin: 6px 0 2px; padding: 8px 10px; background: var(--inset); border-radius: var(--r); line-height: 1.45; } .edit { display: grid; gap: 8px; padding: 8px 0 12px; }</style>
