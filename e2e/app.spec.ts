import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => { page.on('pageerror', (e) => { throw e; }); });
const drag = async (page: Page, x: number, y: number, X: number, Y: number) => { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move((x + X) / 2, (y + Y) / 2, { steps: 4 }); await page.mouse.move(X, Y, { steps: 4 }); await page.mouse.up(); };
const saved = (page: Page) => expect(page.getByTestId('status')).toHaveText('Saved in this browser');
/** The colour of one spot on the map, to tell floor from rock. */
const colour = (page: Page, x: number, y: number) => page.evaluate(([x, y]) => { const c = document.querySelector<HTMLCanvasElement>('.host canvas')!, r = c.getBoundingClientRect(), k = c.width / r.width; return [...c.getContext('2d')!.getImageData((x! - r.left) * k, (y! - r.top) * k, 1, 1).data].slice(0, 3).join(); }, [x, y]);
const FLOOR = '255,255,255';

test('draw a room, dig a hole, undo, reload, and it is all still there', async ({ page }) => {
  await page.goto('/'); await page.getByTestId('start-dungeon').click();
  await drag(page, 260, 200, 580, 480);
  await expect.poll(() => colour(page, 420, 337)).toBe(FLOOR);
  await page.keyboard.down('Alt'); await drag(page, 365, 270, 480, 400); await page.keyboard.up('Alt');
  await expect.poll(() => colour(page, 420, 337)).not.toBe(FLOOR);
  await page.keyboard.press('Control+z');
  await expect.poll(() => colour(page, 420, 337)).toBe(FLOOR);
  await saved(page); await page.reload();
  await expect(page.getByTestId('tool-select')).toBeVisible(); await expect(page.getByText('Draw a dungeon, then play it')).toHaveCount(0);
});

test('number a room, write its notes, find it again', async ({ page }) => {
  await page.goto('/'); await page.getByTestId('start-dungeon').click();
  await drag(page, 260, 200, 580, 480);
  await page.keyboard.press('k'); await page.mouse.click(400, 340);
  await expect(page.getByLabel('Name', { exact: true })).toBeFocused();
  await page.keyboard.type('Guard room'); await page.keyboard.press('Tab');
  await page.keyboard.type('Two **ogres** <b>asleep</b>'); await page.getByLabel('Name', { exact: true }).click();
  await expect(page.locator('strong', { hasText: 'ogres' })).toBeVisible(); await expect(page.getByText('<b>asleep</b>')).toBeVisible();
  await page.keyboard.press('Control+k'); await page.keyboard.type('guard'); await expect(page.locator('#hit-0')).toContainText('1. Guard room');
});

test('roll dice and find them in the journal', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?scene=blank');
  await page.getByTestId('d6').click(); await page.getByTestId('d6').click(); await page.getByTestId('roll').click();
  await expect(page.getByTestId('result')).toContainText('2d6');
  await page.getByRole('tab', { name: 'Journal' }).click(); await expect(page.getByRole('log')).toContainText('2d6 →');
});

test('the thrown dice land on what was rolled', async ({ page }) => {
  await page.goto('/?scene=blank');
  for (const d of ['d4', 'd6', 'd10', 'd20']) await page.getByTestId(d).click();
  await page.waitForTimeout(1500); await page.getByTestId('roll').click();
  await expect(page.getByTestId('dice3d')).toHaveCSS('opacity', '1'); await expect(page.getByTestId('result')).toBeVisible({ timeout: 25_000 });
});

test('walking opens up the map, and time runs the torch down', async ({ page }) => {
  await page.goto('/?scene=explore');
  await page.getByRole('tab', { name: 'Keys' }).click(); await expect(page.getByText('Hall of Four Kings')).toBeVisible(); await expect(page.getByText('The Lamp Shrine')).toHaveCount(0);
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
  await expect(page.getByText('The Lamp Shrine')).toBeVisible();
  await page.getByRole('button', { name: 'Clock and timers' }).click(); await page.getByLabel('Comes up on this or less on a d6').fill('6'); await page.keyboard.press('Tab'); await page.keyboard.press('Escape');
  await page.getByTestId('pass').click(); await expect(page.getByTestId('toast')).toContainText('Encounter check');
  await page.getByTestId('toast').getByRole('button').click(); await page.getByRole('tab', { name: 'Journal' }).click(); await expect(page.getByRole('log')).toContainText('Wandering monsters');
});

