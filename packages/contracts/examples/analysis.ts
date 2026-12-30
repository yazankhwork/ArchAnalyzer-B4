import type { Analysis, Finding, Formula, Outcome, Result, Step } from '@archanalyzer/contracts';
import { averageV1, bandV1, bandV2, formulaErrors, limitV1, limitV2, ratioV1, ratioV2, sumV1, sumV2 } from './formulas.ts';
import { coverageWarning } from './measurements.ts';

const value = (v: number | boolean): Outcome => ({ ok: true, value: v });
const noValue = (reason: string, causeFormula: string | null = null): Outcome => ({ ok: false, reason, causeFormula });
const zero = noValue('Division by zero');

const result = (formula: Formula, scopeId: string, outcome: Outcome, extra: Partial<Result> = {}): Result => ({
  formulaKey: formula.key, versionId: formula.versionId, scope: formula.scope, scopeId, outcome,
  label: null, warnings: [], used: null, total: null, direction: formula.direction, ...extra,
});

const limitFinding = (group: 'app' | 'tasks', componentIds: string[], dependencyIds: string[]): Finding => ({
  id: `finding:example_limit:group:${group}`, ruleKey: 'example_limit', versionId: 'example_limit-1',
  title: 'More outgoing dependencies than your limit', question: 'Does this group need all of these dependencies?',
  value: true, range: 'dependencies_outgoing > 1', scope: 'group', scopeId: `group:${group}`,
  componentIds, dependencyIds, limitations: '',
});

const versions = { engineVersion: 'example', measurementVersion: 'example-1' };
const A = { label: 'Range A' };
const B = { label: 'Range B' };

/** `configurationBefore` for `completeAnalysis`. All values were calculated by hand. */
export const analysisBefore: Analysis = {
  ...versions, snapshotKey: 'example-snapshot-complete', errors: [],
  results: [
    result(ratioV1, 'group:app', zero),
    result(ratioV1, 'group:data', zero),
    result(ratioV1, 'group:shared', zero),
    result(ratioV1, 'group:tasks', value(3)), // 1 * 3 / 1
    result(ratioV1, 'group:users', value(1)), // 1 * 1 / 1
    result(averageV1, 'architecture', value(2), { used: 2, total: 5, warnings: ['3 of 5 groups have no value'] }), // (3 + 1) / 2
    result(sumV1, 'group:app', value(5), B), // 1 * 1 + 2 * 2
    result(sumV1, 'group:data', value(1), A), // 1 * 1 + 2 * 0
    result(sumV1, 'group:shared', value(1), A), // 1 * 1 + 2 * 0
    result(sumV1, 'group:tasks', value(8), B), // 1 * 2 + 2 * 3
    result(sumV1, 'group:users', value(4), A), // 1 * 2 + 2 * 1; 4 still belongs to "up to 4"
    result(limitV1, 'group:app', value(true)), // 2 > 1
    result(limitV1, 'group:data', value(false)),
    result(limitV1, 'group:shared', value(false)),
    result(limitV1, 'group:tasks', value(true)), // 3 > 1
    result(limitV1, 'group:users', value(false)), // 1 > 1
  ],
  findings: [
    limitFinding('app', ['component:src/app.ts'], ['dependency:src/app.ts>src/tasks/task-list.ts', 'dependency:src/app.ts>src/users/sign-in.ts']),
    limitFinding(
      'tasks',
      ['component:src/tasks/task-list.ts', 'component:src/tasks/task-store.ts'],
      ['dependency:src/tasks/task-list.ts>src/shared/format.ts', 'dependency:src/tasks/task-list.ts>src/users/user.ts', 'dependency:src/tasks/task-store.ts>/postgresql'],
    ),
  ],
};

/** `configurationAfter` for the same snapshot. No source code was needed again. */
export const analysisAfter: Analysis = {
  ...versions, snapshotKey: 'example-snapshot-complete', errors: [],
  results: [
    result(ratioV2, 'group:app', zero),
    result(ratioV2, 'group:data', zero),
    result(ratioV2, 'group:shared', zero),
    result(ratioV2, 'group:tasks', value(6)), // 2 * 3 / 1
    result(ratioV2, 'group:users', value(2)), // 2 * 1 / 1
    result(averageV1, 'architecture', value(4), { used: 2, total: 5, warnings: ['3 of 5 groups have no value'] }), // (6 + 2) / 2
    result(sumV2, 'group:app', value(4), A), // 4 * 1 + 0 * 2
    result(sumV2, 'group:data', value(4), A), // 4 * 1 + 0 * 0
    result(sumV2, 'group:shared', value(4), A), // 4 * 1 + 0 * 0
    result(sumV2, 'group:tasks', value(8), B), // 4 * 2 + 0 * 3
    result(sumV2, 'group:users', value(8), B), // 4 * 2 + 0 * 1
    result(limitV2, 'group:app', value(false)), // 2 > 5
    result(limitV2, 'group:data', value(false)),
    result(limitV2, 'group:shared', value(false)),
    result(limitV2, 'group:tasks', value(false)), // 3 > 5
    result(limitV2, 'group:users', value(false)),
  ],
  findings: [],
};

/** `configurationSumOnly` for `incompleteAnalysis`: values with a warning. */
export const analysisIncomplete: Analysis = {
  ...versions, snapshotKey: 'example-snapshot-incomplete', errors: [],
  results: [
    result(sumV1, 'group:app', value(4), { ...A, warnings: [coverageWarning] }), // 1 * 2 + 2 * 1
    result(sumV1, 'group:tasks', value(1), A), // 1 * 1 + 2 * 0
  ],
  findings: [],
};

