import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

for (const [story, theme] of [['panel', 'light'], ['dark', 'dark']]) {
  test(`menu trigger and panel lifecycle (${theme})`, async ({ page }) => {
    await page.goto(`/iframe.html?id=components-overflowmenu--${story}&viewMode=story`);
    const trigger = page.getByRole('button', { name: 'More actions' });
    await expect(trigger).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await page.mouse.move(800, 500);
    const resting = await trigger.evaluate((el) => getComputedStyle(el).backgroundColor);
    await trigger.click();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await page.getByRole('menuitem', { name: 'Sort by' }).click();
    await expect(page.getByRole('menuitem', { name: 'Name', exact: true })).toBeVisible();
    await page.mouse.move(800, 500);
    await expect(trigger).toBeVisible();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect.poll(() => trigger.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(resting);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menuitem', { name: 'Sort by' })).toBeVisible();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    // The existing anchored-overlay policy deliberately avoids restoring
    // keyboard focus for a pointer-opened menu.
    await expect(trigger).not.toBeFocused();

    // Keyboard-opened menus do restore focus on Escape.
    await trigger.focus();
    await page.keyboard.press('Enter');
    const menu = page.getByRole('menu', { name: 'More actions' });
    const rename = page.getByRole('menuitem', { name: 'Rename' });
    const sort = page.getByRole('menuitem', { name: 'Sort by' });
    await expect(rename).toBeVisible();
    await expect(menu).toBeFocused();
    await expect(menu).toHaveAttribute('aria-activedescendant', await rename.getAttribute('id'));
    await page.keyboard.press('ArrowDown');
    await expect(menu).toHaveAttribute('aria-activedescendant', await sort.getAttribute('id'));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menuitem', { name: 'Name', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menuitem', { name: 'Sort by' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(trigger).toBeFocused();
  });
}

test('button states: keyboard, disabled and accessibility', async ({ page }) => {
  await page.goto('/iframe.html?id=components-button--states&viewMode=story');
  const primary = page.getByRole('button', { name: 'Primary' });
  await expect(primary).toBeVisible();
  await expect(page.getByRole('button', { name: 'Disabled' })).toBeDisabled();
  await page.getByRole('button', { name: 'Default' }).focus();
  await page.keyboard.press('Tab');
  await expect(primary).toBeFocused();
  const result = await new AxeBuilder({ page }).include('#storybook-root').analyze();
  expect(result.violations).toEqual([]);
});

// Initial screenshots must be created and reviewed on the intended baseline
// platform. Ordinary interaction checks never auto-create visual baselines.
for (const story of ['states', 'dark']) {
  test(`@visual button states (${story})`, async ({ page }) => {
    await page.goto(`/iframe.html?id=components-button--${story}&viewMode=story`);
    await expect(page.getByRole('button', { name: 'Primary' })).toBeVisible();
    await expect(page.locator('#storybook-root')).toHaveScreenshot(`button-${story}.png`, {
      animations: 'disabled',
    });
  });
}
