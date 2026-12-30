import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseSource } from '../src/parsing/parse-source.ts';
import { resolveImports } from '../src/resolution/resolve-imports.ts';

const NO_FILE = 'missing: The project contains no such file';
const NO_ENTRY = 'unverified: The entry file of the package is not in the project, for example because a build creates it';
const NO_LINK = 'unverified: A package folder of the project has this name, but no setting connects it';
const NOT_COMPLETE = 'unverified: A file matches, but the list is not complete and a better match may exist';
const NOT_DECLARED = 'unverified: No package.json declares this package';
const NO_SETTING = 'unverified: No project setting explains this name';
const NOT_SUPPORTED = 'unverified: This form of import is not supported yet';
const SEVERAL = 'unverified: Several files match, and tools would choose differently';
const SEVERAL_ENTRIES = 'unverified: The package has several entry files, and tools would choose differently';
const SEVERAL_SETTINGS = 'unverified: Several project settings give different answers';
const BOTH = 'unverified: It can be a package or a file of the project, because both exist';
const OUTSIDE = 'unverified: The target is outside of the project';
const GENERATED = 'unverified: Tools usually create this file, so it may exist later';

const short = (t) => (t.kind === 'unresolved' ? `${t.status}: ${t.reason}` : t.kind === 'internal' ? `${t.path} via ${t.via}${t.workspacePackage ? ` ${t.workspacePackage}` : ''}` : `${t.kind} ${t.name}`);
/** `settings`: path to an object or a text. The targets of the imports in `from`. */
const resolve = (specifiers, { paths = [], settings = {}, from = 'src/app/main.ts', ...rest } = {}) => {
  const input = {
    files: [...paths.filter((p) => p !== from).map((path) => ({ path, text: '' })), { path: from, text: specifiers.map((s) => `import ${JSON.stringify(s)};`).join('\n') }],
    skipped: [], withheld: [], listing: 'complete',
    settingsFiles: Object.entries(settings).map(([path, value]) => ({ path, text: typeof value === 'string' ? value : JSON.stringify(value) })), ...rest,
  };
  return resolveImports(input, parseSource(input)).imports.map((i) => short(i.target));
};
const target = (specifier, options) => resolve([specifier], options)[0];
const paths = (map, rest = {}) => ({ compilerOptions: { paths: map, ...rest } });
const skippedFile = (path, reason = 'unsupported-type') => ({ skipped: [{ path, kind: 'file', reason }] });

// ---------------------------------------------------------------- aliases

test('a wildcard alias such as @/services/user leads to the file', () => {
  const settings = { 'tsconfig.json': paths({ '@/*': ['./src/*'] }) };
  assert.equal(target('@/services/user', { settings, paths: ['src/services/user.ts'] }), 'src/services/user.ts via alias');
  assert.equal(target('@/services', { settings, paths: ['src/services/index.ts'] }), 'src/services/index.ts via alias');
  assert.equal(target('@/services/user.js', { settings, paths: ['src/services/user.ts'] }), 'src/services/user.ts via alias');
});

test('a simple alias, and aliases with other first characters', () => {
  const settings = { 'tsconfig.json': paths({ config: ['./src/config/main.ts'], '~/*': ['src/*'], '#lib/*': ['./lib/*'], '*.model': ['./models/*'], '$lib': ['./lib/index.ts'] }) };
  const files = ['src/config/main.ts', 'src/a.ts', 'lib/a.ts', 'lib/index.ts', 'models/user.ts'];
  assert.deepEqual(resolve(['config', '~/a', '#lib/a', 'user.model', '$lib', 'config/other'], { settings, paths: files }), [
    'src/config/main.ts via alias', 'src/a.ts via alias', 'lib/a.ts via alias', 'models/user.ts via alias', 'lib/index.ts via alias', 'external config',
  ]);
});

test('the exact alias wins, then the longest beginning', () => {
  const settings = { 'tsconfig.json': paths({ '@/*': ['./src/*'], '@/api/*': ['./server/*'], '@/api/main': ['./start.ts'] }) };
  const reversed = { 'tsconfig.json': paths({ '@/api/*': ['./server/*'], '@/*': ['./src/*'] }) };
  assert.equal(target('@/api/a', { settings: reversed, paths: ['server/a.ts', 'src/api/a.ts'] }), 'server/a.ts via alias');
  assert.deepEqual(resolve(['@/a', '@/api/a', '@/api/main'], { settings, paths: ['src/a.ts', 'server/a.ts', 'start.ts', 'src/api/a.ts', 'server/main.ts'] }), ['src/a.ts via alias', 'server/a.ts via alias', 'start.ts via alias']);
});