/** The same values for `partialAnalysis`. */
export const analysisPartial: Analysis = { ...analysisIncomplete, snapshotKey: 'example-snapshot-partial' };

const bandFinding = (formula: Formula, group: 'app' | 'tasks' | 'users', v: number): Finding => {
  const elements = {
    app: { componentIds: ['component:src/app.ts'], dependencyIds: ['dependency:src/app.ts>src/tasks/task-list.ts', 'dependency:src/app.ts>src/users/sign-in.ts'] },
    tasks: {
      componentIds: ['component:src/tasks/task-list.ts', 'component:src/tasks/task-store.ts'],
      dependencyIds: ['dependency:src/tasks/task-list.ts>src/shared/format.ts', 'dependency:src/tasks/task-list.ts>src/users/user.ts', 'dependency:src/tasks/task-store.ts>/postgresql'],
    },
    users: { componentIds: ['component:src/users/sign-in.ts', 'component:src/users/user.ts'], dependencyIds: ['dependency:src/users/sign-in.ts>src/shared/format.ts'] },
  };
  return {
    id: `finding:example_band:group:${group}`, ruleKey: 'example_band', versionId: formula.versionId,
    title: 'The value is in Range B', question: 'Is this value expected here?',
    value: v, range: 'Range B: more than 4', scope: 'group', scopeId: `group:${group}`, ...elements[group], limitations: '',
  };
};

/** Findings of a metric. The values are those of `example_sum`. */
export const analysisBandBefore: Analysis = {
  ...versions, snapshotKey: 'example-snapshot-complete', errors: [],
  results: [
    result(bandV1, 'group:app', value(5), B), result(bandV1, 'group:data', value(1), A), result(bandV1, 'group:shared', value(1), A),
    result(bandV1, 'group:tasks', value(8), B), result(bandV1, 'group:users', value(4), A),
  ],
  findings: [bandFinding(bandV1, 'app', 5), bandFinding(bandV1, 'tasks', 8)],
};
export const analysisBandAfter: Analysis = {
  ...versions, snapshotKey: 'example-snapshot-complete', errors: [],
  results: [
    result(bandV2, 'group:app', value(4), A), result(bandV2, 'group:data', value(4), A), result(bandV2, 'group:shared', value(4), A),
    result(bandV2, 'group:tasks', value(8), B), result(bandV2, 'group:users', value(8), B),
  ],
  findings: [bandFinding(bandV2, 'tasks', 8), bandFinding(bandV2, 'users', 8)],
};

/** A configuration with an error gives the errors and no results. */
export const analysisWithErrors: Analysis = {
  ...versions, snapshotKey: 'example-snapshot-complete', errors: formulaErrors, results: [], findings: [],
};

const ratioStep = (group: 'tasks' | 'users' | 'shared', outgoing: number, internal: number, outcome: Outcome): Step => ({
  text: 'factor * dependencies_outgoing / dependencies_internal',
  withNumbers: `1 * ${outgoing} / ${internal}`,
  outcome, source: { type: 'formula', key: 'example_ratio', versionId: 'example_ratio-1', scopeId: `group:${group}` },
  children: [
    { text: 'factor', withNumbers: '1', outcome: value(1), source: { type: 'parameter', name: 'factor' }, children: [] },
    { text: 'dependencies_outgoing', withNumbers: String(outgoing), outcome: value(outgoing), source: { type: 'measurement', id: 'dependencies_outgoing', scopeId: `group:${group}` }, children: [] },
    { text: 'dependencies_internal', withNumbers: String(internal), outcome: value(internal), source: { type: 'measurement', id: 'dependencies_internal', scopeId: `group:${group}` }, children: [] },
  ],
});

/** Explanations for `analysisBefore`. */
export const ratioExplanation: Step = ratioStep('tasks', 3, 1, value(3));
export const usersRatioExplanation: Step = ratioStep('users', 1, 1, value(1));
export const undefinedExplanation: Step = ratioStep('shared', 0, 0, zero);
export const sumExplanation: Step = {
  text: 'a * component_count + b * dependencies_outgoing', withNumbers: '2 + 6', outcome: value(8),
  source: { type: 'formula', key: 'example_sum', versionId: 'example_sum-1', scopeId: 'group:tasks' },
  children: [
    {
      text: 'a * component_count', withNumbers: '1 * 2', outcome: value(2), source: null,
      children: [
        { text: 'a', withNumbers: '1', outcome: value(1), source: { type: 'parameter', name: 'a' }, children: [] },
        { text: 'component_count', withNumbers: '2', outcome: value(2), source: { type: 'measurement', id: 'component_count', scopeId: 'group:tasks' }, children: [] },
      ],
    },
    {
      text: 'b * dependencies_outgoing', withNumbers: '2 * 3', outcome: value(6), source: null,
      children: [
        { text: 'b', withNumbers: '2', outcome: value(2), source: { type: 'parameter', name: 'b' }, children: [] },
        { text: 'dependencies_outgoing', withNumbers: '3', outcome: value(3), source: { type: 'measurement', id: 'dependencies_outgoing', scopeId: 'group:tasks' }, children: [] },
      ],
    },
  ],
};
export const averageExplanation: Step = {
  text: 'average(example_ratio)', withNumbers: '(3 + 1) / 2', outcome: value(2),
  source: { type: 'formula', key: 'example_average', versionId: 'example_average-1', scopeId: 'architecture' },
  children: [ratioExplanation, usersRatioExplanation],
};
