import { isSharedName } from './names.ts';

/** Folders that only hold other groups. */
const CONTAINERS = new Set(['features', 'modules', 'domains', 'contexts']);
const PACKAGE_FOLDERS = new Set(['apps', 'packages']);

export interface FoundGroup {
  id: string;
  name: string;
  /** The folder that decides. An empty text is the project itself. */
  folder: string;
}

/**
 * The first folder with a meaning: `src/features/auth/view.ts` belongs to `auth`, and
 * `apps/api/src/db/pool.ts` to `apps/api/db`. Files directly in `src` or in the root form the group `app`.
 *
 * Only the path decides. So the group of a file stays the same if other files change.
 */
export function groupOf(path: string): FoundGroup {
  const folders = path.split('/').slice(0, -1);
  const source = folders.indexOf('src');
  // `apps/api` and `anything/src` are packages of their own.
  const inPackage = PACKAGE_FOLDERS.has(folders[0] ?? '') && folders.length > 1 ? 2 : 0;
  const packageLength = source > 0 && source <= 3 ? source : inPackage;
  let next = packageLength;
  if (folders[next] === 'src') next += 1;
  if (CONTAINERS.has(folders[next] ?? '') && folders.length > next + 1) next += 1;
  const own = folders.slice(0, Math.min(next + 1, folders.length));
  const parts = own.length > next || packageLength > 0 ? own.filter((part) => part !== 'src') : [];
  const last = parts.at(-1);
  return { id: `group:${parts.join('/') || 'app'}`, name: readable(last ?? 'app'), folder: own.join('/') };
}

function readable(folder: string): string {
  const text = folder.replace(/[-_.]+/g, ' ').trim() || folder;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export const hasSharedName = ({ folder }: FoundGroup): boolean => folder.split('/').some(isSharedName);