test('an alias with several places takes the first one with a file', () => {
  const settings = { 'tsconfig.json': paths({ '@/*': ['./new/*', './old/*'] }) };
  assert.equal(target('@/a', { settings, paths: ['new/a.ts', 'old/a.ts'] }), 'new/a.ts via alias');
  assert.equal(target('@/a', { settings, paths: ['old/a.ts'] }), 'old/a.ts via alias');
  assert.equal(target('@/a', { settings }), NO_FILE);
  assert.equal(target('@/a', { settings, paths: ['new/a.json', 'old/a.ts'] }), SEVERAL);
  assert.equal(target('@/a', { settings, paths: ['new/a.json'] }), 'new/a.json via alias');
  // The first place is uncertain or was skipped, so the second one is not simply taken.
  assert.equal(target('@/a', { settings, paths: ['old/a.ts'], withheld: [{ folder: 'new', count: 1 }] }), 'unverified: Files were withheld in this folder');
  assert.equal(target('@/a', { settings, paths: ['old/a.ts'], listing: 'partial' }), 'unverified: The list of files is not complete');
  assert.equal(target('@/a', { settings, paths: ['old/a.ts'], ...skippedFile('new/a.ts', 'too-large') }), 'excluded: The file is too large');
});

test('missing, excluded and ambiguous files behind an alias', () => {
  const settings = { 'tsconfig.json': paths({ '@/*': ['./src/*'] }) };
  assert.equal(target('@/nope', { settings }), NO_FILE);
  assert.equal(target('@/a.css', { settings, ...skippedFile('src/a.css') }), 'excluded: The file type is not analysed');
  assert.equal(target('@/a', { settings, paths: ['src/a.ts', 'src/a.js'] }), SEVERAL);
  assert.equal(target('@/A', { settings, paths: ['src/a.ts'] }), 'unverified: A file exists, but its name differs in upper and lower case');
  assert.equal(target('@/api', { settings, skipped: [{ path: 'src/api', kind: 'folder', reason: 'build-output' }] }), 'unverified: The target is inside a skipped folder');
});

test('without a setting, an alias stays unverified', () => {
  assert.equal(target('@/a', { paths: ['src/a.ts'] }), NOT_SUPPORTED);
  assert.equal(target('@/a', { paths: ['src/a.ts'], settings: { 'tsconfig.json': {} } }), NO_SETTING);
  assert.equal(target('virtual:a', { settings: { 'tsconfig.json': {} } }), NOT_SUPPORTED);
});

test('an alias to an installed package is no file of the project', () => {
  const settings = { 'tsconfig.json': paths({ react: ['./node_modules/preact/compat'] }), 'package.json': { dependencies: { react: '1' } } };
  assert.equal(target('react', { settings, skipped: [{ path: 'node_modules', kind: 'folder', reason: 'dependency-folder' }] }), 'external react');
});

// ---------------------------------------------------------------- baseUrl

test('baseUrl gives names without a dot a folder', () => {
  const settings = { 'tsconfig.json': { compilerOptions: { baseUrl: './src' } } };
  assert.equal(target('components/menu', { settings, paths: ['src/components/menu.ts'] }), 'src/components/menu.ts via base-url');
  assert.equal(target('utils', { settings, paths: ['src/utils/index.ts'] }), 'src/utils/index.ts via base-url');
  assert.equal(target('components/panel', { settings, ...skippedFile('src/components/panel.vue') }), 'unverified: Only a file with another ending exists, which may be the target');
  const both = { 'tsconfig.json': paths({ '@/*': ['app/*'] }, { baseUrl: 'src' }) };
  assert.equal(target('@/a', { settings: both, paths: ['src/app/a.ts', 'app/a.ts'] }), 'src/app/a.ts via alias');
});

test('baseUrl does not hide packages, and a conflict stays unverified', () => {
  const settings = { 'tsconfig.json': { compilerOptions: { baseUrl: 'src' } }, 'package.json': { dependencies: { redis: '1', 'react-dom': '1' } } };
  assert.deepEqual(resolve(['redis', 'fs', 'react-dom/client'], { settings, withheld: [{ folder: 'src', count: 1 }], listing: 'partial' }), ['external redis', 'built-in fs', 'external react-dom']);
  assert.deepEqual(resolve(['redis', 'util', 'node:util'], { settings, paths: ['src/redis.ts', 'src/util/index.ts'] }), [BOTH, BOTH, 'built-in util']);
});

