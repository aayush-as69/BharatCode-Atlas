import test from 'node:test';
import assert from 'node:assert/strict';
import { loadResearch, saveResearch, addResearchEntry, updateResearchEntry, deleteResearchEntry, compactIntelligence, RESEARCH_KEY } from '../lib/research-storage.js';

function memoryStorage(initial = {}, { failWrites = false } = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { if (failWrites) throw new DOMException('quota', 'QuotaExceededError'); map.set(k, String(v)); },
    map
  };
}

test('corrupt or non-array storage loads as empty', () => {
  assert.deepEqual(loadResearch(memoryStorage({ [RESEARCH_KEY]: '{not json' })), []);
  assert.deepEqual(loadResearch(memoryStorage({ [RESEARCH_KEY]: '{"a":1}' })), []);
  assert.deepEqual(loadResearch(memoryStorage()), []);
});

test('a full or blocked storage reports an error instead of throwing', () => {
  const result = saveResearch([{ id: 1 }], memoryStorage({}, { failWrites: true }));
  assert.equal(result.ok, false);
  assert.match(result.error, /storage/i);
});

test('entries are de-duplicated per project and per comparison', () => {
  const s = memoryStorage();
  assert.equal(addResearchEntry({ id: 'a', project: { id: 'p1' } }, s).ok, true);
  assert.equal(addResearchEntry({ id: 'b', project: { id: 'p1' } }, s).existing, true);
  addResearchEntry({ id: 'c', comparison: ['x', 'y'], project: { id: 'comparison-c' } }, s);
  assert.equal(addResearchEntry({ id: 'd', comparison: ['y', 'x'], project: { id: 'comparison-d' } }, s).existing, true);
  assert.equal(loadResearch(s).length, 2);
});

test('snapshots never keep raw file previews', () => {
  const compact = compactIntelligence({
    ok: true,
    repository: { full_name: 'a/b', language: 'JS', stars: 5 },
    technologies: ['React'],
    architecture: ['Frontend'],
    evidence: {
      source_files: [{ path: 'package.json', preview: 'SECRET-PREVIEW' }],
      architecture_fingerprint: [{ layer: 'Application', signal: 's', evidence: ['app/page.jsx'], extra: 'drop' }]
    }
  });
  const text = JSON.stringify(compact);
  assert.ok(!text.includes('SECRET-PREVIEW') && !text.includes('source_files') && !text.includes('"extra"'));
  assert.equal(compactIntelligence({ ok: false }), null);
  assert.ok(text.length < 2000);
});


test('malformed research status and collection fall back to supported values', () => {
  const storage = memoryStorage({ [RESEARCH_KEY]: JSON.stringify([{ id: 'x', project: { id: 'p' }, status: 'undefined', collection: 12, whySaved: null }]) });
  const [entry] = loadResearch(storage);
  assert.equal(entry.status, 'To Study');
  assert.equal(entry.collection, 'General');
  assert.equal(entry.whySaved, '');
});

test('revision increments and a stale revision is rejected, not silently applied', () => {
  const s = memoryStorage();
  const first = addResearchEntry({ id: 'r1', project: { id: 'p1' } }, s);
  assert.equal(first.entry.revision, 0);
  const saved = updateResearchEntry('r1', { personalNotes: 'v1' }, 0, s);
  assert.equal(saved.ok, true);
  assert.equal(saved.entry.revision, 1);
  const conflict = updateResearchEntry('r1', { personalNotes: 'stale' }, 0, s);
  assert.equal(conflict.ok, false);
  assert.equal(conflict.conflict, true);
  assert.equal(conflict.current.personalNotes, 'v1');
  assert.equal(loadResearch(s)[0].personalNotes, 'v1');
});

test('deleting an entry during editing is reported, not resurrected', () => {
  const s = memoryStorage();
  addResearchEntry({ id: 'r2', project: { id: 'p2' } }, s);
  deleteResearchEntry('r2', s);
  const result = updateResearchEntry('r2', { personalNotes: 'x' }, 0, s);
  assert.equal(result.ok, false);
  assert.equal(result.deleted, true);
  assert.equal(loadResearch(s).length, 0);
});

test('older storage without revisions is migrated without data loss', () => {
  const s = memoryStorage({ [RESEARCH_KEY]: JSON.stringify([{ id: 'old', project: { id: 'p' }, personalNotes: 'keep' }]) });
  const [entry] = loadResearch(s);
  assert.equal(entry.revision, 0);
  assert.equal(entry.personalNotes, 'keep');
});

test('concurrent edits to different entries do not clobber each other', () => {
  const s = memoryStorage();
  addResearchEntry({ id: 'a', project: { id: 'pa' } }, s);
  addResearchEntry({ id: 'b', project: { id: 'pb' } }, s);
  updateResearchEntry('a', { personalNotes: 'A' }, 0, s);
  updateResearchEntry('b', { personalNotes: 'B' }, 0, s);
  const byId = Object.fromEntries(loadResearch(s).map((x) => [x.id, x]));
  assert.equal(byId.a.personalNotes, 'A');
  assert.equal(byId.b.personalNotes, 'B');
});
