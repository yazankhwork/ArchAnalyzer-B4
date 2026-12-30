import assert from 'node:assert/strict';
import { test } from 'node:test';
import { completeAnalysis, completeInput, incompleteInput, partialInput } from '@archanalyzer/contracts/examples';
import { classify } from '../src/classification/classify.ts';
import { nameHint } from '../src/classification/names.ts';
import { TIERS, TIER_OF, WEIGHTS } from '../src/classification/settings.ts';
import { parseSource } from '../src/parsing/parse-source.ts';
import { resolveImports } from '../src/resolution/resolve-imports.ts';

const project = (files, rest = {}) => ({
  files: Object.entries(files).map(([path, text]) => ({ path, text })).sort((a, b) => (a.path < b.path ? -1 : 1)),
  skipped: [], withheld: [], settingsFiles: [], listing: 'complete', ...rest,
});
const run = (input, weights) => {
  const facts = parseSource(input);
  return classify(facts, resolveImports(input, facts).imports, weights);
};
const classified = (files, rest) => run(project(files, rest));
const fileOf = (result, path) => result.files.find((f) => f.path === path);
const tierOf = (result, path) => fileOf(result, path).tierId.slice('tier:'.length);
/** `interface view` for one file. */
const roleOf = (result, path) => `${tierOf(result, path)} ${fileOf(result, path).role}`;
/** The role of one file that stands alone in a neutral folder with a neutral name. */
const alone = (text, path = 'src/x/thing.ts') => roleOf(classified({ [path]: text }), path);
const decision = (result, id, field = 'tierId') => result.classifications.find((c) => c.targetId === id && c.field === field);
const points = (result, path, tier) => decision(result, `component:${path}`).signals.filter((s) => s.supports === `tier:${tier}`).reduce((sum, s) => sum + s.weight, 0);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-5, `${a} is not ${b}`);

const RULES = 'export function price(a: number) { return a * 2; }\n';

test('the weights are the agreed starting values and together 1', () => {
  assert.deepEqual(WEIGHTS, { imports: 0.3, structure: 0.3, directory: 0.15, dependencies: 0.15, filename: 0.1 });
  near(Object.values(WEIGHTS).reduce((a, b) => a + b), 1);
});

test('each signal can decide alone', () => {
  assert.equal(alone("import express from 'express'; export const a = express();"), 'interface endpoint');
  assert.equal(alone("import { Pool } from 'pg'; export const a = new Pool();"), 'data data-access');
  assert.equal(alone('export const a = <p>Hi</p>;', 'src/x/thing.tsx'), 'interface view');
  assert.equal(alone('export const a = () => document.body;'), 'interface view');
  assert.equal(alone("export const a = () => localStorage.getItem('a');"), 'data data-access');
  assert.equal(alone('export interface A { id: string }'), 'logic model');
  assert.equal(alone('export const GET = () => new Response();'), 'interface endpoint');
  assert.equal(alone('export {};', 'src/repositories/thing.ts'), 'data data-access');
  assert.equal(alone('export {};', 'src/x/order.controller.ts'), 'interface endpoint');
  assert.equal(alone('export {};', 'vite.config.js'), 'support configuration');
  const result = classified({ 'src/x/a.ts': "export * from '../y/b';", 'src/y/b.ts': "import 'pg';" });
  assert.equal(roleOf(result, 'src/x/a.ts'), 'data data-access', 'a file that only passes on others belongs to their tier');
});

test('the language and the ending help to read the evidence, but do not decide the role', () => {
  // A `.ts` file cannot contain JSX, so React there means a hook. In `.js`, it can be a view.
  const text = "import { useState } from 'react'; export const a = () => useState(0);";
  assert.equal(alone(text, 'src/x/thing.ts'), 'logic service');
  assert.equal(alone(text, 'src/x/thing.js'), 'interface view');
  assert.equal(alone(RULES, 'src/x/thing.tsx'), alone(RULES, 'src/x/thing.ts'));
  assert.equal(alone("const pg = require('pg'); module.exports = new pg.Pool();", 'src/x/thing.js'), 'data data-access');
});