test('known settings without baseUrl make modules of Node.js certain', () => {
  assert.equal(target('util', { paths: ['src/util/index.ts'], settings: { 'tsconfig.json': {} } }), 'built-in util');
  assert.equal(target('util', { paths: ['src/util/index.ts'], settings: { 'tsconfig.json': '{' } }), 'unverified: It can be a package or a file of the project, depending on project settings');
});

test('the alias * is like baseUrl: it does not hide packages', () => {
  const settings = { 'tsconfig.json': paths({ '*': ['../*', './types/*', './src/*'] }), 'package.json': { dependencies: { pg: '1' } } };
  assert.equal(target('pg', { settings }), 'external pg');
  assert.equal(target('pg', { settings, paths: ['src/pg.ts'] }), BOTH);
  // The first place is outside, so nobody knows whether it has the file.
  assert.equal(target('menu', { settings, paths: ['src/menu.ts'] }), OUTSIDE);
  assert.equal(target('menu', { settings: { 'tsconfig.json': paths({ '*': ['./types/*', './src/*'] }) }, paths: ['src/menu.ts'] }), 'src/menu.ts via alias');
});

// ---------------------------------------------------------------- several settings and inheritance

test('the nearest settings count', () => {
  const settings = { 'tsconfig.json': paths({ '@/*': ['./src/*'] }), 'apps/web/tsconfig.json': paths({ '@/*': ['./code/*'] }), 'apps/old/jsconfig.json': paths({ '@/*': ['./lib/*'] }), 'apps/bare/tsconfig.json': {} };
  const files = ['src/a.ts', 'apps/web/code/a.ts', 'apps/old/lib/a.js'];
  for (const [from, result] of [['src/x.ts', 'src/a.ts via alias'], ['apps/web/code/x.ts', 'apps/web/code/a.ts via alias'], ['apps/old/x.js', 'apps/old/lib/a.js via alias'], ['apps/bare/x.ts', NO_SETTING]])
    assert.equal(target('@/a', { settings, paths: files, from }), result);
});

test('settings are inherited, and places start at the file that names them', () => {
  const files = ['config/src/a.ts', 'src/a.ts', 'web/src/a.ts'];
  const extend = (value, more = {}) => ({ 'web/tsconfig.json': { extends: value, ...more }, 'config/base.json': '{ // comment\n "compilerOptions": { "paths": { "@/*": ["./src/*"], }, }, }' });
  const from = 'web/x.ts';
  for (const name of ['../config/base.json', '../config/base', ['../config/base.json']]) assert.equal(target('@/a', { settings: extend(name), paths: files, from }), 'config/src/a.ts via alias');
  assert.equal(target('@/a', { settings: extend('../config/base', paths({ '@/*': ['./src/*'] })), paths: files, from }), 'web/src/a.ts via alias');
  assert.equal(target('@/a', { settings: { ...extend('../config/base'), 'config/base.json': paths({ '@/*': ['${configDir}/src/*'] }) }, paths: files, from }), 'web/src/a.ts via alias');
});

test('settings divided into several files', () => {
  const settings = { 'tsconfig.json': { files: [], references: [{ path: './tsconfig.app.json' }, { path: './tsconfig.node.json' }, { path: './lib' }] }, 'tsconfig.app.json': paths({ '@/*': ['./src/*'] }), 'tsconfig.node.json': {}, 'lib/tsconfig.json': paths({ '@/*': ['./*'] }) };
  assert.equal(target('@/a', { settings, paths: ['src/a.ts', 'lib/a.ts'] }), 'src/a.ts via alias');
  assert.equal(target('@/a', { settings: { ...settings, 'tsconfig.node.json': paths({ '@/*': ['./tools/*'] }) }, paths: ['src/a.ts', 'tools/a.ts'] }), SEVERAL_SETTINGS);
});

test('inheritance from outside is never fetched, and only certain names stay certain', () => {
  const reason = 'unverified: tsconfig.json inherits settings that could not be read';
  for (const parent of ['@tsconfig/node22/tsconfig.json', '../../outside.json', '/etc/tsconfig.json', './nope.json', 'https://example.com/a.json']) {
    const settings = { 'tsconfig.json': { extends: parent, ...paths({ '@/*': ['./src/*'] }) }, 'package.json': { dependencies: { pg: '1' } } };
    assert.deepEqual(resolve(['@/a', 'pg', 'fs', 'other', './b', '~/a'], { settings, paths: ['src/a.ts', 'src/app/b.ts'] }), ['src/a.ts via alias', 'external pg', 'built-in fs', reason, 'src/app/b.ts via relative', reason]);
  }
});

