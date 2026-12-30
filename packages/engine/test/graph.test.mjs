import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as example from '@archanalyzer/contracts/examples';
import { createGraph } from '../src/index.ts';
import { sourceEngine } from '../src/source.ts';

const project = (files, rest = {}) => ({
  files: Object.entries(files).map(([path, text]) => ({ path, text })), skipped: [], withheld: [], settingsFiles: [], listing: 'complete', ...rest,
});
const analyse = (files, rest) => sourceEngine.analyseSource(project(files, rest));
const edges = ({ architecture }) => architecture.dependencies.map((d) => `${d.sourceId.slice(10)} > ${d.targetId.slice(10)}`);
const others = ({ architecture }) => architecture.otherImports.map((i) => `${i.line} ${i.target} ${i.name ?? i.specifier}`);
const skipped = (path, reason, kind = 'file') => ({ skipped: [{ path, kind, reason }] });

test('the result agrees with the hand-written examples of the contract', () => {
  const pairs = [
    [example.completeInput, example.completeAnalysis], [example.incompleteInput, example.incompleteAnalysis], [example.partialInput, example.partialAnalysis],
    [example.skippedFileInput, example.skippedFileAnalysis], [example.skippedImportInput, example.skippedImportAnalysis],
  ];
  // The examples were written before Y5, so their tiers, groups and classifications are only examples.
  const comparable = ({ architecture: { tiers, groups, classifications, components, ...architecture }, ...rest }) => ({
    ...rest, architecture, components: components.map(({ groupId, tierId, ...component }) => component),
  });
  for (const [input, analysis] of pairs) assert.deepEqual(comparable(sourceEngine.analyseSource(input)), comparable(analysis));
});

test('an edge goes from the importing to the imported component', () => {
  const result = analyse({ 'src/a.ts': "import { b } from './b'; b();", 'src/b.ts': 'export const b = () => 1;' });
  assert.deepEqual(edges(result), ['src/a.ts > src/b.ts']);
  const { nodes } = createGraph(result.architecture);
  const [a, b] = ['component:src/a.ts', 'component:src/b.ts'].map((id) => nodes.get(id));
  assert.deepEqual([a.outgoing.length, a.incoming.length, b.outgoing.length, b.incoming.length], [1, 0, 0, 1]);
  assert.equal(a.outgoing[0], b.incoming[0]);
});

test('files that import each other have one edge in each direction, and a file can import itself', () => {
  const result = analyse({ 'a.ts': "import './b';", 'b.ts': "import './a'; import './b';" });
  assert.deepEqual(edges(result), ['a.ts > b.ts', 'b.ts > a.ts', 'b.ts > b.ts']);
  const { incoming, outgoing } = createGraph(result.architecture).nodes.get('component:b.ts');
  assert.deepEqual([incoming.length, outgoing.length], [2, 2]);
});

test('several imports of one file are one edge with all evidence', () => {
  const text = "import { a } from './b';\nimport type { B } from './b.ts';\nexport * from './b';\nimport './b';\nawait import('./b');\n";
  const result = analyse({ 'src/a.ts': text, 'src/b.ts': 'export const a = 1; export type B = 1;' });
  assert.deepEqual(edges(result), ['src/a.ts > src/b.ts']);
  assert.deepEqual(result.architecture.dependencies[0].evidence, [
    { path: 'src/a.ts', line: 1, specifier: './b', form: 'import' },
    { path: 'src/a.ts', line: 2, specifier: './b.ts', form: 'type-import' },
    { path: 'src/a.ts', line: 3, specifier: './b', form: 're-export' },
    { path: 'src/a.ts', line: 4, specifier: './b', form: 'side-effect-import' },
    { path: 'src/a.ts', line: 5, specifier: './b', form: 'dynamic-import' },
  ]);
});

