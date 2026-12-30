import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';
import * as example from '@archanalyzer/contracts/examples';
import { exampleEngine, exampleSourceEngine } from './example-engine.ts';

const cases = {
  complete: [example.completeInput, example.completeAnalysis],
  incomplete: [example.incompleteInput, example.incompleteAnalysis],
  partial: [example.partialInput, example.partialAnalysis],
  skippedFile: [example.skippedFileInput, example.skippedFileAnalysis],
  skippedImport: [example.skippedImportInput, example.skippedImportAnalysis],
};
const architectures = [...Object.values(cases).map(([, a]) => a.architecture), example.correctedArchitecture, example.largeArchitecture];
const analyses = [example.analysisBefore, example.analysisAfter, example.analysisIncomplete, example.analysisWithErrors, example.analysisPartial, example.analysisBandBefore, example.analysisBandAfter];
const unique = (values, what) => assert.equal(new Set(values).size, values.length, `${what} must be unique`);
const sorted = (values) => assert.deepEqual(values, [...values].sort());

test('every example survives JSON without a change', () => {
  for (const [name, value] of Object.entries(example)) assert.deepEqual(JSON.parse(JSON.stringify(value)), value, name);
});

test('IDs are unique and every reference exists', () => {
  for (const a of architectures) {
    const components = new Set(a.components.map((c) => c.id));
    const groups = new Set(a.groups.map((g) => g.id));
    const tiers = new Set(a.tiers.map((t) => t.id));
    for (const list of [a.components, a.groups, a.tiers, a.dependencies]) unique(list.map((x) => x.id), 'ID');
    unique(a.dependencies.map((d) => `${d.sourceId} ${d.targetId}`), 'dependency');
    for (const c of a.components) {
      assert.ok(groups.has(c.groupId), c.groupId);
      if (c.tierId !== null) assert.ok(tiers.has(c.tierId), c.tierId);
      if (c.kindOrigin !== 'corrected') assert.equal(c.path === null, c.kind !== 'module', c.id);
    }
    for (const g of a.groups) if (g.tierId !== null) assert.ok(tiers.has(g.tierId), g.tierId);
    for (const d of a.dependencies) {
      assert.ok(components.has(d.sourceId) && components.has(d.targetId), d.id);
      assert.ok(d.evidence.length > 0, d.id);
    }
    for (const c of a.classifications) {
      const targets = c.target === 'component' ? a.components : a.groups;
      const target = targets.find((t) => t.id === c.targetId);
      assert.ok(target, c.targetId);
      const origin = target.origin ?? target[{ groupId: 'groupOrigin', kind: 'kindOrigin', tierId: 'tierOrigin' }[c.field]];
      if (c.value !== null && origin !== 'corrected') assert.equal(target[c.field], c.value);
      if (c.confidence !== null) assert.ok(c.confidence >= 0 && c.confidence <= 1);
    }
    for (const id of a.coverage.affectedComponentIds) assert.ok(components.has(id), id);
  }
});

test('paths are relative with "/" and the input is sorted', () => {
  for (const [input] of Object.values(cases)) {
    const paths = [...input.files, ...input.skipped].map((x) => x.path).concat(input.withheld.map((w) => w.folder));
    for (const path of paths) assert.doesNotMatch(path, /\\|^\/|^[a-z]:|(^|\/)\.\.?(\/|$)/i);
    unique(paths, 'path');
    for (const list of [input.files, input.skipped]) sorted(list.map((f) => f.path));
    sorted(input.withheld.map((w) => w.folder));
  }
});

test('evidence and unresolved imports point to the real source line', () => {
  for (const [input, analysis] of Object.values(cases)) {
    const places = [...analysis.architecture.dependencies.flatMap((d) => d.evidence), ...analysis.unresolved];
    for (const { path, line, specifier } of places) {
      const text = input.files.find((f) => f.path === path)?.text.split('\n')[line - 1];
      assert.ok(text?.includes(`'${specifier}'`), `${path}:${line} ${specifier}`);
    }
  }
});

