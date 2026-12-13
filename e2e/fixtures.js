import fs from 'node:fs';

export const RESEARCH_KEY = 'bharatcode-atlas-research-v2';

export function loadProjects() {
  const data = JSON.parse(fs.readFileSync(new URL('../data/projects.json', import.meta.url), 'utf8'));
  return Array.isArray(data) ? data : data.projects;
}

export function researchEntry(overrides = {}) {
  const now = '2026-01-01T00:00:00.000Z';
  return {
    id: 'e2e-entry-1',
    revision: 0,
    project: { id: 'sribenduprasadmuduli-trinetra', project_name: 'TRINETRA', description: 'Security research project', rank: 1 },
    status: 'To Study',
    collection: 'General',
    whySaved: '',
    learningGoal: '',
    architectureNotes: '',
    usefulTechnologies: '',
    ideasToAdapt: '',
    questions: '',
    personalNotes: '',
    createdAt: now,
    updatedAt: now,
    ...overrides
  };
}

// Seeds localStorage on the current origin. Call after the first navigation so
// it does not reset data on later reloads (which the persistence tests need).
export async function seedResearch(page, items) {
  await page.goto('/');
  await page.evaluate(([key, value]) => window.localStorage.setItem(key, value), [RESEARCH_KEY, JSON.stringify(items)]);
}
