// Boundary rules that complement import-rules.test.js: DOM-free utilities and
// pure modules, what repositories may share, and the route -> feature wiring.
// Every rule is a function that returns its violations, so each one is also
// run on a synthetic input that breaks it. Regex-based (no parser).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { posix, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ROUTES } from '../../src/legacy/app/router.js';

const SRC = fileURLToPath(new URL('../../src/legacy/', import.meta.url));
const DOM_HELPERS = 'shared/components/dom.js';
const PURE_MODULES = [
  'features/architecture-editor/editor-model.js',
  'features/simulation/simulation-model.js',
  'features/recommendations/finding-filters.js',
  'features/projects/project-list.js',
  'shared/components/graph-layout.js',
];

/* ---------- Reading source text ---------- */

// Comments and strings are matched together, so "//" inside a string is not a comment.
const TOKEN_RE = /\/\*[\s\S]*?\*\/|\/\/[^\n]*|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g;
const stripComments = (text) => text.replace(TOKEN_RE, (t) => (t.startsWith('/') ? ' ' : t));
/** Also empties '...' and "..."; templates stay because they can contain code. */
const codeOnly = (text) => text.replace(TOKEN_RE, (t) => (t.startsWith('`') ? t : t.startsWith('/') ? ' ' : "''"));

const IMPORT_RE = /^\s*(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]/gm;

/** { file: text } -> { file: [imported files] }, with paths relative to src. */
function buildGraph(sources) {
  return Object.fromEntries(
    Object.entries(sources).map(([file, text]) => [
      file,
      [...stripComments(text).matchAll(IMPORT_RE)]
        .map((m) => m[1] ?? m[2] ?? m[3])
        .filter((spec) => spec.startsWith('.'))
        .map((spec) => posix.join(posix.dirname(file), spec)),
    ]),
  );
}

/* ---------- Rules: each returns a list of violations ---------- */

const BROWSER_GLOBAL_RE = new RegExp(
  '(?<![.\\w$])(?:' +
    'document|window|globalThis|navigator|localStorage|sessionStorage|getComputedStyle|requestAnimationFrame|' +
    'Node|NodeList|Element|(?:HTML|SVG)\\w*Element|Document|DocumentFragment|Text|Event|\\w+Event|EventTarget|' +
    'FormData|DOMParser|FileReader|CSS|\\w+Observer|' +
    'location(?=\\s*\\.)|history(?=\\s*\\.\\s*(?:pushState|replaceState|back|forward|go)\\b)' +
    ')(?![\\w$])',
  'g',
);

function browserGlobals(text) {
  return [...new Set(codeOnly(text).match(BROWSER_GLOBAL_RE) ?? [])];
}

/** "file: global" for each browser global used directly in `files`; a missing file is a violation too. */
function browserGlobalViolations(sourceMap, files) {
  return files.flatMap((file) => (file in sourceMap ? browserGlobals(sourceMap[file]).map((name) => `${file}: ${name}`) : [`${file}: missing`]));
}

/** Import path from `start` to `target` ("a -> b -> c"), or null when it is never reached. */
function importPath(graph, start, target) {
  const queue = [[start]];
  const seen = new Set([start]);
  for (const path of queue) {
    for (const next of graph[path.at(-1)] ?? []) {
      if (next === target) return [...path, next].join(' -> ');
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push([...path, next]);
    }
  }
  return null;
}

function repositorySharedViolations(graph) {
  return Object.entries(graph)
    .filter(([file]) => file.startsWith('data/repositories/'))
    .flatMap(([file, targets]) =>
      targets.filter((t) => t.startsWith('shared/') && !t.startsWith('shared/utils/')).map((t) => `${file} -> ${t}`),
    );
}

const MOUNT_RE = /export\s+(?:async\s+)?function\s+mount\b|export\s+const\s+mount\s*=|export\s*\{[^}]*\bmount\s*[,}]/;

/** { feature key: variable name } from the FEATURES object in main.js. */
function featureMap(mainText) {
  const body = /const\s+FEATURES\s*=[^{]*\{([^}]*)\}/.exec(stripComments(mainText))?.[1] ?? '';
  return Object.fromEntries(
    [...body.matchAll(/(?:^|,)\s*(?:'([^']+)'|"([^"]+)"|([\w$]+))\s*(?::\s*([\w$]+))?\s*(?=,|$)/g)].map((m) => {
      const key = m[1] ?? m[2] ?? m[3];
      return [key, m[4] ?? key];
    }),
  );
}

