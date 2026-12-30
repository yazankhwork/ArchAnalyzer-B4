import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as example from '@archanalyzer/contracts/examples';
import { parseSource } from '../src/parsing/parse-source.ts';
import { resolveImports } from '../src/resolution/resolve-imports.ts';

const NO_FILE = 'missing: The project contains no such file';
const SEVERAL = 'unverified: Several files match, and tools would choose differently';
const OUTSIDE = 'unverified: The target is outside of the project';
const FORM = 'unverified: This form of import is not supported yet';
const SETTINGS = 'unverified: It can be a package or a file of the project, depending on project settings';
const PACKAGE_JSON = 'unverified: The folder has its own package.json, which could not be read';
const CASE = 'unverified: A file exists, but its name differs in upper and lower case';
const OTHER_ENDING = 'unverified: Only a file with another ending exists, which may be the target';

const project = (files, rest = {}) => ({
  files: Object.entries(files).map(([path, text]) => ({ path, text })),
  skipped: [], withheld: [], settingsFiles: [], listing: 'complete', ...rest,
});
const resolve = (input) => resolveImports(input, parseSource(input));
const short = (t) => (t.kind === 'unresolved' ? `${t.status}: ${t.reason}` : t.kind === 'internal' ? t.path : `${t.kind} ${t.name}`);
/** The target of one import in `from`, in a project with the given empty files. */
const target = (specifier, paths = [], { from = 'src/app/main.ts', ...rest } = {}) => {
  const files = Object.fromEntries(paths.map((path) => [path, '']));
  const { imports } = resolve(project({ ...files, [from]: `import ${JSON.stringify(specifier)};` }, rest));
  assert.equal(imports.length, 1);
  return short(imports[0].target);
};
const skippedFile = (path, reason = 'unsupported-type') => ({ skipped: [{ path, kind: 'file', reason }] });

test('the resolver gives exactly the results that were written by hand for the contract examples', () => {
  const pairs = [
    [example.completeInput, example.completeAnalysis], [example.incompleteInput, example.incompleteAnalysis], [example.partialInput, example.partialAnalysis],
    [example.skippedFileInput, example.skippedFileAnalysis], [example.skippedImportInput, example.skippedImportAnalysis],
  ];
  for (const [input, analysis] of pairs) {
    const { imports, externalPackages, unresolved } = resolve(input);
    assert.deepEqual({ externalPackages, unresolved }, { externalPackages: analysis.externalPackages, unresolved: analysis.unresolved });
    // The dependencies between files, with their evidence.
    const pathOf = new Map(analysis.architecture.components.map((c) => [c.id, c.path]));
    const line = (from, to, e) => `${from} > ${to} ${e.line} ${e.specifier} ${e.form}`;
    const expected = analysis.architecture.dependencies
      .filter((d) => pathOf.get(d.targetId) !== null)
      .flatMap((d) => d.evidence.map((e) => line(pathOf.get(d.sourceId), pathOf.get(d.targetId), e)));
    const actual = imports.filter((i) => i.target.kind === 'internal').map((i) => line(i.path, i.target.path, i.fact));
    assert.deepEqual(actual.sort(), expected.sort());
  }
});

test('relative imports start at the folder of the importing file', () => {
  assert.equal(target('./a', ['a.ts', 'src/a.ts', 'src/app/a.ts']), 'src/app/a.ts');
  assert.equal(target('../a', ['a.ts', 'src/a.ts', 'src/app/a.ts']), 'src/a.ts');
  assert.equal(target('../../a', ['a.ts', 'src/a.ts']), 'a.ts');
  assert.equal(target('./x/../a', ['src/app/a.ts']), 'src/app/a.ts');
  assert.equal(target('.//a', ['src/app/a.ts']), 'src/app/a.ts');
  assert.equal(target('./a', ['a.ts'], { from: 'main.ts' }), 'a.ts');
});

