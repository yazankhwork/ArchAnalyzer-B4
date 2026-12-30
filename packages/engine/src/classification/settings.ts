import type { Tier } from '@archanalyzer/contracts';

/**
 * How much each signal can add to the score of a file. Together they are 1.
 * These are experimental starting values. They are not scientifically validated.
 */
export const WEIGHTS: Weights = {
  imports: 0.3,
  structure: 0.3,
  directory: 0.15,
  dependencies: 0.15,
  filename: 0.1,
};

export type SignalName = 'imports' | 'structure' | 'directory' | 'dependencies' | 'filename';
export type Weights = Record<SignalName, number>;

export type TierId = 'tier:interface' | 'tier:logic' | 'tier:data' | 'tier:support';

export const TIERS: (Tier & { id: TierId })[] = [
  { id: 'tier:interface', name: 'Interface', order: 1 },
  { id: 'tier:logic', name: 'Logic', order: 2 },
  { id: 'tier:data', name: 'Data', order: 3 },
  { id: 'tier:support', name: 'Support', order: 4 },
];

/** The last step for equal scores, if the files around do not decide either. */
export const TIE_ORDER: TierId[] = ['tier:logic', 'tier:interface', 'tier:data', 'tier:support'];

/** What a file does. Every role belongs to one tier. The first role of a tier wins if the roles are equal. */
export type Role = 'view' | 'endpoint' | 'entry' | 'service' | 'model' | 'data-access' | 'utility' | 'configuration' | 'test';

export const TIER_OF: Record<Role, TierId> = {
  view: 'tier:interface',
  endpoint: 'tier:interface',
  entry: 'tier:interface',
  service: 'tier:logic',
  model: 'tier:logic',
  'data-access': 'tier:data',
  utility: 'tier:support',
  configuration: 'tier:support',
  test: 'tier:support',
};

/** One observation that speaks for one role. `strength` is from 0 to 1. */
export interface Evidence {
  signal: SignalName;
  role: Role;
  strength: number;
  /** Readable for the user. */
  reason: string;
  /** It fits almost every file, for example "it contains functions". Alone, it does not make the role of a file known to its neighbours. */
  isGeneral?: true;
}

/** The roles that a name or package speaks for, with their strength. */
export type Hint = Partial<Record<Role, number>>;