test('a score can be checked by hand', () => {
  const path = 'src/db/user.service.ts';
  const result = classified({ [path]: "import { Pool } from 'pg'; export const load = () => new Pool().query('select 1');" });
  // Data: 0.30 for the package + 0.15 for the folder. Logic: 0.30 × 0.3 for functions + 0.10 for the name.
  near(points(result, path, 'data'), 0.45);
  near(points(result, path, 'logic'), 0.19);
  near(points(result, path, 'support'), 0.045);
  const { value, confidence } = decision(result, `component:${path}`);
  assert.equal(value, 'tier:data');
  near(confidence, 0.45);
});

test('the same observation several times is not worth more, and no signal gives more than its weight', () => {
  const one = classified({ 'src/x/a.ts': "import 'pg';" });
  const three = classified({ 'src/x/a.ts': "import 'pg'; import 'redis'; import 'mysql2';" });
  assert.equal(points(one, 'src/x/a.ts', 'data'), points(three, 'src/x/a.ts', 'data'));

  const mixed = classified({ 'src/components/db/view.test.tsx': "import 'pg'; import 'express'; import 'react-dom'; import 'zod'; import './b';\nfetch('/'); document.title; export const useA = () => 1; export const GET = <a/>;", 'src/components/db/b.ts': "import 'pg';" });
  for (const c of mixed.classifications.filter((x) => x.target === 'component' && x.field === 'tierId')) {
    for (const [signal, weight] of Object.entries(WEIGHTS)) {
      const sum = c.signals.filter((s) => s.signal === signal).reduce((total, s) => total + s.weight, 0);
      assert.ok(sum <= weight + 1e-5, `${signal}: ${sum}`);
    }
  }
});

test('misleading names lose against clear content', () => {
  assert.equal(alone("import React from 'react'; export const A = () => <p/>;", 'src/services/user.model.tsx'), 'interface view');
  assert.equal(alone("import { Pool } from 'pg'; export const a = new Pool();", 'src/components/button.ts'), 'data data-access');
  assert.equal(alone("import { Router } from 'express'; export const a = Router();", 'src/utils/orders.ts'), 'interface endpoint');
  assert.equal(alone('describe("a", () => { it("b", () => {}); });', 'src/views/page.ts'), 'support test');
});

test('conflicting evidence stays visible, and the stronger side wins', () => {
  const path = 'src/x/list.tsx';
  const result = classified({ [path]: "import { Pool } from 'pg'; export const A = () => <p>{new Pool()}</p>;" , 'src/x/other.ts': '' });
  // 0.30 for JSX against 0.30 for the package: equal. Nothing around decides, so the fixed order does.
  near(points(result, path, 'interface'), points(result, path, 'data'));
  assert.equal(tierOf(result, path), 'interface');
  assert.match(decision(result, `component:${path}`).signals.at(-1).description, /fixed order/);
  // One more hint decides.
  assert.equal(alone("import { Pool } from 'pg'; export const A = () => <p>{new Pool()}</p>;", 'src/db/list.tsx'), 'data data-access');
});

test('without evidence, the files around decide, and then the fixed order', () => {
  const result = classified({ 'src/a/x/empty.ts': '', 'src/a/one.ts': "import 'pg';", 'src/b/two.tsx': 'export const a = <p/>;', 'src/b/three.tsx': 'export const a = <p/>;' });
  assert.equal(tierOf(result, 'src/a/x/empty.ts'), 'data', 'the nearest folder with clear files');
  const { signals, confidence } = decision(result, 'component:src/a/x/empty.ts');
  assert.equal(confidence, 0);
  assert.deepEqual(signals, [{ signal: 'tie-break', description: 'No signal says anything. Of these tiers, this one has the most clear files in the folder "src/a"', supports: 'tier:data', weight: 0 }]);
  assert.equal(tierOf(classified({ 'x.ts': '' }), 'x.ts'), 'logic');
});

