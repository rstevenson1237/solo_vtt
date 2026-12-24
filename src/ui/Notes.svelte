<script lang="ts">
  // Notes read as set text and turn into a plain box when clicked. Marks: # heading, **bold**, *italic*, - list.
  let { value, label, placeholder, save }: { value: string; label: string; placeholder: string; save: (v: string) => void } = $props();
  let editing = $state(false), box = $state<HTMLTextAreaElement>();
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const inline = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>');
  const html = $derived(value.split(/\n{2,}/).map((b) => {
    const h = /^#{1,3} (.+)$/.exec(b); if (h) return `<h4>${inline(h[1]!)}</h4>`;
    const lines = b.split('\n'); if (lines.every((l) => /^[-*] /.test(l))) return `<ul>${lines.map((l) => `<li>${inline(l.slice(2))}</li>`).join('')}</ul>`;
    return `<p>${lines.map(inline).join('<br>')}</p>`;
  }).join(''));
  function edit() { editing = true; queueMicrotask(() => { box?.focus(); fit(); }); }
  const fit = () => { if (box) { box.style.height = 'auto'; box.style.height = `${box.scrollHeight + 2}px`; } };
</script>
{#if editing || !value}
  <textarea bind:this={box} aria-label={label} {placeholder} {value} oninput={(e) => { save(e.currentTarget.value); fit(); }} onfocus={() => (editing = true)} onblur={() => (editing = false)} onkeydown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); box?.blur(); } }}></textarea>
{:else}
  <!-- Every character of the note is escaped above before any mark is turned into a tag. -->
  <button class="text" aria-label="{label}. Edit" title="Click to edit" onclick={edit}>{@html html}</button>
{/if}
<style>
  .text { display: block; width: 100%; text-align: left; border: 1px solid transparent; border-radius: var(--r); background: none; padding: 5px 6px; margin: 0 -6px; line-height: 1.5; } .text:hover { border-color: var(--line); }
  .text :global(p + *), .text :global(ul + *), .text :global(h4 + *) { margin-top: .5em; } .text :global(ul) { padding-left: 1.1em; } .text :global(h4) { margin: 0; font-size: 1rem; }
</style>