test('circular inheritance ends, and makes names uncertain', () => {
  const settings = { 'tsconfig.json': { extends: './a.json' }, 'a.json': { extends: './b.json' }, 'b.json': { extends: './a.json' } };
  assert.equal(target('@/a', { settings, paths: ['src/a.ts'] }), 'unverified: tsconfig.json inherits from itself in a circle');
  const circle = { 'tsconfig.json': { references: [{ path: './tsconfig.b.json' }] }, 'tsconfig.b.json': { references: [{ path: './tsconfig.json' }] } };
  assert.equal(target('@/a', { settings: circle }), NO_SETTING);
  const wide = { 'tsconfig.json': { extends: './c0.json' }, 'c40.json': paths({ '@/*': ['./src/*'] }) };
  for (let i = 0; i < 40; i++) wide[`c${i}.json`] = { extends: [`./c${i + 1}.json`, `./c${i + 1}.json`] };
  assert.equal(target('@/a', { settings: wide, paths: ['src/a.ts'] }), 'src/a.ts via alias');
});

test('every file gets the same answer from a parent with an error, in any order', () => {
  for (const base of [{ extends: '@acme/x' }, { extends: './tsconfig.base.json' }]) {
    const settings = { 'a/tsconfig.json': { extends: '../tsconfig.base.json' }, 'b/tsconfig.json': { extends: '../tsconfig.base.json' }, 'tsconfig.base.json': base };
    const files = ['a/m.ts', 'b/m.ts'].map((path) => ({ path, text: "import 'util'; import 'zod';" })).concat({ path: 'src/util/index.ts', text: '' });
    const run = (list) => { const input = { files: list, skipped: [], withheld: [], listing: 'complete', settingsFiles: Object.entries(settings).map(([path, v]) => ({ path, text: JSON.stringify(v) })) }; return resolveImports(input, parseSource(input)).imports.map((i) => [i.path, i.target.status]).sort(); };
    assert.deepEqual(run(files), [['a/m.ts', 'unverified'], ['a/m.ts', 'unverified'], ['b/m.ts', 'unverified'], ['b/m.ts', 'unverified']]);
    assert.deepEqual(run(files.toReversed()), run(files));
  }
});

test('an unknown parent can move places without ./', () => {
  const at = (place) => target('@/a', { settings: { 'tsconfig.json': { extends: './config/base.json', ...paths({ '@/*': [place] }) } }, paths: ['src/a.ts'], ...skippedFile('config/base.json') });
  assert.equal(at('./src/*'), 'src/a.ts via alias');
  assert.equal(at('src/*'), 'unverified: tsconfig.json inherits settings that could not be read');
});

test('settings that are made to be slow or to crash', () => {
  const start = performance.now();
  const chain = {};
  for (let i = 0, folder = 'src/app/lib'; i < 1500; i++, folder += '/a') chain[`${folder}/package.json`] = { main: 'a' };
  assert.equal(target('./lib', { settings: chain }), NO_ENTRY);
  const many = Object.fromEntries(Array.from({ length: 20000 }, (_, i) => [`x${i}/*`, ['./a']]));
  assert.equal(target('@/a', { settings: { 'tsconfig.json': paths(many) } }), 'unverified: tsconfig.json contains too many aliases');
  assert.match(target('@/a', { settings: { 'tsconfig.json': paths({ '@/*': [`./${'/'.repeat(100000)}x`] }) } }), /^missing/);
  assert.match(target('@/a', { settings: { 'tsconfig.json': { compilerOptions: { baseUrl: `./${'/'.repeat(100000)}x` } } } }), /^unverified/);
  assert.ok(performance.now() - start < 5000);
});

