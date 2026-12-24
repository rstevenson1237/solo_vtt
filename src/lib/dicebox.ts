// Fetches the 3D dice the first time they are likely to be wanted, so a throw does not wait on the download.
import type { Part } from './dice';

export interface DiceBox { throwDice(parts: Part[], colour: string, ink: string): Promise<void> }
let box: Promise<DiceBox> | null = null;
export const diceBox = (): Promise<DiceBox> => (box ??= import('./dice3d').then((m) => m.diceBox()).catch((e) => { box = null; throw e; }));
export const warmDice = () => { void diceBox().catch(() => {}); };
