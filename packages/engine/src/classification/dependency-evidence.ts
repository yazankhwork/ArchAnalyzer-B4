import type { SourceFileFacts } from '@archanalyzer/contracts';
import type { ImportWithTarget } from './evidence.ts';
import type { Evidence, Hint, Role } from './settings.ts';

export const folderOf = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf('/')));

/** The dependencies between the files of the project. It is not the dependency graph of the architecture. */
export interface Neighbours {
  /** Targets of imports that exist while the program runs. */
  uses: Set<string>;
  /** Files that this file only passes on. */
  passesOn: Set<string>;
  usedBy: Set<string>;
}

export function findNeighbours(files: SourceFileFacts[], imports: ImportWithTarget[]): Map<string, Neighbours> {
  const result = new Map(files.map(({ path }): [string, Neighbours] => [path, { uses: new Set(), passesOn: new Set(), usedBy: new Set() }]));
  for (const { path, fact, target } of imports) {
    if (target.kind !== 'internal' || target.path === path) continue;
    const own = result.get(path);
    if (fact.form === 're-export') own?.passesOn.add(target.path);
    else if (!fact.typeOnly) own?.uses.add(target.path);
    result.get(target.path)?.usedBy.add(path);
  }
  return result;
}

/** What the use of another file says about a file. Whether a dependency is allowed plays no role. */
const USES: Partial<Record<Role, { hint: Hint; what: string }>> = {
  view: { hint: { view: 0.7 }, what: 'views' },
  endpoint: { hint: { entry: 0.8 }, what: 'routes or commands' },
  'data-access': { hint: { service: 0.4 }, what: 'data access' },
};

/** Data access in the same folder: this file is probably a part of it, and not logic that needs data. */
const SAME_PLACE: Hint = { 'data-access': 0.6 };

const MANY_USERS = 3;

/**
 * `roleOf` is the first result, which does not contain this signal. So a file never confirms
 * itself through its neighbours, and one calculation is enough.
 */
export function dependencyEvidence(path: string, neighbours: Map<string, Neighbours>, roleOf: (path: string) => Role | undefined): Evidence[] {
  const own = neighbours.get(path);
  if (!own) return [];
  const result: Evidence[] = [];
  const say = (role: Role, strength: number, reason: string) => result.push({ signal: 'dependencies', role, strength, reason });

  if (own.passesOn.size > 0 && own.uses.size === 0) {
    for (const [role, count] of countRoles(own.passesOn, roleOf)) say(role, count / own.passesOn.size, `It passes on files with the role "${role}"`);
    return result;
  }
  const folder = folderOf(path);
  const isNear = (other: string) => folderOf(other) === folder && roleOf(other) === 'data-access';
  const use = (paths: string[], place: string, near?: Hint) => {
    for (const [role, count] of countRoles(paths, roleOf)) {
      const { hint, what } = USES[role] ?? {};
      for (const [to, strength] of Object.entries(hint && (near ?? hint) || {})) say(to as Role, (strength * count) / own.uses.size, `It uses ${what}${place} (${count} of ${own.uses.size} files)`);
    }
  };
  use([...own.uses].filter((other) => !isNear(other)), '');
  use([...own.uses].filter(isNear), ' in its own folder', SAME_PLACE);
  const users = [...own.usedBy].filter((user) => roleOf(user) !== 'test');
  const folders = new Set(users.map(folderOf));
  if (users.length === 0 && own.uses.size > 0 && roleOf(path) !== 'test') say('entry', 0.5, 'It uses other files, and no file except tests uses it');
  if (own.uses.size === 0 && users.length >= MANY_USERS && folders.size > 1) {
    const reason = `It needs no other file while it runs, and ${users.length} files in several folders use it`;
    say('utility', 0.4, reason);
    say('model', 0.3, reason);
  }
  return result;
}

/**
 * If the name of the folder says nothing, the other files in it do. `roles` contains only files
 * whose role is known without their neighbours. The `+ 1` makes one single file say less than many.
 */
export function folderEvidence(roles: Map<Role, number>): Evidence[] {
  const total = [...roles.values()].reduce((sum, count) => sum + count, 0);
  return [...roles].map(([role, count]) => ({
    signal: 'directory', role, strength: (SAME_FOLDER * count) / (total + 1), reason: `${count} of ${total} other files with a clear role in this folder are of this kind`,
  }));
}

const SAME_FOLDER = 0.6;

export function countRoles(paths: Iterable<string>, roleOf: (path: string) => Role | undefined): Map<Role, number> {
  const counts = new Map<Role, number>();
  for (const path of paths) {
    const role = roleOf(path);
    if (role) counts.set(role, (counts.get(role) ?? 0) + 1);
  }
  return counts;
}