test('malformed settings never stop the analysis', () => {
  for (const text of ['', '{', '[]', 'null', '5', '{"compilerOptions": 5}', '{"compilerOptions":{"paths":[]}}', '{"compilerOptions":{"paths":{"@/*":"src"}}}', '{"compilerOptions":{"paths":{"@/*":[5]}}}', '{"references":5}', '{"extends":5}', '['.repeat(100000)]) {
    const [alias, relative, builtIn] = resolve(['@/a', './b', 'fs'], { settings: { 'tsconfig.json': text }, paths: ['src/a.ts', 'src/app/b.ts'] });
    assert.match(alias, /^unverified: /, text.slice(0, 50));
    assert.deepEqual([relative, builtIn], ['src/app/b.ts via relative', 'built-in fs']);
  }
  for (const text of ['', '{', '[]', 'null', '['.repeat(100000)]) assert.equal(target('pg', { settings: { 'package.json': text } }), 'unverified: package.json could not be read');
  for (const text of ['{"dependencies":[]}', '{"dependencies":null,"workspaces":5,"main":7,"exports":[[]],"name":{}}', '{"__proto__":{"dependencies":{"pg":"1"}}}']) assert.equal(target('pg', { settings: { 'package.json': text } }), NOT_DECLARED);
  assert.equal(target('pg', { settings: { 'package.json': '\uFEFF{"dependencies":{"pg":"1"}}' } }), 'external pg');
  assert.equal(target('own', { settings: { 'package.json': `{"name":"own","exports":${'['.repeat(5000)}${']'.repeat(5000)}}` } }), 'unverified: The package does not offer this entry');
});

test('settings that were skipped make names uncertain', () => {
  assert.equal(target('@/a', { paths: ['src/a.ts'], ...skippedFile('tsconfig.json', 'too-large') }), 'unverified: tsconfig.json could not be read');
});

test('settings never lead out of the project', () => {
  for (const place of ['../secret/*', '/etc/*', '../../*', 'src/../../x/*', 'C:/x/*']) assert.match(target('@/a', { settings: { 'tsconfig.json': paths({ '@/*': [place] }) }, paths: ['a.ts', 'src/a.ts'] }), /outside of the project|no such file/);
  assert.equal(target('@/../../a', { settings: { 'tsconfig.json': paths({ '@/*': ['./src/*'] }) }, paths: ['a.ts'] }), OUTSIDE);
  assert.equal(target('a', { settings: { 'tsconfig.json': { compilerOptions: { baseUrl: '../..' } } }, paths: ['a.ts'] }), 'unverified: It can be a package or a file of the project, depending on project settings');
  for (const main of ['../../../../a.ts', '../../../a.ts', '../other/a.ts']) assert.equal(target('./lib', { settings: { 'src/app/lib/package.json': { main } }, paths: ['a.ts', 'src/app/other/a.ts'] }), 'unverified: The package names an entry outside of its folder');
});

// ---------------------------------------------------------------- package.json

test('a declared package is external, an undeclared one unverified', () => {
  const settings = { 'package.json': { dependencies: { pg: '^8' }, devDependencies: { vite: '7' }, peerDependencies: { react: '*' }, optionalDependencies: { fsevents: '2' } }, 'src/package.json': { dependencies: { '@scope/a': '1', '@types/estree': '1', '@types/scope__b': '1' } } };
  assert.deepEqual(resolve(['pg/lib/client', 'vite', 'react', 'fsevents', '@scope/a/deep', 'estree', '@scope/b', '@env/x', 'zod'], { settings }), ['external pg', 'external vite', 'external react', 'external fsevents', 'external @scope/a', 'external estree', 'external @scope/b', NOT_DECLARED, NOT_DECLARED]);
  // The declaration also answers the doubt about a file with the same name.
  assert.equal(target('redis', { settings: { 'package.json': { dependencies: { redis: '1' } } }, paths: ['src/redis.ts'] }), 'external redis');
});

test('a folder with a package.json: main, types and the index file', () => {
  const folder = (json) => ({ settings: { 'src/app/lib/package.json': json } });
  assert.equal(target('./lib', { ...folder({ type: 'module' }), paths: ['src/app/lib/index.ts'] }), 'src/app/lib/index.ts via relative');
  assert.equal(target('./lib', { ...folder({ main: './start.js', types: './start.d.ts' }), paths: ['src/app/lib/start.ts', 'src/app/lib/index.ts'] }), 'src/app/lib/start.ts via relative');
  assert.equal(target('./lib', { ...folder({ main: 'code' }), paths: ['src/app/lib/code/index.js'] }), 'src/app/lib/code/index.js via relative');
  assert.equal(target('./lib', { ...folder({ main: './' }), paths: ['src/app/lib/index.js'] }), 'src/app/lib/index.js via relative');
  assert.equal(target('./lib', { ...folder({ main: 'a.js', module: 'b.js' }), paths: ['src/app/lib/a.js', 'src/app/lib/b.js'] }), SEVERAL_ENTRIES);
  assert.equal(target('./lib', { ...folder({ main: 'nope.js' }), paths: ['src/app/lib/index.js'] }), NO_ENTRY);
  assert.equal(target('./lib', folder({})), NO_FILE);
  assert.equal(target('../../package.json', { settings: { 'package.json': {} } }), 'excluded: The file type is not analysed');
});

