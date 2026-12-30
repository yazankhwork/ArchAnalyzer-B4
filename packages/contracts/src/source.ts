import type { Architecture } from './architecture.ts';

/** Paths in every contract use `/`, start at the project root and have no leading `/`. */
export interface SourceFile {
  path: string;
  text: string;
}

/** `unsupported-type` is checked before `too-large`, so that a large image does not count as lost code. */
export type SkipReason =
  | 'too-large'
  | 'unsupported-type'
  | 'dependency-folder'
  | 'build-output'
  | 'unreadable'
  | 'limit-reached';

/** A skipped folder is one entry. Its files are not listed. */
export interface SkippedEntry {
  path: string;
  kind: 'file' | 'folder';
  reason: SkipReason;
}

/** Files that may contain secrets: only the folder and the number, never a name. */
export interface WithheldFiles {
  folder: string;
  count: number;
}

/**
 * Everything the engine receives about the source code. It never contains a user,
 * repository or archive name. The lists are sorted by path in the plain `<` order of JavaScript.
 */
export interface SourceInput {
  files: SourceFile[];
  skipped: SkippedEntry[];
  withheld: WithheldFiles[];
  /**
   * Proposed addition P11: every `package.json`, and every `.json` file whose name starts with
   * `tsconfig` or `jsconfig`. They are read as plain data and never kept. They are not in `files`,
   * because they are not source code, and a readable one is not in `skipped`.
   * Every such file of the project is here or in `skipped`, also if the listing is `partial`.
   * Otherwise the engine cannot know that an import has another meaning.
   */
  settingsFiles: SourceFile[];
  /** `partial`: the project contains files that this input does not mention. */
  listing: 'complete' | 'partial';
}

/**
 * - `missing`: the file does not exist. Allowed only if the listing is complete, the target
 *   is not skipped or inside a skipped folder, and nothing was withheld in its folder.
 * - `excluded`: the target itself is listed in `skipped`.
 * - `unverified`: everything else, also if several files match. When in doubt, always this status.
 */
export type UnresolvedStatus = 'missing' | 'excluded' | 'unverified';

export interface UnresolvedImport {
  path: string;
  /** First line is 1. */
  line: number;
  /** Empty if the name is calculated while the program runs. */
  specifier: string;
  status: UnresolvedStatus;
  reason: string;
}

/** Stored inside the architecture, so that later calculations still know what was not analysed. */
export interface Coverage {
  /**
   * True only if all of this is true: the listing was complete; no file failed; no import is
   * missing, excluded or unverified; nothing was skipped as `too-large`, `unreadable` or
   * `limit-reached`, even if no import points to it. Withheld files, dependency folders and
   * build folders alone do not make it false.
   */
  complete: boolean;
  /** Files with the status `complete`. */
  analysedFiles: number;
  /** Files with the status `incomplete` or `failed`. Not all of their dependencies are known. */
  failedFiles: string[];
  missing: number;
  excluded: number;
  unverified: number;
  /**
   * Components whose own dependencies are not fully known: the file failed, it has an
   * `unverified` import, or it imports a file skipped as
   * `too-large`, `unreadable` or `limit-reached`.
   */
  affectedComponentIds: string[];
}

export interface SourceAnalysis {
  architecture: Architecture;
  /** Names of installed packages and addresses of web imports, sorted. Modules of Node.js are not listed. */
  externalPackages: string[];
  unresolved: UnresolvedImport[];
  limitations: string[];
}