test('every supported file extension is found, with and without writing it', () => {
  for (const end of ['.ts', '.tsx', '.js', '.jsx', '.mts', '.cts', '.mjs', '.cjs', '.d.ts', '.json']) {
    assert.equal(target('./a', [`src/app/a${end}`]), `src/app/a${end}`);
    assert.equal(target(`./a${end}`, [`src/app/a${end}`]), `src/app/a${end}`);
  }
  assert.equal(target('./user.service', ['src/app/user.service.ts']), 'src/app/user.service.ts');
});

test('in TypeScript, an ending such as .js can mean the source file', () => {
  for (const [written, real] of [['a.js', 'a.ts'], ['a.js', 'a.tsx'], ['a.jsx', 'a.tsx'], ['a.mjs', 'a.mts'], ['a.cjs', 'a.cts'], ['a.js', 'a.d.ts'], ['a.ts', 'a.d.ts'], ['a.mts', 'a.d.mts'], ['a.cts', 'a.d.cts']])
    assert.equal(target(`./${written}`, [`src/app/${real}`]), `src/app/${real}`);
  // Tools disagree about these.
  assert.equal(target('./a.ts', ['src/app/a.tsx', 'src/app/a.d.ts']), SEVERAL);
  for (const [written, real] of [['a.js', 'a.jsx'], ['a.ts', 'a.tsx'], ['a.ts', 'a.js'], ['a.mts', 'a.mjs']]) assert.equal(target(`./${written}`, [`src/app/${real}`]), OTHER_ENDING);
  assert.equal(target('./a.jsx', ['src/app/a.ts', 'src/app/a.d.ts']), 'src/app/a.ts');
  assert.equal(target('./a.ts', ['src/app/a.css.ts']), NO_FILE);
});

test('a folder means its index file', () => {
  assert.equal(target('./menu', ['src/app/menu/index.tsx']), 'src/app/menu/index.tsx');
  assert.equal(target('./menu/', ['src/app/menu/index.ts', 'src/app/menu.ts']), 'src/app/menu/index.ts');
  assert.equal(target('.', ['src/app/index.ts']), 'src/app/index.ts');
  assert.equal(target('..', ['src/index.ts', 'src.ts']), 'src/index.ts');
  assert.equal(target('../..', ['index.js']), 'index.js');
  assert.equal(target('./menu', ['src/app/menu/other.ts']), NO_FILE);
});

test('a file comes before a folder with the same name, and code before data', () => {
  assert.equal(target('./menu', ['src/app/menu.ts', 'src/app/menu/index.ts']), 'src/app/menu.ts');
  assert.equal(target('./a', ['src/app/a.json', 'src/app/a.ts']), 'src/app/a.ts');
});

test('a declaration file only describes the code file next to it', () => {
  assert.equal(target('./a', ['src/app/a.d.ts', 'src/app/a.js']), 'src/app/a.js');
  assert.equal(target('./a.js', ['src/app/a.d.ts', 'src/app/a.js']), 'src/app/a.js');
});

test('several possible files stay unverified, and none is chosen', () => {
  assert.equal(target('./a', ['src/app/a.js', 'src/app/a.ts']), SEVERAL);
  assert.equal(target('./a.js', ['src/app/a.js', 'src/app/a.ts']), SEVERAL);
  assert.equal(target('./menu', ['src/app/menu/index.js', 'src/app/menu/index.ts']), SEVERAL);
  assert.equal(target('./a', ['src/app/a.ts'], skippedFile('src/app/a.js', 'build-output')), SEVERAL);
  for (const rare of ['menu.json', 'menu.mjs', 'menu.cts']) assert.equal(target('./menu', [`src/app/${rare}`, 'src/app/menu/index.ts']), SEVERAL);
  assert.equal(target('./menu', ['src/app/menu/index.ts'], skippedFile('src/app/menu.json')), SEVERAL);
  assert.equal(target('./server', ['src/app/server.ts'], skippedFile('src/app/server')), SEVERAL);
});

