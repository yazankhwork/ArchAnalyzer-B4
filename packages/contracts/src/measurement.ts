import type { JsonValue } from './json.ts';
import type { Outcome } from './result.ts';

/** What a value belongs to. For `architecture`, the `scopeId` is always `architecture`. */
export type Scope = 'component' | 'group' | 'tier' | 'architecture';

/** Describes one available measurement. Formulas use its `id`. */
export interface MeasurementDefinition {
  id: string;
  label: string;
  /** States exactly what is counted. */
  description: string;
  scope: Scope;
}

export interface Measurement {
  /** `id` of the definition, which also gives the scope. */
  id: string;
  scopeId: string;
  outcome: Outcome;
  /** Proposed addition P3: for example incomplete source coverage. */
  warnings: string[];
}

/**
 * All measurements of one architecture snapshot. Others store it and give it back
 * unchanged. Formulas can then be changed and calculated again without source code.
 */
export interface MeasurementSet {
  /** Proposed addition P4: version of the counting rules. */
  measurementVersion: string;
  /**
   * Proposed addition P4: identifies the architecture revision. The engine derives it from the architecture. The same architecture gives
   * the same key; any change of the architecture, also a correction, gives another key.
   * The order of object keys must not influence it.
   */
  snapshotKey: string;
  /** Private to the engine. Read it only through `Engine.readMeasurements`. */
  data: JsonValue;
}
