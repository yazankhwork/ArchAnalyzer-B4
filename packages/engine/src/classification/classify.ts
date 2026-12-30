import type { Classification, ClassificationSignal, Group, SourceFileFacts, Tier } from '@archanalyzer/contracts';
import { countRoles, dependencyEvidence, findNeighbours, folderEvidence, folderOf } from './dependency-evidence.ts';
import { evidenceOf, hasFolderName, type ImportWithTarget } from './evidence.ts';
import { groupOf, type FoundGroup } from './groups.ts';
import { knownSystem, type KnownSystem } from './packages.ts';
import { nameHint } from './names.ts';
import { best, round, score, type Score } from './scoring.ts';
import { TIE_ORDER, TIER_OF, TIERS, WEIGHTS, type Role, type TierId, type Weights } from './settings.ts';
import { sharedMark } from './shared-groups.ts';

export interface ClassifiedFile {
  /** `component:<path>` */
  id: string;
  path: string;
  groupId: string;
  tierId: TierId;
  /** Finer than the tier. The contract has no field for it, so it is only a help for reading the result. */
  role: Role;
}

/** A database or a service outside of the project, recognised by an installed package. */
export interface ClassifiedSystem extends KnownSystem {
  groupId: string;
  tierId: TierId;
  /** Names of the packages, sorted. */
  packages: string[];
}

/** Everything that Y6 needs to build the components of the architecture. All values are suggestions. */
export interface ClassificationResult {
  tiers: Tier[];
  groups: Group[];
  files: ClassifiedFile[];
  systems: ClassifiedSystem[];
  /** The decisions with their evidence. They never change, also if a person corrects a value. */
  classifications: Classification[];
}

/**
 * Y5: suggests a group and a tier for every file. The same input always gives the same result.
 * It never judges the quality of an architecture.
 */
export function classify(files: SourceFileFacts[], imports: ImportWithTarget[], weights: Weights = WEIGHTS): ClassificationResult {
  const found = files.map((file) => groupOf(file.path));
  const decisions = decideTiers(files, imports, weights);
  const classified = files.map(({ path }, i): ClassifiedFile => {
    const { tierId, role } = decisions[i] as Decision;
    return { id: `component:${path}`, path, groupId: (found[i] as FoundGroup).id, tierId, role };
  });
  const groups = classifyGroups(classified, found, imports, weights);
  const systems = findSystems(imports);
  const all = [...groups.map(({ group }) => group), ...systemGroups(systems)].sort((a, b) => (a.id < b.id ? -1 : 1));
  const usedTiers = new Set([...classified, ...systems, ...all].map(({ tierId }) => tierId));
  return {
    tiers: TIERS.filter(({ id }) => usedTiers.has(id)).map((tier) => ({ ...tier })),
    groups: all,
    files: classified,
    systems,
    classifications: [
      ...classified.flatMap(({ id, groupId, tierId }, i): Classification[] => [
        { target: 'component', targetId: id, field: 'groupId', value: groupId, confidence: null, signals: [groupSignal(found[i] as FoundGroup, weights)] },
        { target: 'component', targetId: id, field: 'tierId', value: tierId, confidence: (decisions[i] as Decision).confidence, signals: (decisions[i] as Decision).signals },
      ]),
      ...groups.flatMap(({ classifications }) => classifications),
      ...systems.flatMap((system) => systemDecisions(system, weights)),
      ...systemGroups(systems).flatMap(({ id, tierId, isShared }): Classification[] => [
        { target: 'group', targetId: id, field: 'tierId', value: tierId, confidence: null, signals: [] },
        { target: 'group', targetId: id, field: 'isShared', value: isShared, confidence: null, signals: [] },
      ]),
    ],
  };
}

function groupBy<T>(list: T[], keyOf: (item: T) => string): Map<string, T[]> {
  const result = new Map<string, T[]>();
  for (const item of list) {
    const key = keyOf(item);
    const members = result.get(key);
    if (members) members.push(item);
    else result.set(key, [item]);
  }
  return result;
}

interface Decision {
  tierId: TierId;
  role: Role;
  /** The part of all possible points that this tier has. It is not a probability. */
  confidence: number;
  signals: ClassificationSignal[];
}