test('a folder with its own package.json stays unverified', () => {
  for (const specifier of ['./menu', './menu/']) {
    assert.equal(target(specifier, ['src/app/menu/index.ts', 'src/app/menu/package.json']), PACKAGE_JSON);
    assert.equal(target(specifier, ['src/app/menu/index.ts'], skippedFile('src/app/menu/package.json')), PACKAGE_JSON);
  }
  assert.equal(target('../..', ['index.ts', 'package.json']), PACKAGE_JSON);
  assert.equal(target('./menu/index', ['src/app/menu/index.ts', 'src/app/menu/package.json']), 'src/app/menu/index.ts');
});

test('missing needs a complete list', () => {
  assert.equal(target('./a'), NO_FILE);
  assert.equal(target('./a', [], { listing: 'partial' }), 'unverified: The list of files is not complete');
  assert.equal(target('./a', ['src/app/a.ts'], { listing: 'partial' }), 'src/app/a.ts');
});

test('withheld files make only their own folder uncertain', () => {
  const withheld = (folder) => ({ withheld: [{ folder, count: 1 }] });
  const reason = 'unverified: Files were withheld in this folder';
  assert.equal(target('./a', [], withheld('src/app')), reason);
  assert.equal(target('../app', [], withheld('src/app')), reason);
  assert.equal(target('../app/', [], withheld('src/app')), reason);
  assert.equal(target('./a', [], withheld('src')), NO_FILE);
  for (const root of ['', '.']) assert.equal(target('../../a', [], withheld(root)), reason);
});

test('a skipped file is excluded, with the reason', () => {
  const reasons = {
    'too-large': 'The file is too large', 'unsupported-type': 'The file type is not analysed', 'dependency-folder': 'The file belongs to an installed package',
    'build-output': 'The file was created by a build', unreadable: 'The file could not be read', 'limit-reached': 'The limit for the number of files was reached',
  };
  for (const [reason, text] of Object.entries(reasons)) assert.equal(target('./a', [], skippedFile('src/app/a.ts', reason)), `excluded: ${text}`);
  assert.equal(target('./a.css', [], skippedFile('src/app/a.css')), 'excluded: The file type is not analysed');
});

test('a target inside a skipped folder is unverified', () => {
  const rest = { skipped: [{ path: 'src/generated', kind: 'folder', reason: 'build-output' }] };
  for (const specifier of ['../generated', '../generated/', '../generated/client', '../generated/deep/client']) assert.equal(target(specifier, [], rest), 'unverified: The target is inside a skipped folder');
  assert.equal(target('../generated-other', [], rest), NO_FILE);
});

test('a similar file prevents the status missing', () => {
  assert.equal(target('./Panel', ['src/app/panel.ts']), CASE);
  assert.equal(target('./panel', [], skippedFile('src/app/panel.vue')), OTHER_ENDING);
  assert.equal(target('./panel', [], skippedFile('src/app/panel/index.vue')), OTHER_ENDING);
  assert.equal(target('./button', ['src/app/button.ios.tsx', 'src/app/button.android.tsx']), OTHER_ENDING);
  assert.equal(target('./button', ['src/app/button.test.ts']), NO_FILE);
  assert.equal(target('./button', ['src/app/button.macos.tsx']), OTHER_ENDING);
  assert.equal(target('./button', ['src/app/button.tsx', 'src/app/button.ios.tsx']), 'src/app/button.tsx');
  assert.equal(target('./Panel', [], skippedFile('src/app/panel.vue')), OTHER_ENDING);
  assert.equal(target('./Button', ['src/app/button.ios.tsx']), OTHER_ENDING);
  assert.equal(target('./Menu', ['src/app/menu/package.json']), CASE);
  assert.equal(target('../Generated/x', [], { skipped: [{ path: 'src/generated', kind: 'folder', reason: 'build-output' }] }), 'unverified: The target is inside a skipped folder');
  assert.equal(target('./caf\u00e9', ['src/app/cafe\u0301.ts']), CASE);
});

