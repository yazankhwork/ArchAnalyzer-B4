// Regression tests for leftover per-project state (F2) and for honest save
// messages when browser storage fails (F4).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { readFixtures, switchableStorage } from './helpers.js';
import { createProjectRepository, PROJECTS_KEY } from '../../src/legacy/data/repositories/project-repository.js';
import { createStorage } from '../../src/legacy/data/repositories/storage.js';
import { stateAfterRemoval, stateAfterReset } from '../../src/legacy/features/projects/project-list.js';
import { saveOutcome } from '../../src/legacy/shared/utils/persistence.js';

function deepFreeze(value) {
  if (value && typeof value === 'object') Object.values(value).forEach(deepFreeze);
  return Object.freeze(value);
}

describe('state after removing a project (F2)', () => {
  const makeState = (currentProjectId) => ({
    simulation: { p1: { selected: ['a'] }, p2: { selected: ['b'] } },
    editorDrafts: { p1: { dirty: true }, p2: { dirty: false } },
    currentProjectId,
    session: { name: 'Demo User' },
  });

  it('drops only that project\'s simulation and draft, and clears it as current project', () => {
    assert.deepEqual(stateAfterRemoval(makeState('p1'), 'p1'), {
      simulation: { p2: { selected: ['b'] } },
      editorDrafts: { p2: { dirty: false } },
      currentProjectId: null,
    });
  });

  it('keeps another current project', () => {
    assert.equal(stateAfterRemoval(makeState('p2'), 'p1').currentProjectId, 'p2');
    assert.equal(stateAfterRemoval(makeState(null), 'p1').currentProjectId, null);
  });

  it('keeps all entries when the project has none', () => {
    const { simulation, editorDrafts, currentProjectId } = makeState('p1');
    assert.deepEqual(stateAfterRemoval(makeState('p1'), 'p3'), { simulation, editorDrafts, currentProjectId });
  });

  it('does not change the input state', () => {
    const state = deepFreeze(makeState('p1')); // a write to a frozen object throws in a module
    const before = JSON.stringify(state);
    const result = stateAfterRemoval(state, 'p1');
    assert.equal(JSON.stringify(state), before);
    assert.notEqual(result.simulation, state.simulation);
    assert.notEqual(result.editorDrafts, state.editorDrafts);
  });
});

describe('state after resetting the demo data (F2)', () => {
  it('clears every simulation and draft and the current project', () => {
    assert.deepEqual(stateAfterReset(), { simulation: {}, editorDrafts: {}, currentProjectId: null });
  });

  it('returns a new object each time', () => {
    stateAfterReset().simulation.p1 = {};
    assert.deepEqual(stateAfterReset().simulation, {});
  });
});

describe('saveOutcome (F4)', () => {
  const success = 'Design saved.';
  const change = 'The planned design';

  it('stored: shows the success text', () => {
    assert.deepEqual(saveOutcome({ stored: true, success, change }), { text: success, tone: 'success' });
  });

  it('not stored: warns, names the change and never claims success', () => {
    const outcome = saveOutcome({ stored: false, success, change });
    assert.equal(outcome.tone, 'warn');
    assert.ok(outcome.text.includes(change), outcome.text);
    assert.ok(!outcome.text.includes(success), outcome.text);
    assert.match(outcome.text, /could not be saved in this browser/i);
  });
});

