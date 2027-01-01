import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_PATH,
  MAX_HASH_LENGTH,
  ROUTES,
  createRouter,
  hrefFor,
  matchRoute,
  parseHash,
  runGuards,
} from '../../src/legacy/app/router.js';

describe('parseHash', () => {
  it('splits path, segments and query', () => {
    assert.deepEqual(parseHash('#/projects/p1/analysis?model=planned'), {
      ok: true,
      path: '/projects/p1/analysis',
      segments: ['projects', 'p1', 'analysis'],
      query: { model: 'planned' },
    });
  });

  it('accepts a hash without the leading "#"', () => {
    assert.equal(parseHash('/projects').path, '/projects');
  });

  it('treats "", "#" and "#/" as the root path', () => {
    for (const hash of ['', '#', '#/']) {
      assert.deepEqual(parseHash(hash), { ok: true, path: '/', segments: [], query: {} });
    }
  });

  it('removes one trailing slash', () => {
    assert.deepEqual(parseHash('#/projects/').segments, ['projects']);
  });

  it('decodes percent-encoded segments', () => {
    assert.deepEqual(parseHash('#/projects/a%2Db/editor').segments, ['projects', 'a-b', 'editor']);
  });

  it('parses multiple query parameters; the last repeated key wins', () => {
    assert.deepEqual(parseHash('#/x?a=1&b=two&a=3').query, { a: '3', b: 'two' });
  });

  it('rejects a path without a leading slash', () => {
    assert.deepEqual(parseHash('#projects'), { ok: false, reason: 'missing-leading-slash' });
  });

  it('rejects empty segments', () => {
    assert.deepEqual(parseHash('#//projects'), { ok: false, reason: 'empty-segment' });
    assert.deepEqual(parseHash('#/projects//editor'), { ok: false, reason: 'empty-segment' });
  });

  it('rejects malformed percent-encoding', () => {
    assert.deepEqual(parseHash('#/projects/%E0%A4%A/editor'), { ok: false, reason: 'malformed-encoding' });
  });

  it('rejects overly long hashes', () => {
    assert.deepEqual(parseHash(`#/${'a'.repeat(MAX_HASH_LENGTH)}`), { ok: false, reason: 'too-long' });
  });

  it('treats non-string input as the root path', () => {
    assert.equal(parseHash(undefined).path, '/');
    assert.equal(parseHash(null).path, '/');
  });
});

describe('matchRoute: matching', () => {
  const cases = [
    ['#/login', 'login', {}],
    ['#/register', 'register', {}],
    ['#/projects', 'projects', {}],
    ['#/projects/p1/editor', 'editor', { id: 'p1' }],
    ['#/projects/p1/analysis?model=planned', 'analysis', { id: 'p1' }],
    ['#/projects/p1/analysis?model=implemented', 'analysis', { id: 'p1' }],
    ['#/projects/p1/recommendations', 'recommendations', { id: 'p1' }],
    ['#/projects/p1/recommendations/f-7', 'finding', { id: 'p1', findingId: 'f-7' }],
    ['#/projects/p1/simulation', 'simulation', { id: 'p1' }],
  ];

  for (const [hash, name, params] of cases) {
    it(`${hash} -> ${name}`, () => {
      const match = matchRoute(hash);
      assert.equal(match.status, 'matched');
      assert.equal(match.name, name);
      assert.deepEqual(match.params, params);
    });
  }

  it('defines every required route exactly once', () => {
    const names = ROUTES.map((route) => route.name);
    assert.deepEqual(names, [
      'login',
      'register',
      'projects',
      'editor',
      'analysis',
      'recommendations',
      'finding',
      'simulation',
    ]);
  });

  it('marks login and register as auth layout, the rest as app layout', () => {
    for (const route of ROUTES) {
      const expected = ['login', 'register'].includes(route.name) ? 'auth' : 'app';
      assert.equal(route.layout, expected, route.name);
    }
  });

  it('titles the simulation route "Architecture Comparison & Simulation" (spec p. 9)', () => {
    assert.equal(matchRoute('#/projects/p1/simulation').route.title, 'Architecture Comparison & Simulation');
  });

  it('matches with a trailing slash', () => {
    assert.equal(matchRoute('#/projects/p1/editor/').name, 'editor');
  });
});

