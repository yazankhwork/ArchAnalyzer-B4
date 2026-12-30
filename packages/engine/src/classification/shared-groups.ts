import type { ClassificationSignal } from '@archanalyzer/contracts';
import type { FoundGroup } from './groups.ts';
import { hasSharedName } from './groups.ts';
import { round } from './scoring.ts';
import type { Weights } from './settings.ts';

/** A name such as `orders` speaks against sharing, but less clearly than `shared` speaks for it. */
const OTHER_NAME = 0.5;

/**
 * Two of the five signals say something about sharing: the folder name, and how many of the other
 * groups use this group. `users` and `others` contain no tests, because tests use everything.
 */
export function sharedMark(group: FoundGroup, users: number, others: number, weights: Weights): { value: boolean; confidence: number; signals: ClassificationSignal[] } {
  const signals: ClassificationSignal[] = [];
  const say = (signal: string, supports: boolean, weight: number, description: string) => {
    if (weight > 0) signals.push({ signal, description, supports, weight: round(weight) });
  };
  const isNamed = hasSharedName(group);
  if (isNamed) say('directory', true, weights.directory, `The folder "${group.folder}" has a name for shared content`);
  else say('directory', false, weights.directory * OTHER_NAME, 'The folder name does not speak for shared content');
  // One user alone does not make a group shared, even if the project has only two groups.
  const share = users > 1 ? users / others : 0;
  const text = users === 1 ? `Only 1 of ${others} other groups uses it` : `${users} of ${others} other groups use it`;
  // Without any user, for example in an incomplete project, the dependencies say nothing.
  if (users > 0) {
    say('dependencies', true, weights.dependencies * share, text);
    say('dependencies', false, weights.dependencies * (1 - share), text);
  }

  const sum = (value: boolean) => round(signals.reduce((total, s) => (s.supports === value ? total + s.weight : total), 0));
  const value = sum(true) === sum(false) ? isNamed : sum(true) > sum(false); // equal: the name decides
  return { value, confidence: sum(value), signals };
}
