import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as example from '@archanalyzer/contracts/examples';
import { componentFacts, FACTS_VERSION, parseSource, parseSourceFile } from '../src/parsing/parse-source.ts';

const parse = (text, path = 'src/a.ts') => parseSourceFile({ path, text });
/** Short form: `imported>local:usage[line kind]` */
const symbols = (i) => i.symbols.map((s) => `${s.imported}>${s.local}:${s.usage}[${s.references.map((r) => `${r.line} ${r.kind}`)}]`);
const imports = (text, path) => parse(text, path).imports.map((i) => [i.line, i.form, i.specifier, ...symbols(i)]);
const exports = (text, path) => parse(text, path).exports.map((e) => `${e.name}:${e.kind}@${e.line}${e.from ? `<${e.from}` : ''}`);
const usage = (text, path) => Object.fromEntries(parse(text, path).imports.flatMap((i) => i.symbols.map((s) => [s.local, s.uncertainty ?? s.usage])));

test('the parser gives exactly the facts that were written by hand for the contract examples', () => {
  const pairs = [
    [example.completeInput, example.completeAnalysis], [example.incompleteInput, example.incompleteAnalysis], [example.partialInput, example.partialAnalysis],
    [example.skippedFileInput, example.skippedFileAnalysis], [example.skippedImportInput, example.skippedImportAnalysis],
  ];
  for (const [input, { architecture }] of pairs) {
    const files = parseSource(input);
    assert.equal(architecture.factsVersion, FACTS_VERSION);
    assert.deepEqual(files, architecture.files);
    for (const c of architecture.components.filter((x) => x.path !== null)) assert.deepEqual(componentFacts(files.find((f) => f.path === c.path)), c.facts);
  }
});

test('normal imports: default, named, renamed and whole module', () => {
  assert.deepEqual(imports("import A, { b, c as d } from './x';\nimport * as n from 'pkg/sub';\nA(b, d);\nn.run();\n"), [
    [1, 'import', './x', 'default>A:referenced[3 value]', 'b>b:referenced[3 value]', 'c>d:referenced[3 value]'],
    [2, 'import', 'pkg/sub', '*>n:referenced[4 value]'],
  ]);
});

test('the line is the one with the module name', () => {
  assert.deepEqual(imports("\nimport {\n  a,\n} from './x';\na;")[0].slice(0, 3), [4, 'import', './x']);
});

test('type-only imports, also for single names and inside of types', () => {
  const file = parse("import type { A } from './a';\nimport { type B, c } from './b';\nlet x: A | B = c;\nlet y: import('./d').D.E;\nlet z: typeof import('./e');\n");
  assert.deepEqual(file.imports.map((i) => [i.form, i.specifier, i.typeOnly, i.symbols.map((s) => s.typeOnly)]), [
    ['type-import', './a', true, [true]], ['import', './b', false, [true, false]], ['type-import', './d', true, [true]], ['type-import', './e', true, [true]],
  ]);
  assert.deepEqual(file.imports.flatMap(symbols), [
    'A>A:referenced[3 type]', 'B>B:referenced[3 type]', 'c>c:referenced[3 value]', 'D>null:referenced[4 type]', '*>null:referenced[5 type]',
  ]);
});

test('side-effect imports are dependencies without symbols, and never unused', () => {
  const file = parse("import './setup';\nimport {} from './empty';\nrequire('./old');\n");
  assert.deepEqual(file.imports.map((i) => [i.form, i.specifier, i.symbols, i.symbolsKnown]), [
    ['side-effect-import', './setup', [], true], ['side-effect-import', './empty', [], true], ['require', './old', [], true],
  ]);
});