test('a folder with a neutral name gets its meaning from the other files in it', () => {
  const routes = "import { Router } from 'express'; module.exports = Router();";
  const files = { 'src/desk/a.js': routes, 'src/desk/b.js': routes, 'src/desk/c.js': routes, 'src/desk/guard-dog.js': '' };
  assert.equal(tierOf(classified(files), 'src/desk/guard-dog.js'), 'interface');
  // A known folder name is not counted a second time through its files.
  const named = classified({ 'src/services/a.js': routes, 'src/services/b.js': '' });
  assert.deepEqual(decision(named, 'component:src/services/b.js').signals.filter((s) => s.signal === 'directory').map((s) => s.supports), ['tier:logic']);
});

test('tests next to the code do not change what the code is', () => {
  const files = { 'src/orders/a.ts': RULES, 'src/orders/a.test.ts': '', 'src/orders/b.test.ts': '', 'src/orders/c.test.ts': '' };
  assert.equal(roleOf(classified(files), 'src/orders/a.ts'), 'logic service');
});

test('an unusual dependency does not change the tier of a clear file', () => {
  const view = "import { load } from '../db/store'; export const A = () => <p>{load()}</p>;";
  const db = "import { Pool } from 'pg'; import { A } from '../ui/list'; export const load = () => [new Pool(), A];";
  const result = classified({ 'src/ui/list.tsx': view, 'src/db/store.ts': db });
  assert.equal(tierOf(result, 'src/ui/list.tsx'), 'interface');
  assert.equal(tierOf(result, 'src/db/store.ts'), 'data');
});

test('a full-stack project with workspace packages', () => {
  const result = classified({
    'apps/api/src/index.ts': "import Fastify from 'fastify'; import { orders } from './orders/routes'; Fastify().register(orders);",
    'apps/api/src/orders/routes.ts': "import type { FastifyInstance } from 'fastify'; import { total } from './total'; export const orders = (a: FastifyInstance) => a.get('/', total);",
    'apps/api/src/orders/total.ts': RULES,
    'apps/api/src/db/client.ts': "import { Pool } from 'pg'; export const db = new Pool();",
    'apps/web/src/main.tsx': "import { createRoot } from 'react-dom/client'; import { Button } from '@shop/ui'; createRoot(document.body).render(<Button />);",
    'apps/web/src/pages/home.tsx': "import { Button } from '@shop/ui'; export const Home = () => <Button />;",
    'apps/web/src/lib/api.ts': "export const load = () => fetch('/orders');",
    'packages/ui/src/index.ts': "export { Button } from './button';",
    'packages/ui/src/button.tsx': 'export const Button = () => <button />;',
    'e2e/order.spec.ts': "import { test, expect } from '@playwright/test'; test('a', () => expect(1));",
  }, { settingsFiles: [
    { path: 'package.json', text: '{"workspaces":["apps/*","packages/*"]}' },
    { path: 'apps/api/package.json', text: '{"name":"api","dependencies":{"fastify":"5","pg":"8"}}' },
    { path: 'apps/web/package.json', text: '{"name":"web","dependencies":{"react-dom":"19","@shop/ui":"*"}}' },
    { path: 'packages/ui/package.json', text: '{"name":"@shop/ui","main":"src/index.ts"}' },
  ] });
  assert.deepEqual(Object.fromEntries(result.files.map((f) => [f.path, f.tierId.slice(5)])), {
    'apps/api/src/index.ts': 'interface', 'apps/api/src/orders/routes.ts': 'interface', 'apps/api/src/orders/total.ts': 'logic', 'apps/api/src/db/client.ts': 'data',
    'apps/web/src/main.tsx': 'interface', 'apps/web/src/pages/home.tsx': 'interface', 'apps/web/src/lib/api.ts': 'data',
    'packages/ui/src/index.ts': 'interface', 'packages/ui/src/button.tsx': 'interface', 'e2e/order.spec.ts': 'support',
  });
  assert.equal(fileOf(result, 'packages/ui/src/button.tsx').groupId, 'group:packages/ui');
  assert.equal(result.groups.find((g) => g.id === 'group:packages/ui').isShared, true);
  assert.deepEqual(result.systems.map((s) => [s.id, s.kind, s.packages]), [['component:/postgresql', 'data-source', ['pg']]]);
  assert.deepEqual(result.tiers.map((t) => t.id), TIERS.map((t) => t.id));
});