function routeFeatureViolations(routes, sources) {
  const main = stripComments(sources['app/main.js'] ?? '');
  const features = featureMap(main);
  return [...new Set(routes.map((r) => r.feature))].flatMap((feature) => {
    const entry = `features/${feature}/index.js`;
    const problems = [];
    if (!(entry in sources)) problems.push(`${entry} is missing`);
    else if (!MOUNT_RE.test(stripComments(sources[entry]))) problems.push(`${entry} does not export mount`);
    if (!Object.hasOwn(features, feature)) problems.push(`FEATURES has no key "${feature}"`);
    else {
      const imported = [...main.matchAll(/import\s*\*\s*as\s+([\w$]+)\s+from\s*['"]([^'"]+)['"]/g)].find((m) => m[1] === features[feature]);
      if (imported?.[2] !== `../${entry}`) problems.push(`FEATURES["${feature}"] is not ${entry}`);
    }
    return problems;
  });
}

/* ---------- The real source ---------- */

const sources = Object.fromEntries(
  readdirSync(SRC, { recursive: true })
    .filter((f) => f.endsWith('.js'))
    .map((f) => f.split(sep).join('/'))
    .map((f) => [f, readFileSync(`${SRC}${f}`, 'utf8')]),
);
const graph = buildGraph(sources);
const utilities = Object.keys(sources).filter((f) => f.startsWith('shared/utils/'));

describe('shared utilities are DOM-free', () => {
  it('detects browser globals in code, but not in comments, strings or property names', () => {
    const bad = {
      'const a = document.createElement("p");': ['document'],
      'if (x instanceof Node) y();': ['Node'],
      'x instanceof HTMLInputElement': ['HTMLInputElement'],
      'const url = "http://a"; window.scrollTo(0, 0);': ['window'],
      'const t = `${document.title}`;': ['document'],
      'globalThis["document"]': ['globalThis'],
      'new FormData(form)': ['FormData'],
      'location.hash = "#/x"': ['location'],
    };
    for (const [code, expected] of Object.entries(bad)) assert.deepEqual(browserGlobals(code), expected, code);

    const good = '/* document.body */\n// window.x\nconst s = "the document window"; // Node\nmodel.document = findNode(s);';
    assert.deepEqual(browserGlobals(good), []);
  });

  it('detects the globals used by the real DOM helpers', () => {
    const found = browserGlobals(sources[DOM_HELPERS]);
    for (const name of ['document', 'Node', 'CSS']) assert.ok(found.includes(name), name);
  });

  it('no file in shared/utils uses a DOM or browser global', () => {
    for (const name of ['architecture.js', 'validation.js', 'persistence.js']) assert.ok(utilities.includes(`shared/utils/${name}`), name);
    assert.ok(!utilities.includes('shared/utils/dom.js'), 'the DOM helpers moved to shared/components');
    for (const file of utilities) assert.deepEqual(browserGlobals(sources[file]), [], file);
  });
});

describe('pure modules never reach the DOM helpers', () => {
  it('detects direct, transitive, re-exported and dynamic imports', () => {
    const synthetic = buildGraph({
      'f/direct.js': "import { el } from '../shared/components/dom.js';",
      'f/multiline.js': "import {\n  el,\n} from '../shared/components/dom.js';",
      'f/transitive.js': "import { a } from './middle.js';",
      'f/middle.js': "export * from './cycle.js';\nexport * from './direct.js';",
      'f/cycle.js': "import './middle.js';",
      'f/dynamic.js': "const load = () => import('../shared/components/dom.js');",
      'f/clean.js': "// import { el } from '../shared/components/dom.js';\nimport './other.js';",
      'f/other.js': '',
    });
    assert.equal(importPath(synthetic, 'f/direct.js', DOM_HELPERS), `f/direct.js -> ${DOM_HELPERS}`);
    assert.equal(importPath(synthetic, 'f/transitive.js', DOM_HELPERS), `f/transitive.js -> f/middle.js -> f/direct.js -> ${DOM_HELPERS}`);
    for (const file of ['f/multiline.js', 'f/cycle.js', 'f/dynamic.js']) assert.ok(importPath(synthetic, file, DOM_HELPERS), file);
    assert.equal(importPath(synthetic, 'f/clean.js', DOM_HELPERS), null);
  });

  it('finds the DOM helpers from real view modules (the real graph is connected)', () => {
    assert.ok(DOM_HELPERS in sources);
    assert.ok(importPath(graph, 'shared/components/ui.js', DOM_HELPERS));
    assert.ok(importPath(graph, 'features/projects/project-dialogs.js', DOM_HELPERS));
  });

  for (const file of PURE_MODULES) {
    it(file, () => {
      assert.ok(file in sources, `${file} exists`);
      assert.equal(importPath(graph, file, DOM_HELPERS), null);
    });
  }
});