test('a path never leaves the project', () => {
  assert.equal(target('../../../a', ['a.ts']), OUTSIDE);
  assert.equal(target('../../../src/app/a', ['src/app/a.ts']), OUTSIDE);
  assert.equal(target('../../../../../../etc/passwd'), OUTSIDE);
  for (const specifier of ['/etc/passwd', 'C:/Windows/a', 'C:\\Windows\\a', '.\\a', './x\\a', '..\\..\\..\\a', 'file:///etc/passwd']) assert.equal(target(specifier, ['a.ts', 'src/app/a.ts']), FORM);
});

test('installed packages are external, by the name of the package', () => {
  for (const [specifier, name] of [['react', 'react'], ['react-dom/client', 'react-dom'], ['@scope/name', '@scope/name'], ['@scope/name/deep/part.js', '@scope/name'], ['lodash.merge', 'lodash.merge']])
    assert.equal(target(specifier), `external ${name}`);
  assert.equal(target('https://esm.sh/react'), 'external https://esm.sh/react');
  // A partial list of the project says nothing about installed packages.
  assert.equal(target('react', [], { listing: 'partial' }), 'external react');
});

test('modules of Node.js are built in, and are not packages', () => {
  for (const [specifier, name] of [['fs', 'fs'], ['node:fs', 'fs'], ['fs/promises', 'fs/promises'], ['node:test', 'test']]) assert.equal(target(specifier), `built-in ${name}`);
  for (const name of ['test', 'fs-extra', 'constructor', '__proto__x']) assert.notEqual(target(name), `built-in ${name}`);
  assert.deepEqual(resolve(project({ 'a.ts': "import 'zod'; import 'node:fs'; import 'pg/lib'; import 'pg'; import './b';", 'b.ts': '' })).externalPackages, ['pg', 'zod']);
});

test('names that need project settings stay unverified until Y4', () => {
  for (const specifier of ['@/a', '~/a', '#a', '#internal/a', 'virtual:a', 'raw-loader!./a', './a!text']) assert.equal(target(specifier, ['src/a.ts', 'src/app/a.ts']), FORM);
  assert.equal(target('components/menu', ['src/components/menu.ts']), SETTINGS);
  assert.equal(target('@components/menu', ['src/components/menu.ts']), SETTINGS);
  assert.equal(target('components/menu', ['other/components/menu.ts']), 'external components');
  assert.equal(target('components/menu', ['src/components/menu.ts'], { from: 'test/menu.test.ts' }), SETTINGS);
  assert.equal(target('components/menu', ['app/components/menu.tsx'], { from: 'app/root.tsx' }), SETTINGS);
  assert.equal(target('@core/auth.service', ['src/app/core/auth.service.ts']), SETTINGS);
  assert.equal(target('lib/menu', ['src/lib/menu/index.ts', 'src/lib/menu/package.json']), SETTINGS);
  assert.equal(target('Components/menu', ['src/components/menu.ts']), SETTINGS);
  assert.equal(target('components/panel', [], skippedFile('src/components/panel.vue')), SETTINGS);
  assert.equal(target('generated/client', [], { skipped: [{ path: 'src/generated', kind: 'folder', reason: 'build-output' }] }), SETTINGS);
  assert.equal(target('config/keys', [], { withheld: [{ folder: 'src/config', count: 1 }] }), SETTINGS);
});

test('withheld or unlisted files do not make installed packages uncertain', () => {
  for (const rest of [{ withheld: [{ folder: '.', count: 1 }, { folder: 'src', count: 1 }] }, { listing: 'partial' }]) {
    assert.equal(target('react', [], rest), 'external react');
    assert.equal(target('react-dom/client', [], rest), 'external react-dom');
    assert.equal(target('fs/promises', [], rest), 'built-in fs/promises');
  }
});

test('a file of the project can have the name of a Node.js module', () => {
  assert.equal(target('constants', ['src/constants.ts']), SETTINGS);
  assert.equal(target('util', ['src/util/index.ts']), SETTINGS);
  assert.equal(target('node:util', ['src/util/index.ts']), 'built-in util');
  assert.equal(target('events', [], { from: 'src/events.ts' }), 'built-in events');
});

