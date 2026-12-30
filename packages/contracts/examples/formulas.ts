import type { Configuration, Formula, FormulaError } from '@archanalyzer/contracts';

// Invented for tests. The syntax of `expression` is only an illustration until Y8.

/** No direction and no bands: a value without any judgement. */
export const ratioV1: Formula = {
  key: 'example_ratio', versionId: 'example_ratio-1', scope: 'group', kind: 'metric', name: 'Example ratio',
  expression: 'factor * dependencies_outgoing / dependencies_internal', enabled: true,
  parameters: [{ name: 'factor', kind: 'weight', value: 1 }],
  direction: 'not-validated', bands: [], finding: null, unit: '', decimals: 2,
};
export const ratioV2: Formula = {
  ...ratioV1, versionId: 'example_ratio-2', parameters: [{ name: 'factor', kind: 'weight', value: 2 }],
};

/** Uses another formula and ignores places without a value. */
export const averageV1: Formula = {
  key: 'example_average', versionId: 'example_average-1', scope: 'architecture', kind: 'metric', name: 'Example average',
  expression: 'average(example_ratio)', enabled: true, parameters: [],
  direction: 'informational', bands: [], finding: null, unit: '', decimals: 2,
};

/** With a direction and neutral bands, as if a user had set them. */
export const sumV1: Formula = {
  key: 'example_sum', versionId: 'example_sum-1', scope: 'group', kind: 'metric', name: 'Example sum',
  expression: 'a * component_count + b * dependencies_outgoing', enabled: true,
  parameters: [{ name: 'a', kind: 'weight', value: 1 }, { name: 'b', kind: 'weight', value: 2 }],
  direction: 'lower',
  bands: [{ upTo: 4, label: 'Range A', raisesFinding: false }, { upTo: null, label: 'Range B', raisesFinding: false }],
  finding: null, unit: 'points', decimals: 0,
};
export const sumV2: Formula = {
  ...sumV1, versionId: 'example_sum-2',
  parameters: [{ name: 'a', kind: 'weight', value: 4 }, { name: 'b', kind: 'weight', value: 0 }],
};

/** The same formulas, but a user wants a finding for every value in Range B. */
const findingBands = { bands: sumV1.bands.map((b) => ({ ...b, raisesFinding: b.label === 'Range B' })), finding: { title: 'The value is in Range B', question: 'Is this value expected here?' } };
export const bandV1: Formula = { ...sumV1, ...findingBands, key: 'example_band', versionId: 'example_band-1' };
export const bandV2: Formula = { ...sumV2, ...findingBands, key: 'example_band', versionId: 'example_band-2' };

/** Only the text of the finding was edited. This is also a new version, so saved results keep their text. */
export const bandTextV1: Formula = { ...bandV1, versionId: 'example_band-3', finding: { title: 'Look at this value', question: 'Is this value expected here?' } };

/** A rule whose limit a user has set. */
export const limitV1: Formula = {
  key: 'example_limit', versionId: 'example_limit-1', scope: 'group', kind: 'rule', name: 'Example limit',
  expression: 'dependencies_outgoing > limit', enabled: true,
  parameters: [{ name: 'limit', kind: 'threshold', value: 1 }],
  direction: 'informational', bands: [],
  finding: { title: 'More outgoing dependencies than your limit', question: 'Does this group need all of these dependencies?' },
  unit: '', decimals: 0,
};
export const limitV2: Formula = {
  ...limitV1, versionId: 'example_limit-2', parameters: [{ name: 'limit', kind: 'threshold', value: 5 }],
};

export const configurationBefore: Configuration = { formulas: [ratioV1, averageV1, sumV1, limitV1], headline: 'example_average' };
export const configurationAfter: Configuration = { formulas: [ratioV2, averageV1, sumV2, limitV2], headline: 'example_average' };
export const configurationSumOnly: Configuration = { formulas: [sumV1], headline: null };

export const configurationBandBefore: Configuration = { formulas: [bandV1], headline: null };
export const configurationBandText: Configuration = { formulas: [bandTextV1], headline: null };
export const configurationBandAfter: Configuration = { formulas: [bandV2], headline: null };

export const invalidFormula: Formula = {
  ...ratioV1, key: 'example_invalid', versionId: 'example_invalid-1', expression: 'dependencies_outgoing / unknown_name', parameters: [],
};
export const invalidConfiguration: Configuration = { formulas: [invalidFormula], headline: null };
export const formulaErrors: FormulaError[] = [
  { code: 'unknown-name', message: 'There is no measurement, parameter or formula with the name "unknown_name"', formulaKey: 'example_invalid', start: 24, end: 36 },
];
