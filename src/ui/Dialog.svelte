<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  let { title, close, children, wide = false, locked = false }: { title: string; close: () => void; children: Snippet; wide?: boolean; locked?: boolean } = $props();
  let el: HTMLDialogElement;
  $effect(() => { el.showModal(); });
</script>
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog bind:this={el} class:wide aria-label={title} onclose={() => { if (locked) el.showModal(); }} oncancel={(e) => { e.preventDefault(); if (!locked) close(); }} onclick={(e) => { if (e.target === el && !locked) close(); }}>
  <div class="in"><header><h2>{title}</h2>{#if !locked}<button class="icon" aria-label="Close" onclick={close}><Icon name="x" /></button>{/if}</header>{@render children()}</div>
</dialog>
<style>
  dialog { border: 1px solid var(--line); border-radius: 12px; background: var(--panel); color: inherit; padding: 0; width: min(500px, calc(100vw - 20px)); max-height: min(88dvh, 760px); box-shadow: 0 12px 50px rgb(0 0 0 / .3); }
  dialog.wide { width: min(780px, calc(100vw - 20px)); } dialog::backdrop { background: rgb(10 16 22 / .45); }
  .in { padding: 18px 20px 20px; display: grid; gap: 14px; } header { display: flex; justify-content: space-between; align-items: center; min-height: 36px; }
</style>