test('unused, type-only and side-effect imports are edges, and a formula can tell them apart', () => {
  const target = { 'b.ts': 'export const b = 1; export type T = 1;' };
  const factsOf = (text) => {
    const { architecture } = analyse({ 'a.ts': text, ...target });
    assert.equal(architecture.dependencies.length, 1, text);
    return createGraph(architecture).importsOf(architecture.dependencies[0]).map((i) => [i.form, i.typeOnly, i.symbols.map((s) => s.usage)]);
  };
  assert.deepEqual(factsOf("import { b } from './b';"), [['import', false, ['not-referenced']]]);
  assert.deepEqual(factsOf("import { b } from './b'; b;"), [['import', false, ['referenced']]]);
  assert.deepEqual(factsOf("import type { T } from './b'; let a: T;"), [['type-import', true, ['referenced']]]);
  assert.deepEqual(factsOf("import './b';"), [['side-effect-import', false, []]]);
  // Only the imports of this edge, also if others are on the same line.
  const { architecture } = analyse({ 'a.ts': "import './b'; import './c'; import 'pg'; import { b } from './b';", 'c.ts': '', ...target });
  const { importsOf } = createGraph(architecture);
  assert.deepEqual(architecture.dependencies.map((d) => importsOf(d).map((i) => i.specifier)), [['pg'], ['./b', './b'], ['./c']]);
  const twice = analyse({ 'a.js': "require('./b'); require('./b'); import('null'); import(x);", 'b.js': '' }).architecture;
  assert.deepEqual([twice.dependencies[0].evidence.length, createGraph(twice).importsOf(twice.dependencies[0]).length], [2, 2]);
  const types = analyse({ 'a.ts': "import type { Client } from 'pg'; import { Pool } from 'pg'; export type { X } from 'pg'; export { Y } from 'pg';" }).architecture;
  assert.deepEqual(createGraph(types).importsOf(types.dependencies[0]).map((i) => [i.form, i.typeOnly]), [['import', false], ['re-export', false]]);
  assert.deepEqual(types.dependencies[0].evidence.map((e) => e.form), ['import', 're-export']);
});

test('packages, modules of Node.js and unknown targets stay separate and are no edges between files', () => {
  const text = "import 'left-pad';\nimport 'node:fs';\nimport './gone';\nimport './big';\nimport './b';\nimport(name);\nimport '#x';\nimport 'https://a.example/b.js';\n";
  const result = analyse({ 'a.ts': text, 'b.ts': '' }, skipped('big.ts', 'too-large'));
  assert.deepEqual(edges(result), ['a.ts > b.ts']);
  assert.deepEqual(others(result), ['1 external left-pad', '2 built-in fs', '3 missing ./gone', '4 excluded ./big', '6 unverified ', '7 unverified #x', '8 external https://a.example/b.js']);
  assert.deepEqual(result.externalPackages, ['https://a.example/b.js', 'left-pad']);
  // Two files match, so the target is uncertain.
  const uncertain = analyse({ 'a.js': "import './b';", 'b.js': '', 'b.ts': '' });
  assert.deepEqual([edges(uncertain), others(uncertain)], [[], ['1 unverified ./b']]);
});

test('a known database is a component of its own, and only imports of values connect to it', () => {
  const result = analyse({ 'a.ts': "import { Pool } from 'pg';\nimport type { Client } from 'pg';\nimport 'pg-promise';", 'b.ts': "import type { Pool } from 'pg';" });
  assert.deepEqual(edges(result), ['a.ts > /postgresql']);
  assert.deepEqual(result.architecture.dependencies[0].evidence.map((e) => e.line), [1, 3]);
  assert.equal(result.architecture.otherImports.length, 4, 'every import of a package is also listed as a package');
  const { kind, path, facts, tierId } = result.architecture.components.at(-1);
  assert.deepEqual({ kind, path, facts, tierId }, { kind: 'data-source', path: null, facts: {}, tierId: 'tier:data' });
});

