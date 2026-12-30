import type { SourceInput } from '@archanalyzer/contracts';
import { folderOf, foldersOf, isInside, join, matchPattern, normalise } from './paths.ts';

/** The parts of one package.json that matter for imports. Scripts and all other parts are ignored. */
export interface PackageSettings {
  folder: string;
  name: string | null;
  version: string | null;
  /** Every declared package with its version text. */
  declared: Map<string, string>;
  workspaces: string[];
  /** Files for an import of the whole folder. `null`: an entry outside of the project. */
  entries: (string | null)[];
  exports: unknown;
  imports: unknown;
}

/** Only a protection against settings that are made to be slow. */
const MAX_ENTRIES = 1000;

/** One entry for each package.json that can be read, by its folder. */
export function readPackages({ settingsFiles }: SourceInput): Map<string, PackageSettings> {
  const packages = new Map<string, PackageSettings>();
  for (const { path, text } of settingsFiles) {
    if (!/(^|\/)package\.json$/.test(path)) continue;
    const json = parse(text);
    if (json === null) continue;
    const folder = folderOf(path);
    const { workspaces } = json;
    packages.set(folder, {
      folder,
      name: textOf(json.name),
      version: textOf(json.version),
      declared: new Map(['peerDependencies', 'optionalDependencies', 'devDependencies', 'dependencies'].flatMap((key) => Object.entries(objectOf(json[key])).map(([name, range]) => [name, textOf(range) ?? '']))),
      workspaces: listOf(Array.isArray(workspaces) ? workspaces : objectOf(workspaces).packages).slice(0, MAX_ENTRIES),
      // `./` names no file, so the usual index file is searched instead.
      entries: listOf([json.main, json.module, json.browser, json.types, json.typings])
        .map((entry) => normalise(join(folder, entry)))
        .filter((entry) => entry === null || entry.replace(/\/$/, '') !== folder),
      exports: json.exports ?? undefined,
      imports: json.imports,
    });
  }
  return packages;
}

/** The package.json files around a file, the nearest first. */
export function packagesAround(path: string, packages: Map<string, PackageSettings>): PackageSettings[] {
  return foldersOf(path).flatMap((folder) => packages.get(folder) ?? []);
}

/** The version text for a package, or `null`. Types for `pg` can be declared as `@types/pg`. */
export function declaredVersion(name: string, around: PackageSettings[]): string | null {
  const types = `@types/${name.replace('@', '').replace('/', '__')}`;
  for (const { declared } of around) {
    const version = declared.get(name) ?? declared.get(types);
    if (version !== undefined) return version;
  }
  return null;
}

/** True if `folder` belongs to the packages that `root` lists in `workspaces`. */
export function isWorkspaceOf(root: PackageSettings, folder: string): boolean {
  if (!isInside(folder, root.folder) || folder === root.folder) return false;
  const parts = folder.slice(root.folder === '' ? 0 : root.folder.length + 1).split('/');
  const matches = (pattern: string) => {
    const wanted = pattern.replace(/^\.\//, '').replace(/\/$/, '').split('/');
    const isDeep = wanted.at(-1) === '**';
    if (isDeep) wanted.pop();
    return (isDeep ? parts.length > wanted.length : parts.length === wanted.length) && wanted.every((part, i) => matchPattern([part], parts[i] ?? '') !== null);
  };
  return root.workspaces.some((p) => !p.startsWith('!') && matches(p)) && !root.workspaces.some((p) => p.startsWith('!') && matches(p.slice(1)));
}

/** True if a version text such as `^1.2.0` surely allows this version. Everything unusual gives `false`. */
export function allowsVersion(range: string, version: string | null): boolean {
  if (range === '*' || range === '') return true;
  if (range.replace(/^[\^~]/, '') === version) return true;
  const wanted = /^([\^~]?)(\d+)\.(\d+)\.(\d+)$/.exec(range);
  const actual = /^(\d+)\.(\d+)\.(\d+)$/.exec(version ?? '');
  if (!wanted || !actual) return false;
  const [major = 0, minor = 0, patch = 0] = wanted.slice(2).map(Number);
  const [a = 0, b = 0, c = 0] = actual.slice(1).map(Number);
  if (a !== major) return false;
  if (wanted[1] === '^' && major > 0) return b > minor || (b === minor && c > patch);
  return wanted[1] !== '' && (major > 0 || minor > 0 || wanted[1] === '~') && b === minor && c > patch;
}

/**
 * All files that `exports` or `imports` name for one import, for every condition such as `types`
 * or `require`. Relative to the package. `null`: this name is not offered.
 */
export function targetsFor(settings: unknown, key: string): string[] | null {
  const byName = objectOf(settings);
  // Among equal beginnings, Node.js takes the longer name.
  const names = Object.keys(byName).sort((a, b) => b.length - a.length);
  if (names.length > MAX_ENTRIES) return null;
  const isByName = names.some((name) => /^[.#]/.test(name));
  const match = isByName ? matchPattern(names, key) : { pattern: '.', star: '' };
  if (match === null || (!isByName && key !== '.')) return null;
  const targets = textsIn(isByName ? byName[match.pattern] : settings).map((target) => target.replaceAll('*', () => match.star));
  return targets.length > 0 ? targets : null;
}

function textsIn(value: unknown): string[] {
  const texts: string[] = [];
  const open = [value]; // a list instead of recursion, because the file can be nested deeply
  for (let next = open.pop(); next !== undefined; next = open.pop()) {
    if (typeof next === 'string') texts.push(next);
    else if (typeof next === 'object' && next !== null) for (const item of Object.values(next)) if (item) open.push(item);
  }
  return texts.reverse();
}

function parse(text: string): Record<string, unknown> | null {
  try {
    const json: unknown = JSON.parse(text.replace(/^\uFEFF/, ''));
    return typeof json === 'object' && json !== null && !Array.isArray(json) ? (json as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function objectOf(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function listOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
}

function textOf(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}
