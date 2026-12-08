import { expect, test, type Page } from '@playwright/test';

/** Every X-Session-Id the client has sent to /api/health, in order. */
function trackSessions(page: Page) {
  const ids: string[] = [];
  page.on('request', (r) => { if (r.url().endsWith('/api/health')) ids.push(r.headers()['x-session-id'] ?? ''); });
  return ids;
}

const saveKeys = (page: Page) => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('thornvale-save-')));

async function startGame(page: Page, name: string) {
  await page.getByPlaceholder(/name|اسم/i).fill(name);
  await page.locator('.title form button[type=submit]').click();
  await expect(page.locator('.app canvas')).toBeVisible();
  await page.evaluate(() => (window as any).__store.getState().save('1'));
  expect(await saveKeys(page)).toContain('thornvale-save-1');
}

test('demo mode: F9 resets to a fresh game for the next visitor', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const sessions = trackSessions(page);

  await page.goto('/?demo');
  await expect(page.locator('.ai-badge')).toHaveClass(/mock/);
  // The visitor switches to Arabic and plays a bit.
  await page.getByRole('button', { name: 'العربية' }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await startGame(page, 'Visitor');
  const firstSession = sessions.at(-1);
  expect(firstSession).toBeTruthy();

  // Operator presses F9, even with focus in a text box.
  await page.keyboard.press('F9');
  await expect(page.locator('.title')).toBeVisible();
  await expect(page.locator('.app')).toHaveCount(0);
  expect(await saveKeys(page)).toEqual([]);
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr'); // back to the browser's language (en-US)
  await expect(page.getByRole('button', { name: /continue/i })).toHaveCount(0);
  await expect.poll(() => sessions.length).toBeGreaterThan(1);
  expect(sessions.at(-1), 'reset starts a new AI session').not.toBe(firstSession);

  // F9 also works from the title screen with the name box focused, and does not type into it.
  await page.getByPlaceholder(/name/i).focus();
  await page.keyboard.press('F9');
  await expect(page.getByPlaceholder(/name/i)).toHaveValue('');

  // Next visitor starts clean.
  await startGame(page, 'Next');
  expect(errors).toEqual([]);
});

test('demo mode: idle auto-resets straight into an English game', async ({ page }) => {
  await page.goto('/?demo&idle=8');
  await startGame(page, 'Wanderer');
  // A visitor who switched to Arabic gets English back when the booth resets.
  await page.locator('.lang-switch').click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');

  // No attract or title screen: the idle timer starts a fresh English game on its own.
  await expect.poll(() => page.evaluate(() => window.__store.getState().game?.player.name), { timeout: 15_000 }).toBe('Hero');
  // The visitor's manual save is wiped (the fresh game writes its own auto-save).
  expect(await saveKeys(page)).not.toContain('thornvale-save-1');
  await expect(page.locator('.title')).toHaveCount(0);
  await expect(page.locator('.app canvas')).toBeVisible();
  await expect(page.locator('.dialogue')).toBeVisible();
  await expect(page.getByPlaceholder(/name/i)).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
});

test('demo mode: the name given to Layla becomes the hero name', async ({ page }) => {
  await page.goto('/?demo');
  await startGame(page, '');
  await expect.poll(() => page.evaluate(() => window.__store.getState().game?.player.name)).toBe('Hero');

  await page.locator('.dlg-input input').fill('My name is Sam');
  await page.locator('.dlg-input button.primary').click();
  await expect.poll(() => page.evaluate(() => window.__store.getState().game?.player.name)).toBe('Sam');
  await expect(page.locator('.dlg-log')).toContainText('Sam');
});

test('no demo flag: no idle reset and F9 does nothing', async ({ page }) => {
  await page.goto('/?idle=1');
  await startGame(page, 'Normal');
  await page.keyboard.press('F9');
  await page.waitForTimeout(1500);
  await expect(page.locator('.app canvas')).toBeVisible();
  expect(await saveKeys(page)).toContain('thornvale-save-1');
});
