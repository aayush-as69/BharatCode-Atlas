import { test, expect } from '@playwright/test';

test('search narrows the project list', async ({ page }) => {
  await page.goto('/explore?q=voice');
  const heading = page.locator('.sectionhead h2').first();
  await expect(heading).toContainText('result');
  const cards = page.locator('.grid .card');
  expect(await cards.count()).toBeGreaterThan(0);
  await expect(page.locator('.grid .card').first()).toBeVisible();
});

test('category filters update the URL and results', async ({ page }) => {
  await page.goto('/explore');
  await page.getByRole('link', { name: 'RAG', exact: true }).click();
  await expect(page).toHaveURL(/tag=rag/);
  await expect(page.locator('.sectionhead h2').first()).toContainText('result');
});

test('an empty search is explained', async ({ page }) => {
  await page.goto('/explore?q=zzzxqvqqqwwweee');
  await expect(page.getByRole('heading', { name: 'No projects matched' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Reset explorer' })).toBeVisible();
});

test('project cards render name, metrics and tags', async ({ page }) => {
  await page.goto('/explore');
  const card = page.locator('.grid .card').first();
  await expect(card.locator('.name')).toBeVisible();
  await expect(card.locator('.metrics')).toBeVisible();
  await expect(card.locator('.tag').first()).toBeVisible();
});