test('a backup brings a campaign back beside the one you have', async ({ page }) => {
  await page.goto('/'); await page.getByTestId('start-sample').click(); await saved(page);
  await page.getByRole('button', { name: 'Campaign menu' }).click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /backup/i }).first().click()]);
  const path = await file.path(); await page.keyboard.press('Escape'); await page.keyboard.press('Control+k'); await page.keyboard.type('new or open'); await page.keyboard.press('Enter');
  await page.locator('dialog input[type=file]').setInputFiles({ name: 'a.json', mimeType: 'application/json', buffer: (await import('fs')).readFileSync(path) });
  await expect(page.getByText('(from backup)').first()).toBeVisible();
});

test('make a dungeon and go in', async ({ page }) => {
  await page.goto('/'); await page.getByTestId('start-generate').click(); await page.getByTestId('use-map').click();
  await expect(page.getByTestId('toast').or(page.getByRole('tab', { name: 'Keys' })).first()).toBeVisible(); await saved(page);
});

test('nothing hangs off the side of a phone', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 360, height: 700 }, hasTouch: true, baseURL: 'http://localhost:4174' });
  for (const s of ['start', 'draw', 'fight', 'hex', 'generate', 'dice']) { await page.goto(`/?scene=${s}`); await page.waitForTimeout(300); expect(await page.evaluate(() => document.documentElement.scrollWidth), s).toBeLessThanOrEqual(360); }
  await page.getByRole('button', { name: 'Dice and time' }).click();
  for (const n of ['Dice and time', 'Clear the dice']) { const b = (await (n === 'Clear the dice' ? page.getByRole('button', { name: n }) : page.getByRole('toolbar', { name: n })).boundingBox())!; expect(b.x, n).toBeGreaterThanOrEqual(0); expect(b.x + b.width, n).toBeLessThanOrEqual(360); }
});

test('the whole party goes down the stairs and into a fight', async ({ page }) => {
  await page.goto('/?scene=hex'); await page.getByRole('tab', { name: 'Party' }).click();
  await page.goto('/?scene=play'); await page.getByRole('button', { name: 'Maps' }).click(); await page.getByRole('button', { name: 'Generate' }).click(); await page.getByTestId('use-map').click();
  await page.getByRole('tab', { name: 'Party' }).click(); await expect(page.getByRole('button', { name: 'Place on this map' })).toHaveCount(0);
  await page.getByLabel('How many').fill('4'); await page.getByLabel('Kind of foe').fill('Skeleton'); await page.getByLabel(/HP each/).fill('1d8'); await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('Skeleton 4')).toBeVisible();
  await page.getByRole('button', { name: 'Start a fight' }).click(); await page.getByRole('button', { name: /By side/ }).click();
  await expect(page.getByText(/Rolled: party \d, foes \d/)).toBeVisible();
});
test('typing a new hero\'s name never picks a tool', async ({ page }) => {
  await page.goto('/?scene=blank'); await page.getByTestId('tool-select').click(); await page.getByRole('tab', { name: 'Party' }).click(); await page.getByRole('button', { name: 'Character' }).click();
  await expect(page.getByLabel('Name', { exact: true })).toBeFocused(); await page.keyboard.type('Isolde'); await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'I Isolde' })).toBeVisible(); await expect(page.getByTestId('tool-select')).toHaveAttribute('aria-pressed', 'true');
});