test('dynamic imports: known names, unknown names and a calculated module name', () => {
  const file = parse("const { a, b: c } = await import('./x');\nimport('./y').then((m) => m.run());\nconst p = import(`./z`);\nawait import(name + '.js');\nawait import(`./${name}`);\na;");
  assert.deepEqual(file.imports.map((i) => [i.form, i.specifier, i.symbolsKnown, ...symbols(i)]), [
    ['dynamic-import', './x', true, 'a>a:referenced[6 value]', 'b>c:not-referenced[]'],
    ['dynamic-import', './y', false], ['dynamic-import', './z', false], ['dynamic-import', null, true], ['dynamic-import', null, true],
  ]);
});

test('re-exports are imports and exports', () => {
  const text = "export { a, b as c } from './x';\nexport * from './y';\nexport * as n from './z';\nexport type { T } from './t';\n";
  assert.deepEqual(imports(text), [
    [1, 're-export', './x', 'a>null:referenced[1 export]', 'b>null:referenced[1 export]'], [2, 're-export', './y', '*>null:referenced[2 export]'],
    [3, 're-export', './z', '*>null:referenced[3 export]'], [4, 're-export', './t', 'T>null:referenced[4 export]'],
  ]);
  assert.deepEqual(exports(text), ['a:unknown@1<./x', 'c:unknown@1<./x', '*:unknown@2<./y', 'n:namespace@3<./z', 'T:type@4<./t']);
  assert.deepEqual(usage("import { a } from './x';\nimport b from './y';\nexport { a as z };\nexport default b;"), { a: 'referenced', b: 'referenced' });
});

test('require: variables, import equals, and a local function that is not the real require', () => {
  assert.deepEqual(imports("const fs = require('fs');\nconst { a, b: c } = require('./x');\nconst d = require('./y').d;\nfs.x(c);", 'a.cjs'), [
    [1, 'require', 'fs', '*>fs:referenced[4 value]'], [2, 'require', './x', 'a>a:not-referenced[]', 'b>c:referenced[4 value]'], [3, 'require', './y'],
  ]);
  assert.deepEqual(imports("import a = require('./x');\na();"), [[1, 'require', './x', '*>a:referenced[2 value]']]);
  assert.deepEqual(imports("function load(require) { return require('./no'); }", 'a.js'), []);
  assert.equal(imports("declare const require: any;\nrequire('./yes');").length, 1);
  assert.equal(imports("import { createRequire } from 'node:module';\nconst require = createRequire(import.meta.url);\nrequire('./yes');").length, 2);
});

test('potentially unused symbols: only a real use of the import counts', () => {
  const text = [
    "import { used, unused, shadowed, property, inComment, inText, typed, thrown } from './x';",
    'function f(shadowed: number) { return shadowed; }', // the parameter, not the import
    'f(obj.property); const o = { property: 1 };',
    '// inComment',
    "const t = 'inText';",
    'let v: typed;',
    'const short = { used };',
  ].join('\n');
  assert.deepEqual(usage(text), {
    used: 'referenced', unused: 'not-referenced', shadowed: 'not-referenced', property: 'not-referenced',
    inComment: 'not-referenced', inText: 'not-referenced', typed: 'referenced', thrown: 'not-referenced',
  });
  assert.equal(parse(text).imports.length, 1, 'the module dependency exists anyway');
});

test('a use before the import, a class and a decorator are uses', () => {
  const file = parse("run();\nclass K extends Base<Arg> implements Face { @deco x = 1 }\nimport { run, Base, Arg, Face, deco } from './x';");
  assert.deepEqual(symbols(file.imports[0]), [
    'run>run:referenced[1 value]', 'Base>Base:referenced[2 value]', 'Arg>Arg:referenced[2 type]', 'Face>Face:referenced[2 type]', 'deco>deco:referenced[2 value]',
  ]);
});

