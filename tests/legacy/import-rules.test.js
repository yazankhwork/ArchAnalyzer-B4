// Lightweight architecture check over the real source files: static import
// graph, layer boundaries and fixture access. Regex-based (no parser); it
// covers the import/export-from forms used in this codebase.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, normalize, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = fileURLToPath(new URL('../../src/legacy/', import.meta.url));
const files = readdirSync(SRC, { recursive: true })
  .filter((f) => f.endsWith('.js'))
  .map((f) => f.split(sep).join('/'));

const IMPORT_RE = /^\s*(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]/gm;

function importsOf(file) {
  const text = readFileSync(join(SRC, file), 'utf8');
  const specs = [];
  for (const match of text.matchAll(IMPORT_RE)) specs.push(match[1] ?? match[2]);
  return specs
    .filter((s) => s.startsWith('.'))
    .map((s) => relative(SRC, normalize(join(SRC, dirname(file), s))).split(sep).join('/'));
}

/** Source code without block comments and full-line // comments (so docs can mention APIs). */
function codeOf(file) {
  return readFileSync(join(SRC, file), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

const FIXTURE_LOADER = 'data/repositories/fixture-loader.js';
const graph = Object.fromEntries(files.map((f) => [f, importsOf(f).filter((t) => t.endsWith('.js'))]));
const layer = (f) => f.split('/')[0]; // app | features | shared | data | styles
const feature = (f) => (f.startsWith('features/') ? f.split('/')[1] : null);

describe('import rules', () => {
  it('found the source files and parses their imports (guards against a vacuous pass)', () => {
    assert.ok(files.includes('app/main.js'));
    assert.ok(files.includes('data/repositories/index.js'));
    assert.ok(graph['app/main.js'].includes('data/repositories/index.js'));
    assert.ok(graph['app/main.js'].includes('features/analysis/index.js'));
    assert.ok(graph['data/repositories/index.js'].includes('data/repositories/project-repository.js'));
    assert.ok(graph['features/analysis/index.js'].includes('shared/components/ui.js'));
    assert.ok(graph['shared/components/graph.js'].includes('shared/components/graph-layout.js'));
  });

  it('every relative import resolves to an existing file', () => {
    for (const [file, targets] of Object.entries(graph)) {
      for (const target of targets) assert.ok(files.includes(target), `${file} -> ${target}`);
    }
  });

  it('has no circular imports', () => {
    const state = {};
    const visit = (file, path) => {
      if (state[file] === 'done') return;
      assert.notEqual(state[file], 'visiting', `cycle: ${[...path, file].join(' -> ')}`);
      state[file] = 'visiting';
      for (const target of graph[file] ?? []) visit(target, [...path, file]);
      state[file] = 'done';
    };
    for (const file of files) visit(file, []);
  });

  it('features import only shared code or their own folder (never another feature, app or data)', () => {
    for (const [file, targets] of Object.entries(graph)) {
      if (layer(file) !== 'features') continue;
      for (const target of targets) {
        const ok = layer(target) === 'shared' || feature(target) === feature(file);
        assert.ok(ok, `${file} -> ${target}`);
      }
    }
  });

  it('the core reaches features only through their index.js entry points', () => {
    for (const [file, targets] of Object.entries(graph)) {
      if (layer(file) !== 'app') continue;
      for (const target of targets.filter((t) => layer(t) === 'features')) {
        assert.match(target, /^features\/[^/]+\/index\.js$/, `${file} -> ${target}`);
      }
    }
  });

  it('shared utilities import no app, feature or data code', () => {
    for (const [file, targets] of Object.entries(graph)) {
      if (layer(file) !== 'shared') continue;
      for (const target of targets) assert.equal(layer(target), 'shared', `${file} -> ${target}`);
    }
  });

  it('shared utilities do not depend on shared UI components', () => {
    for (const [file, targets] of Object.entries(graph)) {
      if (!file.startsWith('shared/utils/')) continue;
      for (const target of targets) assert.ok(target.startsWith('shared/utils/'), `${file} -> ${target}`);
    }
  });

  it('features use data only through ctx.repositories (no direct repository imports)', () => {
    for (const [file, targets] of Object.entries(graph)) {
      if (layer(file) !== 'features') continue;
      for (const target of targets) assert.notEqual(layer(target), 'data', `${file} -> ${target}`);
    }
  });

  it('repositories import no UI (app, features, DOM helpers)', () => {
    for (const [file, targets] of Object.entries(graph)) {
      if (layer(file) !== 'data') continue;
      for (const target of targets) {
        assert.ok(['data', 'shared'].includes(layer(target)), `${file} -> ${target}`);
        assert.notEqual(target, 'shared/utils/dom.js', `${file} must not import DOM helpers`);
        assert.ok(!target.startsWith('shared/components/'), `${file} must not import UI components`);
      }
      assert.doesNotMatch(codeOf(file), /\bdocument\.|\bwindow\./, `${file} touches the DOM`);
    }
  });

  it('only the fixture loader fetches data; nothing imports JSON fixtures directly', () => {
    for (const file of files) {
      const code = codeOf(file);
      assert.doesNotMatch(code, /from\s*['"][^'"]*\.json['"]/, `${file} imports JSON`);
      if (file === FIXTURE_LOADER) continue;
      assert.doesNotMatch(code, /\bfetch\s*\(/, `${file} calls fetch`);
      assert.doesNotMatch(code, /['"`][^'"`]*data\/[a-z-]+\.json['"`]/, `${file} references a fixture path`);
      assert.doesNotMatch(code, /\.json['"`]/, `${file} names a JSON file`);
    }
  });
});
