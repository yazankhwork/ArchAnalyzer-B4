import type { Architecture } from './architecture.ts';
import type { FindingChange, ResultChange } from './comparison.ts';
import type { Step } from './explanation.ts';
import type { Configuration, FormulaError } from './formula.ts';
import type { Measurement, MeasurementDefinition, MeasurementSet } from './measurement.ts';
import type { Analysis } from './result.ts';
import type { SourceAnalysis, SourceInput } from './source.ts';

/** Package entry `@archanalyzer/engine/source`. Server only. Never executes the source code. */
export interface SourceEngine {
  analyseSource(input: SourceInput): SourceAnalysis;
}

/**
 * Package entry `@archanalyzer/engine`. Browser and server.
 *
 * The same input always gives the same output, and no function changes its input.
 * `validate` and `analyse` return wrong user input as errors. Only a programming mistake throws.
 */
export interface Engine {
  measurementCatalogue(): MeasurementDefinition[];
  /** Call it again after a correction, because the architecture has then changed. */
  measure(architecture: Architecture): MeasurementSet;
  readMeasurements(measurements: MeasurementSet): Measurement[];

  validate(configuration: Configuration): FormulaError[];
  /** Needs no source code. One error in the configuration means no results, so validate before saving. */
  analyse(measurements: MeasurementSet, configuration: Configuration): Analysis;
  /** Only for a result that `analyse` gives. Throws if the configuration is invalid or has no such result. */
  explain(
    measurements: MeasurementSet,
    configuration: Configuration,
    formulaKey: string,
    scopeId: string,
  ): Step;

  /**
   * Proposed addition P4: both analyses must have the same architecture revision (`snapshotKey`)
   * and the same measurement rules (`measurementVersion`). Otherwise it throws.
   * The server checks this first and answers with status 409.
   */
  compareResults(before: Analysis, after: Analysis): ResultChange[];
  /** Proposed addition P9. The same condition applies. */
  compareFindings(before: Analysis, after: Analysis): FindingChange[];
}