test('groups follow the folders of different structures', () => {
  const paths = {
    'main.ts': 'group:app', 'src/main.ts': 'group:app', 'src/app/main.ts': 'group:app',
    'src/features/auth/view.ts': 'group:features/auth', 'src/features/auth/deep/er/a.ts': 'group:features/auth', 'src/features/a.ts': 'group:features',
    'src/controllers/a.ts': 'group:controllers', 'lib/a.js': 'group:lib', 'apps/api/src/index.ts': 'group:apps/api',
    'apps/api/src/modules/auth/a.ts': 'group:apps/api/modules/auth', 'packages/ui/button.ts': 'group:packages/ui', 'server/src/db/a.ts': 'group:server/db', 'tests/a.ts': 'group:tests',
  };
  const result = classified(Object.fromEntries(Object.keys(paths).map((p) => [p, ''])));
  assert.deepEqual(Object.fromEntries(result.files.map((f) => [f.path, f.groupId]).sort()), Object.fromEntries(Object.entries(paths).sort()));
  assert.equal(new Set(result.groups.map((g) => g.id)).size, result.groups.length);
});

test('a group is shared because of its name or because more than three quarters of the other groups use it', () => {
  const use = (name) => `import { price } from '../${name}/a'; price(1);`;
  const shared = (files) => classified(files).groups.filter((g) => g.isShared).map((g) => g.id);
  assert.deepEqual(shared({ 'src/shared/a.ts': RULES, 'src/x/a.ts': RULES }), ['group:shared']);
  assert.deepEqual(decision(classified({ 'src/shared/a.ts': RULES, 'src/x/a.ts': RULES }), 'group:shared', 'isShared').signals.map((s) => s.signal), ['directory'], 'without users, the dependencies say nothing');
  assert.deepEqual(shared({ 'src/money/a.ts': RULES, 'src/x/b.ts': use('money'), 'src/y/b.ts': use('money'), 'src/z/b.ts': use('money') }), ['group:money']);
  assert.deepEqual(shared({ 'src/money/a.ts': RULES, 'src/x/b.ts': use('money') }), [], 'one user is not enough');
  const used = { 'src/money/a.ts': RULES, 'src/x/b.ts': use('money'), 'src/y/b.ts': use('money'), 'src/z/b.ts': use('money') };
  assert.deepEqual(shared({ ...used, 'src/w/b.ts': '' }), [], 'three of four: the scores are equal, and the name decides');
  assert.deepEqual(shared({ ...used, 'src/v/b.ts': use('money'), 'src/w/b.ts': '' }), ['group:money'], 'four of five');
  assert.deepEqual(shared({ 'src/shared/a.ts': RULES, 'src/x/a.ts': use('shared'), 'src/y/a.ts': '' }), ['group:shared'], 'equal: the name decides');
  assert.deepEqual(shared({ 'src/money/a.ts': RULES, 'src/x/b.test.ts': use('money'), 'src/y/b.test.ts': use('money'), 'src/z/b.ts': '' }), [], 'tests do not count');
});

