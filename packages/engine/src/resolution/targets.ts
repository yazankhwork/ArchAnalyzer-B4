import type { SkipReason, UnresolvedStatus } from '@archanalyzer/contracts';

export type Target =
  /** A file in `SourceInput.files`. `via` says which rule found it. */
  | { kind: 'internal'; path: string; via: Via; /** The name of the package folder, only for `workspace`. */ workspacePackage?: string }
  /** Code from outside: the name of an installed package, or the address of a web import. */
  | { kind: 'external'; name: string }
  /** Part of Node.js, without `node:`. */
  | { kind: 'built-in'; name: string }
  | Unresolved;

export type Unresolved = { kind: 'unresolved'; status: UnresolvedStatus; reason: string; /** Only for `excluded`. */ skipReason?: SkipReason };

/** `alias`: `paths` in tsconfig.json. `package-imports`: a name with `#` from package.json. */
export type Via = 'relative' | 'alias' | 'base-url' | 'workspace' | 'package-imports';

/** The answer for one place in the project. */
export type Place = { kind: 'internal'; path: string } | Unresolved;

export const MISSING: Unresolved = { kind: 'unresolved', status: 'missing', reason: 'The project contains no such file' };
export const SEVERAL = unverified('Several files match, and tools would choose differently');
export const GENERATED = unverified('Tools usually create this file, so it may exist later');
export const OUTSIDE = unverified('The target is outside of the project');

export function unverified(reason: string): Unresolved {
  return { kind: 'unresolved', status: 'unverified', reason };
}

export function excluded(reason: SkipReason): Unresolved {
  return { kind: 'unresolved', status: 'excluded', reason: EXCLUDED[reason], skipReason: reason };
}

const EXCLUDED: Record<SkipReason, string> = {
  'too-large': 'The file is too large',
  'unsupported-type': 'The file type is not analysed',
  'dependency-folder': 'The file belongs to an installed package',
  'build-output': 'The file was created by a build',
  unreadable: 'The file could not be read',
  'limit-reached': 'The limit for the number of files was reached',
};
