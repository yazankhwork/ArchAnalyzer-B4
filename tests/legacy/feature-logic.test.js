// Pure logic behind the screens: dashboard list, findings filters,
// simulation (original/proposed separation) and the diagram layout.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { onlineStoreDataset, readFixtures, sampleArchitecture } from './helpers.js';
import { describeFiles, filterProjects, openTarget, projectStats } from '../../src/legacy/features/projects/project-list.js';
import { estimatedPotential, filterFindings, findingCategories } from '../../src/legacy/features/recommendations/finding-filters.js';
import { buildProposed, findingOutcomes, formatDifference, normalizeMode } from '../../src/legacy/features/simulation/simulation-model.js';
import { computeGraphLayout, edgePoints } from '../../src/legacy/shared/components/graph-layout.js';
import { groupColors } from '../../src/legacy/shared/components/graph.js';
import { highlightFor } from '../../src/legacy/features/analysis/analysis-view.js';
import { withComponentMoved } from '../../src/legacy/shared/utils/architecture.js';

describe('dashboard project list', () => {
  const { projects } = readFixtures();

  it('summary tiles: 4 total, 3 analyzed, 1 draft (spec page 4)', () => {
    assert.deepEqual(projectStats(projects), { total: 4, analyzed: 3, drafts: 1 });
  });

  it('searches name and description, case-insensitively', () => {
    assert.deepEqual(filterProjects(projects, { query: 'STORE' }).map((p) => p.id), ['online-store']);
    assert.deepEqual(filterProjects(projects, { query: 'empty planned' }).map((p) => p.id), ['library-system']);
    assert.equal(filterProjects(projects, { query: 'zzz' }).length, 0);
  });

  it('filters by status', () => {
    assert.deepEqual(filterProjects(projects, { status: 'draft' }).map((p) => p.id), ['library-system']);
    assert.equal(filterProjects(projects, { status: 'analyzed' }).length, 3);
  });

  it('sorts by score (no score last), name and update time', () => {
    assert.deepEqual(filterProjects(projects, { sort: 'score' }).map((p) => p.score), [86, 74, 68, null]);
    assert.deepEqual(filterProjects(projects, { sort: 'name' }).map((p) => p.name), ['Booking System', 'Library System', 'Online Store', 'Student Portal']);
    assert.equal(filterProjects(projects, { sort: 'updated' })[0].id, 'library-system');
  });

  it('does not change the input list', () => {
    const copy = structuredClone(projects);
    filterProjects(projects, { sort: 'name' });
    assert.deepEqual(projects, copy);
  });

  it('opens editable projects in the editor, others in analysis', () => {
    const byId = Object.fromEntries(projects.map((p) => [p.id, p]));
    assert.equal(openTarget(byId['online-store']).route, 'editor');
    assert.equal(openTarget(byId['library-system']).route, 'editor');
    assert.deepEqual(openTarget(byId['student-portal']), { route: 'analysis', query: { model: 'implemented' } });
    assert.equal(openTarget({ plannedArchitectureId: null, implementedArchitectureId: 'x', detail: 'full' }).route, 'analysis');
  });

  it('summarises selected files without reading them', () => {
    assert.equal(describeFiles([{ name: 'a.js', size: 512 }]), '1 file, 512 B');
    assert.equal(describeFiles([{ size: 1024 }, { size: 1536 }]), '2 files, 2.5 KB');
  });
});

describe('findings filters', () => {
  const { findings } = onlineStoreDataset();

  it('sorts by priority by default', () => {
    assert.deepEqual(filterFindings(findings).map((f) => f.id), ['F001', 'F002', 'F003']);
    assert.deepEqual(filterFindings(findings, { sort: 'priority-asc' }).map((f) => f.id), ['F003', 'F002', 'F001']);
  });

  it('filters by search text, category, priority and logical group', () => {
    assert.deepEqual(filterFindings(findings, { query: 'dbconnection' }).map((f) => f.id), ['F003']);
    assert.deepEqual(filterFindings(findings, { category: 'Internal connectivity' }).map((f) => f.id), ['F002']);
    assert.deepEqual(filterFindings(findings, { severity: 'high' }).map((f) => f.id), ['F001']);
    assert.deepEqual(filterFindings(findings, { groupId: 'lc-user-management' }).map((f) => f.id), ['F001', 'F002']);
    assert.equal(findingCategories(findings).length, 3);
  });

  it('estimated potential is the predefined relocation score (88)', () => {
    assert.equal(estimatedPotential(onlineStoreDataset()), 88);
    assert.equal(estimatedPotential({ improvements: [] }), null);
  });
});