test('JSX uses components, and may use React without writing it', () => {
  const text = "import React from 'react';\nimport { Card, Menu, div } from './ui';\nexport const A = () => <Card><Menu.Item /><div /></Card>;\n";
  assert.deepEqual(usage(text, 'a.jsx'), { React: 'jsx-runtime', Card: 'referenced', Menu: 'referenced', div: 'not-referenced' });
  assert.deepEqual(usage("/** @jsx h */\nimport { h, k } from 'preact';\n<b />;", 'a.tsx'), { h: 'jsx-runtime', k: 'not-referenced' });
  assert.deepEqual(usage("import { h, Fragment, k } from 'preact';\n<><b /></>;", 'a.tsx'), { h: 'jsx-runtime', Fragment: 'jsx-runtime', k: 'not-referenced' }); // set in the project settings
  assert.deepEqual(usage("import React from 'react';", 'a.tsx'), { React: 'not-referenced' }); // no JSX in the file
});

test('dynamic code makes apparent non-use uncertain, but not a confirmed use', () => {
  assert.deepEqual(usage("import { a, b } from './x';\na();\neval(text);"), { a: 'referenced', b: 'dynamic-code' });
});

test('JavaScript types in comments are uses, in TypeScript they have no effect', () => {
  const text = "import { T, U } from './x';\n/** @type {T} */\nlet v;\n/** @type {import('./y').Z} */\nlet w;\n";
  assert.deepEqual(usage(text, 'a.js'), { T: 'referenced', U: 'not-referenced', null: 'referenced' });
  assert.deepEqual(imports(text, 'a.js')[1], [4, 'type-import', './y', 'Z>null:referenced[4 type]']);
  assert.deepEqual(usage(text, 'a.ts'), { T: 'not-referenced', U: 'not-referenced' });
});

test('a malformed file keeps what was found and is uncertain about the rest', () => {
  const file = parse("import { a, b } from './x';\na();\nfunction broken( {\nimport './late';\n");
  assert.equal(file.status, 'incomplete');
  assert.ok(file.errorCount > 0 && file.firstErrorLine >= 3);
  assert.deepEqual(file.imports[0].symbols.map((s) => [s.local, s.usage, s.uncertainty]), [['a', 'referenced', null], ['b', 'undetermined', 'syntax-errors']]);
  assert.deepEqual(Object.keys(componentFacts(file)), ['lines_total', 'lines_code', 'lines_comment', 'lines_blank']);
  for (const text of ["import { from './x'", 'const s = "open', '`${', '<<<<<<< HEAD', '\0\x01\x02', '}}}}']) assert.equal(parse(text).status, 'incomplete', text);
});

test('a file that cannot be read gives no invented numbers and does not stop the others', () => {
  const [deep, vue, good] = parseSource({ files: [{ path: 'a.ts', text: '('.repeat(200_000) }, { path: 'b.vue', text: '<p/>' }, { path: 'c.ts', text: 'export {};' }], skipped: [], withheld: [], listing: 'complete' });
  for (const file of [deep, vue]) {
    assert.deepEqual([file.status, file.lines, file.structure, file.imports], ['failed', null, null, []]);
    assert.deepEqual(componentFacts(file), {});
  }
  assert.equal(good.status, 'complete');
});

test('TypeScript syntax in a JavaScript file is not an error', () => {
  assert.equal(parse('let a: number = 1;', 'a.js').status, 'complete');
});

test('language and extension', () => {
  const of = (path) => { const f = parse('', path); return [f.language, f.extension, f.status]; };
  assert.deepEqual(of('src/A.TSX'), ['typescript', '.tsx', 'complete']);
  assert.deepEqual(of('x/index.d.ts'), ['typescript', '.d.ts', 'complete']);
  assert.deepEqual(of('x.test.mjs'), ['javascript', '.mjs', 'complete']);
  assert.deepEqual(of('x.d/readme'), ['unknown', '', 'failed']);
});

test('line counts: every line has exactly one kind', () => {
  const lines = (text, path) => { const l = parse(text, path).lines; return [l.total, l.code, l.comment, l.blank]; };
  assert.deepEqual(lines(''), [0, 0, 0, 0]);
  assert.deepEqual(lines('a;'), [1, 1, 0, 0]);
  assert.deepEqual(lines('a;\r\n'), [1, 1, 0, 0]);
  assert.deepEqual(lines('// one\n\na; // two\n/* three\n\n four */ b;\n/** five */\nlet c;\n'), [8, 3, 3, 2]);
  assert.deepEqual(lines('const t = `x\n// text, no comment\n\n`;\n'), [4, 3, 0, 1]);
  assert.deepEqual(lines('#!/usr/bin/env node\nconst u = "http://x"; const r = /\\/\\*/;\n', 'a.js'), [2, 1, 1, 0]);
});