describe('matchRoute: project and finding IDs', () => {
  it('extracts the project ID', () => {
    assert.equal(matchRoute('#/projects/shop-app_2/simulation').params.id, 'shop-app_2');
  });

  it('extracts the project and finding IDs', () => {
    const match = matchRoute('#/projects/shop/recommendations/F123');
    assert.equal(match.params.id, 'shop');
    assert.equal(match.params.findingId, 'F123');
  });

  it('extracts IDs that were percent-encoded', () => {
    assert.equal(matchRoute('#/projects/p%31/editor').params.id, 'p1');
  });

  it('rejects IDs with disallowed characters', () => {
    for (const hash of [
      '#/projects/<script>/editor',
      '#/projects/a.b/editor',
      '#/projects/a%2Fb/editor',
      '#/projects/-leading/editor',
      '#/projects/p1/recommendations/bad%20id',
    ]) {
      const match = matchRoute(hash);
      assert.equal(match.status, 'not-found', hash);
      assert.equal(match.reason, 'invalid-parameter', hash);
    }
  });

  it('rejects IDs longer than 64 characters', () => {
    assert.equal(matchRoute(`#/projects/${'a'.repeat(65)}/editor`).status, 'not-found');
    assert.equal(matchRoute(`#/projects/${'a'.repeat(64)}/editor`).status, 'matched');
  });
});

describe('matchRoute: query parameters', () => {
  it('exposes the analysis model', () => {
    assert.equal(matchRoute('#/projects/p1/analysis?model=implemented').query.model, 'implemented');
  });

  it('redirects a missing model to the planned model', () => {
    assert.deepEqual(matchRoute('#/projects/p1/analysis'), {
      status: 'redirect',
      to: '/projects/p1/analysis?model=planned',
    });
  });

  it('redirects an unknown model to the planned model', () => {
    assert.deepEqual(matchRoute('#/projects/p1/analysis?model=bogus'), {
      status: 'redirect',
      to: '/projects/p1/analysis?model=planned',
    });
  });

  it('keeps unrelated query parameters when redirecting', () => {
    assert.equal(matchRoute('#/projects/p1/analysis?tab=x').to, '/projects/p1/analysis?tab=x&model=planned');
  });

  it('passes query parameters through on routes that declare none', () => {
    assert.deepEqual(matchRoute('#/projects?sort=name').query, { sort: 'name' });
  });
});

describe('matchRoute: default and unknown routes', () => {
  it('redirects the empty hash to the default route', () => {
    for (const hash of ['', '#', '#/', '#/?x=1']) {
      assert.deepEqual(matchRoute(hash), { status: 'redirect', to: DEFAULT_PATH }, hash);
    }
  });

  it('the default route is the projects route', () => {
    assert.equal(matchRoute(`#${DEFAULT_PATH}`).name, 'projects');
  });

  it('reports unknown paths as not found', () => {
    for (const hash of ['#/nope', '#/projects/p1', '#/projects/p1/unknown', '#/projects/p1/editor/extra', '#/LOGIN']) {
      const match = matchRoute(hash);
      assert.equal(match.status, 'not-found', hash);
      assert.equal(match.reason, 'no-matching-route', hash);
    }
  });

  it('reports malformed hashes as not found with a reason', () => {
    assert.equal(matchRoute('#projects').reason, 'missing-leading-slash');
    assert.equal(matchRoute('#/projects//editor').reason, 'empty-segment');
    assert.equal(matchRoute('#/%E0%A4%A').reason, 'malformed-encoding');
    assert.equal(matchRoute('#main-content').status, 'not-found');
  });
});

describe('hrefFor', () => {
  it('builds hrefs for named routes', () => {
    assert.equal(hrefFor('projects'), '#/projects');
    assert.equal(hrefFor('finding', { id: 'p1', findingId: 'f2' }), '#/projects/p1/recommendations/f2');
    assert.equal(hrefFor('analysis', { id: 'p1' }, { model: 'implemented' }), '#/projects/p1/analysis?model=implemented');
  });

  it('round-trips through matchRoute', () => {
    const match = matchRoute(hrefFor('finding', { id: 'shop', findingId: 'F-1' }));
    assert.equal(match.name, 'finding');
    assert.deepEqual(match.params, { id: 'shop', findingId: 'F-1' });
  });

  it('throws for unknown routes and invalid or missing parameters', () => {
    assert.throws(() => hrefFor('nope'), /Unknown route/);
    assert.throws(() => hrefFor('editor', {}), /Invalid value/);
    assert.throws(() => hrefFor('editor', { id: '../x' }), /Invalid value/);
  });
});

