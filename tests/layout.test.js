// Tests for the DOM-free parts of layout.js: the navigation model and the
// context label. Rendering, focus and styling need real browser checks.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { APP_NAME, MAIN_NAV, buildNavItems, contextLabel } from '../src/app/layout.js';
import { ROUTES, hrefFor, matchRoute } from '../src/app/router.js';

describe('main navigation model', () => {
  it('has the five wireframe tabs in order (spec pp. 4-9)', () => {
    assert.deepEqual(
      MAIN_NAV.map((item) => item.label),
      ['Projects', 'Editor', 'Analysis', 'Recommendations', 'Proposed Architecture'],
    );
  });

  it('shows all five tabs without a project; only Projects is available', () => {
    const items = buildNavItems({ hrefFor });
    assert.equal(items.length, 5);
    assert.deepEqual(
      items.map((item) => [item.key, item.available, item.href]),
      [
        ['projects', true, '#/projects'],
        ['editor', false, null],
        ['analysis', false, null],
        ['recommendations', false, null],
        ['simulation', false, null],
      ],
    );
  });

  it('links every tab to the project when a project is in context', () => {
    const items = buildNavItems({ projectId: 'p1', hrefFor });
    assert.deepEqual(
      items.map((item) => item.href),
      [
        '#/projects',
        '#/projects/p1/editor',
        '#/projects/p1/analysis?model=planned',
        '#/projects/p1/recommendations',
        '#/projects/p1/simulation',
      ],
    );
    assert.ok(items.every((item) => item.available));
  });

  it('every tab href resolves to a real route (no dead links)', () => {
    for (const item of buildNavItems({ projectId: 'p1', hrefFor })) {
      const match = matchRoute(item.href);
      assert.equal(match.status, 'matched', item.href);
      assert.equal(match.route.nav, item.key, item.href);
    }
  });

  it('marks exactly one tab active for each app route', () => {
    for (const route of ROUTES.filter((candidate) => candidate.layout === 'app')) {
      const items = buildNavItems({ projectId: 'p1', activeKey: route.nav, hrefFor });
      const active = items.filter((item) => item.active).map((item) => item.key);
      assert.deepEqual(active, [route.nav], route.name);
    }
  });

  it('maps the finding route to the Recommendations tab', () => {
    const match = matchRoute('#/projects/p1/recommendations/F001');
    const active = buildNavItems({ projectId: 'p1', activeKey: match.route.nav, hrefFor }).find((item) => item.active);
    assert.equal(active.label, 'Recommendations');
  });

  it('marks no tab active when there is no route (not-found page)', () => {
    assert.ok(buildNavItems({ hrefFor }).every((item) => !item.active));
  });
});

describe('header context and brand', () => {
  it('uses the brand "ArchAnalyzer" without a suffix', () => {
    assert.equal(APP_NAME, 'ArchAnalyzer');
  });

  it('shows honest labels when there is no project or session', () => {
    assert.equal(contextLabel(), 'No project selected / Not signed in');
  });

  it('shows the project name and the user name (spec pp. 4-9)', () => {
    assert.equal(contextLabel({ projectName: 'Online Store', userName: 'Demo User' }), 'Online Store / Demo User');
    assert.equal(contextLabel({ userName: 'Demo User' }), 'No project selected / Demo User');
  });
});