test('exports', () => {
  assert.deepEqual(exports('export const a = 1, f = () => 1;\nexport const { b, c: [d] } = x;\nexport function g(): void;\nexport function g() {}\nexport class C {}\nexport interface I {}\nexport type T = 1;\nexport enum E {}\nexport namespace N { export const hidden = 1; }\nexport default class {}\n'),
    ['a:value@1', 'f:function@1', 'b:value@2', 'd:value@2', 'g:function@3', 'C:class@5', 'I:type@6', 'T:type@7', 'E:enum@8', 'N:namespace@9', 'default:class@10']);
  assert.deepEqual(exports('function f() {}\nexport { f as g };\nexport default f;'), ['g:function@2', 'default:function@3']);
  assert.deepEqual(exports('module.exports = { a };\nmodule.exports.b = () => 1;\nexports.c = 1;\nfunction x(exports) { exports.no = 1; }', 'a.cjs'), ['module.exports:value@1', 'b:function@2', 'c:value@3']);
});

test('structure: observations without a decision', () => {
  const { structure } = parse("'use client';\nclass A { m() {} abstract n(): void; }\ntype T = 1;\nconst f = function () { document.title; fetch('/x'); new Worker(local()); };\nfunction local() {}\n", 'a.tsx');
  assert.deepEqual(structure, { functions: 3, classes: 1, types: 1, hasJsx: false, directives: ['use client'], globals: ['Worker', 'document', 'fetch'] });
});

test('source text, comments, text values and secrets in URLs are not kept', () => {
  const text = "'use my-password';\n// comment-secret\nimport 'https://user:url-secret@host.test/a.js?key=query-secret#hash-secret';\nimport 'data:text/javascript,data-secret';\nimport './icon.svg?raw';\nconst password = 'text-secret';\nfetch('/address-secret');\nawait import('./' + 'part-secret');\n";
  const file = parse(text);
  assert.doesNotMatch(JSON.stringify(file), /secret|my-password/);
  assert.deepEqual(file.imports.map((i) => i.specifier), ['https://host.test/a.js', 'data:', './icon.svg', null]);
  assert.doesNotMatch(JSON.stringify(parse("import { from './x' error-secret 'text-secret")), /error-secret|text-secret/);
});

test('the analysed code is never executed', () => {
  parse("globalThis.wasExecuted = true;\nimport 'node:fs';\n(() => { globalThis.wasExecuted = true; })();", 'a.mjs');
  assert.equal(globalThis.wasExecuted, undefined);
});

test('same input, same output, and the input is not changed', () => {
  const input = structuredClone(example.completeInput);
  assert.deepEqual(parseSource(input), parseSource(input));
  assert.deepEqual(input, example.completeInput);
  assert.deepEqual(JSON.parse(JSON.stringify(parseSource(input))), parseSource(input));
});

// ---------------------------------------------------------------- cases found in the independent review

test('several require variables with the same name: none of the used ones looks unused', () => {
  const used = (text, path) => parse(text, path).imports.map((i) => [i.specifier, ...symbols(i)]);
  for (const path of ['a.js', 'a.ts']) {
    assert.deepEqual(used("if (x) { const { a } = require('./p'); a(); }\nelse { const { a } = require('./q');\na(); }", path), [['./p', 'a>a:referenced[1 value]'], ['./q', 'a>a:referenced[3 value]']]);
    assert.deepEqual(used("try { var x = require('./a'); } catch { var x = require('./b'); }\nx();", path), [['./a', '*>x:referenced[2 value]'], ['./b', '*>x:referenced[2 value]']]);
    assert.deepEqual(used("import b from './top';\n{ const b = require('./q');\nb(); }", path), [['./top', 'default>b:not-referenced[]'], ['./q', '*>b:referenced[3 value]']]);
  }
});

