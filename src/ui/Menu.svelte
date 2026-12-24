<script lang="ts">
  // A button that opens a small sheet beside it. Closes on Escape, on a click elsewhere, and when close() is called.
  import type { Snippet } from 'svelte';
  let { label, title = '', cls = 'btn', up = false, right = false, wide = false, button, children, open = $bindable(false) }:
    { label: string; title?: string; cls?: string; up?: boolean; right?: boolean; wide?: boolean; button: Snippet; children: Snippet<[() => void]>; open?: boolean } = $props();
  let root: HTMLDivElement, opener: HTMLButtonElement, sheet = $state<HTMLDivElement>(), nudge = $state(0);
  const close = () => { if (open) { open = false; opener?.focus(); } };
  $effect(() => { if (open && sheet) { nudge = 0; const r = sheet.getBoundingClientRect(); nudge = r.right > innerWidth - 8 ? innerWidth - 8 - r.right : r.left < 8 ? 8 - r.left : 0; } });
</script>
<svelte:window onpointerdown={(e) => { if (open && !root.contains(e.target as Node)) open = false; }} />
<div class="menu" bind:this={root} role="presentation" onkeydown={(e) => { if (e.key === 'Escape' && open) { e.stopPropagation(); close(); } }}>
  <button bind:this={opener} class={cls} aria-label={label} title={title || label} aria-expanded={open} onclick={() => (open = !open)}>{@render button()}</button>
  {#if open}<div class="sheet float pop" class:up class:right class:wide bind:this={sheet} style:margin-left="{nudge}px" role="group" aria-label={label}>{@render children(close)}</div>{/if}
</div>
<style>
  .menu { position: relative; display: inline-flex; min-width: 0; }
  .sheet { position: absolute; z-index: 40; top: calc(100% + 7px); left: 0; width: 264px; max-width: calc(100vw - 16px); max-height: min(70vh, 560px); overflow: auto; padding: 10px; display: grid; gap: 8px; }
  .sheet.wide { width: 380px; } .sheet.right { left: auto; right: 0; } .sheet.up { top: auto; bottom: calc(100% + 9px); }
  @media (max-width: 719px) {
    .sheet, .sheet.wide, .sheet.right { position: fixed; left: 8px; right: 8px; width: auto; top: 54px; bottom: auto; max-height: calc(100dvh - 130px); }
    .sheet.up, :global(.bar) .sheet { top: auto; bottom: 128px; max-height: 60dvh; }
  }
</style>
