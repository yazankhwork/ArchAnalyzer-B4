// Demonstration data consistency: the predefined numbers must match the
// graphs that the screens draw (spec page 14), and every reference must exist.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { countDependencies, DATA_DIR, onlineStoreDataset, readFixtures, sampleArchitecture } from './helpers.js';
import { withComponentMoved } from '../../src/legacy/shared/utils/architecture.js';

const FILES = ['projects.json', 'architectures.json', 'demo-analysis.json'];

describe('fixture files', () => {
  it('are valid JSON with a demonstration notice', () => {
    for (const file of FILES) {
      const json = JSON.parse(readFileSync(`${DATA_DIR}${file}`, 'utf8'));
      assert.match(json.notice, /[Dd]emonstration/, file);
    }
  });

  it('contain no credentials or file contents', () => {
    for (const file of FILES) {
      assert.doesNotMatch(readFileSync(`${DATA_DIR}${file}`, 'utf8'), /"(password|passwordHash|token|apiKey|content)"\s*:/i, file);
    }
  });
});

describe('dashboard projects', () => {
  const { projects, architectures } = readFixtures();
  const byId = Object.fromEntries(projects.map((p) => [p.id, p]));

  it('are the four approved projects with their illustrative scores', () => {
    assert.deepEqual(
      projects.map((p) => [p.name, p.status, p.score]),
      [
        ['Online Store', 'analyzed', 74],
        ['Student Portal', 'analyzed', 86],
        ['Booking System', 'analyzed', 68],
        ['Library System', 'draft', null],
      ],
    );
  });

  it('give Library System an empty editable planned model and no score', () => {
    const planned = architectures.find((a) => a.id === byId['library-system'].plannedArchitectureId);
    assert.deepEqual([planned.groups.length, planned.components.length, planned.dependencies.length], [0, 0, 0]);
    assert.equal(byId['library-system'].implementedArchitectureId, null);
  });

  it('give summary projects no architecture models', () => {
    for (const id of ['student-portal', 'booking-system']) {
      assert.equal(byId[id].detail, 'summary');
      assert.equal(byId[id].plannedArchitectureId, null);
      assert.equal(byId[id].implementedArchitectureId, null);
    }
  });

  it('reference only existing architectures of the right type and project', () => {
    for (const project of projects) {
      for (const type of ['planned', 'implemented']) {
        const id = project[`${type}ArchitectureId`];
        if (!id) continue;
        const architecture = architectures.find((a) => a.id === id);
        assert.ok(architecture, id);
        assert.equal(architecture.type, type);
        assert.equal(architecture.projectId, project.id);
      }
    }
  });
});

describe('canonical Online Store architecture', () => {
  for (const type of ['planned', 'implemented']) {
    const architecture = sampleArchitecture(type);
    const ids = new Set([...architecture.groups, ...architecture.components, ...architecture.dependencies].map((x) => x.id));
    const names = (groupId) => architecture.components.filter((c) => c.groupId === groupId).map((c) => c.name);

    it(`${type}: has the approved groups and members`, () => {
      assert.deepEqual(names('lc-user-management'), ['Login.js', 'Register.js', 'UserService.js', 'CartValidator.js']);
      assert.deepEqual(names('lc-purchase-management'), ['Cart.js', 'History.js', 'CartService.js']);
      assert.deepEqual(names('lc-shared-library'), ['DBConnection.js']);
      assert.equal(architecture.groups.find((g) => g.id === 'lc-shared-library').isShared, true);
    });

    it(`${type}: has the seven approved directed dependencies`, () => {
      const name = (id) => architecture.components.find((c) => c.id === id).name.replace('.js', '');
      assert.deepEqual(
        architecture.dependencies.map((d) => `${name(d.sourceId)}>${name(d.targetId)}`).sort(),
        ['Cart>CartService', 'CartService>DBConnection', 'CartValidator>CartService', 'History>CartService', 'Login>UserService', 'Register>UserService', 'UserService>DBConnection'],
      );
    });

    it(`${type}: has unique IDs and valid references`, () => {
      assert.equal(ids.size, architecture.groups.length + architecture.components.length + architecture.dependencies.length);
      const groupIds = new Set(architecture.groups.map((g) => g.id));
      const componentIds = new Set(architecture.components.map((c) => c.id));
      for (const c of architecture.components) assert.ok(groupIds.has(c.groupId), c.id);
      for (const d of architecture.dependencies) {
        assert.ok(componentIds.has(d.sourceId) && componentIds.has(d.targetId), d.id);
        assert.notEqual(d.sourceId, d.targetId);
      }
    });
  }

  it('source evidence exists only on the implemented model', () => {
    assert.ok(sampleArchitecture('planned').dependencies.every((d) => d.evidence === null));
    assert.ok(sampleArchitecture('implemented').dependencies.every((d) => d.evidence?.kind === 'import'));
  });
});