test('Esc on the first screen cannot leave you drawing on nothing', async ({ page }) => {
  await page.goto('/'); await page.getByTestId('start-dungeon').waitFor(); await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  await expect(page.getByTestId('start-dungeon')).toBeVisible();
});
test('leaving the tour for a campaign of your own keeps it, and your look', async ({ page }) => {
  await page.goto('/?scene=blue'); await page.getByRole('button', { name: 'Campaign menu' }).click(); await page.getByRole('button', { name: /New or open/ }).click(); await page.getByTestId('start-dungeon').click();
  await drag(page, 260, 200, 580, 480); await saved(page); await page.reload();
  await saved(page); await expect(page.getByText('Untitled campaign')).toBeVisible(); expect(await page.evaluate(() => JSON.parse(localStorage.getItem('solo-vtt:settings')!).look)).toBe('graph');
});
test('an offer to undo ends with the next change', async ({ page }) => {
  await page.goto('/?scene=draw'); await page.keyboard.press('e'); await page.mouse.click(630, 215); await expect(page.getByTestId('toast')).toContainText('removed');
  await page.keyboard.press('r'); await drag(page, 150, 560, 300, 640); await expect(page.getByTestId('toast')).toHaveCount(0);
});
test('unfound rooms cannot be picked through the paper', async ({ page }) => {
  await page.goto('/?scene=explore'); await page.keyboard.press('Escape');
  for (const [x, y] of [[250, 650], [700, 700], [900, 600], [880, 200], [300, 200]]) { await page.mouse.click(x!, y!); await expect(page.getByTestId('options')).toHaveCount(0); }
});
test('one double-click rolls one die', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.goto('/?scene=blank'); await page.getByTestId('d20').dblclick(); await expect(page.getByTestId('result')).toContainText('d20'); await expect(page.locator('[data-testid=result] .face')).toHaveCount(1);
});
test('pinching a hex map paints nothing', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 800 }, hasTouch: true, baseURL: 'http://localhost:4174' }); await page.goto('/'); await page.getByTestId('start-hex').tap();
  const cdp = await page.context().newCDPSession(page), send = (type: string, pts: number[][]) => cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: pts.map(([x, y], id) => ({ x: x!, y: y!, id })) });
  await send('touchStart', [[150, 300]]); await send('touchStart', [[150, 300], [250, 400]]); for (let i = 1; i < 6; i++) await send('touchMove', [[150 - i * 8, 300 - i * 8], [250 + i * 8, 400 + i * 8]]); await send('touchEnd', []);
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
});

