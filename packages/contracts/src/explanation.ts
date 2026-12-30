import type { Outcome } from './result.ts';

/** Proposed addition P8: where the value of a step comes from. */
export type StepSource =
  | { type: 'measurement'; id: string; scopeId: string }
  | { type: 'parameter'; name: string }
  | { type: 'formula'; key: string; versionId: string; scopeId: string };

/** One step of a calculation. The outcome of the first step equals the saved result. */
export interface Step {
  /** The step as text, for example `a / b`. */
  text: string;
  /** The same step with its values, for example `3 / 4`. */
  withNumbers: string;
  outcome: Outcome;
  /** `null` for a calculated step. */
  source: StepSource | null;
  children: Step[];
}