test('every file is a component, also without dependencies or if it cannot be parsed', () => {
  const result = analyse({ 'src/x/alone.ts': '', 'src/x/broken.ts': 'export const = ;', 'src/x/view.vue': '<template/>' });
  const { components } = result.architecture;
  assert.deepEqual(components.map((c) => [c.id, c.name, c.path]), ['alone.ts', 'broken.ts', 'view.vue'].map((n) => [`component:src/x/${n}`, n, `src/x/${n}`]));
  assert.equal(createGraph(result.architecture).nodes.size, 3);
  for (const node of createGraph(result.architecture).nodes.values()) assert.deepEqual([node.incoming, node.outgoing], [[], []]);
  assert.deepEqual(components.map((c) => c.facts.imports_total), [0, undefined, undefined], 'an unknown number is left out and never 0');
  assert.deepEqual(analyse({}).architecture.components, []);
});

test('the suggested group and tier come with their evidence', () => {
  const { architecture } = analyse({ 'src/orders/repository.ts': "import 'pg';", 'src/orders/order.service.ts': "import './repository';" });
  for (const c of architecture.components) {
    assert.deepEqual([c.groupOrigin, c.tierOrigin, c.kindOrigin], ['suggested', 'suggested', 'suggested']);
    for (const field of ['groupId', 'tierId']) {
      const decision = architecture.classifications.find((d) => d.targetId === c.id && d.field === field);
      assert.equal(decision.value, c[field]);
      assert.ok(decision.signals.length > 0);
    }
  }
  assert.deepEqual(architecture.tiers.map((t) => t.id), ['tier:interface', 'tier:logic', 'tier:data', 'tier:support'], 'also tiers without files, so that a person can choose them');
});

test('coverage: what makes an analysis incomplete, and which components it affects', () => {
  const coverage = (files, rest) => {
    const { complete, affectedComponentIds, ...counts } = analyse(files, rest).architecture.coverage;
    return [complete, affectedComponentIds.map((id) => id.slice(10)).join(), counts.analysedFiles, counts.failedFiles.join(), counts.missing, counts.excluded, counts.unverified];
  };
  const files = { 'a.ts': "import './b';", 'c.ts': '' };
  assert.deepEqual(coverage({ 'c.ts': '' }), [true, '', 1, '', 0, 0, 0]);
  assert.deepEqual(coverage(files), [false, '', 2, '', 1, 0, 0]);
  for (const reason of ['too-large', 'unreadable', 'limit-reached']) {
    assert.deepEqual(coverage(files, skipped('b.ts', reason)), [false, 'a.ts', 2, '', 0, 1, 0], reason);
    assert.deepEqual(coverage({ 'c.ts': '' }, skipped('b.ts', reason)), [false, '', 1, '', 0, 0, 0], `${reason}, not imported`);
  }
  assert.deepEqual(coverage({ 'a.ts': "import './b.css';" }, skipped('b.css', 'unsupported-type')), [false, '', 1, '', 0, 1, 0], 'a style file has no dependencies that are lost');
  assert.deepEqual(coverage({ 'c.ts': '' }, skipped('dist', 'build-output', 'folder')), [true, '', 1, '', 0, 0, 0]);
  assert.deepEqual(coverage({ 'c.ts': '' }, { withheld: [{ folder: '', count: 1 }] }), [true, '', 1, '', 0, 0, 0]);
  assert.deepEqual(coverage(files, { listing: 'partial' }), [false, 'a.ts', 2, '', 0, 0, 1]);
  assert.deepEqual(coverage({ 'c.ts': '' }, { listing: 'partial' }), [false, '', 1, '', 0, 0, 0]);
  assert.deepEqual(coverage({ 'z.ts': 'const = ;' }), [false, 'z.ts', 0, 'z.ts', 0, 0, 0], 'only a broken file');
  assert.deepEqual(coverage({ 'a.ts': 'import(x);' }), [false, 'a.ts', 1, '', 0, 0, 1], 'only an unverified import');
  assert.deepEqual(coverage({ 'b.ts': '', 'z.ts': 'const = ;', 'a.ts': 'import(x);' }), [false, 'a.ts,z.ts', 2, 'z.ts', 0, 0, 1]);
});