test('coverage agrees with the input and the unresolved imports', () => {
  for (const [input, analysis] of Object.values(cases)) {
    const { coverage, components } = analysis.architecture;
    for (const status of ['missing', 'excluded', 'unverified'])
      assert.equal(coverage[status], analysis.unresolved.filter((u) => u.status === status).length, status);
    const { files } = analysis.architecture;
    assert.deepEqual(files.map((f) => f.path), input.files.map((f) => f.path));
    assert.deepEqual(files.filter((f) => f.status !== 'complete').map((f) => f.path), coverage.failedFiles);
    assert.equal(coverage.analysedFiles, files.filter((f) => f.status === 'complete').length);
    assert.equal(components.filter((c) => c.path !== null).length, input.files.length);
    const lost = input.skipped.filter((s) => ['too-large', 'unreadable', 'limit-reached'].includes(s.reason));
    const complete = input.listing === 'complete' && lost.length + coverage.failedFiles.length + analysis.unresolved.length === 0;
    assert.equal(coverage.complete, complete);
    const isLost = (u) => lost.some((s) => s.path.replace(/\.ts$/, '') === posix.join(posix.dirname(u.path), u.specifier));
    const affected = new Set([...coverage.failedFiles, ...analysis.unresolved.filter((u) => u.status === 'unverified' || isLost(u)).map((u) => u.path)]);
    assert.deepEqual(new Set(coverage.affectedComponentIds), new Set([...affected].map((path) => `component:${path}`)));
  }
  assert.equal(example.incompleteAnalysis.architecture.coverage.missing, 1);
});

test('nothing is called missing when the list of files is partial', () => {
  assert.equal(example.partialInput.listing, 'partial');
  assert.ok(example.partialAnalysis.unresolved.every((u) => u.status !== 'missing'));
  assert.equal(example.partialAnalysis.architecture.coverage.complete, false);
});

test('the hand-counted measurements agree with the architecture', () => {
  const check = (analysis, measurements) => {
    const a = analysis.architecture;
    const groupOf = Object.fromEntries(a.components.map((c) => [c.id, c.groupId]));
    const tierOf = (c) => c.tierId ?? a.groups.find((g) => g.id === c.groupId).tierId;
    const kindOf = Object.fromEntries(a.components.map((c) => [c.id, c.kind]));
    const count = {
      component_count: (id) => a.components.filter((c) => c.groupId === id).length,
      dependencies_internal: (id) => a.dependencies.filter((d) => groupOf[d.sourceId] === id && groupOf[d.targetId] === id).length,
      dependencies_outgoing: (id) => a.dependencies.filter((d) => groupOf[d.sourceId] === id && groupOf[d.targetId] !== id).length,
      data_source_connections: (id) => a.dependencies.filter((d) => groupOf[d.sourceId] === id && kindOf[d.targetId] === 'data-source').length,
      tier_component_count: (id) => a.components.filter((c) => tierOf(c) === id).length,
      total_components: () => a.components.length,
      total_dependencies: () => a.dependencies.length,
      undecided_classifications: () => a.classifications.filter((c) => c.value === null).length,
    };
    for (const m of measurements) assert.equal(m.outcome.value, count[m.id](m.scopeId), `${m.id} ${m.scopeId}`);
  };
  check(example.completeAnalysis, example.completeMeasurements);
  check(example.incompleteAnalysis, example.incompleteMeasurements);
  unique(example.completeMeasurements.map((m) => `${m.id} ${m.scopeId}`), 'measurement');
  assert.deepEqual(new Set(example.completeMeasurements.map((m) => m.id)), new Set(example.exampleCatalogue.map((d) => d.id)));
});

test('the file facts agree with the components and the dependencies', () => {
  for (const a of architectures) {
    const modules = a.components.filter((c) => c.path !== null);
    assert.deepEqual(a.files.map((f) => f.path), modules.map((c) => c.path).sort());
    for (const { path, facts } of modules) {
      const file = a.files.find((f) => f.path === path);
      assert.equal(file.lines.total, file.lines.code + file.lines.comment + file.lines.blank);
      assert.deepEqual([facts.lines_total, facts.lines_code, facts.lines_comment, facts.lines_blank], [file.lines.total, file.lines.code, file.lines.comment, file.lines.blank]);
      assert.equal(facts.imports_total, file.status === 'complete' ? file.imports.length : undefined);
      assert.equal(facts.exports_total, file.exportsKnown ? file.exports.length : undefined);
    }
    for (const { path, line, specifier, form } of a.dependencies.flatMap((d) => d.evidence))
      assert.ok(a.files.find((f) => f.path === path).imports.some((i) => i.line === line && i.specifier === specifier && i.form === form), `${path}:${line}`);
  }
});