describe('predefined values match the graphs', () => {
  const dataset = onlineStoreDataset();
  const baseline = sampleArchitecture('implemented');
  const counts = countDependencies(baseline);

  it('baseline: 3 LCs, 8 RCs, 7 dependencies, 4 internal, 3 external, score 74', () => {
    const c = dataset.baseline.counts;
    assert.deepEqual([c.groups, c.components, c.dependencies, c.internal, c.external], [3, 8, 7, 4, 3]);
    assert.deepEqual([baseline.groups.length, baseline.components.length, counts.total, counts.internal, counts.external], [3, 8, 7, 4, 3]);
    assert.equal(dataset.baseline.score, 74);
    assert.deepEqual([...dataset.baseline.externalDependencyIds].sort(), counts.externalIds);
  });

  it('baseline per-group values match the graph (external counts include incident edges)', () => {
    for (const row of dataset.baseline.groups) {
      assert.deepEqual({ components: row.components, internal: row.internal, external: row.external }, counts.perGroup[row.groupId], row.groupId);
    }
    assert.deepEqual(dataset.baseline.groups.map((g) => g.score), [62, 85, 94]);
  });

  it('relocation: moving CartValidator.js gives 5 internal, 2 external, 7 total and score 88', () => {
    const improvement = dataset.improvements.find((i) => i.id === 'relocate-cart-validator');
    const moved = withComponentMoved(baseline, improvement.move.componentId, improvement.move.toGroupId);
    const after = countDependencies(moved);
    const r = improvement.result;
    assert.deepEqual([r.counts.internal, r.counts.external, r.counts.dependencies, r.score], [5, 2, 7, 88]);
    assert.deepEqual([after.internal, after.external, after.total], [5, 2, 7]);
    assert.deepEqual([...r.externalDependencyIds].sort(), after.externalIds);
    for (const row of r.groups) {
      assert.deepEqual({ components: row.components, internal: row.internal, external: row.external }, after.perGroup[row.groupId], row.groupId);
    }
  });

  it('findings F001-F003 reference existing components, groups and dependencies', () => {
    assert.deepEqual(dataset.findings.map((f) => [f.id, f.severity]), [['F001', 'high'], ['F002', 'medium'], ['F003', 'low']]);
    const has = (list, id) => list.some((x) => x.id === id);
    for (const f of dataset.findings) {
      for (const id of f.componentIds) assert.ok(has(baseline.components, id), `${f.id} ${id}`);
      for (const id of f.groupIds) assert.ok(has(baseline.groups, id), `${f.id} ${id}`);
      for (const id of f.relatedDependencyIds) assert.ok(has(baseline.dependencies, id), `${f.id} ${id}`);
      for (const a of f.approaches) assert.ok(a.improvementId === null || has(dataset.improvements, a.improvementId), `${f.id} ${a.id}`);
    }
  });

  it('F001 statistics match CartValidator.js in the graph', () => {
    const f001 = dataset.findings.find((f) => f.id === 'F001');
    const out = baseline.dependencies.filter((d) => d.sourceId === 'rc-cart-validator');
    const inc = baseline.dependencies.filter((d) => d.targetId === 'rc-cart-validator');
    assert.deepEqual(f001.stats, { incoming: inc.length, outgoing: out.length, internal: 0, external: 1 });
  });

  it('the shared-library finding is not presented as a defect', () => {
    const f003 = dataset.findings.find((f) => f.id === 'F003');
    assert.match(f003.summary, /not automatically a defect/);
  });

  it('the relocation resolves F001, asks to reassess F002 and keeps F003', () => {
    const outcomes = Object.fromEntries(dataset.improvements[0].findingOutcomes.map((o) => [o.findingId, o.status]));
    assert.deepEqual(outcomes, { F001: 'resolved', F002: 'reassess', F003: 'unchanged' });
  });

  it('the mismatch example moves a component that exists to a group that exists', () => {
    const move = dataset.comparison.mismatchExample.plannedMove;
    assert.ok(baseline.components.some((c) => c.id === move.componentId));
    assert.ok(baseline.groups.some((g) => g.id === move.toGroupId));
  });
});
