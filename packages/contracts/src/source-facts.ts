import type { ImportForm } from './architecture.ts';

/**
 * Proposed addition P10: the facts that stay after the source text is deleted.
 * They contain names and line numbers, but no statements, comments or other text values.
 * Module names are kept without user, password, query and fragment, so `./a.svg?raw` becomes `./a.svg`.
 */
export interface SourceFileFacts {
  path: string;
  language: 'javascript' | 'typescript' | 'unknown';
  /** With the dot and in lower case, for example `.ts` or `.d.ts`. */
  extension: string;
  /**
   * - `complete`: the whole file follows the grammar.
   * - `incomplete`: it has syntax errors. What is listed was found, but more may exist.
   * - `failed`: nothing could be read. All lists are empty, and `lines` and `structure` are `null`.
   *
   * `incomplete` and `failed` files both belong to `Coverage.failedFiles`.
   */
  status: 'complete' | 'incomplete' | 'failed';
  /** Only for `failed`. `too-complex`: nested too deeply. `parser-error`: a defect of the parser, please report it. */
  failure: 'unsupported-language' | 'too-complex' | 'parser-error' | null;
  errorCount: number;
  firstErrorLine: number | null;
  lines: LineCounts | null;
  /** In the order of the source. They are not resolved to files. */
  imports: ImportFact[];
  exports: ExportFact[];
  /** False if there may be more exports than listed, for example after `module.exports = { a, b }` or in a file with errors. */
  exportsKnown: boolean;
  structure: StructureFacts | null;
}

/** Every line is exactly one of blank, comment or code. A line break at the end of the file starts no new line. */
export interface LineCounts {
  total: number;
  /** Everything that is neither blank nor comment, also a line with code and a comment. */
  code: number;
  /** Only comment text. */
  comment: number;
  /** Only white space, also inside a comment or a text. */
  blank: number;
}

/**
 * One place where the file names another module. It is a possible dependency even if
 * `symbols` is empty or no symbol is used. Usage never decides whether a dependency exists.
 *
 * Not recorded: `define([...])` (AMD), `require.resolve`, `require.context`, `import.meta.glob`,
 * `new URL('./a', import.meta.url)`, `const load = require; load('./a')`, `/// <reference>`, `declare module './a'` and `jest.mock`.
 */
export interface ImportFact {
  /** Line on which the module name is written. */
  line: number;
  /** `null`: the name is calculated while the program runs, so the target is unknown. */
  specifier: string | null;
  form: ImportForm;
  /** The whole statement is erased before the program runs, for example `import type`. */
  typeOnly: boolean;
  symbols: ImportedSymbol[];
  /** False if the file uses the module in a way that does not show the names, for example `import('./a').then(run)`. */
  symbolsKnown: boolean;
}

/**
 * - `referenced`: the file uses this name.
 * - `not-referenced`: no use was found in a complete file. The import is potentially unused.
 * - `undetermined`: no use was found, but `uncertainty` says why there may be one.
 */
export type SymbolUsage = 'referenced' | 'not-referenced' | 'undetermined';

export interface ImportedSymbol {
  /** Name in the other module, `default`, or `*` for the whole module. */
  imported: string;
  /** Name in this file. `null` if it only passes through, as in a re-export. */
  local: string | null;
  typeOnly: boolean;
  usage: SymbolUsage;
  /**
   * Only for `undetermined`. `syntax-errors`: part of the file may be unread. `jsx-runtime`: JSX may
   * use the name without writing it, depending on project settings that the parser does not know.
   * Only the usual names are recognised: `React`, `h`, `jsx`, `createElement`, `Fragment` and `@jsx` comments. `dynamic-code`: `eval` or `with` can reach every name.
   */
  uncertainty: 'syntax-errors' | 'jsx-runtime' | 'dynamic-code' | null;
  /** At most one entry for each line and kind, sorted by line. */
  references: SymbolReference[];
}

export interface SymbolReference {
  line: number;
  /** `type`: only for type checking. `export`: passed on to other files. */
  kind: 'value' | 'type' | 'export';
}

/** One entry for each exported name. A type and a value with the same name are two entries. */
export interface ExportFact {
  /** `default`, `*` for all names of another module, or `module.exports` for a whole CommonJS module. */
  name: string;
  /**
   * The name before `as`: in this file, or in the other module if `from` is set. `*`: the whole module.
   * `null`: it has no name, for example `export default () => {}`.
   */
  original: string | null;
  /** `value`: any other value. `unknown`: it comes from another module or could not be determined. */
  kind: 'function' | 'class' | 'value' | 'type' | 'enum' | 'namespace' | 'unknown';
  line: number;
  /** Module name of a direct re-export, otherwise `null`. */
  from: string | null;
}

/** Observations for the later classification. They decide nothing. */
export interface StructureFacts {
  /** Functions and methods with a body, also functions without a name. */
  functions: number;
  classes: number;
  /** Interfaces and type aliases. */
  types: number;
  hasJsx: boolean;
  /** For example `use client`. */
  directives: string[];
  /** Names that are called or accessed but not declared in this file, such as `document`. Sorted. */
  globals: string[];
}
