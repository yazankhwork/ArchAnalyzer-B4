// Fixture loading, safe storage and the repositories.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { diskFetch, memoryStorage, readFixtures, response, switchableStorage } from './helpers.js';
import { createStorage, STORAGE_PREFIX } from '../../src/legacy/data/repositories/storage.js';
import { FixtureLoadError, fixtureUrl, loadFixtures } from '../../src/legacy/data/repositories/fixture-loader.js';
import { createProjectRepository, PROJECTS_KEY } from '../../src/legacy/data/repositories/project-repository.js';
import { ACCOUNT_KEY, createSessionRepository, SESSION_KEY } from '../../src/legacy/data/repositories/session-repository.js';
import { createDemoAnalysisRepository } from '../../src/legacy/data/repositories/demo-analysis-repository.js';
import { initializeRepositories } from '../../src/legacy/data/repositories/index.js';

let counter = 0;
const ids = () => `p-test-${(counter += 1)}`;
const now = () => '2026-12-14T10:00:00.000Z';

function makeProjects(backend = memoryStorage()) {
  return { repo: createProjectRepository({ fixtures: readFixtures(), storage: createStorage(backend), now, createId: ids }), backend };
}

describe('storage', () => {
  it('only accepts keys with the application prefix', () => {
    const storage = createStorage(memoryStorage());
    assert.throws(() => storage.writeJSON('other-app', 1), /archanalyzer-b4:/);
    assert.throws(() => storage.readJSON('theme'), /archanalyzer-b4:/);
    assert.ok(storage.writeJSON(`${STORAGE_PREFIX}x`, { a: 1 }));
    assert.deepEqual(storage.readJSON(`${STORAGE_PREFIX}x`), { a: 1 });
  });

  it('treats invalid JSON as missing instead of failing', () => {
    const storage = createStorage(memoryStorage({ 'archanalyzer-b4:x': '{broken' }));
    assert.equal(storage.readJSON('archanalyzer-b4:x'), null);
  });

  it('fails softly when storage is unavailable or full', () => {
    const none = createStorage(null);
    assert.equal(none.available, false);
    assert.equal(none.readJSON('archanalyzer-b4:x'), null);
    assert.equal(none.writeJSON('archanalyzer-b4:x', 1), false);
    assert.equal(createStorage(memoryStorage({}, { failWrites: true })).writeJSON('archanalyzer-b4:x', 1), false);
  });

  it('remove() returns true when the value is gone, also when there was none or no storage', () => {
    const storage = createStorage(memoryStorage({ 'archanalyzer-b4:x': '1' }));
    assert.equal(storage.remove('archanalyzer-b4:x'), true);
    assert.equal(storage.readJSON('archanalyzer-b4:x'), null);
    assert.equal(storage.remove('archanalyzer-b4:x'), true);
    assert.equal(createStorage(null).remove('archanalyzer-b4:x'), true);
  });

  it('remove() returns false when storage refuses, and never touches other applications', () => {
    const { backend, control } = switchableStorage();
    const storage = createStorage(backend);
    storage.writeJSON('archanalyzer-b4:x', 1);
    control.refuseRemoval = true;
    assert.equal(storage.remove('archanalyzer-b4:x'), false);
    assert.equal(storage.readJSON('archanalyzer-b4:x'), 1);
    assert.throws(() => storage.remove('other-app'), /archanalyzer-b4:/);
  });
});

describe('fixture loader', () => {
  it('builds URLs relative to the base path (works from nested folders)', () => {
    assert.equal(fixtureUrl('projects.json'), './data/projects.json');
    assert.equal(fixtureUrl('projects.json', { baseUrl: './', documentUrl: 'https://host/nested/app/index.html#/projects' }), 'https://host/nested/app/data/projects.json');
    assert.equal(fixtureUrl('projects.json', { baseUrl: '/b4' }), '/b4/data/projects.json');
  });

  it('loads the three fixture files', async () => {
    const fetchFn = diskFetch();
    const data = await loadFixtures({ fetchFn });
    assert.equal(data.projects.length, 4);
    assert.equal(data.architectures.length, 3);
    assert.ok(data.datasets['online-store']);
    assert.equal(fetchFn.calls.length, 3);
  });

  it('reports which file failed and why', async () => {
    await assert.rejects(loadFixtures({ fetchFn: diskFetch({ 'projects.json': response('nope', 404) }) }), (e) => e instanceof FixtureLoadError && e.file === 'projects.json' && /404/.test(e.message));
    await assert.rejects(loadFixtures({ fetchFn: diskFetch({ 'architectures.json': response('<html>') }) }), /valid JSON/);
    await assert.rejects(loadFixtures({ fetchFn: diskFetch({ 'demo-analysis.json': new Error('offline') }) }), /Could not download/);
    await assert.rejects(loadFixtures({ fetchFn: diskFetch({ 'projects.json': response('{}') }) }), /Missing "projects"/);
  });

  it('initializeRepositories works without browser storage', async () => {
    const repositories = await initializeRepositories({ fetchFn: diskFetch(), localBackend: null, sessionBackend: null });
    assert.equal(repositories.storageAvailable, false);
    assert.equal(repositories.projects.list().length, 4);
    assert.equal(repositories.projects.persisted, false);
  });
});