describe('runGuards', () => {
  const match = matchRoute('#/projects/p1/editor');

  it('allows when every guard returns true', () => {
    assert.deepEqual(runGuards(match, { auth: () => true, project: () => true }), { allow: true });
  });

  it('stops at the first guard that returns a redirect path', () => {
    const calls = [];
    const result = runGuards(match, {
      auth: () => (calls.push('auth'), '/login'),
      project: () => (calls.push('project'), true),
    });
    assert.deepEqual(result, { allow: false, redirect: '/login' });
    assert.deepEqual(calls, ['auth']);
  });

  it('passes the match and context to guards', () => {
    let received;
    runGuards(match, { auth: (m, c) => ((received = [m.name, c]), true), project: () => true }, 'ctx');
    assert.deepEqual(received, ['editor', 'ctx']);
  });

  it('throws for missing guards and invalid return values', () => {
    assert.throws(() => runGuards(match, {}), /Unknown route guard: auth/);
    assert.throws(() => runGuards(match, { auth: () => false, project: () => true }), TypeError);
  });

  it('allows routes without guards', () => {
    const routes = [{ name: 'open', pattern: '/open', layout: 'app', feature: 'x', title: 'Open', guards: [] }];
    assert.deepEqual(runGuards(matchRoute('#/open', routes), {}), { allow: true });
  });

  it('protects Login and Register with the guest guard (signed-in users go to Projects)', () => {
    assert.deepEqual(matchRoute('#/login').route.guards, ['guest']);
    assert.deepEqual(matchRoute('#/register').route.guards, ['guest']);
    assert.deepEqual(runGuards(matchRoute('#/login'), { guest: () => '/projects' }), { allow: false, redirect: '/projects' });
  });

  it('protects every application route with the auth guard', () => {
    for (const hash of ['#/projects', '#/projects/p1/editor', '#/projects/p1/analysis?model=planned', '#/projects/p1/recommendations', '#/projects/p1/recommendations/F001', '#/projects/p1/simulation']) {
      assert.ok(matchRoute(hash).route.guards.includes('auth'), hash);
    }
  });
});

/** Minimal stand-in for window: location.hash, history.replaceState, hashchange. */
function fakeWindow(initialHash = '') {
  const listeners = new Set();
  const entries = [initialHash];
  let index = 0;
  const win = {
    location: {
      get hash() {
        return entries[index];
      },
      set hash(value) {
        entries.splice(index + 1, Infinity, value.startsWith('#') ? value : `#${value}`);
        index += 1;
        listeners.forEach((listener) => listener());
      },
    },
    history: {
      replaceState(_state, _title, url) {
        entries[index] = url;
      },
      back() {
        index -= 1;
        listeners.forEach((listener) => listener());
      },
      forward() {
        index += 1;
        listeners.forEach((listener) => listener());
      },
      get length() {
        return entries.length;
      },
    },
    addEventListener: (type, listener) => type === 'hashchange' && listeners.add(listener),
    removeEventListener: (type, listener) => type === 'hashchange' && listeners.delete(listener),
  };
  return win;
}

describe('createRouter', () => {
  function setup(initialHash, guards = { auth: () => true, guest: () => true, project: () => true }) {
    const win = fakeWindow(initialHash);
    const seen = [];
    const router = createRouter({
      win,
      guards,
      onRoute: (match) => seen.push(match.name),
      onNotFound: (match) => seen.push(`404:${match.reason}`),
    });
    return { win, seen, router };
  }

  it('redirects the empty hash to the default route without adding history', () => {
    const { win, seen, router } = setup('');
    router.start();
    assert.equal(win.location.hash, '#/projects');
    assert.equal(win.history.length, 1);
    assert.deepEqual(seen, ['projects']);
  });

  it('navigates and follows browser back and forward', () => {
    const { win, seen, router } = setup('#/projects');
    router.start();
    router.navigate('/projects/p1/editor');
    router.navigate('/projects/p1/simulation');
    win.history.back();
    win.history.back();
    win.history.forward();
    assert.deepEqual(seen, ['projects', 'editor', 'simulation', 'editor', 'projects', 'editor']);
  });

  it('re-resolves when navigating to the current path', () => {
    const { seen, router } = setup('#/projects');
    router.start();
    router.navigate('/projects');
    assert.deepEqual(seen, ['projects', 'projects']);
  });

  it('reports unknown routes', () => {
    const { seen, router } = setup('#/nope');
    router.start();
    assert.deepEqual(seen, ['404:no-matching-route']);
  });

  it('applies guard redirects', () => {
    const { win, seen, router } = setup('#/projects/p1/editor', {
      auth: () => '/login',
      guest: () => true,
      project: () => true,
    });
    router.start();
    assert.equal(win.location.hash, '#/login');
    assert.deepEqual(seen, ['login']);
  });

  it('stops redirect loops', () => {
    const { seen, router } = setup('#/projects', { auth: () => '/projects', project: () => true });
    router.start();
    assert.deepEqual(seen, ['404:redirect-loop']);
  });

  it('stops listening after the returned stop function is called', () => {
    const { seen, router, win } = setup('#/projects');
    const stop = router.start();
    stop();
    win.location.hash = '#/login';
    assert.deepEqual(seen, ['projects']);
  });
});
