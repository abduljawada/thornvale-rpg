import { expect, test, type Page } from '@playwright/test';

const TILE = 32;

/** Reads the Phaser world scene's player sprite position (pixels). */
const playerPos = (page: Page) =>
  page.evaluate(() => {
    const p = (window as any).__game?.scene?.getScene('world')?.player;
    return p ? { x: p.x as number, y: p.y as number } : null;
  });

test('new game, switch language, talk to an npc, move, save and load (mock AI)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto('/');
  await expect(page.locator('.ai-badge')).toHaveClass(/mock/);

  // New game starts straight in the world, with no forced conversation.
  await page.getByPlaceholder(/name/i).fill('Smoke');
  await page.getByRole('button', { name: /new game/i }).click();
  await expect(page.locator('.app canvas')).toBeVisible();
  await expect.poll(() => playerPos(page)).not.toBeNull();
  const dlg = page.locator('.dialogue');
  await expect(dlg).toHaveCount(0);

  // One tap switches to Arabic in-game and one more switches back.
  await page.locator('.lang-switch').click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await page.locator('.lang-switch').click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');

  // The E key opens a conversation with a nearby NPC.
  await page.evaluate(() => {
    const w = (window as any).__game.scene.getScene('world');
    const n = w.npcs.find((v: any) => v.id === 'maren') ?? w.npcs[0];
    w.player.setPosition(n.spr.x, n.spr.y + 24);
  });
  await page.waitForTimeout(100);
  await page.keyboard.press('e');
  await expect(dlg).toBeVisible();
  await expect(dlg.locator('.dlg-name')).toHaveText('Elder Maren');

  // Talk to the NPC.
  const input = dlg.locator('.dlg-input input');
  await expect(input).toBeEnabled();
  const npcLines = dlg.locator('.line.npc');
  const before = await npcLines.count();
  await input.fill('Hello! What news from the village?');
  await input.press('Enter');
  await expect(dlg.locator('.line.player').last()).toContainText('What news');
  await expect(npcLines).toHaveCount(before + 1, { timeout: 20_000 });
  await expect(input).toBeEnabled({ timeout: 20_000 }); // streaming finished
  const reply = (await npcLines.last().innerText()).replace('Elder Maren:', '').trim();
  expect(reply.length, `NPC reply should have text, got "${reply}"`).toBeGreaterThan(5);
  await dlg.getByRole('button', { name: /leave/i }).click();
  await expect(dlg).toHaveCount(0);
  await expect(page.locator('.modal-bg')).toHaveCount(0);

  // Move: hold each direction until the player actually moves (some may be blocked at spawn).
  const start = (await playerPos(page))!;
  let moved = false;
  for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp']) {
    await page.keyboard.down(key);
    await page.waitForTimeout(400);
    await page.keyboard.up(key);
    const now = (await playerPos(page))!;
    if (Math.hypot(now.x - start.x, now.y - start.y) > TILE / 2) { moved = true; break; }
  }
  expect(moved, 'player should move with the arrow keys').toBe(true);

  // The E key opens a conversation with a nearby NPC.
  await page.evaluate(() => {
    const w = (window as any).__game.scene.getScene('world');
    const n = w.npcs.find((v: any) => v.id === 'maren') ?? w.npcs[0];
    w.player.setPosition(n.spr.x, n.spr.y + 24);
  });
  await page.waitForTimeout(100);
  await page.keyboard.press('e');
  await expect(dlg).toBeVisible();
  await dlg.getByRole('button', { name: /leave/i }).click();
  await expect(dlg).toHaveCount(0);

  // Save to slot 1 from the menu.
  await page.keyboard.press('Escape');
  const menu = page.locator('.menu');
  await expect(menu).toBeVisible();
  await menu.locator('.save-row').filter({ hasText: /slot 1/i }).getByRole('button', { name: /^save$/i }).click();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('thornvale-save-1') ?? 'null'));
  expect(saved?.player?.name).toBe('Smoke');
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);

  // Wander off, then load slot 1 and check the player is back on the saved tile.
  await page.evaluate(() => {
    const w = (window as any).__game.scene.getScene('world');
    w.player.setPosition(w.player.x + 64, w.player.y);
  });
  await page.keyboard.press('Escape');
  await menu.locator('.save-row').filter({ hasText: /slot 1/i }).getByRole('button', { name: /^load$/i }).click();
  await expect(page.getByText('Game loaded.')).toBeVisible();
  await expect.poll(async () => {
    const p = await playerPos(page);
    return p && { x: Math.floor(p.x / TILE), y: Math.floor(p.y / TILE) };
  }).toEqual({ x: saved.player.x, y: saved.player.y });

  expect(errors, 'no page or console errors').toEqual([]);
});