test('JSDoc @import is an import, and a mention in a comment is not a use', () => {
  assert.deepEqual(imports("/** @import { A, B } from './a' */\n/** @param {A} x */\nexport function f(x) {}\n", 'a.js'), [[1, 'type-import', './a', 'A>A:referenced[2 type]', 'B>B:not-referenced[]']]);
  assert.deepEqual(usage("import { Foo, Base } from './x';\n/** See {@link Foo} */\nlet a;\n/** @extends {Base<string>} */\nclass K extends Object {}\n", 'a.js'), { Foo: 'not-referenced', Base: 'referenced' });
});

test('every form of createRequire', () => {
  for (const text of ["import Module from 'node:module';\nconst require = Module.createRequire(import.meta.url);\nrequire('./yes');", "import { createRequire } from 'node:module';\nconst load = createRequire(import.meta.url);\nload('./yes');"])
    assert.deepEqual(imports(text, 'a.mjs')[1], [3, 'require', './yes']);
});

test('a comment on the last line without a line break is a comment', () => {
  assert.deepEqual(parse('a;\n// last').lines, { total: 2, code: 1, comment: 1, blank: 0 });
  assert.deepEqual(parse('/* only */').lines, { total: 1, code: 0, comment: 1, blank: 0 });
});

test('a property with the name of an import needs no type calculation', () => {
  const text = "import { a } from './x';\n(" + Array.from({ length: 4500 }, (_, i) => '(a' + i + '&&b),').join('') + '0).a;';
  assert.deepEqual([parse(text).status, usage(text)], ['complete', { a: 'not-referenced' }]);
});

test('large files finish, and a failure has a reason', () => {
  const start = performance.now();
  const names = Array.from({ length: 130_000 }, (_, i) => 'a' + i);
  assert.equal(parse('export {' + names + '};').exports.length, names.length);
  assert.equal(parse(Array.from({ length: 8000 }, (_, i) => 'exports.a' + i + ' = ' + i + ';').join('\n'), 'a.js').exports.length, 8000);
  assert.equal(parse('('.repeat(200_000)).failure, 'too-complex');
  assert.equal(parse('', 'a.vue').failure, 'unsupported-language');
  assert.ok(performance.now() - start < 20_000);
});

test('exports know the name before "as"', () => {
  const names = (text, path) => parse(text, path).exports.map((e) => [e.name, e.original]);
  assert.deepEqual(names("import { a as local } from './x';\nexport { local as pub };\nexport { q as r } from './y';\nexport * as n from './z';\nexport default local;\n"), [['pub', 'local'], ['r', 'q'], ['n', '*'], ['default', 'local']]);
  assert.deepEqual(names('export default function run() {}'), [['default', 'run']]);
  assert.deepEqual(names('export default () => {};'), [['default', null]]);
  assert.deepEqual(names('exports.a = f; module.exports.b = 1;', 'a.js'), [['a', 'f'], ['b', null]]);
});

test('hidden CommonJS exports are reported as not completely known', () => {
  const known = (text) => { const f = parse(text, 'a.js'); return [f.exportsKnown, 'exports_total' in componentFacts(f)]; };
  for (const text of ['exports.a = 1; exports.a();', 'export const a = { module: 1 };', 'module.hot.accept();', 'function f(exports) { exports[x] = 1; }', 'if (require.main === module) run();', "import { module as m } from './x'; export { m as exports };"]) assert.deepEqual(known(text), [true, true], text);
  for (const text of ['module.exports = { a, b };', 'exports[name] = 1;', "Object.defineProperty(exports, 'c', {});", 'factory(module.exports);', "define(['exports'], function (exports) { exports.a = 1; });", 'export const = 1;']) assert.deepEqual(known(text), [false, false], text);
});