const TILE = async (page: Page, w: number, h: number) => (await page.evaluate(([w, h]) => { const c = document.createElement('canvas'); c.width = w!; c.height = h!; const x = c.getContext('2d')!; x.fillStyle = '#3a7d44'; x.fillRect(0, 0, w!, h!); return c.toDataURL('image/png').split(',')[1]!; }, [w, h]));
test('both sides throw together, and the panel keeps quiet until the dice land', async ({ page }) => {
  await page.goto('/?scene=play'); await page.getByRole('tab', { name: 'Party' }).click(); await page.waitForTimeout(1500);
  await page.getByRole('button', { name: 'Start a fight' }).click(); await page.getByRole('button', { name: /By side/ }).click();
  await expect(page.getByTestId('dice3d')).toHaveCSS('opacity', '1');
  await expect(page.getByText(/^Rolled: party/)).toHaveCount(0);
  await expect(page.getByTestId('result')).toContainText(/Party\s*\d\s*Foes\s*\d/, { timeout: 20_000 });
  await expect(page.getByTestId('dice3d').locator('+ div')).toHaveText('PartyFoes');
  await expect(page.getByText(/Rolled: party \d, foes \d/)).toBeVisible({ timeout: 20_000 });
});
test('one by one, everybody\'s dice are named and in order', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.goto('/?scene=play'); await page.getByRole('tab', { name: 'Party' }).click();
  await page.getByRole('button', { name: 'Start a fight' }).click(); await page.getByRole('button', { name: /One by one/ }).click();
  const got = page.getByTestId('result').locator('li'); await expect(got).toHaveCount(6);
  const n = (await got.locator('b').allTextContents()).map(Number); expect(n).toEqual([...n].sort((a, b) => b - a));
});
test('a Universal VTT map comes in with its walls, and can be walked', async ({ page }) => {
  await page.goto('/'); await page.getByTestId('start-dungeon').click();
  const p = (x: number, y: number) => ({ x, y }), image = await TILE(page, 400, 240);
  const file = { format: 0.3, resolution: { map_origin: p(0, 0), map_size: p(10, 6), pixels_per_grid: 40 }, line_of_sight: [[p(5, 0), p(5, 2)], [p(5, 3), p(5, 6)]], portals: [{ position: p(5, 2.5), bounds: [p(5, 2), p(5, 3)], closed: true }], lights: [], image };
  await page.getByTestId('map-file').setInputFiles({ name: 'Old_Crypt.dd2vtt', mimeType: 'application/octet-stream', buffer: Buffer.from(JSON.stringify(file)) });
  await expect(page.getByTestId('toast')).toContainText('Old Crypt is in, with 2 walls and 1 door.'); await expect(page.getByRole('button', { name: 'Maps' })).toContainText('Old Crypt');
  await expect.poll(() => page.evaluate(() => { const c = document.querySelector<HTMLCanvasElement>('.host canvas')!, d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 40) if (d[i] === 58 && d[i + 1] === 125) n++; return n; })).toBeGreaterThan(500);
  await saved(page); await page.reload(); await expect(page.getByRole('button', { name: 'Maps' })).toContainText('Old Crypt');
  await page.getByTestId('map-file').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{}') }); await expect(page.getByTestId('toast')).toContainText('not a Universal VTT map');
});
test('one goblin\'s picture can go to all of them, and to the next', async ({ page }) => {
  await page.goto('/?scene=play'); await page.getByRole('tab', { name: 'Party' }).click(); await page.getByRole('button', { name: /Goblin 2/ }).first().click();
  await page.getByRole('button', { name: 'Picture…' }).click(); await page.getByTestId('token-file').setInputFiles({ name: 'g.png', mimeType: 'image/png', buffer: Buffer.from(await TILE(page, 60, 90), 'base64') });
  await page.getByRole('button', { name: 'Use it for all 3' }).click(); await expect(page.locator('.disc img')).toHaveCount(3);
  await page.getByRole('button', { name: 'Add', exact: true }).click(); await expect(page.locator('.disc img')).toHaveCount(4);
});
test('print to scale makes a PDF of true-size pages', async ({ page }) => {
  await page.goto('/?scene=draw'); await page.getByRole('button', { name: 'Save or print the map' }).click(); await page.getByRole('button', { name: 'Print to scale' }).click();
  await page.getByLabel(/^Paper/).selectOption('letter'); const said = await page.getByTestId('sheets').textContent(), n = parseInt(said!, 10); expect(n).toBeGreaterThan(1);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save PDF to print' }).click()]);
  const pdf = (await import('fs')).readFileSync(await file.path()).toString('latin1'); expect(pdf.slice(0, 5)).toBe('%PDF-'); expect(pdf.match(/\/MediaBox \[0 0 (612\.000 792|792\.000 612)\.000\]/g)).toHaveLength(n);
});

