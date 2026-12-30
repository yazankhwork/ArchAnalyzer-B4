import type { Direction, FormulaError } from './formula.ts';
import type { Scope } from './measurement.ts';

/** A missing result is never 0. It always has a reason. */
export type Outcome =
  | { ok: true; value: number | boolean }
  | {
      ok: false;
      reason: string;
      /** Key of the other formula that caused this, or `null` if the reason is here. */
      causeFormula: string | null;
    };

export interface Result {
  formulaKey: string;
  versionId: string;
  scope: Scope;
  scopeId: string;
  outcome: Outcome;
  /** Label of the matching band, or `null`. */
  label: string | null;
  warnings: string[];
  /** "3 of 4 values used". Both are `null` if the formula does not combine several values. */
  used: number | null;
  total: number | null;
  /** Proposed addition P6: copied from the formula version, so that two results can be compared alone. */
  direction: Direction;
}

export interface Finding {
  /** Stable for the same rule and place, also when the formula version changes. */
  id: string;
  ruleKey: string;
  versionId: string;
  /** `title` and `question` are copies from this `versionId`. A later edit of the formula never changes them. */
  title: string;
  question: string;
  value: number | boolean;
  /** The range or condition set by a user that caused this finding. */
  range: string;
  /** Proposed addition P7: where the finding was made. */
  scope: Scope;
  scopeId: string;
  /** The components and dependencies that the value is based on. */
  componentIds: string[];
  dependencyIds: string[];
  limitations: string;
}

export interface Analysis {
  engineVersion: string;
  measurementVersion: string;
  /** Proposed addition P4: copied from the measurement set. */
  snapshotKey: string;
  /** Not empty: the configuration is invalid, and there are no results and no findings at all. */
  errors: FormulaError[];
  /** In the order of the configuration, then by `scopeId`. */
  results: Result[];
  findings: Finding[];
}