test('limitations are sentences for the user', () => {
  const entry = (path, reason) => ({ path, kind: 'file', reason });
  const all = [entry('a', 'too-large'), entry('b', 'too-large'), entry('c', 'unreadable'), entry('d', 'limit-reached')];
  assert.deepEqual(analyse({ 'x.ts': 'const = ;', 'y.ts': 'const = ;' }, { skipped: all }).limitations, [
    '2 files could not be parsed', '2 files were too large and were not analysed', '1 file or folder could not be read', '1 file or folder was not analysed because of the limit',
  ]);
  assert.deepEqual(analyse({}, { skipped: all.slice(3), listing: 'partial' }).limitations, ['The list of files is not complete']);
  assert.deepEqual(analyse({}).limitations, []);
});

test('a correction changes the classification and no edge', () => {
  const { architecture } = analyse({ 'src/ui/a.tsx': "import { b } from '../logic/b'; export const A = () => <p>{b}</p>;", 'src/logic/b.ts': "import 'pg'; export const b = 1;", 'src/orders/c.ts': '' });
  const id = 'component:src/logic/b.ts';
  // What a correction does according to the plan: other values and the origin `corrected`.
  const corrected = {
    ...architecture,
    components: architecture.components.map((c) => (c.id === id ? { ...c, tierId: 'tier:support', groupId: 'group:orders', isShared: true, tierOrigin: 'corrected', groupOrigin: 'corrected' } : c)),
  };
  const [before, after] = [createGraph(architecture), createGraph(corrected)];
  assert.equal(before.nodes.get(id).tierId, 'tier:data');
  assert.deepEqual([after.nodes.get(id).tierId, after.nodes.get(id).component.groupId, after.nodes.get(id).isShared], ['tier:support', 'group:orders', true]);
  for (const [key, node] of before.nodes) {
    assert.deepEqual(after.nodes.get(key).outgoing, node.outgoing);
    assert.deepEqual(after.nodes.get(key).incoming, node.incoming);
  }
  assert.equal(corrected.classifications.find((d) => d.targetId === id && d.field === 'tierId').value, 'tier:data', 'the original suggestion stays');
});

test('a component without own values takes those of its group', () => {
  const { nodes } = createGraph(example.correctedArchitecture);
  const node = nodes.get('component:src/shared/format.ts');
  assert.deepEqual([node.component.tierId, node.tierId, node.component.isShared, node.isShared], [null, 'tier:logic', null, true]);
  assert.equal(createGraph(example.completeAnalysis.architecture).nodes.get('component:src/shared/format.ts').tierId, null);
});

test('a broken architecture is a programming mistake and throws', () => {
  const { architecture } = analyse({ 'a.ts': "import './b';", 'b.ts': '' });
  assert.throws(() => createGraph({ ...architecture, components: architecture.components.slice(1) }), /does not exist/);
  assert.throws(() => createGraph({ ...architecture, components: [...architecture.components, architecture.components[0]] }), /exists twice/);
  assert.throws(() => createGraph({ ...architecture, groups: [] }), /does not exist/);
  const twice = { path: 'a.ts', text: '' };
  for (const list of ['files', 'skipped', 'settingsFiles']) assert.throws(() => sourceEngine.analyseSource({ ...project({}), [list]: [twice, twice] }), /same path twice/, list);
});

test('a file with the name of a known system stays separate from the system', () => {
  const result = analyse({ 'a.ts': "import './email'; import 'nodemailer';", email: 'x' });
  assert.deepEqual(edges(result), ['a.ts > /email', 'a.ts > email']);
  assert.equal(createGraph(result.architecture).nodes.size, 3);
});