test('P13: every import is evidence of one dependency between files or one other import', () => {
  const key = ({ path, line, specifier, form }) => `${path} ${line} ${specifier ?? ''} ${form}`;
  for (const a of architectures) {
    const pathOf = new Map(a.components.map((c) => [c.id, c.path]));
    const between = a.dependencies.filter((d) => pathOf.get(d.targetId) !== null).flatMap((d) => d.evidence);
    assert.deepEqual([...between, ...a.otherImports].map(key).sort(), a.files.flatMap((f) => f.imports.map((i) => key({ ...i, path: f.path }))).sort());
  }
  for (const [, { architecture, unresolved, externalPackages }] of Object.values(cases)) {
    const unknown = architecture.otherImports.filter((i) => i.name === null);
    assert.deepEqual(unknown.map((i) => [i.path, i.line, i.specifier, i.target]), unresolved.map((u) => [u.path, u.line, u.specifier, u.status]));
    assert.deepEqual([...new Set(architecture.otherImports.filter((i) => i.target === 'external').map((i) => i.name))].sort(), externalPackages);
  }
});

test('P4: compared analyses have the same architecture revision and measurement rules', () => {
  for (const [before, after] of [[example.analysisBefore, example.analysisAfter], [example.analysisBandBefore, example.analysisBandAfter]])
    assert.deepEqual([before.snapshotKey, before.measurementVersion], [after.snapshotKey, after.measurementVersion]);
});

test('P5: an edited finding text is a new formula version, and a saved finding keeps its own text', () => {
  const configurations = Object.entries(example).filter(([name]) => name.startsWith('configuration')).map(([, c]) => c);
  const versions = new Map();
  for (const f of configurations.flatMap((c) => c.formulas)) {
    if (versions.has(f.versionId)) assert.deepEqual(f, versions.get(f.versionId), 'one version has one content');
    versions.set(f.versionId, f);
  }
  assert.notEqual(example.bandTextV1.versionId, example.bandV1.versionId);
  assert.notEqual(example.bandTextV1.finding.title, example.bandV1.finding.title);
  for (const f of analyses.flatMap((a) => a.findings)) {
    const { finding } = versions.get(f.versionId);
    assert.deepEqual([f.title, f.question], [finding.title, finding.question]);
  }
});

test('a value that does not exist has a reason and is never replaced by a number', () => {
  const outcomes = analyses.flatMap((a) => a.results.map((r) => r.outcome));
  for (const analysis of [example.analysisBefore, example.analysisAfter])
    for (const group of ['app', 'data', 'shared']) // no dependency inside the group, so the ratio divides by zero
      assert.equal(analysis.results.find((r) => r.formulaKey === 'example_ratio' && r.scopeId === `group:${group}`).outcome.ok, false);
  for (const o of outcomes) {
    if (o.ok) assert.ok(typeof o.value === 'boolean' || Number.isFinite(o.value));
    else assert.ok(o.reason.length > 0 && !('value' in o));
  }
});

test('incomplete coverage gives the value together with a warning', () => {
  const measured = example.incompleteMeasurements.find((m) => m.id === 'dependencies_outgoing' && m.scopeId === 'group:app');
  assert.deepEqual(measured.warnings, [example.coverageWarning]);
  const [app, tasks] = example.analysisIncomplete.results;
  assert.equal(app.outcome.ok, true);
  assert.deepEqual(app.warnings, [example.coverageWarning]);
  assert.deepEqual(tasks.warnings, []);
});

test('an average states how many places it used', () => {
  const average = example.analysisBefore.results.find((r) => r.formulaKey === 'example_average');
  assert.deepEqual([average.used, average.total], [2, 5]);
  assert.ok(average.warnings.length > 0);
});