const shop = (orders, main = {}, root = { workspaces: ['packages/*'] }) => ({ 'package.json': root, 'packages/orders/package.json': { name: '@shop/orders', version: '1.2.3', ...orders }, 'packages/web/package.json': { name: '@shop/web', ...main } });
const web = 'packages/web/src/main.ts';
const orders = ['packages/orders/src/index.ts', 'packages/orders/src/list.ts'];

test('a package of the project leads to its entry file', () => {
  const internal = 'packages/orders/src/index.ts via workspace @shop/orders';
  const at = (json, more) => target('@shop/orders', { settings: shop(json, more), paths: orders, from: web });
  assert.equal(at({ main: 'src/index.ts' }), internal);
  assert.equal(at({ exports: './src/index.ts' }), internal);
  assert.equal(at({ exports: { '.': { types: './src/index.d.ts', default: './src/index.ts' } } }), internal);
  assert.equal(at({ exports: { import: './src/index.ts', require: './src/index.ts' } }), internal);
  assert.equal(at({ exports: { import: './src/index.ts', require: './src/list.ts' } }), SEVERAL_ENTRIES);
  assert.equal(at({ exports: {} }), 'unverified: The package does not offer this entry');
  assert.equal(at({ exports: { '.': null } }), 'unverified: The package does not offer this entry');
  assert.equal(at({ exports: './dist/index.js' }), GENERATED);
  assert.equal(at({}), NO_FILE);
  assert.equal(target('@shop/orders', { settings: shop({}), paths: ['packages/orders/index.ts'], from: web }), 'packages/orders/index.ts via workspace @shop/orders');
});

test('parts of a package', () => {
  const parts = (json, names) => resolve(names, { settings: shop(json), paths: orders, from: web });
  assert.deepEqual(parts({}, ['@shop/orders/src/list', '@shop/orders/../web/src/main']), ['packages/orders/src/list.ts via workspace @shop/orders', OUTSIDE]);
  assert.deepEqual(parts({ exports: { '.': './src/index.ts', './*': './src/*.ts', './private/*': null } }, ['@shop/orders/list', '@shop/orders/nope', '@shop/orders/private/a']), ['packages/orders/src/list.ts via workspace @shop/orders', NO_ENTRY, 'unverified: The package does not offer this entry']);
  // Node.js takes the longer name, in any order.
  for (const names of [['./*', './*.js'], ['./*.js', './*']]) assert.deepEqual(parts({ exports: Object.fromEntries(names.map((n) => [n, n === './*' ? './nope/*' : './src/*.ts'])) }, ['@shop/orders/list.js']), ['packages/orders/src/list.ts via workspace @shop/orders']);
  assert.deepEqual(parts({ exports: './src/index.ts' }, ['@shop/orders/list']), ['unverified: The package does not offer this entry']);
});

test('a built entry leads to its source, if TypeScript names both folders', () => {
  const settings = { ...shop({ main: './dist/index.js', types: './dist/index.d.ts' }), 'packages/orders/tsconfig.json': { extends: '../../base.json', compilerOptions: { outDir: './dist', rootDir: './src' } }, 'base.json': {} };
  const skipped = [{ path: 'packages/orders/dist', kind: 'folder', reason: 'build-output' }];
  assert.equal(target('@shop/orders', { settings, paths: orders, from: web, skipped }), 'packages/orders/src/index.ts via workspace @shop/orders');
  assert.equal(target('@shop/orders/dist/list', { settings, paths: orders, from: web, skipped }), 'packages/orders/src/list.ts via workspace @shop/orders');
  assert.equal(target('@shop/orders', { settings: { ...settings, 'packages/orders/tsconfig.json': { compilerOptions: { outDir: './dist' } } }, paths: orders, from: web, skipped }), 'unverified: The target is inside a skipped folder');
});

