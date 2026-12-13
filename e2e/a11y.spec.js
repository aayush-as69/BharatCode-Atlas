import { test, expect } from '@playwright/test';

const PAGES = ['/', '/explore', '/hidden-gems', '/rankings', '/for-you', '/research', '/intelligence'];

for (const path of PAGES) {
  test(`accessibility smoke: ${path}`, async ({ page }) => {
    await page.goto(path);
    // One visible h1 and an accessible navigation landmark. On narrow viewports
    // the nav is collapsed behind the menu button, so open it first.
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    const toggle = page.getByRole('button', { name: 'Toggle navigation' });
    if (await toggle.isVisible()) await toggle.click();
    await expect(page.getByRole('navigation', { name: 'Atlas navigation' })).toBeVisible();
    // Every form control has an accessible name.
    const unnamed = await page.evaluate(() => {
      const controls = Array.from(document.querySelectorAll('input, select, textarea'));
      return controls.filter((el) => {
        if (el.type === 'hidden') return false;
        if (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby')) return false;
        if (el.id && document.querySelector(`label[for="${el.id}"]`)) return false;
        return !el.closest('label');
      }).length;
    });
    expect(unnamed, 'form controls without an accessible name').toBe(0);
  });
}

test('skip link is the first keyboard stop', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  const focused = await page.evaluate(() => document.activeElement?.textContent || '');
  expect(focused).toContain('Skip to content');
});

test('reduced motion disables transitions', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const duration = await page.evaluate(() => getComputedStyle(document.querySelector('.navlink')).transitionDuration);
  expect(duration).toBe('0s');
});
