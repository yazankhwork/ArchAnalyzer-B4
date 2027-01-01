/**
 * What-if simulation helpers (pure functions).
 *
 * The proposed architecture is a temporary copy of the baseline with the
 * selected predefined improvements applied (for the demonstration: moving
 * CartValidator.js). The baseline is never modified. Scores and counts are
 * the predefined values stored with each improvement; nothing is calculated.
 */
import { cloneArchitecture, withComponentMoved } from '../../shared/utils/architecture.js';

export const COMPARISON_MODES = Object.freeze([
  { value: 'implemented-proposed', label: 'Implemented vs. Proposed', original: 'implemented', other: 'proposed' },
  { value: 'planned-implemented', label: 'Planned vs. Implemented', original: 'planned', other: 'implemented' },
  { value: 'planned-proposed', label: 'Planned vs. Proposed', original: 'planned', other: 'proposed' },
]);

export function normalizeMode(value) {
  return COMPARISON_MODES.find((mode) => mode.value === value) ?? COMPARISON_MODES[0];
}

/**
 * @param {object} baseline the original architecture (not modified)
 * @param {object} dataset predefined demonstration dataset
 * @param {string[]} selectedIds selected improvement IDs
 * @returns {{architecture: object, improvements: object[], result: object|null,
 *            movedComponentIds: string[], changedDependencyIds: string[]}}
 *   result is the predefined outcome, or null when a combination has no predefined values
 */
export function buildProposed(baseline, dataset, selectedIds) {
  const improvements = dataset.improvements.filter((improvement) => selectedIds.includes(improvement.id));
  let architecture = cloneArchitecture(baseline);
  for (const improvement of improvements) {
    architecture = withComponentMoved(architecture, improvement.move.componentId, improvement.move.toGroupId);
  }
  architecture.id = `${baseline.id}-proposed`;
  architecture.type = 'proposed';
  architecture.baselineId = baseline.id;

  const movedComponentIds = improvements.map((improvement) => improvement.move.componentId);
  const changedDependencyIds = architecture.dependencies
    .filter((d) => movedComponentIds.includes(d.sourceId) || movedComponentIds.includes(d.targetId))
    .map((d) => d.id);

  let result = null;
  if (improvements.length === 0) result = dataset.baseline;
  else if (improvements.length === 1) result = improvements[0].result;

  return { architecture, improvements, result, movedComponentIds, changedDependencyIds };
}

/**
 * Status of each finding after the selected improvements:
 * 'open' (nothing selected), or the predefined 'resolved' / 'reassess' / 'unchanged'.
 */
export function findingOutcomes(dataset, selectedIds) {
  const selected = dataset.improvements.filter((improvement) => selectedIds.includes(improvement.id));
  return dataset.findings.map((finding) => {
    const outcome = selected.flatMap((improvement) => improvement.findingOutcomes).find((o) => o.findingId === finding.id);
    return { finding, status: outcome?.status ?? 'open', note: outcome?.note ?? 'Still open: no selected improvement addresses it.' };
  });
}

/** Signed difference text: "+14", "-3", "0". */
export function formatDifference(before, after) {
  if (before === null || before === undefined || after === null || after === undefined) return '--';
  const diff = after - before;
  return diff > 0 ? `+${diff}` : String(diff);
}