test('a package folder needs a setting that connects it', () => {
  const at = (version, root) => target('@shop/orders', { settings: shop({ main: 'src/index.ts' }, version === undefined ? {} : { dependencies: { '@shop/orders': version } }, root), paths: orders, from: web });
  const internal = 'packages/orders/src/index.ts via workspace @shop/orders';
  const other = 'unverified: A package folder has this name, but another version may be installed';
  for (const version of ['*', '1.2.3', '^1.0.0', '~1.2.0', 'workspace:^']) assert.equal(at(version), internal, version);
  for (const version of ['^2.0.0', '^1.3.0', '1.2.0', '~1.1.0', '>=1', 'latest', 'npm:other@1']) assert.equal(at(version), other, version);
  for (const workspaces of [['packages/**'], ['./packages/orders/', 'packages/web'], ['packages/or*', 'packages/web'], { packages: ['packages/*'] }]) assert.equal(at('*', { workspaces }), internal);
  for (const workspaces of [['apps/*'], ['*'], ['packages/*', '!packages/orders'], [`${'*'.repeat(40)}x`]]) assert.equal(at(undefined, { workspaces }), NO_LINK);
  assert.equal(at('workspace:*', {}), internal);
  assert.equal(at('^1.0.0', {}), 'external @shop/orders');
  assert.equal(target('@shop/orders', { settings: shop({ main: 'src/index.ts' }, { dependencies: { '@shop/orders': '1.2.3' } }, {}), paths: orders, from: web, ...skippedFile('pnpm-workspace.yaml') }), NO_LINK);
  assert.equal(target('@shop/orders', { settings: { ...shop({ main: 'src/index.ts' }), 'packages/copy/package.json': { name: '@shop/orders' } }, paths: orders, from: web }), 'unverified: Several package folders have this name');
});

test('only packages of the same workspace are connected', () => {
  const at = (importer, more = {}, root = { workspaces: ['packages/*'] }) => target('@shop/orders', { settings: { ...shop({ main: 'src/index.ts' }, {}, root), 'examples/d/package.json': { name: 'd', dependencies: { '@shop/orders': '^1.0.0' } }, ...more }, paths: orders, from: importer });
  assert.equal(at('examples/d/m.ts'), NO_LINK);
  assert.equal(at('tools/m.ts'), 'packages/orders/src/index.ts via workspace @shop/orders');
  // Folders with the same name that nothing connects do not matter.
  const copies = { 'test/a/package.json': { name: 'react' }, 'test/b/package.json': { name: 'react' } };
  assert.equal(target('react', { settings: { 'package.json': { dependencies: { react: '19' } }, ...copies } }), 'external react');
  assert.equal(at(web, { 'test/a/package.json': { name: '@shop/orders' } }), 'packages/orders/src/index.ts via workspace @shop/orders');
});

test('linked folders', () => {
  const at = (version, json = { main: 'a.ts' }) => target('shared', { settings: { 'web/package.json': { dependencies: { shared: version } }, 'shared/package.json': json }, paths: ['shared/a.ts'], from: 'web/x.ts' });
  for (const version of ['file:../shared', 'link:../shared/', 'portal:../shared']) assert.equal(at(version), 'shared/a.ts via workspace shared');
  assert.equal(at('file:../../shared'), OUTSIDE);
  assert.equal(at('file:/etc'), OUTSIDE);
  assert.equal(at('file:../nope'), 'unverified: The linked folder has no package.json that could be read');
  assert.equal(at('file:../shared.tgz'), 'external shared');
});

test('a package can import itself and its own names with #', () => {
  const settings = { 'package.json': { name: 'app', exports: './src/index.ts', imports: { '#db/*': './src/db/*.js', '#env': { node: './src/env.ts', default: './src/env.ts' }, '#pg': 'pg' } } };
  assert.deepEqual(resolve(['app', '#db/user', '#env', '#pg', '#nope'], { settings, paths: ['src/index.ts', 'src/db/user.ts', 'src/env.ts'] }), ['src/index.ts via workspace app', 'src/db/user.ts via package-imports', 'src/env.ts via package-imports', NOT_SUPPORTED, NOT_SUPPORTED]);
});

// ---------------------------------------------------------------- the two limits of Y3