describe('project repository', () => {
  it('starts from the fixtures and returns copies', () => {
    const { repo } = makeProjects();
    const list = repo.list();
    list[0].name = 'changed';
    assert.equal(repo.get('online-store').name, 'Online Store');
    const planned = repo.getArchitecture('online-store', 'planned');
    planned.components.length = 0;
    assert.equal(repo.getArchitecture('online-store', 'planned').components.length, 8);
  });

  it('creates a designed project with an empty planned model (draft)', () => {
    const { repo } = makeProjects();
    const project = repo.create({ name: '  Inventory  ', description: 'Stock', kind: 'design' });
    assert.equal(project.name, 'Inventory');
    assert.equal(project.status, 'draft');
    assert.equal(project.score, null);
    const planned = repo.getArchitecture(project.id, 'planned');
    assert.deepEqual([planned.groups.length, planned.components.length, planned.demoKey], [0, 0, null]);
    assert.equal(repo.list()[0].id, project.id);
  });

  it('import copies the sample planned model; upload copies the sample implemented model', () => {
    const { repo } = makeProjects();
    const imported = repo.create({ name: 'Imported', kind: 'import', fileCount: 1 });
    assert.equal(imported.status, 'draft');
    assert.equal(repo.getArchitecture(imported.id, 'planned').demoKey, 'online-store');
    assert.equal(repo.getArchitecture(imported.id, 'implemented'), null);

    const uploaded = repo.create({ name: 'Uploaded', kind: 'upload', fileCount: 3, sampleScore: 74 });
    assert.deepEqual([uploaded.status, uploaded.score, uploaded.fileCount], ['analyzed', 74, 3]);
    assert.equal(repo.getArchitecture(uploaded.id, 'implemented').components.length, 8);
    assert.equal(repo.getArchitecture(uploaded.id, 'planned'), null);
  });

  it('never stores uploaded file contents, only a count', () => {
    const { repo, backend } = makeProjects();
    repo.create({ name: 'Uploaded', kind: 'upload', fileCount: 2, files: [{ name: 'secret.js', content: 'API_KEY=1' }] });
    const saved = backend.map.get(PROJECTS_KEY);
    assert.doesNotMatch(saved, /secret\.js|API_KEY|"content"/);
  });

  it('validates names: required, length and unique (case-insensitive)', () => {
    const { repo } = makeProjects();
    assert.throws(() => repo.create({ name: '   ', kind: 'design' }), /required/);
    assert.throws(() => repo.create({ name: 'x'.repeat(61), kind: 'design' }), /at most 60/);
    assert.throws(() => repo.create({ name: 'online store', kind: 'design' }), /already exists/);
    assert.throws(() => repo.update('student-portal', { name: 'Online Store' }), /already exists/);
    assert.doesNotThrow(() => repo.update('online-store', { name: 'Online Store' }));
  });

  it('renames and deletes projects with their own architectures', () => {
    const { repo } = makeProjects();
    repo.update('booking-system', { name: 'Hotel Booking', description: 'New text' });
    assert.equal(repo.get('booking-system').name, 'Hotel Booking');
    repo.remove('online-store');
    assert.equal(repo.get('online-store'), null);
    assert.equal(repo.getArchitecture('online-store', 'planned'), null);
    assert.equal(repo.list().length, 3);
    assert.throws(() => repo.remove('online-store'), /not found/);
  });

  it('saving the planned model never changes the implemented model', () => {
    const { repo } = makeProjects();
    const planned = repo.getArchitecture('online-store', 'planned');
    planned.components = planned.components.filter((c) => c.id !== 'rc-history');
    repo.savePlanned('online-store', planned);
    assert.equal(repo.getArchitecture('online-store', 'planned').components.length, 7);
    assert.equal(repo.getArchitecture('online-store', 'implemented').components.length, 8);
  });

  it('persists changes and loads them on the next visit', () => {
    const backend = memoryStorage();
    makeProjects(backend).repo.create({ name: 'Kept', kind: 'design' });
    const { repo } = makeProjects(backend);
    assert.ok(repo.list().some((p) => p.name === 'Kept'));
    assert.equal(repo.persisted, true);
  });

  it('ignores unreadable saved data and starts from the fixtures', () => {
    for (const bad of ['{broken', JSON.stringify({ version: 99, projects: [], architectures: [] }), JSON.stringify({ version: 1, projects: [{}], architectures: [] })]) {
      const { repo } = makeProjects(memoryStorage({ [PROJECTS_KEY]: bad }));
      assert.equal(repo.list().length, 4);
    }
  });

  it('keeps working in memory when saving fails, and reports it', () => {
    const { repo } = makeProjects(memoryStorage({}, { failWrites: true }));
    repo.create({ name: 'In memory', kind: 'design' });
    assert.ok(repo.list().some((p) => p.name === 'In memory'));
    assert.equal(repo.persisted, false);
  });

  it('reset restores the demonstration projects and touches only its own key', () => {
    const backend = memoryStorage({ 'other-app:data': 'keep me' });
    const { repo } = makeProjects(backend);
    repo.remove('online-store');
    repo.reset();
    assert.equal(repo.list().length, 4);
    assert.equal(backend.map.get('other-app:data'), 'keep me');
    assert.equal(backend.map.has(PROJECTS_KEY), false);
  });

  it('records a Save & Analyze result', () => {
    const { repo } = makeProjects();
    repo.setAnalysis('library-system', { status: 'analyzed', score: 74 });
    assert.deepEqual([repo.get('library-system').status, repo.get('library-system').score], ['analyzed', 74]);
  });
});

