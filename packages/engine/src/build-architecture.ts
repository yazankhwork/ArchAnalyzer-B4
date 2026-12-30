import type { Architecture, Component, Dependency, OtherImport, SourceFileFacts } from '@archanalyzer/contracts';
import type { ClassificationResult } from './classification/classify.ts';
import type { ResolvedImport } from './resolution/resolve-imports.ts';

/** The components and everything that connects them. Coverage and facts are added by the caller. */
export type Connections = Pick<Architecture, 'tiers' | 'groups' | 'components' | 'dependencies' | 'otherImports' | 'classifications'>;

/**
 * Y6: one component for each file, also without any dependency, and one directed edge from the
 * importing to the imported component. Every import becomes evidence of an edge or an entry in
 * `otherImports`, so nothing is lost and nothing uncertain becomes an edge between files.
 */
export function buildArchitecture(files: SourceFileFacts[], imports: ResolvedImport[], classification: ClassificationResult, factsOf: (file: SourceFileFacts) => Record<string, number>): Connections {
  const { tiers, groups, classifications, systems } = classification;
  const suggested = { description: '', isShared: null, groupOrigin: 'suggested', kindOrigin: 'suggested', tierOrigin: 'suggested' } as const;
  const classified = new Map(classification.files.map((file) => [file.path, file]));
  const modules = files.map((file): Component => {
    const own = classified.get(file.path);
    if (!own) throw new Error('A file has no classification');
    const name = file.path.slice(file.path.lastIndexOf('/') + 1);
    return { ...suggested, id: own.id, name, groupId: own.groupId, tierId: own.tierId, path: file.path, kind: 'module', facts: factsOf(file) };
  });
  const outside = systems.map(({ id, name, kind, groupId, tierId }): Component => ({ ...suggested, id, name, groupId, tierId, path: null, kind, facts: {} }));

  const systemOf = new Map(systems.flatMap(({ id, packages }) => packages.map((name) => [name, id] as const)));
  const dependencies = new Map<string, Dependency>();
  const connect = (targetId: string, { path, fact }: ResolvedImport) => {
    const sourceId = `component:${path}`;
    const id = dependencyId(sourceId, targetId);
    const edge = dependencies.get(id) ?? { id, sourceId, targetId, evidence: [] };
    edge.evidence.push({ path, line: fact.line, specifier: fact.specifier ?? '', form: fact.form });
    dependencies.set(id, edge);
  };
  const otherImports: OtherImport[] = [];
  for (const item of imports) {
    const { path, fact, target } = item;
    if (target.kind === 'internal') {
      connect(`component:${target.path}`, item);
      continue;
    }
    const isResolved = target.kind !== 'unresolved';
    otherImports.push({ path, line: fact.line, specifier: fact.specifier ?? '', form: fact.form, target: isResolved ? target.kind : target.status, name: isResolved ? target.name : null });
    // A statement that is completely `import type` does not connect the program to a system.
    const system = target.kind === 'external' && !fact.typeOnly ? systemOf.get(target.name) : undefined;
    if (system !== undefined) connect(system, item);
  }
  return { tiers, groups, components: [...modules, ...outside], dependencies: [...dependencies.values()].sort((a, b) => compare(a.sourceId, b.sourceId) || compare(a.targetId, b.targetId)), otherImports, classifications };
}

/** The plain order of JavaScript. It is the same on every computer, unlike `localeCompare`. */
export const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** `>` separates the two ends, so it must not appear inside a path. */
function dependencyId(sourceId: string, targetId: string): string {
  const [from, to] = [sourceId, targetId].map((id) => id.slice('component:'.length).replace(/[%>]/g, encodeURIComponent));
  return `dependency:${from}>${to}`;
}