describe('pure modules use no browser globals themselves', () => {
  it('detects a pure module that touches the DOM without importing the helpers', () => {
    const synthetic = {
      'f/bad-model.js': 'export const title = () => document.title;\nexport const save = (v) => localStorage.setItem("x", v);',
      'f/good-model.js': '// not document.title\nexport const undo = (history) => history.past.at(-1);',
    };
    assert.deepEqual(browserGlobalViolations(synthetic, ['f/bad-model.js', 'f/good-model.js', 'f/renamed.js']), [
      'f/bad-model.js: document',
      'f/bad-model.js: localStorage',
      'f/renamed.js: missing',
    ]);
  });

  for (const file of PURE_MODULES) {
    it(`${file} uses none`, () => assert.deepEqual(browserGlobalViolations(sources, [file]), []));
  }
});

describe('repositories share only utilities', () => {
  it('detects an import from shared/components', () => {
    const synthetic = buildGraph({
      'data/repositories/bad.js': "import { el } from '../../shared/components/dom.js';",
      'data/repositories/good.js': "import { x } from '../../shared/utils/x.js';\nimport './bad.js';",
      'features/a/index.js': "import '../../shared/components/ui.js';",
    });
    assert.deepEqual(repositorySharedViolations(synthetic), [`data/repositories/bad.js -> ${DOM_HELPERS}`]);
  });

  it('data/repositories imports nothing from shared except shared/utils', () => {
    for (const name of ['index', 'project-repository', 'session-repository', 'demo-analysis-repository', 'fixture-loader', 'storage']) {
      assert.ok(`data/repositories/${name}.js` in sources, name);
    }
    assert.deepEqual(repositorySharedViolations(graph), []);
  });
});

describe('every route has a mounted feature', () => {
  const routes = [{ feature: 'one' }, { feature: 'two-b' }];
  const valid = {
    'app/main.js': "import * as one from '../features/one/index.js';\nimport * as two from '../features/two-b/index.js';\nconst FEATURES = {\n  one,\n  'two-b': two,\n};",
    'features/one/index.js': 'export function mount() {}',
    'features/two-b/index.js': 'function mount() {}\nexport { mount };',
  };
  const broken = (changes) => routeFeatureViolations(routes, { ...valid, ...changes });

  it('accepts a valid synthetic application', () => {
    assert.deepEqual(broken({}), []);
  });

  it('detects a missing entry point, a missing mount export, a missing key and a wrong module', () => {
    const { 'features/one/index.js': _removed, ...withoutOne } = valid;
    assert.deepEqual(routeFeatureViolations(routes, withoutOne), ['features/one/index.js is missing']);
    assert.deepEqual(broken({ 'features/one/index.js': '// export function mount() {}\nfunction mount() {}' }), ['features/one/index.js does not export mount']);
    assert.deepEqual(broken({ 'app/main.js': valid['app/main.js'].replace("  'two-b': two,\n", "  // 'two-b': two,\n") }), ['FEATURES has no key "two-b"']);
    assert.deepEqual(broken({ 'app/main.js': valid['app/main.js'].replace("'two-b': two", "'two-b': one") }), ['FEATURES["two-b"] is not features/two-b/index.js']);
  });

  it('every ROUTES feature exports mount and is in the FEATURES map of main.js', () => {
    assert.ok('app/main.js' in sources);
    assert.ok(ROUTES.length > 0 && ROUTES.every((r) => typeof r.feature === 'string' && r.feature));
    assert.ok(Object.keys(featureMap(sources['app/main.js'])).length > 0, 'the FEATURES map was found');
    assert.deepEqual(routeFeatureViolations(ROUTES, sources), []);
  });
});