function decideTiers(files: SourceFileFacts[], imports: ImportWithTarget[], weights: Weights): Decision[] {
  const importsOf = groupBy(imports, ({ path }) => path);
  const evidence = files.map((file) => evidenceOf(file, importsOf.get(file.path) ?? []));
  const first = new Map(files.map(({ path }, i) => [path, evidence[i]?.every((e) => e.isGeneral) ? undefined : clearRole(score(evidence[i] ?? [], weights))]));
  const neighbours = findNeighbours(files, imports);
  const roleOf = (path: string) => first.get(path);
  const inFolder = new Map([...groupBy(files.map(({ path }) => path), folderOf)].map(([folder, paths]) => [folder, countRoles(paths, roleOf)]));
  /** Without tests, because they are often next to the code. A file that this file uses already counts in the signal `dependencies`. */
  const siblings = (path: string): Map<Role, number> => {
    if (hasFolderName(path)) return new Map();
    const folder = folderOf(path);
    const { uses, passesOn } = neighbours.get(path) ?? { uses: [], passesOn: [] };
    const without = countRoles([...new Set([path, ...uses, ...passesOn])].filter((other) => folderOf(other) === folder), roleOf);
    const left = [...(inFolder.get(folder) ?? [])].map(([role, count]): [Role, number] => [role, count - (without.get(role) ?? 0)]);
    return new Map(left.filter(([role, count]) => role !== 'test' && count > 0));
  };
  const scores = files.map(({ path }, i) =>
    score([...(evidence[i] ?? []), ...folderEvidence(siblings(path)), ...dependencyEvidence(path, neighbours, roleOf)], weights));
  const around = countAround(files, scores);
  return files.map(({ path }, i) => {
    const { tiers, roles, signals } = scores[i] as Score;
    const highest = best(tiers);
    const { tierId, reason } = highest.length === 1 ? { tierId: highest[0] as TierId, reason: null } : breakTie(highest, path, around);
    const role = roleIn(tierId, roles);
    const extra = reason === null ? [] : [{ signal: 'tie-break', description: reason, supports: tierId, weight: 0 }];
    return { tierId, role, confidence: tiers[tierId], signals: [...signals, ...extra] };
  });
}

function clearRole({ tiers, roles }: Score): Role | undefined {
  const [tierId, another] = best(tiers);
  return tierId === undefined || another !== undefined ? undefined : roleIn(tierId, roles);
}

/** The strongest role of the tier. Without any evidence, the first role of the tier. */
function roleIn(tierId: TierId, roles: Score['roles']): Role {
  const candidates = (Object.keys(TIER_OF) as Role[]).filter((role) => TIER_OF[role] === tierId);
  return candidates.reduce((a, b) => ((roles[b] ?? 0) > (roles[a] ?? 0) ? b : a));
}

type Counts = Partial<Record<TierId, number>>;

/** For every folder: how many files in it, also in deeper folders, clearly belong to each tier. */
function countAround(files: SourceFileFacts[], scores: Score[]): Map<string, Counts> {
  const result = new Map<string, Counts>();
  files.forEach(({ path }, i) => {
    const [tierId, another] = best((scores[i] as Score).tiers);
    if (tierId === undefined || another !== undefined) return;
    for (const folder of foldersAround(path)) {
      const counts = result.get(folder) ?? {};
      counts[tierId] = (counts[tierId] ?? 0) + 1;
      result.set(folder, counts);
    }
  });
  return result;
}

/** The nearest folder first, the project itself last. */
function foldersAround(path: string): string[] {
  const parts = path.split('/').slice(0, -1);
  return Array.from({ length: parts.length + 1 }, (_, i) => parts.slice(0, parts.length - i).join('/'));
}

/** Equal scores: the files in the nearest folder decide, then the next folder, and at last a fixed order. */
function breakTie(tied: TierId[], path: string, around: Map<string, Counts>): { tierId: TierId; reason: string } {
  const why = tied.length === TIERS.length ? 'No signal says anything' : 'Several tiers have the same score';
  let left = tied;
  for (const folder of foldersAround(path)) {
    const counts = around.get(folder) ?? {};
    left = best(Object.fromEntries(left.map((id) => [id, counts[id] ?? 0])) as Record<TierId, number>);
    if (left.length === 1) return { tierId: left[0] as TierId, reason: `${why}. Of these tiers, this one has the most clear files in ${folder === '' ? 'the project' : `the folder "${folder}"`}` };
  }
  return { tierId: TIE_ORDER.find((id) => left.includes(id)) as TierId, reason: `${why}, and the files around do not decide. The fixed order decides` };
}

function groupSignal({ id, folder }: FoundGroup, weights: Weights): ClassificationSignal {
  return { signal: 'directory', description: folder === '' ? 'It is directly in the project folder' : `It is in the folder "${folder}"`, supports: id, weight: weights.directory };
}

/**
 * The tier of a group is the tier of most of its files. Tests next to the code do not count, but in
 * a folder for tests they do.
 */
