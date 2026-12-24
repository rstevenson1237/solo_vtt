// Pictures people bring: token portraits, traced maps and imported ones. All are kept inside the campaign as data.
import type { Actor, GameMap } from './model';

export const readAsUrl = (f: File) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = no; r.readAsDataURL(f); });
export async function decode(src: string): Promise<HTMLImageElement> { const i = new Image(); i.src = src; await i.decode(); return i; }

/** Cuts a square out of a picture for a token, from the upper part of a tall one, where a face usually is. */
export async function tokenPicture(f: File): Promise<string> {
  const i = await decode(await readAsUrl(f)), side = Math.min(i.naturalWidth, i.naturalHeight), size = Math.min(256, side);
  if (!side) throw new Error('empty');
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d')!; x.imageSmoothingQuality = 'high';
  x.drawImage(i, (i.naturalWidth - side) / 2, (i.naturalHeight - side) * 0.15, side, side, 0, 0, size, size);
  return c.toDataURL('image/webp', 0.88); // a browser that cannot write WebP gives a PNG, which is as good
}
/** Large map pictures are packed smaller, since the whole campaign is written to the browser on every save. */
export async function packed(src: string): Promise<string> {
  if (src.length < 3e6) return src;
  const i = await decode(src), k = Math.min(1, 8000 / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas');
  c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k);
  const x = c.getContext('2d'); if (!x) return src;
  x.drawImage(i, 0, 0, c.width, c.height);
  const out = c.toDataURL('image/webp', 0.9);
  return out.length > 1000 && out.length < src.length ? out : src;
}
/** Loads everything a finished picture of the map will show, and hands back a way to look each one up. */
export async function loadPictures(map: GameMap, tokens: Actor[]): Promise<(src: string) => HTMLImageElement | null> {
  const srcs = new Set([...(map.image ? [map.image.src] : []), ...tokens.flatMap((a) => (a.pic ? [a.pic] : []))]), got = new Map<string, HTMLImageElement>();
  await Promise.all([...srcs].map(async (s) => { try { got.set(s, await decode(s)); } catch { /* drawn without it */ } }));
  return (s) => got.get(s) ?? null;
}
