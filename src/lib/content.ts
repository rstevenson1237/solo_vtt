// The KDL content files as typed catalogs. Labels, colours, hints and shortcuts all come from content/.
import toolsKdl from '../../content/tools.kdl';
import doorsKdl from '../../content/doors.kdl';
import symbolsKdl from '../../content/symbols.kdl';
import sitesKdl from '../../content/sites.kdl';
import terrainKdl from '../../content/terrain.kdl';
import looksKdl from '../../content/looks.kdl';
import tablesKdl from '../../content/tables.kdl';
import rulesKdl from '../../content/rules.kdl';
import type { Field } from './model';
import { SYMBOLS as DUNGEON_ART } from 'artgen-mapgen/dungeon/symbols.js';
import { SYMBOLS as MAP_ART } from 'artgen-mapgen/map/symbols.js';

export type MapKind = 'square' | 'hex';
export type ToolId =
  | 'select' | 'room' | 'corridor' | 'cave' | 'wall' | 'erase' | 'door' | 'symbol' | 'key' | 'text' | 'pen'
  | 'measure' | 'fog' | 'terrain' | 'road' | 'river' | 'site';
export interface Tool { id: ToolId; label: string; key: string; on: string[]; hint: string; hintHex?: string }

export const TOOL_GROUPS: Tool[][] = toolsKdl.map((g) => g.children.map((t) => ({
  id: t.args[0], label: t.props.label, key: t.props.key, on: t.props.on.split(' '), hint: t.props.hint, hintHex: t.props['hint-hex'],
})));
export const TOOLS = TOOL_GROUPS.flat();
export const toolsFor = (kind: MapKind) => TOOL_GROUPS.map((g) => g.filter((t) => t.on.includes(kind))).filter((g) => g.length);

export interface DoorKind { id: string; label: string; sight: 'open' | 'always' }
export const DOORS: DoorKind[] = doorsKdl.map((d) => ({ id: d.args[0], label: d.props.label, sight: d.props.sight }));
export const doorKind = (id: string) => DOORS.find((d) => d.id === id) ?? DOORS[0]!;

export interface Art { id: string; label: string; svg: string }
const art = (svg: Record<string, { svg: string }>, id: string) => (svg[id] ?? DUNGEON_ART.trap!).svg;
export const SYMBOL_GROUPS = symbolsKdl.filter((n) => n.name === 'group').map((g) => ({
  label: g.args[0] as string,
  items: g.children.map((s): Art => ({ id: s.args[0], label: s.props.label, svg: art(DUNGEON_ART, s.args[0]) })),
}));
export const SYMBOLS = SYMBOL_GROUPS.flatMap((g) => g.items);
export const OFTEN: string[] = symbolsKdl.find((n) => n.name === 'often')!.args;
export const SITES: Art[] = sitesKdl.map((s) => ({ id: s.args[0], label: s.props.label, svg: art(MAP_ART, s.props.art) }));

export interface Terrain { id: string; label: string; color: string; ink: string; glyphs: string[] }
export const TERRAIN_FAMILIES = terrainKdl.map((f) => ({
  label: f.args[0] as string,
  items: f.children.map((t): Terrain => ({ id: t.args[0], label: t.props.label, color: t.props.color, ink: t.props.ink, glyphs: t.props.glyphs.split(' ') })),
}));
export const TERRAIN = new Map(TERRAIN_FAMILIES.flatMap((f) => f.items).map((t) => [t.id, t]));

export interface MapColours { paper: string; rock: string; hatch: string; floor: string; wall: string; grid: string; ink: string; select: string; fog: string }
export interface Look { id: string; label: string; scheme: 'light' | 'dark'; font: string; ui: Record<string, string>; map: MapColours }
export const LOOKS: Look[] = looksKdl.map((l) => ({
  id: l.args[0], label: l.props.label, scheme: l.props.scheme, font: l.props.font,
  ui: l.children.find((c) => c.name === 'ui')!.props,
  map: l.children.find((c) => c.name === 'map')!.props as unknown as MapColours,
}));

export interface Table { id: string; name: string; rows: { text: string; weight: number }[] }
export const STARTER_TABLES: Table[] = tablesKdl.map((t, i) => ({
  id: `starter-${i}`, name: t.args[0], rows: t.children.map((r) => ({ text: r.args[0], weight: r.props.weight ?? 1 })),
}));

export interface Ruleset { id: string; label: string; hint: string; fields: Field[] }
export const RULES: Ruleset[] = rulesKdl.map((r) => ({
  id: r.args[0], label: r.props.label, hint: r.props.hint,
  fields: r.children.map((f): Field => ({ id: f.args[0], label: f.props.label, type: f.props.type, start: f.props.start, ...(f.props.on ? { on: f.props.on } : {}) })),
}));
