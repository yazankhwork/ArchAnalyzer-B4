import type { Scope } from './measurement.ts';
import type { Outcome } from './result.ts';

/**
 * - `better`, `worse`: only if both versions have the same direction, `higher` or `lower`.
 * - `changed`: different, but no direction allows a judgement.
 * - `unknown`: at least one side has no value.
 */
export type ChangeJudgement = 'better' | 'worse' | 'unchanged' | 'changed' | 'unknown';

/**
 * One formula at one place, before and after. Both sides belong to the same snapshot.
 * The values can differ with equal version IDs, if another formula used inside has changed.
 */
export interface ResultChange {
  formulaKey: string;
  scope: Scope;
  scopeId: string;
  /** `null`: the formula was not part of this analysis. */
  beforeVersionId: string | null;
  afterVersionId: string | null;
  before: Outcome | null;
  after: Outcome | null;
  /** After minus before, or `null` if one side is not a number. */
  difference: number | null;
  judgement: ChangeJudgement;
}

/** Proposed addition P9. */
export interface FindingChange {
  findingId: string;
  change: 'new' | 'resolved' | 'kept';
}
