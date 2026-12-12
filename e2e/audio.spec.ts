import { expect, test, type Page } from '@playwright/test';

const playerPos = (page: Page) =>
  page.evaluate(() => {
    const p = (window as any).__game?.scene?.getScene('world')?.player;
    return p ? { x: p.x as number, y: p.y as number } : null;
  });

const audioLog = (page: Page): Promise<string[]> => page.evaluate(() => [...((window as any).__audioLog ?? [])]);

const clearAudioLog = (page: Page) => page.evaluate(() => { (window as any).__audioLog = []; });

test('ambience, footsteps and voices fire, and sound off silences them', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await page.getByPlaceholder(/name/i).fill('Audio');
  await page.getByRole('button', { name: /new game/i }).click();
  await expect(page.locator('.app canvas')).toBeVisible();
  await expect.poll(() => playerPos(page)).not.toBeNull();

  // The village bed starts with the world.
  await expect.poll(async () => (await audioLog(page)).includes('amb.village')).toBe(true);

  // Walking one open direction produces material-aware footsteps.
  await clearAudioLog(page);
  const dir = await page.evaluate(() => {
    const w = (window as any).__game.scene.getScene('world');
    const tx = Math.floor(w.player.x / 32), ty = Math.floor(w.player.y / 32);
    for (const [key, dx, dy] of [['ArrowRight', 1, 0], ['ArrowLeft', -1, 0], ['ArrowDown', 0, 1], ['ArrowUp', 0, -1]] as const) {
      if (!w.blocked(tx + dx, ty + dy)) return key;
    }
    return 'ArrowRight';
  });
  await page.keyboard.down(dir);
  await page.waitForTimeout(450);
  await page.keyboard.up(dir);
  await expect.poll(async () => (await audioLog(page)).filter((k) => k.startsWith('sfx.step.')).length).toBeGreaterThan(0);

  // Opening a conversation greets the player in the NPC's voice.
  await clearAudioLog(page);
  await page.evaluate(() => {
    const w = (window as any).__game.scene.getScene('world');
    const n = w.npcs.find((v: any) => v.id === 'maren') ?? w.npcs[0];
    w.player.setPosition(n.spr.x, n.spr.y + 24);
  });
  await page.waitForTimeout(100);
  await page.keyboard.press('e');
  await expect(page.locator('.dialogue')).toBeVisible();
  await expect.poll(async () => (await audioLog(page)).includes('voice.blip')).toBe(true);
  await page.locator('.dialogue').getByRole('button', { name: /leave/i }).click();
  await expect(page.locator('.dialogue')).toHaveCount(0);

  // Sound off: the world keeps running, but nothing new is scheduled.
  await page.keyboard.press('Escape');
  const menu = page.locator('.menu');
  await expect(menu).toBeVisible();
  await menu.getByRole('checkbox').uncheck();
  await page.locator('.modal-head button').click();
  await expect(menu).toHaveCount(0);
  await clearAudioLog(page);
  await page.keyboard.down('ArrowLeft');
  await page.waitForTimeout(500);
  await page.keyboard.up('ArrowLeft');
  expect((await audioLog(page)).filter((k) => k.startsWith('sfx.'))).toEqual([]);
});
