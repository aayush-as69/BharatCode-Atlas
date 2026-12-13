// Browser-side storage for the research workspace. Every access is guarded:
// storage can be missing, blocked, corrupted, or full.

export const RESEARCH_KEY = 'bharatcode-atlas-research-v2';

export const RESEARCH_STATUSES = ['To Study', 'Studying', 'Learned', 'Applied'];
export const RESEARCH_COLLECTIONS = ['Agent Architecture', 'RAG Research', 'Security', 'Developer Tools', 'Voice AI', 'Vision / OCR', 'Governance', 'Civic Tech', 'General'];

export const EMPTY_NOTES = {
  status: 'To Study',
  collection: 'General',
  whySaved: '',
  learningGoal: '',
  architectureNotes: '',
  usefulTechnologies: '',
  ideasToAdapt: '',
  questions: '',
  personalNotes: ''
};

function getStorage(storage) {
  if (storage) return storage;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function loadResearch(storage) {
  const store = getStorage(storage);
  if (!store) return [];
  try {
    const parsed = JSON.parse(store.getItem(RESEARCH_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((x) => x && typeof x === 'object' && !Array.isArray(x)).map((x) => ({
      ...x,
      status: RESEARCH_STATUSES.includes(x.status) ? x.status : EMPTY_NOTES.status,
      collection: RESEARCH_COLLECTIONS.includes(x.collection) ? x.collection : EMPTY_NOTES.collection,
      revision: Number.isInteger(x.revision) && x.revision >= 0 ? x.revision : 0,
      ...Object.fromEntries(Object.keys(EMPTY_NOTES).filter((key) => !['status', 'collection'].includes(key)).map((key) => [key, typeof x[key] === 'string' ? x[key] : '']))
    })) : [];
  } catch {
    return [];
  }
}

// Returns {ok:true} or {ok:false,error}. Never throws.
export function saveResearch(items, storage) {
  const store = getStorage(storage);
  if (!store) return { ok: false, error: 'Browser storage is unavailable, so research cannot be saved.' };
  try {
    store.setItem(RESEARCH_KEY, JSON.stringify(items));
    return { ok: true };
  } catch {
    return { ok: false, error: 'Could not save: browser storage is full or blocked. Delete old entries and try again.' };
  }
}

// Keep only what the workspace displays; never persist raw file previews.
export function compactIntelligence(repo) {
  if (!repo?.ok) return null;
  return {
    ok: true,
    repository: repo.repository ? { full_name: repo.repository.full_name, language: repo.repository.language } : undefined,
    technologies: (repo.technologies || []).slice(0, 30),
    architecture: (repo.architecture || []).slice(0, 30),
    evidence: {
      architecture_fingerprint: (repo.evidence?.architecture_fingerprint || []).slice(0, 12).map((x) => ({
        layer: x.layer,
        signal: x.signal,
        evidence: (x.evidence || []).slice(0, 4)
      }))
    },
    captured_at: new Date().toISOString()
  };
}

export function addResearchEntry(entry, storage) {
  const items = loadResearch(storage);
  const duplicate = items.find((x) =>
    entry.comparison
      ? x.comparison && [...x.comparison].sort().join(',') === [...entry.comparison].sort().join(',')
      : x.project?.id === entry.project?.id
  );
  if (duplicate) return { ok: true, existing: true, entry: duplicate };
  const now = new Date().toISOString();
  const next = { ...entry, revision: Number.isInteger(entry.revision) ? entry.revision : 0, createdAt: entry.createdAt || now, updatedAt: entry.updatedAt || now };
  const result = saveResearch([next, ...items], storage);
  return result.ok ? { ...result, entry: next } : result;
}

// Updates one entry only if it has not changed since `expectedRevision`.
// Returns {ok:false, conflict:true, current} when another tab wrote first, or
// {ok:false, deleted:true} when the entry no longer exists.
export function updateResearchEntry(id, patch, expectedRevision, storage) {
  const items = loadResearch(storage);
  const index = items.findIndex((x) => x.id === id);
  if (index === -1) return { ok: false, deleted: true };
  const current = items[index];
  if (expectedRevision != null && (current.revision || 0) !== expectedRevision) {
    return { ok: false, conflict: true, current };
  }
  const next = {
    ...current,
    ...patch,
    id,
    revision: (current.revision || 0) + 1,
    createdAt: current.createdAt,
    updatedAt: new Date().toISOString()
  };
  const result = saveResearch(items.map((x) => (x.id === id ? next : x)), storage);
  return result.ok ? { ok: true, entry: next } : result;
}

export function deleteResearchEntry(id, storage) {
  return saveResearch(loadResearch(storage).filter((x) => x.id !== id), storage);
}

export function newEntryId() {
  try {
    return globalThis.crypto.randomUUID();
  } catch {
    return String(Date.now()) + '-' + Math.random().toString(36).slice(2, 8);
  }
}
