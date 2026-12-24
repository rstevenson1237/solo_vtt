<script lang="ts">
  import { app, type Tab } from '../lib/store.svelte';
  import Icon from './Icon.svelte';
  import Keys from './Keys.svelte';
  import Party from './Party.svelte';
  import Tables from './Tables.svelte';
  import Journal from './Journal.svelte';
  const TABS: [Tab, string, string][] = [['keys', 'Keys', 'key'], ['party', 'Party', 'party'], ['tables', 'Tables', 'table'], ['journal', 'Journal', 'journal']];
  function arrows(e: KeyboardEvent) {
    const n = TABS.findIndex((t) => t[0] === app.tab), to = e.key === 'ArrowRight' ? n + 1 : e.key === 'ArrowLeft' ? n - 1 : -9;
    if (to === -9) return;
    app.tab = TABS[(to + 4) % 4]![0]; e.stopPropagation(); (e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role=tab]')[(to + 4) % 4]!.focus();
  }
</script>
<aside aria-label="Notebook">
  <div class="tabs" role="tablist" tabindex="-1" onkeydown={arrows}>
    {#each TABS as [id, label, icon]}<button role="tab" id="tab-{id}" aria-selected={app.tab === id} tabindex={app.tab === id ? 0 : -1} aria-controls="notebook" onclick={() => (app.tab = id)}><Icon name={icon} size={18} />{label}</button>{/each}
    <button class="icon close" aria-label="Close notebook" onclick={() => (app.panel = false)}><Icon name="x" /></button>
  </div>
  <div class="body" id="notebook" role="tabpanel" aria-labelledby="tab-{app.tab}">
    {#if app.tab === 'keys'}<Keys />{:else if app.tab === 'party'}<Party />{:else if app.tab === 'tables'}<Tables />{:else}<Journal />{/if}
  </div>
</aside>
<style>
  aside { height: 100%; display: flex; flex-direction: column; background: var(--panel); }
  .tabs { display: flex; border-bottom: 1px solid var(--line); padding: 0 4px; flex: none; }
  [role='tab'] { flex: 1; min-height: 44px; border: 0; background: none; display: inline-flex; align-items: center; justify-content: center; gap: 5px; border-bottom: 3px solid transparent; color: var(--dim); font-weight: 500; padding: 0 4px; }
  [role='tab'][aria-selected='true'] { color: var(--text); border-color: var(--accent); } [role='tab']:hover { color: var(--text); } [role='tab']:focus-visible { outline-offset: -3px; }
  .close { display: none; } .body { flex: 1; min-height: 0; overflow: auto; padding: 12px; display: flex; flex-direction: column; gap: 10px; }
  @media (max-width: 999px) { .close { display: inline-flex; } }
</style>
