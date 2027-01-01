/**
 * Hash router.
 *
 * The pure functions (parseHash, matchRoute, hrefFor, runGuards) have no
 * browser dependencies so they can be tested with node:test. createRouter
 * connects them to window.location and the hashchange event, which covers
 * link clicks as well as browser back/forward navigation.
 *
 * The router knows nothing about features or the DOM: each route names its
 * layout and feature key, and the application core (main.js) maps those to
 * the features' public entry points.
 */

/** Allowed shape for :id and :findingId parameters. */
export const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

/** Hashes longer than this are rejected as malformed. */
export const MAX_HASH_LENGTH = 2048;

/** Where an empty hash ("", "#", "#/") is sent. */
export const DEFAULT_PATH = '/projects';

/** Upper bound on consecutive redirects in one resolution (loop protection). */
export const MAX_REDIRECTS = 5;

/**
 * Route table.
 * - layout: 'auth' (no project navigation) or 'app'
 * - feature: key the application core maps to a feature entry point
 * - nav: which navigation item is marked active
 * - guards: names of guard functions supplied to createRouter
 * - query: query parameters with an allowed set of values and a default
 */
export const ROUTES = Object.freeze(
  [
    { name: 'login', pattern: '/login', layout: 'auth', feature: 'auth', title: 'Sign in', guards: ['guest'] },
    { name: 'register', pattern: '/register', layout: 'auth', feature: 'auth', title: 'Register', guards: ['guest'] },
    {
      name: 'projects',
      pattern: '/projects',
      layout: 'app',
      feature: 'projects',
      nav: 'projects',
      title: 'Projects',
      guards: ['auth'],
    },
    {
      name: 'editor',
      pattern: '/projects/:id/editor',
      layout: 'app',
      feature: 'architecture-editor',
      nav: 'editor',
      title: 'Architecture Editor',
      guards: ['auth', 'project'],
    },
    {
      name: 'analysis',
      pattern: '/projects/:id/analysis',
      layout: 'app',
      feature: 'analysis',
      nav: 'analysis',
      title: 'Architecture Analysis',
      guards: ['auth', 'project'],
      query: { model: { values: ['planned', 'implemented'], default: 'planned' } },
    },
    {
      name: 'recommendations',
      pattern: '/projects/:id/recommendations',
      layout: 'app',
      feature: 'recommendations',
      nav: 'recommendations',
      title: 'Architecture Improvement Center',
      guards: ['auth', 'project'],
    },
    {
      name: 'finding',
      pattern: '/projects/:id/recommendations/:findingId',
      layout: 'app',
      feature: 'recommendations',
      nav: 'recommendations',
      title: 'Finding Explorer',
      guards: ['auth', 'project'],
    },
    {
      name: 'simulation',
      pattern: '/projects/:id/simulation',
      layout: 'app',
      feature: 'simulation',
      nav: 'simulation',
      title: 'Architecture Comparison & Simulation',
      guards: ['auth', 'project'],
    },
  ].map((route) => Object.freeze({ ...route, guards: Object.freeze([...route.guards]) })),
);

/**
 * Split a location hash into a normalized path, decoded segments and query.
 * @param {string} hash e.g. "#/projects/p1/analysis?model=planned"
 * @returns {{ok: true, path: string, segments: string[], query: Record<string,string>}
 *          | {ok: false, reason: string}}
 */
export function parseHash(hash) {
  const raw = typeof hash === 'string' ? hash : '';
  if (raw.length > MAX_HASH_LENGTH) return { ok: false, reason: 'too-long' };

  const body = raw.startsWith('#') ? raw.slice(1) : raw;
  const queryStart = body.indexOf('?');
  let path = queryStart === -1 ? body : body.slice(0, queryStart);
  const query = parseQuery(queryStart === -1 ? '' : body.slice(queryStart + 1));

  if (path === '' || path === '/') return { ok: true, path: '/', segments: [], query };
  if (!path.startsWith('/')) return { ok: false, reason: 'missing-leading-slash' };

  if (path.endsWith('/')) path = path.slice(0, -1);
  const rawSegments = path.slice(1).split('/');
  if (rawSegments.some((segment) => segment === '')) return { ok: false, reason: 'empty-segment' };

  let segments;
  try {
    segments = rawSegments.map((segment) => decodeURIComponent(segment));
  } catch {
    return { ok: false, reason: 'malformed-encoding' };
  }
  return { ok: true, path, segments, query };
}

function parseQuery(search) {
  // URLSearchParams decodes leniently and never throws; for repeated keys the
  // last value wins.
  return Object.fromEntries(new URLSearchParams(search));
}

/**
 * Resolve a hash against the route table.
 * @returns {{status: 'matched', name: string, route: object, path: string,
 *            params: Record<string,string>, query: Record<string,string>}
 *          | {status: 'redirect', to: string}
 *          | {status: 'not-found', path: string, reason: string}}
 */
