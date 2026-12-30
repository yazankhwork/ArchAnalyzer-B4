import type { Architecture, Component, Dependency, ImportFact } from '@archanalyzer/contracts';

export interface GraphNode {
  component: Component;
  /** The tier of the component, or of its group if the component has none. `null`: neither has one. */
  tierId: string | null;
  isShared: boolean;
  /** Edges that start here: what this component depends on. */
  outgoing: Dependency[];
  /** Edges that end here: what depends on this component. */
  incoming: Dependency[];
}

export interface Graph {
  /** By component ID, in the order of the architecture. Contains also components without edges. */
  nodes: Map<string, GraphNode>;
  /**
   * The imports behind an edge with everything that is known about them: type-only, side effect,
   * and which names are used. Formulas decide later which of them count.
   */
  importsOf(dependency: Dependency): ImportFact[];
}

/**
 * Y6: the architecture as a graph, for the browser and the server. It is calculated again after a
 * correction. Corrections change groups, tiers, kinds and shared marks, but never an edge.
 */
export function createGraph(architecture: Architecture): Graph {
  const groups = new Map(architecture.groups.map((group) => [group.id, group]));
  const nodes = new Map<string, GraphNode>();
  for (const component of architecture.components) {
    const group = groups.get(component.groupId);
    if (nodes.has(component.id)) throw new Error(`The component ${component.id} exists twice`);
    if (!group) throw new Error(`The group ${component.groupId} does not exist`);
    nodes.set(component.id, { component, tierId: component.tierId ?? group.tierId, isShared: component.isShared ?? group.isShared, outgoing: [], incoming: [] });
  }
  for (const dependency of architecture.dependencies) {
    const [source, target] = [nodes.get(dependency.sourceId), nodes.get(dependency.targetId)];
    if (!source || !target) throw new Error(`A component of ${dependency.id} does not exist`);
    source.outgoing.push(dependency);
    target.incoming.push(dependency);
  }
  const facts = new Map<string, ImportFact[]>();
  for (const { path, imports } of architecture.files) {
    for (const fact of imports) {
      const key = `${path} ${keyOf(fact)}`;
      facts.set(key, [...(facts.get(key) ?? []), fact]);
    }
  }
  return {
    nodes,
    importsOf: ({ targetId, evidence }) => {
      const found = [...new Set(evidence.map((e) => `${e.path} ${keyOf(e)}`))].flatMap((key) => facts.get(key) ?? []);
      // An `import type` of a package does not connect to its system, but it can be on the same line.
      return nodes.get(targetId)?.component.path === null ? found.filter((fact) => !fact.typeOnly) : found;
    },
  };
}

/** In one file, the same line and name always lead to the same target. A calculated name has no edge. */
const keyOf = ({ line, specifier }: { line: number; specifier: string | null }): string => `${line} ${specifier ?? ''}`;