function classifyGroups(files: ClassifiedFile[], found: FoundGroup[], imports: ImportWithTarget[], weights: Weights): { group: Group; classifications: Classification[] }[] {
  const byId = new Map<string, FoundGroup>();
  for (const group of found) {
    // `shared` and `src/shared` form one group. The order of the files must not decide which folder is named.
    const other = byId.get(group.id);
    if (!other || group.folder < other.folder) byId.set(group.id, group);
  }
  const members = groupBy(files, ({ groupId }) => groupId);
  const isTest = new Map(files.map(({ path, role }) => [path, role === 'test']));
  const groupOfPath = new Map(files.map(({ path, groupId }) => [path, groupId]));
  const users = new Map<string, Set<string>>();
  for (const { path, target } of imports) {
    const from = groupOfPath.get(path);
    const to = target.kind === 'internal' ? groupOfPath.get(target.path) : undefined;
    if (from === undefined || to === undefined || from === to || isTest.get(path)) continue;
    users.set(to, (users.get(to) ?? new Set()).add(from));
  }
  const withCode = new Set([...members].filter(([, list]) => list.some(({ role }) => role !== 'test')).map(([id]) => id));

  return [...members].map(([id, list]) => {
    const group = byId.get(id) as FoundGroup;
    const code = list.filter(({ role }) => role !== 'test');
    const counted = code.length === 0 || nameHint(group.folder.split('/').at(-1) ?? '')?.hint.test ? list : code;
    const counts: Counts = {};
    for (const { tierId } of counted) counts[tierId] = (counts[tierId] ?? 0) + 1;
    const highest = best(counts);
    const tierId = TIE_ORDER.find((tier) => highest.includes(tier)) as TierId;
    const tie = highest.length === 1 ? [] : [{ signal: 'tie-break', description: 'Several tiers have the same number of files. The fixed order decides', supports: tierId, weight: 0 }];
    const signals = TIERS.flatMap((tier) => {
      const count = counts[tier.id];
      return count === undefined ? [] : [{ signal: 'files-of-group', description: `${count} of ${counted.length} files belong to this tier`, supports: tier.id, weight: round(count / counted.length) }];
    });
    const shared = sharedMark(group, users.get(id)?.size ?? 0, withCode.size - (withCode.has(id) ? 1 : 0), weights);
    return {
      group: { id, name: group.name, description: '', isShared: shared.value, tierId, origin: 'suggested' as const },
      classifications: [
        { target: 'group' as const, targetId: id, field: 'tierId' as const, value: tierId, confidence: round((counts[tierId] ?? 0) / counted.length), signals: [...signals, ...tie] },
        { target: 'group' as const, targetId: id, field: 'isShared' as const, value: shared.value, confidence: shared.confidence, signals: shared.signals },
      ],
    };
  });
}

/** No folder can have such an ID, because a path never starts with `/`. */
const SYSTEM_GROUPS = {
  'data-source': { id: 'group:/data-sources', name: 'Data sources' },
  'external-system': { id: 'group:/external-systems', name: 'External systems' },
};

/** Only packages that are certainly installed packages. Types alone do not connect to anything. */
function findSystems(imports: ImportWithTarget[]): ClassifiedSystem[] {
  const result = new Map<string, ClassifiedSystem>();
  for (const { fact, target } of imports) {
    const known = target.kind === 'external' && !fact.typeOnly ? knownSystem(target.name) : undefined;
    if (!known || target.kind !== 'external') continue;
    const entry = result.get(known.id) ?? { ...known, groupId: SYSTEM_GROUPS[known.kind].id, tierId: 'tier:data', packages: [] };
    if (!entry.packages.includes(target.name)) entry.packages.push(target.name);
    entry.packages.sort();
    result.set(known.id, entry);
  }
  return [...result.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
}

/** The package decides everything, so there is nothing to compare and no confidence. */
function systemDecisions({ id, kind, name, packages, groupId, tierId }: ClassifiedSystem, weights: Weights): Classification[] {
  const description = `The package ${packages.map((p) => `"${p}"`).join(', ')} connects to ${name}`;
  return ([['kind', kind], ['groupId', groupId], ['tierId', tierId]] as const).map(([field, value]) => ({
    target: 'component', targetId: id, field, value, confidence: null, signals: [{ signal: 'imports', description, supports: value, weight: weights.imports }],
  }));
}

function systemGroups(systems: ClassifiedSystem[]): Group[] {
  const kinds = new Set(systems.map(({ kind }) => kind));
  return [...kinds].map((kind) => ({ ...SYSTEM_GROUPS[kind], description: '', isShared: false, tierId: 'tier:data', origin: 'suggested' }));
}
