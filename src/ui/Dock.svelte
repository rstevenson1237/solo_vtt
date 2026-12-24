<script lang="ts">
  import { app } from '../lib/store.svelte';
  import { toolsFor } from '../lib/content';
  import Icon from './Icon.svelte';
  const groups = $derived(toolsFor(app.map.kind));
</script>
<nav class="dock float" aria-label="Drawing tools">
  {#each groups as g, i}
    {#if i}<span class="line"></span>{/if}
    {#each g as t (t.id)}
      <button class="icon tool" aria-pressed={app.tool === t.id} aria-label={t.label} title="{t.label} ({t.key})" data-testid="tool-{t.id}" onclick={() => app.pick(t.id)}><Icon name={t.id} /><span>{t.label}</span></button>
    {/each}
  {/each}
</nav>
<style>
  .dock { display: flex; flex-direction: column; padding: 4px; gap: 1px; width: 64px; overflow: auto; scrollbar-width: none; }
  .tool { width: 100%; min-height: 43px; flex-direction: column; gap: 1px; font-size: .74rem; line-height: 1.1; }
  .line { height: 1px; background: var(--line); margin: 3px 6px; flex: none; }
  @media (max-height: 760px) { .tool span { display: none; } .tool { min-height: 36px; } .dock { width: 46px; } }
  @media (max-width: 719px) { .dock { flex-direction: row; width: 100%; border: 0; box-shadow: none; border-radius: 0; } .tool { width: 56px; min-height: 48px; } .tool span { display: block; } .line { width: 1px; height: auto; margin: 6px 2px; } }
</style>