test('no list of the input needs an order, and the output has the plain order of JavaScript', () => {
  const input = project({ 'a.ts': "import './B'; import './b1'; import '@/x'; import '@w/p';", 'B.ts': '', 'b1.ts': '', 'packages/p/i.ts': '', 'packages/q/i.ts': '', 'x>y.ts': "import './a';", 'x%3Ey.ts': "import './a';" }, {
    skipped: [{ path: 'z.css', kind: 'file', reason: 'unsupported-type' }, { path: 'y', kind: 'folder', reason: 'limit-reached' }],
    settingsFiles: [{ path: 'packages/q/package.json', text: '{"name":"@w/p","main":"i.ts"}' }, { path: 'package.json', text: '{"workspaces":["packages/*"]}' }, { path: 'packages/p/package.json', text: '{"name":"@w/p","main":"i.ts"}' }],
    withheld: [{ folder: 'q', count: 1 }, { folder: 'c', count: 1 }],
  });
  const reversed = { ...input, ...Object.fromEntries(['files', 'skipped', 'settingsFiles', 'withheld'].map((list) => [list, input[list].toReversed()])) };
  const result = sourceEngine.analyseSource(input);
  assert.equal(JSON.stringify(sourceEngine.analyseSource(reversed)), JSON.stringify(result));
  assert.deepEqual(result.architecture.components.map((c) => c.path), ['B.ts', 'a.ts', 'b1.ts', 'packages/p/i.ts', 'packages/q/i.ts', 'x%3Ey.ts', 'x>y.ts']);
  assert.deepEqual(result.architecture.dependencies.map((d) => d.id.slice(11)), ['a.ts>B.ts', 'a.ts>b1.ts', 'x%253Ey.ts>a.ts', 'x%3Ey.ts>a.ts']);
});

/** Always the same numbers. */
const random = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

test('random projects: the edges are exactly the written imports, in any order of the input', () => {
  const next = random(6);
  const pick = (n) => Math.floor(next() * n);
  for (let round = 0; round < 60; round += 1) {
    const paths = Array.from({ length: 1 + pick(8) }, (_, i) => `src/d${pick(3)}/f${i}.ts`);
    const expected = new Map();
    const files = Object.fromEntries(paths.map((from) => {
      const lines = Array.from({ length: pick(6) }, () => {
        const to = paths[pick(paths.length)];
        const key = `${from} > ${to}`;
        expected.set(key, (expected.get(key) ?? 0) + 1);
        return `import ${['', '{ a } from ', 'type { a } from ', '* as a from '][pick(4)]}'../../${to}';`;
      });
      return [from, `${lines.join('\n')}\nexport const a = 1;`];
    }));
    const input = project(files);
    const result = sourceEngine.analyseSource(input);
    assert.deepEqual(new Map(edges(result).map((edge, i) => [edge, result.architecture.dependencies[i].evidence.length])), new Map([...expected].sort()));
    const mixed = { ...input, files: input.files.map((file) => [next(), file]).sort((a, b) => a[0] - b[0]).map(([, file]) => file) };
    assert.equal(JSON.stringify(sourceEngine.analyseSource(mixed)), JSON.stringify(result));
  }
});

test('the input stays unchanged, the result survives JSON, and special paths keep separate IDs', () => {
  const input = project({ 'b/x>y.ts': "import '../c';", 'b/x.ts': "import './y.ts>c';", 'c.ts': '', 'b/__proto__.ts': '', 'a.ts': '' });
  const before = JSON.stringify(input);
  const result = sourceEngine.analyseSource(input);
  assert.equal(JSON.stringify(input), before);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
  assert.equal(result.architecture.dependencies[0].id, 'dependency:b/x%3Ey.ts>c.ts');
  assert.ok(!JSON.stringify(result).includes('import '), 'no source text is kept');
});
