import type { Architecture, Formula, Result, Scope } from '@archanalyzer/contracts';
import type { AnalysisRun } from '../services/types.ts';

export const SCOPE_TITLE: Record<Scope, string> = { architecture: 'Whole project', group: 'Groups', tier: 'Tiers', component: 'Components' };
export const SCOPE_NOUN: Record<Scope, string> = { architecture: 'Project', group: 'Group', tier: 'Tier', component: 'Component' };

/** Readable name of the place a result belongs to. An unknown ID is shown as it is. */
export function placeName(architecture: Architecture, scope: Scope, scopeId: string): string {
  if (scope === 'architecture') return 'Whole project';
  const items = { group: architecture.groups, tier: architecture.tiers, component: architecture.components }[scope];
  return items.find((item) => item.id === scopeId)?.name ?? scopeId;
}

/** The formula version that gave this result. */
export const formulaOf = (run: AnalysisRun, result: Result): Formula | undefined =>
  run.configuration.formulas.find((f) => f.key === result.formulaKey && f.versionId === result.versionId);

/** Used if the saved configuration does not contain the formula: the result is still shown. */
export const displayOf = (formula: Formula | undefined) => ({ decimals: formula?.decimals ?? 2, unit: formula?.unit ?? '' });