describe('hasUnstoredChanges (F4)', () => {
  function setup() {
    const { backend, control } = switchableStorage();
    const repo = createProjectRepository({ fixtures: readFixtures(), storage: createStorage(backend) });
    return { repo, control, backend };
  }

  /** The two writes of "Save & Analyze", in order. */
  function saveAndAnalyze({ repo, control }, { firstFails, secondFails }) {
    const planned = repo.getArchitecture('online-store', 'planned');
    planned.components = planned.components.filter((c) => c.id !== 'rc-history');
    control.failing = firstFails;
    repo.savePlanned('online-store', planned);
    control.failing = secondFails;
    repo.setAnalysis('online-store', { status: 'analyzed', score: null });
  }

  it('is false at the start', () => {
    const { repo } = setup();
    assert.equal(repo.hasUnstoredChanges, false);
    assert.equal(repo.persisted, true);
  });

  it('without browser storage: false at the start, true after a change', () => {
    const repo = createProjectRepository({ fixtures: readFixtures(), storage: createStorage(null) });
    assert.equal(repo.hasUnstoredChanges, false);
    assert.equal(repo.persisted, false);
    repo.update('online-store', { description: 'Changed' });
    assert.equal(repo.hasUnstoredChanges, true);
    assert.equal(repo.persisted, false);
    repo.reset();
    assert.equal(repo.hasUnstoredChanges, false);
  });

  it('is true after a failed write and false after a later successful one', () => {
    const { repo, control } = setup();
    control.failing = true;
    repo.update('online-store', { description: 'Changed' });
    assert.equal(repo.hasUnstoredChanges, true);
    assert.equal(repo.persisted, false);
    control.failing = false;
    repo.update('booking-system', { description: 'Also changed' });
    assert.equal(repo.hasUnstoredChanges, false);
    assert.equal(repo.persisted, true);
  });

  it('is true after each kind of change that could not be written', () => {
    const changes = {
      create: (repo) => repo.create({ name: 'New', kind: 'design' }),
      update: (repo) => repo.update('online-store', { name: 'Renamed' }),
      remove: (repo) => repo.remove('online-store'),
      savePlanned: (repo) => repo.savePlanned('online-store', repo.getArchitecture('online-store', 'planned')),
      setAnalysis: (repo) => repo.setAnalysis('online-store', { status: 'analyzed', score: null }),
    };
    for (const [name, change] of Object.entries(changes)) {
      const { repo, control } = setup();
      control.failing = true;
      change(repo);
      assert.equal(repo.hasUnstoredChanges, true, name);
    }
  });

  it('is false after reset()', () => {
    const { repo, control } = setup();
    control.failing = true;
    repo.remove('online-store');
    assert.equal(repo.hasUnstoredChanges, true);
    repo.reset();
    assert.equal(repo.hasUnstoredChanges, false);
  });

  it('is true after reset() when storage refused the removal, until a write succeeds', () => {
    const { repo, control, backend } = setup();
    const savedNames = () => JSON.parse(backend.map.get(PROJECTS_KEY)).projects.map((p) => p.name);
    repo.update('online-store', { name: 'Renamed' });
    control.refuseRemoval = true;
    repo.reset();
    assert.equal(repo.get('online-store').name, 'Online Store', 'reset in memory');
    assert.ok(savedNames().includes('Renamed'), 'the old data is still in storage');
    assert.equal(repo.hasUnstoredChanges, true);
    repo.update('booking-system', { description: 'Changed' });
    assert.equal(repo.hasUnstoredChanges, false);
    assert.ok(!savedNames().includes('Renamed'));
  });

  it('Save & Analyze: both writes fail -> unstored', () => {
    const context = setup();
    saveAndAnalyze(context, { firstFails: true, secondFails: true });
    assert.equal(context.repo.hasUnstoredChanges, true);
  });

  it('Save & Analyze: only the second write fails -> unstored', () => {
    const context = setup();
    saveAndAnalyze(context, { firstFails: false, secondFails: true });
    assert.equal(context.repo.hasUnstoredChanges, true);
  });

  it('Save & Analyze: the second write also stores a design whose first write failed', () => {
    const context = setup();
    saveAndAnalyze(context, { firstFails: true, secondFails: false });
    assert.equal(context.repo.hasUnstoredChanges, false);
    const saved = JSON.parse(context.backend.map.get(PROJECTS_KEY));
    const planned = saved.architectures.find((a) => a.id === 'arch-online-store-planned');
    assert.ok(planned.components.length > 0);
    assert.ok(!planned.components.some((c) => c.id === 'rc-history'), 'the edited design is in storage');
  });
});
