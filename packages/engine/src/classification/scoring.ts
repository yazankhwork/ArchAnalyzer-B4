import type { ClassificationSignal } from '@archanalyzer/contracts';
import { TIER_OF, TIERS, type Evidence, type Role, type TierId, type Weights } from './settings.ts';

export interface Score {
  tiers: Record<TierId, number>;
  roles: Partial<Record<Role, number>>;
  /** The evidence with its part of the score. The parts for one tier add up to the score of this tier. */
  signals: ClassificationSignal[];
}

/** For sums, never before adding. Without rounding, `0.1 + 0.2` and `0.3` would not be equal. */
export const round = (value: number): number => Math.round(value * 1e6) / 1e6;

/**
 * Each signal shares out at most its own weight. Of several observations for the same role, only
 * the strongest counts, so ten imports of one kind are not worth more than one.
 */
export function score(evidence: Evidence[], weights: Weights): Score {
  const strongest = new Map<string, Evidence>();
  for (const item of evidence) {
    const key = `${item.signal} ${item.role}`;
    const other = strongest.get(key);
    // Equal: the order of the imports must not decide which reason is shown.
    if (item.strength > 0 && (!other || item.strength > other.strength || (item.strength === other.strength && item.reason < other.reason))) strongest.set(key, item);
  }
  const counted = [...strongest.values()];
  const tiers = Object.fromEntries(TIERS.map(({ id }) => [id, 0])) as Record<TierId, number>;
  const roles: Partial<Record<Role, number>> = {};
  const signals = counted.map(({ signal, role, strength, reason }) => {
    const total = counted.reduce((sum, other) => (other.signal === signal ? sum + other.strength : sum), 0);
    const weight = (weights[signal] * strength) / Math.max(1, total);
    const tier = TIER_OF[role];
    tiers[tier] += weight;
    roles[role] = (roles[role] ?? 0) + weight;
    return { signal, description: `${reason} (${role})`, supports: tier, weight: round(weight) };
  });
  return { tiers: rounded(tiers), roles: rounded(roles), signals };
}

const rounded = <T extends Partial<Record<string, number>>>(values: T): T =>
  Object.fromEntries(Object.entries(values).map(([key, value]) => [key, round(value ?? 0)])) as T;

/** The highest value. All of them if several are equal. */
export function best<T extends string>(scores: Partial<Record<T, number>>): T[] {
  const entries = Object.entries(scores) as [T, number][];
  const highest = Math.max(...entries.map(([, value]) => value));
  return entries.filter(([, value]) => value === highest).map(([key]) => key);
}
