/** The folder of a path. The project root is an empty text. */
export function folderOf(path: string): string {
  const end = withoutSlash(path).lastIndexOf('/');
  return end === -1 ? '' : path.slice(0, end);
}

/** All folders around a path, the nearest first and the root last. */
export function foldersOf(path: string): string[] {
  const folders = [folderOf(path)];
  while (folders.at(-1) !== '') folders.push(folderOf(folders.at(-1) ?? ''));
  return folders;
}

export function join(folder: string, name: string): string {
  return folder === '' ? name : `${withoutSlash(folder)}/${name}`;
}

/** A final `/` means that only a folder is possible. */
export function withoutSlash(path: string): string {
  return path.replace(/\/$/, '');
}

export function isInside(path: string, folder: string): boolean {
  return folder === '' || path.startsWith(`${folder}/`);
}

/** Removes `.` and `..`. Returns `null` if the path leaves the project. A final `/` stays, because it means a folder. */
export function normalise(path: string): string | null {
  const parts: string[] = [];
  for (const part of path.split('/')) {
    if (part === '..' && parts.pop() === undefined) return null;
    if (part !== '' && part !== '.' && part !== '..') parts.push(part);
  }
  const isFolder = /(^|\/)\.{0,2}$/.test(path) && parts.length > 0;
  return parts.join('/') + (isFolder ? '/' : '');
}

/**
 * Finds the entry for a name in settings such as `{ "@/*": …, "@/api": … }`. The exact name wins,
 * then the longest beginning. `star` is the text in the place of `*`.
 */
export function matchPattern(patterns: string[], name: string): { pattern: string; star: string } | null {
  if (patterns.includes(name) && !name.includes('*')) return { pattern: name, star: '' };
  let best: { pattern: string; star: string } | null = null;
  for (const pattern of patterns) {
    const [start = '', end, more] = pattern.split('*');
    if (end === undefined || more !== undefined || name.length < start.length + end.length || !name.startsWith(start) || !name.endsWith(end)) continue;
    if (best === null || start.length > best.pattern.indexOf('*')) best = { pattern, star: name.slice(start.length, name.length - end.length) };
  }
  return best;
}
