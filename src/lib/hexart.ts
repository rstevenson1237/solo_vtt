// Terrain glyphs: small ink drawings, each in a box about one unit wide, placed round a hex by how many there are.
type Ctx = CanvasRenderingContext2D;
const G: Record<string, (c: Ctx) => void> = {
  tree(c) { c.moveTo(0, .5); c.lineTo(0, .15); c.moveTo(.32, -.1); c.arc(0, -.1, .32, 0, 7); },
  pine(c) { c.moveTo(0, .5); c.lineTo(0, .3); c.moveTo(-.3, .3); c.lineTo(0, -.45); c.lineTo(.3, .3); c.closePath(); c.moveTo(-.12, .05); c.lineTo(.12, .05); },
  palm(c) { c.moveTo(-.05, .5); c.quadraticCurveTo(.08, .1, 0, -.15); c.moveTo(-.38, .05); c.quadraticCurveTo(-.25, -.35, 0, -.15); c.quadraticCurveTo(.25, -.35, .38, .05); c.moveTo(-.28, -.4); c.quadraticCurveTo(-.05, -.42, 0, -.15); c.quadraticCurveTo(.05, -.42, .28, -.4); },
  snag(c) { c.moveTo(0, .5); c.lineTo(0, -.45); c.moveTo(0, .05); c.lineTo(-.28, -.25); c.moveTo(0, -.1); c.lineTo(.25, -.35); },
  hill(c) { c.moveTo(-.5, .3); c.quadraticCurveTo(0, -.6, .5, .3); c.moveTo(.12, .05); c.lineTo(.2, .28); },
  peak(c) { c.moveTo(-.5, .45); c.lineTo(-.05, -.5); c.lineTo(.45, .45); c.moveTo(-.05, -.5); c.lineTo(.08, -.05); c.lineTo(-.03, .12); c.lineTo(.12, .42); },
  snow(c) { G.peak!(c); c.moveTo(-.24, -.08); c.lineTo(-.12, .02); c.lineTo(0, -.12); c.lineTo(.16, -.08); },
  volcano(c) { c.moveTo(-.5, .45); c.lineTo(-.15, -.25); c.lineTo(.15, -.25); c.lineTo(.5, .45); c.moveTo(0, -.32); c.quadraticCurveTo(-.2, -.45, 0, -.6); c.moveTo(.12, -.32); c.quadraticCurveTo(.28, -.42, .16, -.55); },
  mesa(c) { c.moveTo(-.5, .35); c.lineTo(-.32, -.15); c.lineTo(.28, -.15); c.lineTo(.5, .35); c.moveTo(-.1, -.15); c.lineTo(-.16, .2); c.moveTo(.12, -.15); c.lineTo(.18, .1); },
  wave(c) { for (const y of [-.12, .14]) { c.moveTo(-.45, y); c.quadraticCurveTo(-.22, y - .22, 0, y); c.quadraticCurveTo(.22, y + .22, .45, y); } },
  reed(c) { c.moveTo(0, .4); c.lineTo(0, -.4); c.moveTo(-.18, .4); c.lineTo(-.26, -.15); c.moveTo(.18, .4); c.lineTo(.26, -.2); c.moveTo(-.35, .4); c.lineTo(.35, .4); },
  tuft(c) { c.moveTo(0, .2); c.lineTo(0, -.22); c.moveTo(-.06, .2); c.lineTo(-.24, -.1); c.moveTo(.06, .2); c.lineTo(.24, -.1); },
  stone(c) { c.moveTo(-.3, .2); c.lineTo(-.2, -.1); c.lineTo(.08, -.18); c.lineTo(.28, .2); c.closePath(); },
  dune(c) { c.moveTo(-.5, .15); c.quadraticCurveTo(-.05, -.4, .2, .05); c.quadraticCurveTo(.32, .2, .5, .15); },
  dot(c) { for (const [x, y] of [[-.25, 0], [.1, -.15], [.2, .2]] as const) { c.moveTo(x + .05, y); c.arc(x, y, .05, 0, 7); } },
  cactus(c) { c.moveTo(0, .45); c.lineTo(0, -.45); c.moveTo(0, .15); c.lineTo(-.24, .15); c.lineTo(-.24, -.12); c.moveTo(0, 0); c.lineTo(.24, 0); c.lineTo(.24, -.25); },
  field(c) { c.rect(-.55, -.4, 1.1, .8); c.moveTo(0, -.4); c.lineTo(0, .4); for (const x of [-.4, -.27, -.14]) { c.moveTo(x, -.3); c.lineTo(x, .3); } for (const y of [-.2, 0, .2]) { c.moveTo(.1, y); c.lineTo(.45, y); } },
};
const SPOTS: Record<number, [number, number][]> = {
  1: [[0, .05]], 2: [[-.34, .12], [.34, -.08]], 3: [[-.4, .18], [.4, .18], [0, -.34]], 4: [[-.42, .28], [.3, .34], [-.24, -.34], [.42, -.26]],
};
/** Draws glyphs centred on the origin of a hex of circumradius r. */
export function drawGlyphs(c: Ctx, glyphs: string[], r: number, ink: string) {
  const spots = SPOTS[Math.min(glyphs.length, 4)]!, k = r * [0, .95, .68, .58, .52][Math.min(glyphs.length, 4)]!;
  c.strokeStyle = ink; c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = r * .062;
  glyphs.slice(0, 4).forEach((g, i) => {
    const [x, y] = spots[i]!;
    c.save(); c.translate(x * r, y * r); c.scale(k, k); c.beginPath(); G[g]?.(c); c.restore(); c.stroke();
  });
}