test('a package folder of the project is not called external', () => {
  const reason = 'unverified: It can be an installed package or a package folder of the project';
  assert.equal(target('@shop/orders', ['packages/orders/package.json']), reason);
  assert.equal(target('@shop/orders/sub', [], skippedFile('packages/orders/package.json')), reason);
  assert.equal(target('@shop/orders', ['packages/shop-orders/package.json']), reason);
  assert.equal(target('@shop/users', ['packages/orders/package.json']), 'external @shop/users');
});

test('a file with the name of a package does not hide the package from itself', () => {
  assert.equal(target('redis', [], { from: 'src/redis.ts' }), 'external redis');
  assert.equal(target('redis', ['src/app/redis.ts']), 'external redis');
  assert.equal(target('react-dom/client', [], { from: 'src/react-dom/client.ts' }), 'external react-dom');
});

test('no import is dropped, and every fact of the parser stays the same', () => {
  const input = project({
    'a.ts': "import { used, unused } from './b';\nimport type { T } from './b';\nimport './b';\nexport { used as again } from './b';\nconst c = require('./b');\nawait import('./b');\nawait import(name);\nused(c);\n",
    'b.ts': '', 'broken.ts': "import { x } from './b';\nconst = ;\n",
  });
  const files = parseSource(input);
  const before = structuredClone({ input, files });
  const { imports, unresolved } = resolveImports(input, files);
  assert.deepEqual({ input, files }, before);
  assert.deepEqual(imports.map((i) => [i.path, i.fact]), files.flatMap((f) => f.imports.map((fact) => [f.path, fact])));
  assert.deepEqual(imports.map((i) => [i.fact.line, i.fact.form, i.fact.typeOnly, short(i.target)]), [
    [1, 'import', false, 'b.ts'], [2, 'type-import', true, 'b.ts'], [3, 'side-effect-import', false, 'b.ts'], [4, 're-export', false, 'b.ts'],
    [5, 'require', false, 'b.ts'], [6, 'dynamic-import', false, 'b.ts'], [7, 'dynamic-import', false, 'unverified: The name is calculated while the program runs'],
    [1, 'import', false, 'b.ts'],
  ]);
  assert.deepEqual(imports[0].fact.symbols.map((s) => [s.imported, s.usage]), [['used', 'referenced'], ['unused', 'not-referenced']]);
  assert.deepEqual(unresolved, [{ path: 'a.ts', line: 7, specifier: '', status: 'unverified', reason: 'The name is calculated while the program runs' }]);
});

test('the same project gives the same result, in any order of the lists', () => {
  const input = project({ 'a.ts': "import './b'; import 'x'; import './c';", 'b.ts': '', 'b/index.ts': '', 'c.js': '', 'c.ts': '' });
  input.skipped = [{ path: 'b.js', kind: 'file', reason: 'too-large' }, { path: 'c.vue', kind: 'file', reason: 'unsupported-type' }, { path: 'x', kind: 'folder', reason: 'build-output' }];
  const files = parseSource(input);
  assert.deepEqual(resolveImports({ ...input, files: input.files.toReversed(), skipped: input.skipped.toReversed() }, files), resolveImports(input, files));
});

test('the resolver only calculates: no disk or network. Only the settings use the compiler', () => {
  const folder = new URL('../src/resolution/', import.meta.url);
  for (const name of readdirSync(folder)) {
    const text = readFileSync(new URL(name, folder), 'utf8');
    for (const [, from] of text.matchAll(/ from '([^']+)'/g)) assert.match(from, name === 'typescript-settings.ts' ? /^(\.\/[a-z-]+\.ts|@archanalyzer\/contracts|typescript)$/ : /^(\.\/[a-z-]+\.ts|@archanalyzer\/contracts)$/);
    assert.doesNotMatch(text, /\b(import|require|fetch|eval|Function)\(|\bprocess\.|globalThis|\bts\.sys\b/);
  }
});
