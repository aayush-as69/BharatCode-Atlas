import { test, expect } from '@playwright/test';

test('homepage loads with navigation and featured projects', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Explore what builders built');
  const toggle = page.getByRole('button', { name: 'Toggle navigation' });
  if (await toggle.isVisible()) await toggle.click();
  await expect(page.getByRole('navigation', { name: 'Atlas navigation' })).toBeVisible();
  const cards = page.locator('.grid .card');
  expect(await cards.count()).toBeGreaterThanOrEqual(6);
});

test('project links navigate to a project page', async ({ page }) => {
  await page.goto('/');
  await page.locator('a.button.small', { hasText: 'View project' }).first().click();
  await expect(page).toHaveURL(/\/projects\/.+/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

test('hidden-gem shortlist excludes duplicate repositories', async ({ page }) => {
  await page.goto('/hidden-gems');
  const names = await page.locator('.grid .name').allTextContents();
  expect(names.length).toBeGreaterThan(0);
  expect(new Set(names).size).toBe(names.length);
});