describe('session repository', () => {
  const make = (local = memoryStorage(), session = memoryStorage()) => ({
    repo: createSessionRepository({ local: createStorage(local), session: createStorage(session) }),
    local,
    session,
  });

  it('signs in with the default demo name and never stores the password', () => {
    const { repo, local, session } = make();
    const user = repo.signIn({ email: ' Demo@Example.com ', password: 'secret123', remember: false });
    assert.deepEqual(user, { name: 'Demo User', email: 'demo@example.com' });
    assert.deepEqual(repo.getCurrent(), user);
    assert.ok(session.map.has(SESSION_KEY));
    assert.equal(local.map.has(SESSION_KEY), false);
    assert.doesNotMatch(JSON.stringify([...local.map, ...session.map]), /secret123|password/);
  });

  it('"Remember me" keeps the session in localStorage', () => {
    const { repo, local } = make();
    repo.signIn({ email: 'a@b.co', remember: true });
    assert.ok(local.map.has(SESSION_KEY));
  });

  it('registration keeps only name and email, then signs in with that name', () => {
    const { repo, local } = make();
    repo.register({ fullName: ' Dana Levi ', email: 'Dana@Example.com', password: 'secret123' });
    assert.deepEqual(JSON.parse(local.map.get(ACCOUNT_KEY)), { name: 'Dana Levi', email: 'dana@example.com' });
    repo.signOut();
    assert.equal(repo.getCurrent(), null);
    assert.equal(repo.signIn({ email: 'dana@example.com' }).name, 'Dana Levi');
  });

  it('works in memory when storage is unavailable', () => {
    const repo = createSessionRepository({ local: createStorage(null), session: createStorage(null) });
    repo.signIn({ email: 'a@b.co' });
    assert.equal(repo.getCurrent().email, 'a@b.co');
    repo.signOut();
    assert.equal(repo.getCurrent(), null);
  });
});

describe('demonstration analysis repository', () => {
  const { datasets, architectures } = readFixtures();
  const demo = createDemoAnalysisRepository(datasets);

  it('returns predefined results only for unmodified sample models', () => {
    const sample = architectures.find((a) => a.id === 'arch-online-store-implemented');
    assert.equal(demo.forArchitecture(sample).baseline.score, 74);
    assert.equal(demo.forArchitecture({ ...sample, demoKey: null }), null);
    assert.equal(demo.forArchitecture(architectures.find((a) => a.id === 'arch-library-system-planned')), null);
    assert.equal(demo.forArchitecture(null), null);
  });

  it('returns copies of the predefined data', () => {
    const sample = architectures.find((a) => a.id === 'arch-online-store-implemented');
    demo.forArchitecture(sample).baseline.score = 1;
    assert.equal(demo.forArchitecture(sample).baseline.score, 74);
    assert.equal(demo.sampleScore('online-store'), 74);
    assert.equal(demo.sampleScore('missing'), null);
  });
});
