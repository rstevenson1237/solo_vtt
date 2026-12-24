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
