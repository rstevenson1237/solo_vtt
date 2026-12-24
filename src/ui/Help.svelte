<script lang="ts">
  import { app } from '../lib/store.svelte';
  import { toolsFor } from '../lib/content';
  import Dialog from './Dialog.svelte';
  const MOVE = [['Drag empty space', 'Move the map'], ['Wheel or pinch', 'Zoom'], ['Space, or right button', 'Move the map while drawing'], ['Two fingers', 'Move and zoom on a touch screen'], ['0', 'Show the whole map']];
  const DO = [['Ctrl K', 'Find anything'], ['Ctrl Z', 'Undo'], ['Ctrl Shift Z', 'Redo'], ['Ctrl D', 'Duplicate'], ['Delete', 'Delete what is picked'], ['Shift click, Shift drag', 'Pick several things'], ['Alt while drawing', 'Rock in place of floor'], ['[ and ]', 'Turn a symbol or door'], ['Double-click', 'Open a door, a key or a sheet'], ['Esc', 'Step back: cancel, let go, then Select']];
  const PLAY = [['Arrow keys', 'Walk the picked character'], ['.', 'Pass a turn, or a watch on a hex map'], ['N', 'Notebook'], ['1 2 3 4', 'Keys, Party, Tables, Journal'], ['J', 'Write in the journal']];
</script>
{#snippet list(rows: string[][])}<dl>{#each rows as [k, d]}<div><dt>{k}</dt><dd>{d}</dd></div>{/each}</dl>{/snippet}
<Dialog title="Shortcuts and help" wide close={() => (app.dialog = '')}>
  <div class="cols"><section><h3>Tools</h3>{@render list(toolsFor(app.map.kind).flat().map((t) => [t.key, t.label]))}</section><section><h3>Getting round</h3>{@render list(MOVE)}<h3>Playing</h3>{@render list(PLAY)}</section><section><h3>Editing</h3>{@render list(DO)}</section></div>
  <p class="small dim">Your campaigns live in this browser on this device. Clearing the browser's data removes them, and Safari may do so after a week away, so download a backup from the campaign menu.</p>
  <p class="small dim">Symbols and generated dungeons come from artgen, dice and randomness from display-engine. Type is Jost or EB Garamond, by look.</p>
</Dialog>
<style>.cols { display: grid; grid-template-columns: .7fr 1.2fr 1.3fr; gap: 24px; } section { display: grid; gap: 6px; align-content: start; } h3 + :global(dl) { margin-bottom: 10px; } dl { margin: 0; } dl div { display: grid; grid-template-columns: minmax(2rem, auto) 1fr; gap: 10px; padding: 3px 0; border-bottom: 1px solid var(--line); } dt { font-weight: 600; } dd { margin: 0; text-align: right; color: var(--dim); } @media (max-width: 719px) { .cols { grid-template-columns: 1fr; } }</style>