test('the tier of a group is the tier of most of its files, without tests', () => {
  const result = classified({ 'src/orders/a.ts': RULES, 'src/orders/b.ts': RULES, 'src/orders/c.ts': "import 'pg';", 'src/orders/a.test.ts': '', 'src/orders/b.test.ts': '', 'src/orders/c.test.ts': '', 'src/orders/d.test.ts': '', 'tests/a.test.ts': '' });
  const tiers = Object.fromEntries(result.groups.map((g) => [g.id, g.tierId]));
  assert.equal(tiers['group:orders'], 'tier:logic');
  assert.equal(tiers['group:tests'], 'tier:support');
  assert.deepEqual(decision(result, 'group:orders').signals.map((s) => s.description), ['2 of 3 files belong to this tier', '1 of 3 files belong to this tier']);
});

test('systems outside of the project need a certain package that is used while the program runs', () => {
  const systems = (text, rest) => classified({ 'src/a.ts': text }, rest).systems.map((s) => `${s.kind} ${s.name}`);
  assert.deepEqual(systems("import 'pg'; import 'stripe'; import '@aws-sdk/client-s3';"), ['external-system Amazon Web Services', 'data-source PostgreSQL', 'external-system Stripe']);
  assert.deepEqual(systems("import type { Pool } from 'pg';"), []);
  assert.deepEqual(systems("import 'pg';", { settingsFiles: [{ path: 'package.json', text: '{}' }] }), [], 'no package.json declares it');
  assert.deepEqual(systems("import 'typeorm'; import 'left-pad';"), [], 'an ORM does not name the database');
});

test('incomplete projects still give every file a tier and a group', () => {
  const broken = { 'src/routes/a.ts': 'export const = = ; {{{', 'src/app.vue': '<template/>', 'src/x/b.ts': "import x from './missing'; import y from '../routes/a';" };
  for (const input of [project(broken), incompleteInput, partialInput, project({})]) {
    const result = run(input);
    assert.equal(result.files.length, input.files.length);
    const tiers = new Set(result.tiers.map((t) => t.id));
    const groups = new Set(result.groups.map((g) => g.id));
    for (const file of result.files) assert.ok(tiers.has(file.tierId) && groups.has(file.groupId) && TIER_OF[file.role] === file.tierId, file.path);
    assert.ok(result.classifications.every((c) => c.value !== null), 'nothing is undecided');
  }
  assert.equal(tierOf(classified(broken), 'src/app.vue'), 'interface');
  assert.equal(tierOf(classified(broken), 'src/routes/a.ts'), 'interface');
});

test('the parts of the score add up, and the highest score always wins', () => {
  const result = run(completeInput);
  for (const c of result.classifications.filter((x) => x.confidence !== null)) {
    const sums = new Map();
    for (const s of c.signals) sums.set(s.supports, (sums.get(s.supports) ?? 0) + s.weight);
    near(sums.get(c.value) ?? 0, c.confidence);
    for (const sum of sums.values()) assert.ok(sum <= c.confidence + 1e-5);
  }
});

test('the result does not depend on the order of files and imports, and the input stays unchanged', () => {
  const facts = parseSource(completeInput);
  const { imports } = resolveImports(completeInput, facts);
  const before = JSON.stringify([facts, imports]);
  const sorted = ({ files, classifications, ...rest }) => ({
    ...rest, files: files.toSorted((a, b) => (a.path < b.path ? -1 : 1)),
    classifications: classifications.map((c) => ({ ...c, signals: c.signals.map((s) => JSON.stringify(s)).sort() })).sort((a, b) => (`${a.targetId}${a.field}` < `${b.targetId}${b.field}` ? -1 : 1)),
  });
  const normal = classify(facts, imports);
  assert.deepEqual(classify(facts, imports), normal);
  assert.deepEqual(sorted(classify(facts.toReversed(), imports.toReversed())), sorted(normal));
  assert.equal(JSON.stringify([facts, imports]), before);
});

test('other weights change the result without other changes in the code', () => {
  const input = project({ 'src/db/a.tsx': 'export const A = <p/>;' });
  assert.equal(tierOf(run(input), 'src/db/a.tsx'), 'interface');
  assert.equal(tierOf(run(input, { ...WEIGHTS, structure: 0.1, directory: 0.35 }), 'src/db/a.tsx'), 'data');
});

