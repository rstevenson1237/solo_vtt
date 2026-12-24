// Takes the pictures for the design tour from the running app: npm run build && npm run preview, then npm run shots.
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
const base = process.argv[2] ?? 'http://localhost:4173', out = new URL('../public/tour/', import.meta.url);
const SHOTS = [['start'], ['draw'], ['explore'], ['keys'], ['dice', 'roll'], ['fight'], ['hex'], ['generate', 'show'], ['find'], ['blue'], ['candle'], ['phone-draw', '', 'draw'], ['phone-dice', 'play', 'explore'], ['phone-keys', 'keys', 'keys']];
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
async function shoot([name, act, scene = name]) {
  const phone = name.startsWith('phone'), page = await browser.newPage({ viewport: phone ? { width: 390, height: 780 } : { width: 1280, height: 800 }, deviceScaleFactor: phone ? 2 : 1.5, hasTouch: phone });
  await page.goto(`${base}/?scene=${scene}`); await page.waitForTimeout(900);
  if (act === 'roll') { await page.waitForTimeout(500); await page.getByTestId('d6').click(); await page.waitForTimeout(2500); await page.getByTestId('roll').click(); await page.getByTestId('result').waitFor({ timeout: 25_000 }); await page.waitForTimeout(300); }
  if (act === 'show') await page.getByRole('button', { name: /Show it/ }).click();
  if (act === 'play') await page.getByRole('button', { name: 'Dice and time' }).click();
  if (act === 'keys') await page.getByRole('button', { name: /notebook/i }).first().click();
  await page.mouse.move(0, 0); await page.waitForTimeout(250);
  const png = (await page.screenshot()).toString('base64');
  const webp = await page.evaluate(async (d) => { const i = new Image(); i.src = `data:image/png;base64,${d}`; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; c.getContext('2d').drawImage(i, 0, 0); return c.toDataURL('image/webp', 0.86).split(',')[1]; }, png);
  await writeFile(new URL(`${name}.webp`, out), Buffer.from(webp, 'base64')); await page.close();
}
for (let i = 0; i < SHOTS.length; i += 3) await Promise.all(SHOTS.slice(i, i + 3).map(shoot));
await browser.close();