describe('simulation', () => {
  const dataset = onlineStoreDataset();

  it('without a selection the proposed model equals the baseline (74, no change)', () => {
    const baseline = sampleArchitecture('implemented');
    const result = buildProposed(baseline, dataset, []);
    assert.equal(result.result.score, 74);
    assert.deepEqual(result.architecture.components, baseline.components);
    assert.deepEqual(result.movedComponentIds, []);
  });

  it('relocating CartValidator.js gives the predefined 88 and leaves the original unchanged', () => {
    const baseline = sampleArchitecture('implemented');
    const before = JSON.stringify(baseline);
    const proposed = buildProposed(baseline, dataset, ['relocate-cart-validator']);
    assert.equal(JSON.stringify(baseline), before, 'original model unchanged');
    assert.equal(proposed.architecture.type, 'proposed');
    assert.equal(proposed.architecture.baselineId, baseline.id);
    assert.equal(proposed.architecture.components.find((c) => c.id === 'rc-cart-validator').groupId, 'lc-purchase-management');
    assert.deepEqual([proposed.result.score, proposed.result.counts.internal, proposed.result.counts.external], [88, 5, 2]);
    assert.deepEqual(proposed.movedComponentIds, ['rc-cart-validator']);
    assert.deepEqual(proposed.changedDependencyIds, ['dep-cart-validator-cart-service']);
    assert.equal(formatDifference(74, proposed.result.score), '+14');
  });

  it('reset (empty selection) restores the baseline view', () => {
    const baseline = sampleArchitecture('implemented');
    buildProposed(baseline, dataset, ['relocate-cart-validator']);
    assert.equal(buildProposed(baseline, dataset, []).result.score, 74);
  });

  it('finding outcomes: open before, resolved / reassess / unchanged after', () => {
    assert.ok(findingOutcomes(dataset, []).every((o) => o.status === 'open'));
    assert.deepEqual(findingOutcomes(dataset, ['relocate-cart-validator']).map((o) => o.status), ['resolved', 'reassess', 'unchanged']);
  });

  it('supports the three comparison modes, defaulting to Implemented vs. Proposed', () => {
    assert.equal(normalizeMode('planned-implemented').other, 'implemented');
    assert.equal(normalizeMode('planned-proposed').original, 'planned');
    assert.equal(normalizeMode('bogus').value, 'implemented-proposed');
    assert.equal(formatDifference(null, 5), '--');
  });
});

describe('analysis highlights', () => {
  const baseline = onlineStoreDataset().baseline;
  const architecture = sampleArchitecture('implemented');

  it('uses the predefined highlight lists', () => {
    assert.deepEqual(highlightFor('findings', architecture, baseline).components, ['rc-cart-validator']);
    assert.equal(highlightFor('external', architecture, baseline).dependencies.length, 3);
    assert.deepEqual(highlightFor('shared', architecture, baseline).groups, ['lc-shared-library']);
    assert.deepEqual(highlightFor('none', architecture, baseline), {});
    assert.deepEqual(highlightFor('findings', architecture, null), {});
  });
});

describe('diagram layout', () => {
  const architecture = sampleArchitecture('implemented');
  const layout = computeGraphLayout(architecture);

  it('places every group and component', () => {
    assert.equal(Object.keys(layout.groups).length, 3);
    assert.equal(Object.keys(layout.nodes).length, 8);
  });

  it('matches the wireframe arrangement: Login/Register above UserService above CartValidator', () => {
    const y = (id) => layout.nodes[id].y;
    assert.equal(y('rc-login'), y('rc-register'));
    assert.ok(y('rc-login') < y('rc-user-service'));
    assert.ok(y('rc-user-service') < y('rc-cart-validator'));
  });

  it('puts the shared library on its own row below the other groups', () => {
    const shared = layout.groups['lc-shared-library'];
    assert.ok(shared.y > layout.groups['lc-user-management'].y + layout.groups['lc-user-management'].height);
  });

  it('keeps components inside their group box', () => {
    for (const c of architecture.components) {
      const n = layout.nodes[c.id];
      const g = layout.groups[c.groupId];
      assert.ok(n.x >= g.x && n.x + n.width <= g.x + g.width && n.y >= g.y && n.y + n.height <= g.y + g.height, c.id);
    }
  });

  it('puts an unconnected bottom-row component on the outer side, away from the shared group', () => {
    const cv = layout.nodes['rc-cart-validator'];
    const us = layout.nodes['rc-user-service'];
    assert.ok(cv.x < us.x, 'CartValidator is left of UserService');
    assert.equal(cv.x, layout.groups['lc-user-management'].x + 16);
  });

  it('placeLast puts a moved component on its own bottom row (simulation)', () => {
    const moved = withComponentMoved(architecture, 'rc-cart-validator', 'lc-purchase-management');
    const l = computeGraphLayout(moved, { placeLast: ['rc-cart-validator'] });
    assert.ok(l.nodes['rc-cart-validator'].y > l.nodes['rc-cart-service'].y);
    assert.equal(l.groups['lc-purchase-management'].width, layout.groups['lc-purchase-management'].width, 'same width as the original');
  });

  it('handles empty models and empty groups', () => {
    assert.deepEqual(computeGraphLayout({ groups: [], components: [], dependencies: [] }).nodes, {});
    const one = computeGraphLayout({ groups: [{ id: 'g', name: 'G', isShared: false }], components: [], dependencies: [] });
    assert.ok(one.groups.g.height > 0);
  });

  it('arrows start and end on the box borders', () => {
    const p = edgePoints({ x: 0, y: 0, width: 100, height: 20 }, { x: 0, y: 100, width: 100, height: 20 });
    assert.deepEqual([p.x1, p.y1, p.x2, p.y2], [50, 20, 50, 100]);
  });

  it('colours shared groups green and the others blue then purple', () => {
    assert.deepEqual(groupColors(architecture), { 'lc-user-management': 'blue', 'lc-purchase-management': 'purple', 'lc-shared-library': 'green' });
  });
});