test('the result fits the contract, and a correction keeps the original decision', () => {
  const result = run(completeInput);
  const names = (groups) => groups.filter((g) => !g.id.includes('data')).map((g) => [g.id, g.name, g.isShared]);
  assert.deepEqual(names(result.groups), names(completeAnalysis.architecture.groups), 'the same groups as in the hand-written example');
  assert.deepEqual(JSON.parse(JSON.stringify(result)), result);

  const file = fileOf(result, 'src/users/sign-in.ts');
  const component = { ...completeAnalysis.architecture.components.find((c) => c.path === file.path), tierId: 'tier:interface', tierOrigin: 'corrected' };
  const original = decision(result, component.id);
  assert.equal(original.value, 'tier:logic');
  assert.notEqual(component.tierId, original.value);
  // A second analysis finds the same ID, so a stored correction can be used again.
  assert.equal(decision(run(completeInput), component.id).targetId, component.id);
});

test('words are found in every usual spelling', () => {
  for (const name of ['UserRepository', 'user-repositories', 'user.repository', 'USER_REPOSITORY', 'repositories']) assert.deepEqual(nameHint(name)?.hint, { 'data-access': 1 }, name);
  assert.deepEqual(nameHint('use-cases')?.hint, { service: 1 });
  for (const name of ['user.service.test', 'test-utils']) assert.deepEqual(nameHint(name)?.hint, { test: 1 }, name);
  for (const name of ['latest', 'testimonials', 'viewer', 'dbx', 'constructor', '__proto__', '', '[id]', '(shop)']) assert.equal(nameHint(name), null, name);
});

/** What one signal says about a file, for example `{ interface: 0.3 }`. */
const signalOf = (files, path, signal) => Object.fromEntries(decision(classified(files), `component:${path}`).signals.filter((s) => s.signal === signal).map((s) => [s.supports.slice(5) + /\([^()]*\)$/.exec(s.description)[0], s.weight]));
const SELF = 'src/x/a.ts';

test('dependencies: what a file uses', () => {
  const says = (text, others) => signalOf({ [SELF]: text, ...others }, SELF, 'dependencies');
  const use = "import { b } from '../y/b'; import { c } from '../y/c'; export const a = () => b(c);";
  const user = { 'src/z/user.ts': "import { a } from '../x/a'; a();" };
  const neutral = { ...user, 'src/y/c.ts': '' };
  assert.deepEqual(says(use, { ...neutral, 'src/y/b.tsx': 'export const b = () => <p/>;' }), { 'interface(view)': 0.0525 });
  assert.deepEqual(says(use, { ...neutral, 'src/y/b.ts': "import 'express';" }), { 'interface(entry)': 0.06 });
  assert.deepEqual(says(use, { ...neutral, 'src/y/b.ts': "import 'pg';" }), { 'logic(service)': 0.03 });
  assert.deepEqual(says(use, { ...neutral, 'src/y/b.ts': RULES }), {}, 'a role that only general evidence suggests says nothing');
  const near = "import { b } from './b'; export const a = () => b();";
  assert.deepEqual(says(near, { ...user, 'src/x/b.ts': "import 'pg';" }), { 'data(data-access)': 0.09 });
  // The same neighbour does not count a second time in the signal of the folder.
  assert.deepEqual(signalOf({ ...user, [SELF]: near, 'src/x/b.ts': "import 'pg';" }, SELF, 'directory'), {});
  assert.deepEqual(says("import type { B } from '../y/b'; export const a = 1;", { ...user, 'src/y/b.ts': "import 'pg';" }), {}, 'types only');
  assert.deepEqual(says("import * as a from './a'; import 'pg'; export const b = a;", user), {}, 'the file itself');
  assert.deepEqual(says("export * from '../y/b';", { ...user, 'src/y/b.ts': "import 'pg';" }), { 'data(data-access)': 0.15 }, 'it only passes on');
});

