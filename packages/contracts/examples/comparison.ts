import type { ChangeJudgement, FindingChange, Formula, ResultChange } from '@archanalyzer/contracts';
import { analysisAfter, analysisBefore } from './analysis.ts';
import { averageV1, limitV1, limitV2, ratioV1, ratioV2, sumV1, sumV2 } from './formulas.ts';

const change = (before: Formula, after: Formula, scopeId: string, difference: number | null, judgement: ChangeJudgement): ResultChange => {
  const find = (results: typeof analysisBefore.results, versionId: string) =>
    results.find((r) => r.versionId === versionId && r.scopeId === scopeId)?.outcome ?? null;
  return {
    formulaKey: before.key, scope: before.scope, scopeId,
    beforeVersionId: before.versionId, afterVersionId: after.versionId,
    before: find(analysisBefore.results, before.versionId), after: find(analysisAfter.results, after.versionId),
    difference, judgement,
  };
};

/** `analysisBefore` compared with `analysisAfter`. */
export const resultChanges: ResultChange[] = [
  change(ratioV1, ratioV2, 'group:app', null, 'unknown'),
  change(ratioV1, ratioV2, 'group:data', null, 'unknown'),
  change(ratioV1, ratioV2, 'group:shared', null, 'unknown'),
  change(ratioV1, ratioV2, 'group:tasks', 3, 'changed'),
  change(ratioV1, ratioV2, 'group:users', 1, 'changed'),
  change(averageV1, averageV1, 'architecture', 2, 'changed'),
  change(sumV1, sumV2, 'group:app', -1, 'better'),
  change(sumV1, sumV2, 'group:data', 3, 'worse'),
  change(sumV1, sumV2, 'group:shared', 3, 'worse'),
  change(sumV1, sumV2, 'group:tasks', 0, 'unchanged'),
  change(sumV1, sumV2, 'group:users', 4, 'worse'),
  change(limitV1, limitV2, 'group:app', null, 'changed'),
  change(limitV1, limitV2, 'group:data', null, 'unchanged'),
  change(limitV1, limitV2, 'group:shared', null, 'unchanged'),
  change(limitV1, limitV2, 'group:tasks', null, 'changed'),
  change(limitV1, limitV2, 'group:users', null, 'unchanged'),
];

/** `analysisBandBefore` compared with `analysisBandAfter`. */
export const bandFindingChanges: FindingChange[] = [
  { findingId: 'finding:example_band:group:app', change: 'resolved' },
  { findingId: 'finding:example_band:group:tasks', change: 'kept' },
  { findingId: 'finding:example_band:group:users', change: 'new' },
];

export const findingChanges: FindingChange[] = [
  { findingId: 'finding:example_limit:group:app', change: 'resolved' },
  { findingId: 'finding:example_limit:group:tasks', change: 'resolved' },
];
