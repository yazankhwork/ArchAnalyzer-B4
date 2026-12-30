import type { Classification } from './classification.ts';
import type { SourceFileFacts } from './source-facts.ts';
import type { Coverage, UnresolvedStatus } from './source.ts';

/**
 * - `observed`: a fact from the source code.
 * - `suggested`: decided by the engine and possibly wrong.
 * - `corrected`: changed by a person.
 */
export type Origin = 'observed' | 'suggested' | 'corrected';

export type ComponentKind = 'module' | 'data-source' | 'external-system';

export interface Tier {
  id: string;
  name: string;
  order: number;
}

export interface Group {
  id: string;
  name: string;
  description: string;
  isShared: boolean;
  /** `null`: no tier is known. */
  tierId: string | null;
  origin: Origin;
}

export interface Component {
  /**
   * Stable: the same path gives the same ID in every import. `component:<path>` for a file, and
   * `component:/<name>` without an own file, which no path can have.
   */
  id: string;
  name: string;
  description: string;
  groupId: string;
  /** `null` for a component without an own file, such as a database. */
  path: string | null;
  kind: ComponentKind;
  /** `null`: the same as its group. */
  isShared: boolean | null;
  /** `null`: the same as its group. */
  tierId: string | null;
  groupOrigin: Origin;
  kindOrigin: Origin;
  tierOrigin: Origin;
  /**
   * Numbers taken from the source text, which is deleted after the analysis.
   * A fact that could not be determined is left out. It is never written as 0.
   *
   * `lines_total`, `lines_code`, `lines_comment`, `lines_blank`: see `LineCounts`.
   * `imports_total`, `exports_total`: entries in `SourceFileFacts`, only if they are known completely.
   */
  facts: Record<string, number>;
}

/** Proposed addition P1: how the code refers to the other file. A side-effect import takes no names. */
export type ImportForm = 'import' | 'side-effect-import' | 'type-import' | 're-export' | 'dynamic-import' | 'require';

export interface DependencyEvidence {
  path: string;
  /** First line is 1. */
  line: number;
  specifier: string;
  /** Proposed addition P1: cannot be recovered after the source text is deleted. */
  form: ImportForm;
}

/**
 * Proposed addition P13: an import that does not lead to one certain file of the project.
 * Together with the evidence of the dependencies between files, every import is listed exactly once.
 */
export interface OtherImport {
  path: string;
  /** First line is 1. */
  line: number;
  /** Empty if the name is calculated while the program runs. */
  specifier: string;
  form: ImportForm;
  /**
   * - `external`: an installed package or a web address. If it connects to a known system such as
   *   a database, there is also a dependency on the component of this system.
   * - `built-in`: a module of Node.js.
   * - Otherwise the target is unknown, see `UnresolvedStatus`. It is never a dependency.
   */
  target: 'external' | 'built-in' | UnresolvedStatus;
  /** Name of the package or module, for example `pg` for `pg/lib/client`. `null` if the target is unknown. */
  name: string | null;
}

/**
 * One directed edge: `sourceId` depends on `targetId`. There is at most one edge
 * for each direction. Repeated imports are additional evidence, not additional edges.
 * A file that imports itself has an edge to itself.
 *
 * Unused and type-only imports are edges too. The evidence leads to the `ImportFact` in
 * `Architecture.files` with the same path, line, specifier and form, which says how the import is used.
 * An `import type` of a package does not connect to its system, so leave out `typeOnly` facts there.
 */
export interface Dependency {
  id: string;
  sourceId: string;
  targetId: string;
  evidence: DependencyEvidence[];
}

export interface Architecture {
  schemaVersion: 3;
  tiers: Tier[];
  groups: Group[];
  components: Component[];
  dependencies: Dependency[];
  /** Proposed addition P13: in the order of the files and lines. Corrections never change it. */
  otherImports: OtherImport[];
  coverage: Coverage;
  /** Proposed addition P10: one entry for each component with a path, sorted by path. Corrections never change it. */
  files: SourceFileFacts[];
  /** Proposed addition P10: version of the rules that created `files`. If it is old, only a new import can update them. */
  factsVersion: string;
  /** Proposed addition P2: why the engine suggested a group, tier, kind or shared mark. */
  classifications: Classification[];
}
