import { test, expect } from '@playwright/test';
import { RESEARCH_KEY, researchEntry, seedResearch } from './fixtures.js';

test.beforeEach(async ({ page }) => {
  await seedResearch(page, [researchEntry()]);
});

async function openEntry(page, name = 'TRINETRA') {
  await page.goto('/research');
  await page.getByRole('button', { name: new RegExp(name) }).click();
}

test('editing notes saves and survives a refresh', async ({ page }) => {
  await openEntry(page);
  await page.getByLabel('Personal notes').fill('Dual-core engine lessons');
  await page.getByRole('button', { name: 'Save research' }).click();
  await expect(page.getByRole('status')).toContainText('Saved.');
  await page.reload();
  await openEntry(page);
  await expect(page.getByLabel('Personal notes')).toHaveValue('Dual-core engine lessons');
});

test('status and collection changes persist', async ({ page }) => {
  await openEntry(page);
  await page.getByRole('button', { name: 'Studying', exact: true }).click();
  await page.getByLabel('Collection', { exact: true }).selectOption('Security');
  await page.getByRole('button', { name: 'Save research' }).click();
  await expect(page.getByRole('status')).toContainText('Saved.');
  await page.reload();
  await openEntry(page);
  await expect(page.getByRole('button', { name: 'Studying', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Collection', { exact: true })).toHaveValue('Security');
});

test('searching the library filters saved entries', async ({ page }) => {
  await seedResearch(page, [
    researchEntry(),
    researchEntry({ id: 'e2e-entry-2', project: { id: 'voice-kit', project_name: 'VoiceKit', description: 'Voice agents', rank: 2 } })
  ]);
  await page.goto('/research');
  await page.getByLabel('Search your research').fill('voice');
  await expect(page.getByRole('button', { name: /VoiceKit/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /TRINETRA/ })).toHaveCount(0);
});

test('deleting an entry removes it permanently', async ({ page }) => {
  await openEntry(page);
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('Nothing saved yet')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Nothing saved yet')).toBeVisible();
});

test('corrupt storage is recovered instead of crashing', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(([key]) => window.localStorage.setItem(key, '{not valid json'), [RESEARCH_KEY]);
  await page.goto('/research');
  await expect(page.getByText('Nothing saved yet')).toBeVisible();
});

test('a second tab updates the library live', async ({ page }) => {
  await page.goto('/research');
  const second = await page.context().newPage();
  await second.goto('/research');
  await second.evaluate(([key, entry]) => {
    const items = JSON.parse(window.localStorage.getItem(key) || '[]');
    items.push(entry);
    window.localStorage.setItem(key, JSON.stringify(items));
  }, [RESEARCH_KEY, researchEntry({ id: 'e2e-entry-2', project: { id: 'voice-kit', project_name: 'VoiceKit', description: 'Voice agents', rank: 2 } })]);
  await expect(page.getByText('Research library updated in another tab.')).toBeVisible();
  await expect(page.getByRole('button', { name: /VoiceKit/ })).toBeVisible();
  await second.close();
});

test('a deleted entry is never silently restored when saving', async ({ page }) => {
  await openEntry(page);
  // Simulate deletion that this tab did not observe (no storage event).
  await page.evaluate(([key]) => window.localStorage.setItem(key, '[]'), [RESEARCH_KEY]);
  await page.getByRole('button', { name: 'Save research' }).click();
  await expect(page.getByRole('status')).toContainText(/deleted in another tab/i);
  await page.reload();
  await expect(page.getByText('Nothing saved yet')).toBeVisible();
});

test('a conflicting edit requires explicit resolution', async ({ page }) => {
  await page.goto('/research');
  await page.getByRole('button', { name: /TRINETRA/ }).click();
  await page.getByLabel('Personal notes').fill('mine');
  const second = await page.context().newPage();
  await second.goto('/research');
  await second.evaluate(([key]) => {
    const items = JSON.parse(window.localStorage.getItem(key) || '[]');
    items[0].personalNotes = 'theirs';
    items[0].revision = 1;
    window.localStorage.setItem(key, JSON.stringify(items));
  }, [RESEARCH_KEY]);
  await expect(page.getByRole('heading', { name: 'This entry changed in another tab' })).toBeVisible();
  await page.getByRole('button', { name: 'Overwrite with my changes' }).click();
  await expect(page.getByRole('status')).toContainText('Saved.');
  await page.reload();
  await page.getByRole('button', { name: /TRINETRA/ }).click();
  await expect(page.getByLabel('Personal notes')).toHaveValue('mine');
  await second.close();
});

test('two tabs editing different entries preserve both changes', async ({ page }) => {
  await seedResearch(page, [
    researchEntry(),
    researchEntry({ id: 'e2e-entry-2', project: { id: 'voice-kit', project_name: 'VoiceKit', description: 'Voice agents', rank: 2 } })
  ]);
  await page.goto('/research');
  await page.getByRole('button', { name: /TRINETRA/ }).click();
  await page.getByLabel('Personal notes').fill('A notes');
  await page.getByRole('button', { name: 'Save research' }).click();

  const second = await page.context().newPage();
  await second.goto('/research');
  await second.getByRole('button', { name: /VoiceKit/ }).click();
  await second.getByLabel('Personal notes').fill('B notes');
  await second.getByRole('button', { name: 'Save research' }).click();
  await second.close();

  await page.reload();
  await page.getByRole('button', { name: /TRINETRA/ }).click();
  await expect(page.getByLabel('Personal notes')).toHaveValue('A notes');
  await page.getByRole('button', { name: /VoiceKit/ }).click();
  await expect(page.getByLabel('Personal notes')).toHaveValue('B notes');
});
