// The interfaces of the technical coordination plan, version 2.3, sections 5.1 to 5.7.
// Not included, because other packages own them: SourceSnapshot, Correction, applyCorrections.
// The functions of section 5.7 are written out in `types.ts`. The rest is copied without changes, so that `types.ts` can prove that nothing agreed was lost.
export type Origin = 'observed' | 'suggested' | 'corrected';
export interface Architecture {
  schemaVersion: 3;
  tiers: { id: string; name: string; order: number }[];
  groups: { id: string; name: string; description: string; isShared: boolean; tierId: string | null; origin: Origin }[];
  components: {
    id: string; name: string; description: string; groupId: string; path: string | null; facts: Record<string, number>;
    kind: 'module' | 'data-source' | 'external-system'; isShared: boolean | null; tierId: string | null;
    groupOrigin: Origin; kindOrigin: Origin; tierOrigin: Origin;
  }[];
  dependencies: { id: string; sourceId: string; targetId: string; evidence: { path: string; line: number; specifier: string }[] }[];
  coverage: Coverage;
}
export type SkipReason = 'too-large' | 'unsupported-type' | 'dependency-folder' | 'build-output' | 'unreadable' | 'limit-reached';
export interface SourceInput {
  files: { path: string; text: string }[];
  skipped: { path: string; kind: 'file' | 'folder'; reason: SkipReason }[];
  withheld: { folder: string; count: number }[];
  listing: 'complete' | 'partial';
}
export interface UnresolvedImport { path: string; line: number; specifier: string; status: 'missing' | 'excluded' | 'unverified'; reason: string }
export interface Coverage {
  complete: boolean; analysedFiles: number; failedFiles: string[]; missing: number; excluded: number; unverified: number;
  affectedComponentIds: string[];
}
export interface SourceAnalysis { architecture: Architecture; externalPackages: string[]; unresolved: UnresolvedImport[]; limitations: string[] }
export type Scope = 'component' | 'group' | 'tier' | 'architecture';
export interface Formula {
  key: string; versionId: string; scope: Scope; kind: 'metric' | 'rule'; name: string; expression: string; enabled: boolean;
  parameters: { name: string; kind: 'weight' | 'threshold' | 'constant'; value: number }[];
  direction: 'higher' | 'lower' | 'target' | 'informational' | 'not-validated';
  bands: { upTo: number | null; label: string }[]; unit: string; decimals: number;
}
export interface Configuration { formulas: Formula[]; headline: string | null }
export interface FormulaError { code: string; message: string; formulaKey: string; start: number; end: number }
export type Outcome = { ok: true; value: number | boolean } | { ok: false; reason: string; causeFormula: string | null };
export interface Result {
  formulaKey: string; versionId: string; scope: Scope; scopeId: string; outcome: Outcome; label: string | null; warnings: string[];
  used: number | null; total: number | null;
}
export interface Finding {
  id: string; ruleKey: string; versionId: string; title: string; question: string; value: number | boolean; range: string;
  componentIds: string[]; dependencyIds: string[]; limitations: string;
}
export interface Analysis { engineVersion: string; measurementVersion: string; errors: FormulaError[]; results: Result[]; findings: Finding[] }
export interface Step { text: string; withNumbers: string; outcome: Outcome; children: Step[] }