export function matchRoute(hash, routes = ROUTES) {
  const parsed = parseHash(hash);
  if (!parsed.ok) return notFound(hash, parsed.reason);
  if (parsed.segments.length === 0) return { status: 'redirect', to: DEFAULT_PATH };

  for (const route of routes) {
    const result = matchPattern(route.pattern, parsed.segments);
    if (result === null) continue;
    if (result.invalid) return notFound(parsed.path, 'invalid-parameter');

    const { query, changed } = normalizeQuery(route, parsed.query);
    if (changed) return { status: 'redirect', to: buildPath(route, result.params, query) };

    return { status: 'matched', name: route.name, route, path: parsed.path, params: result.params, query };
  }
  return notFound(parsed.path, 'no-matching-route');
}

function notFound(path, reason) {
  return { status: 'not-found', path: typeof path === 'string' ? path : '', reason };
}

/** Returns null when the literal segments differ, otherwise params (or invalid). */
function matchPattern(pattern, segments) {
  const parts = pattern.slice(1).split('/');
  if (parts.length !== segments.length) return null;

  const params = {};
  let invalid = false;
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    if (part.startsWith(':')) {
      if (!ID_PATTERN.test(segments[i])) invalid = true;
      params[part.slice(1)] = segments[i];
    } else if (part !== segments[i]) {
      return null;
    }
  }
  return invalid ? { invalid: true } : { params };
}

/** Fill in missing or disallowed values for the route's declared query params. */
function normalizeQuery(route, query) {
  const result = { ...query };
  let changed = false;
  for (const [key, spec] of Object.entries(route.query ?? {})) {
    if (!spec.values.includes(result[key])) {
      result[key] = spec.default;
      changed = true;
    }
  }
  return { query: result, changed };
}

function buildPath(route, params = {}, query = {}) {
  const path = route.pattern.replace(/:([A-Za-z]+)/g, (_, key) => {
    const value = params[key];
    if (typeof value !== 'string' || !ID_PATTERN.test(value)) {
      throw new Error(`Invalid value for route parameter "${key}" in route "${route.name}"`);
    }
    return encodeURIComponent(value);
  });
  const search = new URLSearchParams(query).toString();
  return search ? `${path}?${search}` : path;
}

/**
 * Build an href ("#/...") for a named route. Throws for unknown routes or
 * invalid parameters so broken links fail loudly during development.
 */
export function hrefFor(name, params = {}, query = {}, routes = ROUTES) {
  const route = routes.find((candidate) => candidate.name === name);
  if (!route) throw new Error(`Unknown route: ${name}`);
  return `#${buildPath(route, params, query)}`;
}

/**
 * Run a matched route's guards in order.
 * A guard is (match, context) => true | redirectPath. The first guard that
 * returns a path stops the run.
 * @returns {{allow: true} | {allow: false, redirect: string}}
 */
export function runGuards(match, guards = {}, context = undefined) {
  for (const name of match.route.guards ?? []) {
    const guard = guards[name];
    if (typeof guard !== 'function') throw new Error(`Unknown route guard: ${name}`);
    const outcome = guard(match, context);
    if (outcome === true) continue;
    if (typeof outcome === 'string' && outcome.startsWith('/')) return { allow: false, redirect: outcome };
    throw new TypeError(`Route guard "${name}" must return true or a path starting with "/"`);
  }
  return { allow: true };
}

/**
 * Connect the router to the browser.
 * @param {object} options
 * @param {(match: object) => void} options.onRoute called for an allowed match
 * @param {(match: object) => void} options.onNotFound called for unknown routes
 * @param {Record<string, Function>} [options.guards]
 * @param {() => unknown} [options.getContext] value passed to guards
 * @param {object[]} [options.routes]
 * @param {Window} [options.win] injectable for tests
 */
export function createRouter({
  onRoute,
  onNotFound,
  guards = {},
  getContext = () => undefined,
  routes = ROUTES,
  win = globalThis.window,
}) {
  let redirectCount = 0;

  function resolve() {
    const match = matchRoute(win.location.hash, routes);
    if (match.status === 'redirect') return redirect(match.to);
    if (match.status === 'not-found') {
      redirectCount = 0;
      return onNotFound(match);
    }
    const decision = runGuards(match, guards, getContext());
    if (!decision.allow) return redirect(decision.redirect);
    redirectCount = 0;
    return onRoute(match);
  }

  function redirect(to) {
    redirectCount += 1;
    if (redirectCount > MAX_REDIRECTS) {
      redirectCount = 0;
      return onNotFound({ status: 'not-found', path: to, reason: 'redirect-loop' });
    }
    // replaceState keeps the redirected-from URL out of history and does not
    // fire hashchange, so resolve synchronously.
    win.history.replaceState(null, '', `#${to}`);
    return resolve();
  }

  return {
    start() {
      win.addEventListener('hashchange', resolve);
      resolve();
      return () => win.removeEventListener('hashchange', resolve);
    },
    /** Navigate to a path such as "/projects". Adds a history entry. */
    navigate(path) {
      const target = `#${path}`;
      if (win.location.hash === target) resolve();
      else win.location.hash = target;
    },
    resolve,
  };
}
