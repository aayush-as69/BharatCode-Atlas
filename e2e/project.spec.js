import { test, expect } from '@playwright/test';
import { loadProjects } from './fixtures.js';

const [project] = loadProjects();

test('a valid project opens with a GitHub link', async ({ page }) => {
  await page.goto('/projects/' + encodeURIComponent(project.id));
  await expect(page.getByRole('heading', { level: 1 })).toContainText(project.project_name);
  const github = page.locator('a[href="' + project.github_repo + '"]').first();
  await expect(github).toHaveAttribute('target', '_blank');
  await expect(github).toHaveAttribute('rel', /noreferrer/);
});

test('an unknown project id returns HTTP 404', async ({ request }) => {
  const response = await request.get('/projects/definitely-not-a-real-project', { maxRedirects: 0 });
  expect(response.status()).toBe(404);
});

test('a legacy rank id redirects to the stable id', async ({ request }) => {
  const response = await request.get('/projects/p001', { maxRedirects: 0 });
  expect([307, 308]).toContain(response.status());
  expect(response.headers()['location']).toContain('/projects/');
});

test('repository evidence loads or degrades gracefully', async ({ page }) => {
  test.setTimeout(75_000);
  await page.goto('/projects/' + encodeURIComponent(project.id));
  await expect(page.getByRole('heading', { name: 'Repository intelligence' })).toBeVisible();
  const main = page.locator('main');
  await expect(main).not.toContainText('Application error');
  // Either live evidence or an explicit, safe unavailable message is rendered.
  const text = await main.innerText();
  expect(/Repository not found|unavailable|rate limit|Live GitHub inspection|current stars/i.test(text)).toBe(true);
});