test('results and findings belong to a formula, a place and existing elements', () => {
  const configurations = [example.configurationBefore, example.configurationAfter, example.configurationSumOnly, example.configurationBandBefore, example.configurationBandAfter];
  const formulas = configurations.flatMap((c) => c.formulas);
  const a = example.completeAnalysis.architecture;
  const ids = new Set([...a.components, ...a.dependencies, ...a.groups].map((x) => x.id));
  for (const analysis of [example.analysisBefore, example.analysisAfter, example.analysisBandBefore, example.analysisBandAfter]) {
    unique(analysis.results.map((r) => `${r.formulaKey} ${r.scopeId}`), 'result');
    for (const r of analysis.results) assert.equal(formulas.find((f) => f.versionId === r.versionId)?.key, r.formulaKey);
    for (const f of analysis.findings) {
      for (const id of [f.scopeId, ...f.componentIds, ...f.dependencyIds]) assert.ok(ids.has(id), id);
      const rule = analysis.results.find((r) => r.formulaKey === f.ruleKey && r.scopeId === f.scopeId);
      assert.equal(rule.outcome.value, f.value);
      assert.equal(rule.versionId, f.versionId);
      const inGroup = a.components.filter((c) => c.groupId === f.scopeId).map((c) => c.id);
      assert.deepEqual(f.componentIds, inGroup);
      const outgoing = a.dependencies.filter((d) => inGroup.includes(d.sourceId) && !inGroup.includes(d.targetId)).map((d) => d.id);
      assert.deepEqual(f.dependencyIds, outgoing);
    }
    const expected = analysis.results.filter((r) => {
      const formula = formulas.find((f) => f.versionId === r.versionId);
      const raises = formula.kind === 'rule' ? r.outcome.value === true : formula.bands.some((b) => b.label === r.label && b.raisesFinding);
      return formula.finding !== null && raises;
    });
    assert.deepEqual(analysis.findings.map((f) => [f.ruleKey, f.scopeId]), expected.map((r) => [r.formulaKey, r.scopeId]));
  }
});

test('labels come only from bands, and the upper end belongs to the band', () => {
  const label = (analysis, key, scopeId) => analysis.results.find((r) => r.formulaKey === key && r.scopeId === scopeId).label;
  assert.equal(label(example.analysisBefore, 'example_sum', 'group:users'), 'Range A'); // exactly 4
  assert.equal(label(example.analysisBefore, 'example_sum', 'group:app'), 'Range B'); // 5
  for (const r of example.analysisBefore.results) if (r.formulaKey !== 'example_sum') assert.equal(r.label, null);
});

test('an explanation ends with exactly the stored result', () => {
  const roots = [example.sumExplanation, example.ratioExplanation, example.undefinedExplanation, example.averageExplanation, ...example.averageExplanation.children];
  for (const step of roots) {
    const { key, scopeId, versionId } = step.source;
    const result = example.analysisBefore.results.find((r) => r.formulaKey === key && r.scopeId === scopeId);
    assert.equal(result.versionId, versionId);
    assert.deepEqual(step.outcome, result.outcome);
    for (const child of step.children.filter((c) => c.source?.type === 'measurement')) {
      const measured = example.completeMeasurements.find((m) => m.id === child.source.id && m.scopeId === child.source.scopeId);
      assert.deepEqual(child.outcome, measured.outcome);
    }
  }
});

test('a comparison covers every result, and only numbers have a difference', () => {
  assert.equal(example.resultChanges.length, example.analysisBefore.results.length);
  for (const c of example.resultChanges) {
    assert.ok(c.before && c.after);
    const numbers = [c.before, c.after].every((o) => o.ok && typeof o.value === 'number');
    assert.equal(c.difference, numbers ? c.after.value - c.before.value : null);
    if (!c.before.ok || !c.after.ok) assert.equal(c.judgement, 'unknown');
    if (['better', 'worse'].includes(c.judgement)) assert.equal(c.formulaKey, 'example_sum'); // the only one with a direction
  }
  const sums = example.resultChanges.filter((c) => c.formulaKey === 'example_sum').map((c) => [c.difference, c.judgement]);
  assert.deepEqual(sums, [[-1, 'better'], [3, 'worse'], [3, 'worse'], [0, 'unchanged'], [4, 'worse']]); // lower is better
  assert.deepEqual(new Set(example.resultChanges.map((c) => c.judgement)), new Set(['better', 'worse', 'unchanged', 'changed', 'unknown']));
});

