import { test, expect } from '@playwright/test';

test('interest selection toggles and persists after refresh', async ({ page }) => {
  await page.goto('/for-you');
  const chip = page.getByRole('button', { name: 'Security', exact: true });
  await chip.click();
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Security', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('Enter in the additional-profile field adds a profile without submitting', async ({ page }) => {
  await page.goto('/for-you');
  const extra = page.getByLabel('Another GitHub profile');
  await extra.fill('octocat');
  await extra.press('Enter');
  await expect(page.getByText('octocat', { exact: false }).first()).toBeVisible();
  // Submitting would have produced an error notice; the form must be untouched.
  await expect(page.locator('p[role="alert"]')).toHaveCount(0);
});

test('an invalid GitHub username is rejected with a clear message', async ({ page }) => {
  await page.goto('/for-you');
  await page.getByLabel('GitHub profile', { exact: true }).fill('not a user!!');
  await page.getByRole('button', { name: /Refresh recommendations/ }).click();
  await expect(page.locator('p[role="alert"]')).toContainText(/does not look like a GitHub username/i);
});

test('free-text input renders recommendations without GitHub', async ({ page }) => {
  await page.goto('/for-you');
  await page.getByLabel('What are you building?').fill('I am building an AI voice agent for customer support');
  await page.getByRole('button', { name: 'AI Agents', exact: true }).click();
  await page.getByRole('button', { name: /Refresh recommendations/ }).click();
  await expect(page.getByRole('heading', { name: 'Strong matches' })).toBeVisible();
  await expect(page.locator('a.panel h3').first()).toBeVisible();
});