test('one entry for each exported name', () => {
  assert.deepEqual(exports('exports.b = exports.a = void 0;\nfunction f() {}\nexports.a = f;\nexports.b = exports.c = 1;\nexports.a = 2;', 'a.js'), ['a:function@3', 'b:value@4', 'c:value@4']);
  assert.deepEqual(exports('export interface A {}\nexport const A = 1;'), ['A:type@1', 'A:value@2']);
  assert.deepEqual(exports("export * from './a';\nexport * from './b';"), ['*:unknown@1<./a', '*:unknown@2<./b']);
  assert.deepEqual(exports("declare module 'foo' { const f: 1; export = f; }\ndeclare module 'bar' { const x: 1; export default x; }", 'a.d.ts'), []);
  assert.deepEqual(exports('export function () {}'), []);
});

test('globals are found in assignments, and declared names are not globals', () => {
  for (const path of ['a.js', 'a.ts']) assert.deepEqual(parse("window.foo = 1; document.title = 'x'; process.env.A = 1; const o = {}; o.x = 1; class K {} K.y(); f(); function f() {}", path).structure.globals, ['document', 'process', 'window']);
  assert.deepEqual(parse('enum E { A } E.A; namespace N { export const a = 1; } N.a;').structure.globals, []);
});

test('secrets in unusual module names are not kept', () => {
  const name = (specifier) => parse('import ' + JSON.stringify(specifier) + ';').imports[0].specifier;
  for (const text of ['./x?token=SECRET', ' https://user:SECRET@h.test/x', 'https:\\\\user:SECRET@h/x', 'raw-loader!https://u:SECRET@h/x', 'https://user:SECRET#x@h/x', '//u:SECRET@h/x', 'a-loader?key=SECRET!./x.css', './x?SECRET', './x#token=SECRET', 'raw-loader!https://h/x?SECRET', 'https://u:p/SECRET@h/x', 'https:/u:SECRET@h/x', 'https:u:SECRET@h/x']) assert.doesNotMatch(name(text), /SECRET|user/, text);
  for (const text of ['#internal/x', './c#/x', 'http://localhost:3000/x.js', '@scope/pkg/sub', 'https://cdn.test/pkg@1.2.3/x.js', 'node:fs', './a//b', 'style-loader!./x.css']) assert.equal(name(text), text);
  assert.equal(name('./x.svg?raw'), './x.svg');
  assert.equal(name('raw-loader?a=1!./x?b'), 'raw-loader!./x');
  assert.equal(name('https://user:SECRET@h.test/a@1/x.js?k#f'), 'https://h.test/a@1/x.js');
});

test('a new name in an export is not a use of an import with that name', () => {
  assert.deepEqual(usage("import { x } from './x';\nimport { a } from './a';\nexport { x as a };"), { x: 'referenced', a: 'not-referenced' });
});

test('the time grows evenly with the size of the file', () => {
  const time = (unit, count, end = '') => {
    const text = Array.from({ length: count }, (_, i) => unit(i)).join('\n') + end;
    return Math.min(...[1, 2].map(() => { const start = performance.now(); assert.equal(parse(text, 'a.js').status, 'complete'); return performance.now() - start; }));
  };
  for (const unit of [(i) => 'call' + i + '(1);', (i) => 'function f' + i + '() { const a = require("./m' + i + '"); a(); a(); }', (i) => 'exports.a = ' + i + ';']) {
    time(unit, 500); // warm up
    const [small, large] = [time(unit, 1000), time(unit, 8000)];
    assert.ok(large < small * 24, unit(0) + ' ' + small + ' ' + large); // 8 times the size; quadratic would be 64 times
  }
  // Nothing may search the whole text again for each call.
  const call = (i) => 'call' + i + '(1);';
  assert.ok(time(call, 4000, '\n/*' + 'x'.repeat(8_000_000) + '*/') < time(call, 4000) * 10);
});
