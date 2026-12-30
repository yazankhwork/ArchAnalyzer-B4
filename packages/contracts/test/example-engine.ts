// Proves that the public functions can be implemented and called with the examples.
// It only returns fixed examples and refuses everything else. It calculates nothing.
import type { Engine, SourceEngine } from '@archanalyzer/contracts';
import * as example from '@archanalyzer/contracts/examples';

// The order of object keys has no meaning: PostgreSQL changes it.
const ordered = (value: unknown): string =>
  JSON.stringify(value, (_, v: unknown) =>
    v !== null && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v);
const same = (a: unknown, b: unknown) => ordered(a) === ordered(b);
const lookup = <Key, Value>(entries: [Key, Value][], key: Key): Value => {
  const entry = entries.find(([k]) => same(k, key));
  if (!entry) throw new Error('example engine: no result');
  return structuredCloneOf(entry[1]);
};
const structuredCloneOf = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export const exampleSourceEngine: SourceEngine = {
  analyseSource: (input) => lookup([
    [example.completeInput, example.completeAnalysis],
    [example.incompleteInput, example.incompleteAnalysis],
    [example.partialInput, example.partialAnalysis],
    [example.skippedFileInput, example.skippedFileAnalysis],
    [example.skippedImportInput, example.skippedImportAnalysis],
  ], input),
};

export const exampleEngine: Engine = {
  measurementCatalogue: () => structuredCloneOf(example.exampleCatalogue),
  measure: (architecture) => lookup([
    [example.completeAnalysis.architecture, example.completeMeasurementSet],
    [example.incompleteAnalysis.architecture, example.incompleteMeasurementSet],
    [example.partialAnalysis.architecture, example.partialMeasurementSet],
  ], architecture),
  readMeasurements: (measurements) => lookup([
    [example.completeMeasurementSet, example.completeMeasurements],
    [example.incompleteMeasurementSet, example.incompleteMeasurements],
    [example.partialMeasurementSet, example.incompleteMeasurements],
  ], measurements),
  validate: (configuration) => lookup([
    [example.configurationBefore, []],
    [example.configurationAfter, []],
    [example.configurationSumOnly, []],
    [example.configurationBandBefore, []],
    [example.configurationBandAfter, []],
    [example.invalidConfiguration, example.formulaErrors],
  ], configuration),
  analyse: (measurements, configuration) => lookup([
    [[example.completeMeasurementSet, example.configurationBefore], example.analysisBefore],
    [[example.completeMeasurementSet, example.configurationAfter], example.analysisAfter],
    [[example.completeMeasurementSet, example.configurationBandBefore], example.analysisBandBefore],
    [[example.completeMeasurementSet, example.configurationBandAfter], example.analysisBandAfter],
    [[example.completeMeasurementSet, example.invalidConfiguration], example.analysisWithErrors],
    [[example.incompleteMeasurementSet, example.configurationSumOnly], example.analysisIncomplete],
    [[example.partialMeasurementSet, example.configurationSumOnly], example.analysisPartial],
  ], [measurements, configuration]),
  explain: (measurements, configuration, formulaKey, scopeId) => lookup([
    [[example.completeMeasurementSet, example.configurationBefore, 'example_ratio', 'group:tasks'], example.ratioExplanation],
    [[example.completeMeasurementSet, example.configurationBefore, 'example_ratio', 'group:users'], example.usersRatioExplanation],
    [[example.completeMeasurementSet, example.configurationBefore, 'example_sum', 'group:tasks'], example.sumExplanation],
    [[example.completeMeasurementSet, example.configurationBefore, 'example_ratio', 'group:shared'], example.undefinedExplanation],
    [[example.completeMeasurementSet, example.configurationBefore, 'example_average', 'architecture'], example.averageExplanation],
  ], [measurements, configuration, formulaKey, scopeId]),
  compareResults: (before, after) => lookup([[[example.analysisBefore, example.analysisAfter], example.resultChanges]], [before, after]),
  compareFindings: (before, after) => lookup([
    [[example.analysisBefore, example.analysisAfter], example.findingChanges],
    [[example.analysisBandBefore, example.analysisBandAfter], example.bandFindingChanges],
  ], [before, after]),
};