test('an incomplete list can hide a better match', () => {
  const incomplete = [{ listing: 'partial' }, { withheld: [{ folder: 'src/app', count: 1 }] }];
  for (const rest of incomplete) {
    for (const [name, path] of [['./a', 'src/app/a/index.ts'], ['./a', 'src/app/a.json'], ['./a', 'src/app/a.d.ts'], ['./a.js', 'src/app/a.d.ts']]) {
      assert.equal(target(name, { paths: [path], ...rest }), NOT_COMPLETE, `${name} ${path}`);
      assert.equal(target(name, { paths: [path] }), `${path} via relative`);
    }
    // Here no other file would be better.
    for (const [name, path] of [['./a', 'src/app/a.ts'], ['./a.js', 'src/app/a.ts'], ['./a.json', 'src/app/a.json'], ['./a/', 'src/app/a/index.ts'], ['.', 'src/app/index.ts']]) assert.equal(target(name, { paths: [path], ...rest }), `${path} via relative`, `${name} ${path}`);
  }
  assert.equal(target('./a', { paths: ['src/app/a/index.ts'], withheld: [{ folder: 'src', count: 1 }] }), 'src/app/a/index.ts via relative');
  // In a project with TypeScript, `a.js` can be the result of an unlisted `a.ts`.
  for (const name of ['./a', './a.js']) {
    assert.equal(target(name, { paths: ['src/app/a.js'], listing: 'partial' }), NOT_COMPLETE);
    assert.equal(target(name, { paths: ['src/app/a.js'], listing: 'partial', from: 'src/app/main.js' }), 'src/app/a.js via relative');
  }
});

test('files that tools create are not called missing', () => {
  for (const name of ['./$types', './+types/home', '../generated/client', './__generated__/a', './routeTree.gen', './api.generated.ts', '../../dist/index.js', '../../.next/types/a', '../../.svelte-kit/x', './schema.gen.js']) assert.equal(target(name), GENERATED, name);
  for (const name of ['./generator', './builder', './types', './distance', './gen', './output', './layout/a', './regenerated']) assert.equal(target(name), NO_FILE, name);
  assert.equal(target('./routeTree.gen', { paths: ['src/app/routeTree.gen.ts'] }), 'src/app/routeTree.gen.ts via relative');
});

test('settings that can lead to another place prevent the status missing', () => {
  const at = (compilerOptions, name = './x') => target(name, { settings: { 'tsconfig.json': { compilerOptions } }, paths: ['src/app/a.ts'] });
  assert.equal(at({}), NO_FILE);
  for (const more of [{ rootDirs: ['src', 'gen'] }, { moduleSuffixes: ['.ios', ''] }]) {
    assert.equal(at(more), 'unverified: Project settings such as rootDirs can lead to another place');
    assert.equal(at(more, './a'), 'src/app/a.ts via relative');
  }
  assert.equal(at({ outDir: 'lib' }, '../../lib/list'), GENERATED);
  assert.equal(at({ outDir: 'lib' }, '../../library'), NO_FILE);
});

// ---------------------------------------------------------------- everything together

test('the facts of the parser stay the same behind an alias, and no import is dropped', () => {
  const input = {
    files: [{ path: 'src/b.ts', text: '' }, { path: 'src/main.ts', text: "import { used, unused } from '@/b';\nimport type { T } from '@/b';\nimport '@/b';\nexport { x } from '@/b';\nconst c = await import('@/b');\nused(c);" }],
    skipped: [], withheld: [], listing: 'complete', settingsFiles: [{ path: 'tsconfig.json', text: JSON.stringify(paths({ '@/*': ['./src/*'] })) }],
  };
  const files = parseSource(input);
  const before = structuredClone({ input, files });
  const { imports, unresolved, externalPackages } = resolveImports(input, files);
  assert.deepEqual({ input, files }, before);
  assert.deepEqual(imports.map((i) => i.fact), files[1].imports);
  assert.deepEqual(imports.map((i) => [i.fact.line, i.fact.form, i.fact.typeOnly, i.target.path]), [[1, 'import', false, 'src/b.ts'], [2, 'type-import', true, 'src/b.ts'], [3, 'side-effect-import', false, 'src/b.ts'], [4, 're-export', false, 'src/b.ts'], [5, 'dynamic-import', false, 'src/b.ts']]);
  assert.deepEqual([unresolved, externalPackages, files.length], [[], [], 2]);
});

test('the order of the settings files does not matter', () => {
  const settings = shop({ main: 'src/index.ts' }, { dependencies: { pg: '1' } });
  const run = (s) => resolve(['@shop/orders', 'pg', 'zod'], { settings: s, paths: orders, from: web });
  assert.deepEqual(run(Object.fromEntries(Object.entries(settings).reverse())), run(settings));
});
