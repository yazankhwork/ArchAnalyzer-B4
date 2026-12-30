import type { Measurement, MeasurementDefinition, MeasurementSet } from '@archanalyzer/contracts';

/**
 * Generic examples. The counting rules below apply only to these examples:
 * every dependency counts once, whatever its form, and data sources count as components.
 * The real rules are decided in Y7.
 */
export const exampleCatalogue: MeasurementDefinition[] = [
  { id: 'component_count', label: 'Components', description: 'Components in the group', scope: 'group' },
  { id: 'dependencies_internal', label: 'Dependencies inside', description: 'Dependencies with both ends in the group', scope: 'group' },
  { id: 'dependencies_outgoing', label: 'Outgoing dependencies', description: 'Dependencies from the group to another group', scope: 'group' },
  { id: 'data_source_connections', label: 'Data source connections', description: 'Dependencies from the group to a data source', scope: 'group' },
  { id: 'tier_component_count', label: 'Components in the tier', description: 'Components whose own or group tier is this tier', scope: 'tier' },
  { id: 'total_components', label: 'All components', description: 'Components in the architecture', scope: 'architecture' },
  { id: 'total_dependencies', label: 'All dependencies', description: 'Dependencies in the architecture', scope: 'architecture' },
  { id: 'undecided_classifications', label: 'Undecided classifications', description: 'Classifications without a value', scope: 'architecture' },
];

const at = (id: string, values: Record<string, number>, warnings: string[] = []): Measurement[] =>
  Object.entries(values).map(([scopeId, value]) => ({ id, scopeId, outcome: { ok: true, value }, warnings }));

/** Counted by hand for `completeAnalysis`. */
export const completeMeasurements: Measurement[] = [
  ...at('component_count', { 'group:app': 1, 'group:data': 1, 'group:shared': 1, 'group:tasks': 2, 'group:users': 2 }),
  ...at('dependencies_internal', { 'group:app': 0, 'group:data': 0, 'group:shared': 0, 'group:tasks': 1, 'group:users': 1 }),
  ...at('dependencies_outgoing', { 'group:app': 2, 'group:data': 0, 'group:shared': 0, 'group:tasks': 3, 'group:users': 1 }),
  ...at('data_source_connections', { 'group:app': 0, 'group:data': 0, 'group:shared': 0, 'group:tasks': 1, 'group:users': 0 }),
  ...at('tier_component_count', { 'tier:interface': 1, 'tier:logic': 4, 'tier:data': 1 }),
  ...at('total_components', { architecture: 7 }),
  ...at('total_dependencies', { architecture: 8 }),
  ...at('undecided_classifications', { architecture: 1 }),
];

export const coverageWarning = 'Some imports of this group could not be followed';

/** Counted by hand for `incompleteAnalysis`. Only the measurements that the example formula needs. */
export const incompleteMeasurements: Measurement[] = [
  ...at('component_count', { 'group:app': 2, 'group:tasks': 1 }),
  ...at('dependencies_outgoing', { 'group:app': 1 }, [coverageWarning]),
  ...at('dependencies_outgoing', { 'group:tasks': 0 }),
];

// The real content of `data` is private to the engine and will look different.
export const completeMeasurementSet: MeasurementSet = {
  measurementVersion: 'example-1', snapshotKey: 'example-snapshot-complete', data: { example: 'complete' },
};
export const incompleteMeasurementSet: MeasurementSet = {
  measurementVersion: 'example-1', snapshotKey: 'example-snapshot-incomplete', data: { example: 'incomplete' },
};
/** The counts are the same as in `incompleteMeasurements`. */
export const partialMeasurementSet: MeasurementSet = {
  measurementVersion: 'example-1', snapshotKey: 'example-snapshot-partial', data: { example: 'partial' },
};
