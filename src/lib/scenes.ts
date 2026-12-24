// Ready-made states for the design tour: ?scene=draw opens the app already showing one. Nothing in a scene is saved.
import { app } from './store.svelte';
import { newCampaign, newMap } from './model';
import { sampleCampaign } from './sample';
import { LOOKS } from './content';

export const SCENES = ['start', 'draw', 'blank', 'play', 'explore', 'keys', 'fight', 'hex', 'dice', 'blue', 'candle', 'generate', 'find'] as const;
export function scene(name: string) {
  const look = (id: string) => { if (LOOKS.some((l) => l.id === id)) app.demoLook = id; };
  app.demo = true; app.ready = true; look('graph');
  if (name === 'start') { app.dialog = 'start'; return; }
  if (name === 'generate') { app.genNew = true; app.dialog = 'generate'; return; }
  const c = name === 'blank' ? newCampaign('Untitled campaign', newMap('square', 'Level 1')) : sampleCampaign();
  const dungeon = c.maps[0]!;
  if (name === 'draw' || name === 'blue') dungeon.fog.on = false;
  if (name === 'hex') c.mapId = c.maps[1]!.id;
  if (name === 'fight') { c.fight = { mode: 'each', round: 2, turn: 0, who: c.actors[0]!.id }; c.actors.forEach((a, i) => { a.init = [5, 2, 4, 6, 3, 1][i]; }); for (const a of c.actors) if (a.name === 'Goblin 3') a.down = true; }
  app.load(c);
  if (name === 'draw') { app.tool = 'room'; app.panel = false; }
  if (name === 'blank') { app.tool = 'room'; }
  if (name === 'hex') { app.tool = 'terrain'; }
  if (name === 'keys') { app.selected = [dungeon.items.find((i) => i.t === 'key' && i.n === '2')!.id]; app.tab = 'keys'; }
  if (name === 'play' || name === 'explore') { app.tab = 'journal'; app.actorId = c.actors[0]!.id; }
  if (name === 'fight') app.tab = 'party';
  if (name === 'dice') app.pool = { dice: [6, 6, 20], bonus: 1, mode: 'sum', edge: '' };
  if (name === 'blue') look('blue'); if (name === 'candle') look('parchment');
  if (name === 'find') app.dialog = 'find';
}