test('finding changes agree with the findings of both analyses', () => {
  const pairs = [[example.analysisBefore, example.analysisAfter, example.findingChanges], [example.analysisBandBefore, example.analysisBandAfter, example.bandFindingChanges]];
  for (const [before, after, changes] of pairs) {
    const [b, a] = [before, after].map((x) => new Set(x.findings.map((f) => f.id)));
    unique(changes.map((c) => c.findingId), 'finding');
    assert.equal(changes.length, new Set([...b, ...a]).size);
    for (const { findingId: id, change } of changes) assert.equal(change, b.has(id) ? (a.has(id) ? 'kept' : 'resolved') : 'new', id);
  }
});

test('a formula error marks the exact text', () => {
  const [error] = example.formulaErrors;
  assert.equal(example.invalidFormula.expression.slice(error.start, error.end), 'unknown_name');
  assert.deepEqual(example.analysisWithErrors.results, []);
});

test('the public functions can be called one after the other, without source code after the first step', () => {
  const analysis = exampleSourceEngine.analyseSource(example.completeInput);
  const reversed = (v) => Array.isArray(v) ? v.map(reversed) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, reversed(x)])) : v;
  const stored = reversed(exampleEngine.measure(reversed(analysis.architecture))); // a database may change the key order
  assert.deepEqual(exampleEngine.validate(example.configurationBefore), []);
  const before = exampleEngine.analyse(stored, example.configurationBefore);
  const after = exampleEngine.analyse(stored, example.configurationAfter);
  assert.equal(before.snapshotKey, stored.snapshotKey);
  assert.equal(after.snapshotKey, before.snapshotKey);
  assert.deepEqual(exampleEngine.compareResults(before, after), example.resultChanges);
  assert.deepEqual(exampleEngine.compareFindings(before, after), example.findingChanges);
  const partial = exampleEngine.measure(exampleSourceEngine.analyseSource(example.partialInput).architecture);
  assert.equal(exampleEngine.analyse(partial, example.configurationSumOnly).snapshotKey, partial.snapshotKey);
  assert.equal(exampleEngine.explain(stored, example.configurationBefore, 'example_ratio', 'group:tasks').outcome.value, 3);
  assert.throws(() => exampleEngine.measure(example.largeArchitecture), /no result/);
});

test('the contracts and the engine depend on nothing else', () => {
  const root = new URL('../../', import.meta.url);
  const allowed = { contracts: /^\.\/[a-z-]+\.ts$/, engine: /^(\.\/([a-z-]+\/)?[a-z-]+\.ts|@archanalyzer\/contracts|typescript)$/ };
  const reach = (url, seen = new Set()) => {
    if (seen.has(url.href)) return seen;
    seen.add(url.href);
    for (const { fileName } of ts.preProcessFile(readFileSync(url, 'utf8')).importedFiles)
      if (fileName.startsWith('.')) reach(new URL(fileName, url), seen);
      else seen.add(fileName);
    return seen;
  };
  // Only the server entry may use the TypeScript compiler. The browser entry must not contain it.
  assert.ok(!reach(new URL('engine/src/index.ts', root)).has('typescript'));
  assert.ok(reach(new URL('engine/src/source.ts', root)).has('typescript'));
  for (const [name, pattern] of Object.entries(allowed)) {
    const files = readdirSync(new URL(`${name}/src/`, root), { recursive: true }).filter((f) => f.endsWith('.ts'));
    assert.ok(files.length > 0);
    for (const file of files) {
      const text = readFileSync(new URL(`${name}/src/${file.replaceAll('\\', '/')}`, root), 'utf8');
      const { importedFiles, referencedFiles, typeReferenceDirectives, libReferenceDirectives } = ts.preProcessFile(text);
      for (const { fileName } of importedFiles) assert.match(fileName, pattern, `${name}/${file}`);
      assert.equal(referencedFiles.length + typeReferenceDirectives.length + libReferenceDirectives.length, 0, `${name}/${file}`);
      const code = text.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
      assert.doesNotMatch(code, /\b(eval|Function|fetch|require|process)\s*[(.]/, `${name}/${file}`);
    }
    const manifest = JSON.parse(readFileSync(new URL(`${name}/package.json`, root), 'utf8'));
    const names = Object.keys({ ...manifest.dependencies, ...manifest.peerDependencies, ...manifest.optionalDependencies });
    assert.deepEqual(names, name === 'engine' ? ['@archanalyzer/contracts', 'typescript'] : []);
  }
});