test('dependencies: who uses a file', () => {
  const says = (files, path = SELF) => signalOf(files, path, 'dependencies');
  const start = { [SELF]: "import '../y/b';", 'src/y/b.ts': '' };
  assert.deepEqual(says(start), { 'interface(entry)': 0.075 });
  assert.deepEqual(says({ ...start, 'src/x/a.test.ts': "import './a';" }), { 'interface(entry)': 0.075 }, 'tests are not users');
  assert.deepEqual(says({ ...start, 'src/x/a.test.ts': "import './a';" }, 'src/x/a.test.ts'), {}, 'a test is no entry');
  const users = (...folders) => Object.fromEntries(folders.map((f, i) => [`src/${f}/u${i}.ts`, "import '../x/a';"]));
  assert.deepEqual(says({ [SELF]: RULES, ...users('p', 'q', 'r') }), { 'support(utility)': 0.06, 'logic(model)': 0.045 });
  assert.deepEqual(says({ [SELF]: RULES, ...users('p', 'q') }), {});
  assert.deepEqual(says({ [SELF]: RULES, ...users('p', 'p', 'p') }), {});
});

test('structure: what each observation says', () => {
  const says = (text, path = SELF) => signalOf({ [path]: text }, path, 'structure');
  assert.deepEqual(says('export const useA = () => 1;'), { 'logic(service)': 0.21 });
  assert.deepEqual(says("'use client'; export const a = () => 1;"), { 'interface(view)': 0.18 });
  assert.deepEqual(says("'use server'; export const a = () => 1;"), { 'interface(endpoint)': 0.18 });
  assert.deepEqual(says('export const a = () => window.name;'), { 'interface(view)': 0.12 });
  assert.deepEqual(says('declare const a: string;', 'src/x/a.d.ts'), { 'logic(model)': 0.24 });
  assert.deepEqual(says('export enum A { B }'), { 'logic(model)': 0.27 });
  assert.deepEqual(says('export const a = 1;'), { 'logic(model)': 0.12, 'support(configuration)': 0.09 });
  assert.deepEqual(says("import 'x'; (() => 1)();"), { 'interface(entry)': 0.15, 'support(configuration)': 0.06 });
  assert.deepEqual(says("require('x'); Object.assign(module.exports, { a() {} });", 'src/x/a.js'), { 'logic(service)': 0.09, 'support(utility)': 0.045 }, 'it may export more');
  assert.deepEqual(says("export const GET = 'GET'; export const DELETE = 'DELETE';"), { 'logic(model)': 0.12, 'support(configuration)': 0.09 }, 'constants are no endpoints');
  assert.deepEqual(says("export { useB } from './b';"), {});
  assert.deepEqual(says(''), {});
});

test('imports: for some packages, the imported names decide', () => {
  const says = (text, path = SELF) => signalOf({ [path]: text }, path, 'imports');
  assert.deepEqual(says("import { Controller, Get } from '@nestjs/common';"), { 'interface(endpoint)': 0.3 });
  assert.deepEqual(says("import { Module } from '@nestjs/common';"), { 'interface(entry)': 0.3 });
  assert.deepEqual(says("import { Injectable } from '@nestjs/common';"), { 'logic(service)': 0.15 });
  assert.deepEqual(says("import { Component } from '@angular/core';"), { 'interface(view)': 0.3 });
  assert.deepEqual(says("import type { NextApiRequest } from 'next';"), { 'interface(endpoint)': 0.21 }, 'types only: 0.7 of the strength');
  assert.deepEqual(says("import '@aws-sdk/client-s3';"), { 'data(data-access)': 0.3 });
  assert.deepEqual(says("import 'node:http'; import 'node:util';"), { 'interface(endpoint)': 0.18 });
  const own = classified({ 'src/x/a.ts': "import 'pg';", 'packages/pg/index.ts': '' }, { settingsFiles: [{ path: 'package.json', text: '{"workspaces":["packages/*"]}' }, { path: 'packages/pg/package.json', text: '{"name":"pg","main":"index.ts"}' }] });
  assert.deepEqual(decision(own, 'component:src/x/a.ts').signals.filter((s) => s.signal === 'imports'), [], 'a package folder of the project is not the known package');
  for (const name of ['constructor', '__proto__', 'toString', 'valueOf']) assert.deepEqual(says(`import '${name}';`), {}, name);
});