const HERO = { id: 'c1', class: 'Fighter', name: 'Maren', level: 2, dice: { combat: { size: 'd8', pool: 2, ready: 2 }, skill: { size: 'd6', pool: 1, ready: 1 }, magic: { size: 'd4', pool: 1, ready: 1 } }, weapons: ['Longsword'], armorType: { L: true }, wounds: 0, madness: 0, luck: 0, features: [], conditions: [] };
test('Action Dice: a sheet from the Party page fights a round of Encounter Initiative', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/'); await page.evaluate((h) => localStorage.setItem('referee:test', JSON.stringify({ version: 1, party: [h] })), HERO);
  await page.getByRole('button', { name: 'Action Dice', exact: true }).click(); await page.getByTestId('start-dungeon').click(); await drag(page, 260, 200, 580, 480);
  await page.getByRole('tab', { name: 'Party' }).click(); await page.getByRole('button', { name: 'Bring in a character' }).click(); await page.getByRole('button', { name: /Maren/ }).click();
  await expect(page.getByTestId('toast')).toContainText('Maren came in'); await expect(page.locator('li', { hasText: 'Maren' })).toContainText('2/2d8');
  await page.getByTestId('sheet-file').setInputFiles({ name: 'Maren.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ kind: 'character', character: { ...HERO, wounds: 1 } })) });
  await expect(page.getByTestId('toast')).toContainText('brought up to date'); await expect(page.locator('li', { hasText: 'Maren' })).toHaveCount(1);
  await page.getByLabel('Kind of foe').fill('Tyrant'); await page.getByLabel('Action Dice each, a number or dice').fill('4d6+1'); await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByLabel('Multiple Attack').fill('2'); await page.keyboard.press('Tab');
  await page.getByRole('button', { name: 'Start a fight' }).click(); await page.getByLabel('Die Maren declares').selectOption('skill'); await page.locator('.fight').getByRole('button', { name: 'Roll' }).click();
  await expect(page.getByTestId('result').locator('li')).toHaveCount(2); await expect(page.getByTestId('result').locator('li', { hasText: 'Tyrant' }).locator('b')).toHaveText(/^\d, \d$/);
  // Two rolls for the Tyrant and one for Maren: three turns, highest first, and either Tyrant row can lose a die.
  await expect(page.getByText(/roll [12] of 2/)).toHaveCount(2); const n = (await page.getByTitle('Rolled').allTextContents()).map(Number); expect(n).toHaveLength(3); expect(n).toEqual([...n].sort((x, y) => y - x));
  const next = page.getByRole('button', { name: 'Next', exact: true }); await page.getByRole('button', { name: 'Action Dice down for Tyrant' }).last().click(); await expect(page.getByText('3/4d6+1')).toHaveCount(2);
  await next.click(); await next.click(); await expect(page.getByText(/^Round 1:/)).toBeVisible(); await next.click(); await expect(page.getByText('Round 2: declare')).toBeVisible();
  await page.getByRole('button', { name: 'Skill down for Maren' }).click(); await expect(page.locator('li .hp').first()).toContainText('0/1d6');
  await saved(page); await page.reload(); await page.getByRole('tab', { name: 'Party' }).click(); await expect(page.getByText('Round 2: declare')).toBeVisible();
});
test('Action Dice: a sheet has the Party page\'s dots, and a die that fails can be given up', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.goto('/?scene=play'); await page.getByRole('tab', { name: 'Party' }).click();
  await page.getByRole('button', { name: 'Sheet fields…' }).click(); await page.getByRole('button', { name: 'Action Dice', exact: true }).click(); await page.getByRole('button', { name: 'Done' }).click();
  const maren = page.locator('li', { hasText: 'Maren' }), roll = maren.getByRole('button', { name: 'Roll Skill for Maren' });
  await maren.getByRole('button', { name: 'Level 3', exact: true }).click(); await maren.getByRole('button', { name: 'Wounds 3' }).click(); await expect(maren.getByLabel('Down', { exact: true })).not.toBeChecked();
  await maren.getByRole('button', { name: 'Wounds 4' }).click(); await expect(maren.getByLabel('Down', { exact: true })).toBeChecked();
  const lose = page.getByRole('button', { name: 'Lose the die' });
  for (let i = 0; i < 40 && !(await lose.isVisible()); i++) { await roll.click(); await expect(page.getByTestId('result')).toContainText(/SUCCESS|COMPLICATION|FAILURE/); }
  await lose.click(); await expect(maren.getByLabel('Skill dice of Maren')).toHaveValue('0/1d6'); await roll.click(); await expect(page.getByTestId('toast')).toContainText('no Skill dice ready');
});
test('success, complication and failure belong to Action Dice, not to D&D', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.goto('/?scene=blank');
  const two = async () => { await page.getByTestId('d6').click(); await page.getByTestId('d6').click(); await page.getByRole('button', { name: 'Each die' }).click(); await page.getByTestId('roll').click(); };
  await two(); await expect(page.locator('[data-testid=result] .face')).toHaveCount(2); await expect(page.locator('[data-testid=result] .band')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Party' }).click(); await page.getByRole('button', { name: 'Sheet fields…' }).click(); await page.getByRole('button', { name: 'Action Dice', exact: true }).click(); await page.getByRole('button', { name: 'Done' }).click();
  await two(); await expect(page.locator('[data-testid=result] .band')).toHaveCount(2);
});
test('changing the rules of a campaign can be undone', async ({ page }) => {
  await page.goto('/?scene=play'); await page.getByRole('tab', { name: 'Party' }).click(); await page.getByRole('button', { name: 'Sheet fields…' }).click();
  await page.getByRole('button', { name: 'Action Dice', exact: true }).click(); await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('li', { hasText: 'Maren' })).toContainText('1/1d6'); await page.keyboard.press('Control+z'); await expect(page.locator('li', { hasText: 'Maren' })).toContainText('7/8');
});
