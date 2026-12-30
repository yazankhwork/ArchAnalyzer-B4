import type { Scope } from './measurement.ts';

export interface FormulaParameter {
  name: string;
  kind: 'weight' | 'threshold' | 'constant';
  value: number;
}

/**
 * Chosen by a user. Only `higher` and `lower` can lead to better or worse. `target` cannot,
 * because the agreed formula has no field for the target value (open question for F1).
 */
export type Direction = 'higher' | 'lower' | 'target' | 'informational' | 'not-validated';

/** One range of values with a label, set by a user. Bands are sorted by `upTo`. */
export interface Band {
  /**
   * Upper end of the range. The value itself still belongs to the range (proposed, to confirm in Y8).
   * `null`: no upper end, only allowed in the last band. A value above all bands has no label.
   */
  upTo: number | null;
  label: string;
  /** Proposed addition P5: a value in this range creates a finding. The formula then needs a `finding` text. */
  raisesFinding: boolean;
}

/**
 * Proposed addition P5: editable text of a finding. It belongs to the formula version, so editing it
 * creates a new `versionId`. Findings hold a copy, so saved results keep the text they were made with.
 *
 * A finding is created only if this text exists and
 * - `metric`: the value is in a band with `raisesFinding`. Without bands there is no finding.
 * - `rule`: the outcome is `true`. The user wrote the condition, so a rule needs no bands.
 */
export interface FindingText {
  title: string;
  question: string;
}

/** One version of a formula. A saved version never changes; an edit creates a new `versionId`. */
export interface Formula {
  key: string;
  versionId: string;
  scope: Scope;
  /** `metric` gives a number. `rule` gives true or false. */
  kind: 'metric' | 'rule';
  name: string;
  /** Editable text. May use measurement IDs, parameter names and keys of other formulas. Syntax: Y8. */
  expression: string;
  /** A disabled formula gives no result and no finding of its own. Other formulas may still use it. */
  enabled: boolean;
  parameters: FormulaParameter[];
  direction: Direction;
  /** Empty until a user fills it. While it is empty, a value has no label and no judgement. */
  bands: Band[];
  /** Proposed addition P5: `null` means that this formula never creates a finding. */
  finding: FindingText | null;
  unit: string;
  /** Only for display. Calculations are never rounded. */
  decimals: number;
}

export interface Configuration {
  formulas: Formula[];
  /** Key of the formula shown first, or `null`. */
  headline: string | null;
}

/**
 * Position in `expression`: `start` is included, `end` is not. The first character is 0. Positions
 * count UTF-16 units, like string indexes in JavaScript. An error outside of `expression`, for example
 * in a band, has `start` and `end` 0. For an unknown headline, `formulaKey` is that headline.
 */
export interface FormulaError {
  code: string;
  message: string;
  formulaKey: string;
  start: number;
  end: number;
}