test('directory: the nearest folder says most, and tests win', () => {
  const says = (path, others) => signalOf({ [path]: '', ...others }, path, 'directory');
  assert.deepEqual(says('src/services/db/a.ts'), { 'data(data-access)': 0.1, 'logic(service)': 0.05 });
  assert.deepEqual(says('src/tests/db/a.ts'), { 'support(test)': 0.15 });
  assert.deepEqual(says('apps/x/a.ts'), {}, 'apps only holds packages');
  const pg = { 'services/x/b.ts': "import 'pg';", 'services/x/c.ts': "import 'pg';" };
  assert.deepEqual(says('services/x/a.ts', pg), { 'logic(service)': 0.075, 'data(data-access)': 0.06 }, 'a word further away does not hide the other files');
  assert.deepEqual(says('src/x/a.ts', { 'src/x/b.ts': RULES, 'src/x/c.ts': 'export const c = 1;' }), {}, 'general evidence in other files says nothing');
  assert.equal(roleOf(classified({ 'src/story/list.ts': RULES }), 'src/story/list.ts'), 'logic service');
  assert.equal(roleOf(classified({ 'src/x/list.stories.ts': RULES }), 'src/x/list.stories.ts'), 'support test');
});

test('equal scores are recognised in spite of rounding', () => {
  const path = 'src/services/cart-state.tsx';
  const result = classified({ [path]: "import 'react-dom'; import 'redux'; export const A = () => <p>{localStorage.x}</p>;" });
  assert.equal(tierOf(result, path), 'logic');
  assert.equal(decision(result, `component:${path}`).signals.at(-1).signal, 'tie-break');
});

test('the order of the input does not decide which reason is shown', () => {
  const files = { 'src/x/a.ts': "import 'pg'; import 'redis';", 'shared/b.ts': RULES, 'src/shared/a.ts': RULES };
  const facts = parseSource(project(files));
  const { imports } = resolveImports(project(files), facts);
  const reasons = (r) => r.classifications.map((c) => `${c.targetId} ${c.field} ${c.signals.map((s) => s.description).sort()}`).sort();
  assert.deepEqual(reasons(classify(facts.toReversed(), imports.toReversed())), reasons(classify(facts, imports)));
});

test('groups for tests, equal numbers of files, and systems keep a decision with a reason', () => {
  const result = classified({ 'tests/fake.ts': 'export const a = () => document.body;', 'tests/a.test.ts': '', 'tests/b.test.ts': '', 'src/x/a.ts': "import 'pg';", 'src/x/b.tsx': 'export const A = <p/>;' });
  assert.equal(decision(result, 'group:tests').value, 'tier:support');
  const { value, signals } = decision(result, 'group:x');
  assert.equal(value, 'tier:interface');
  assert.equal(signals.at(-1).signal, 'tie-break');
  assert.deepEqual(['kind', 'groupId', 'tierId'].map((field) => decision(result, 'component:/postgresql', field).value), ['data-source', 'group:/data-sources', 'tier:data']);
  assert.deepEqual(['tierId', 'isShared'].map((field) => decision(result, 'group:/data-sources', field).value), ['tier:data', false]);
});

test('many files in one folder need no quadratic time', () => {
  const facts = parseSource(project({ 'a.ts': "import 'pg';" }));
  const files = Array.from({ length: 20000 }, (_, i) => ({ ...facts[0], path: `src/x/f${i}.ts` }));
  const start = performance.now();
  classify(files, []);
  assert.ok(performance.now() - start < 5000);
});
