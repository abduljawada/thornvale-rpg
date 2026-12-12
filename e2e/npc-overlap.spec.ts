import { expect, test, type Page } from '@playwright/test';

/** Reads the Phaser world scene's player sprite position (pixels). */
const playerPos = (page: Page) =>
  page.evaluate(() => {
    const p = (window as any).__game?.scene?.getScene('world')?.player;
    return p ? { x: p.x as number, y: p.y as number } : null;
  });

test('a villager overlapping the hero never traps them', async ({ page }) => {
  await page.goto('/');
  await page.getByPlaceholder(/name/i).fill('Wanderer');
  await page.getByRole('button', { name: /new game/i }).click();
  await expect(page.locator('.app canvas')).toBeVisible();
  await expect.poll(() => playerPos(page)).not.toBeNull();

  // Put the hero on top of a villager: the state a walker creates by strolling into them.
  await page.evaluate(() => {
    const w = (window as any).__game.scene.getScene('world');
    const n = w.npcs[0];
    w.player.setPosition(n.spr.x, n.spr.y);
  });
  const start = (await playerPos(page))!;

  // At least one direction must free the hero (walls may block the others).
  let escaped = false;
  for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp']) {
    await page.keyboard.down(key);
    await page.waitForTimeout(400);
    await page.keyboard.up(key);
    const now = (await playerPos(page))!;
    if (Math.hypot(now.x - start.x, now.y - start.y) > 12) { escaped = true; break; }
  }
  expect(escaped, 'hero must be able to walk out of a villager').toBe(true);
});
