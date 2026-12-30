import type { ImportFact, SourceFileFacts, SourceInput, UnresolvedImport } from '@archanalyzer/contracts';
import { builtInName } from './built-in-modules.ts';
import { allowsVersion, declaredVersion, isWorkspaceOf, packagesAround, readPackages, targetsFor, type PackageSettings } from './package-settings.ts';
import { folderOf, foldersOf, isInside, join, matchPattern, normalise } from './paths.ts';
import { createProjectFiles, type ProjectFiles } from './project-files.ts';
import { GENERATED, MISSING, OUTSIDE, SEVERAL, unverified, type Place, type Target, type Via } from './targets.ts';
import { readTypeScriptSettings, type SettingsFor, type TypeScriptSettings } from './typescript-settings.ts';

export type { Target } from './targets.ts';

export interface ResolvedImport {
  /** The file that contains the import. */
  path: string;
  /** Unchanged from the parser: line, form, type-only, imported names and their usage. */
  fact: ImportFact;
  target: Target;
}

export interface Resolution {
  /** Exactly one entry for each import, also if no imported name is used. In the order of the files and lines. */
  imports: ResolvedImport[];
  /** For `SourceAnalysis`. Sorted, each name once. Built-in modules are not packages. */
  externalPackages: string[];
  /** For `SourceAnalysis`. */
  unresolved: UnresolvedImport[];
}

/** Everything that is known about the project. */
interface Project {
  files: ProjectFiles;
  packages: Map<string, PackageSettings>;
  settingsFor: SettingsFor;
}

/** Y3 and Y4: finds the target of every import. It uses only its two arguments and never reads a disk or a network. */
export function resolveImports(input: SourceInput, files: SourceFileFacts[]): Resolution {
  const packages = readPackages(input);
  const projectFiles = createProjectFiles(input, packages);
  const project: Project = { files: projectFiles, packages, settingsFor: readTypeScriptSettings(input, projectFiles.isListed) };
  const imports = files.flatMap(({ path, imports: facts }) => {
    if (facts.length === 0) return [];
    const importer: Importer = { path, settings: project.settingsFor(path), around: packagesAround(path, packages) };
    return facts.map((fact) => ({ path, fact, target: resolveTarget(fact.specifier, importer, project) }));
  });
  return {
    imports,
    externalPackages: [...new Set(imports.flatMap(({ target }) => (target.kind === 'external' ? target.name : [])))].sort(),
    unresolved: imports.flatMap(({ path, fact, target }) =>
      target.kind === 'unresolved' ? { path, line: fact.line, specifier: fact.specifier ?? '', status: target.status, reason: target.reason } : [],
    ),
  };
}

/** The importing file with the settings that apply to it. */
interface Importer {
  path: string;
  settings: TypeScriptSettings[];
  around: PackageSettings[];
}

/** Decides by the first characters of the name what kind of target it can be. */
function resolveTarget(specifier: string | null, importer: Importer, project: Project): Target {
  if (specifier === null) return unverified('The name is calculated while the program runs');
  if (/^https?:\/\/./i.test(specifier)) return { kind: 'external', name: specifier };
  if (/[\\!]/.test(specifier)) return NOT_SUPPORTED;
  if (/^\.\.?(\/|$)/.test(specifier)) {
    const base = normalise(join(folderOf(importer.path), specifier));
    if (base === null) return OUTSIDE;
    const target = found(project.files.lookUp(base), 'relative');
    const isOutput = importer.settings.some(({ outDir }) => outDir && isInside(base, outDir));
    return target === MISSING && isOutput ? GENERATED : checkOtherPlaces(target, importer);
  }
  return checkOtherPlaces(resolveName(specifier, importer, project), importer);
}

function checkOtherPlaces(target: Target, { settings }: Importer): Target {
  return target === MISSING && settings.some((s) => s.hasOtherPlaces) ? unverified('Project settings such as rootDirs can lead to another place') : target;
}

const NOT_SUPPORTED = unverified('This form of import is not supported yet');

function found(place: Place, via: Via, workspacePackage?: string): Target {
  return place.kind === 'internal' ? { ...place, via, ...(workspacePackage !== undefined && { workspacePackage }) } : place;
}

/** `pg` for `pg/lib/client`, and `@scope/name` for `@scope/name/part`. */
const PACKAGE_NAME = /^(?:@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*(?=\/|$)/i;

/**
 * A name without a dot at the start. The order: alias, module of Node.js, package of the project,
 * declared package. If nothing explains the name, it stays unverified.
 */
function resolveName(specifier: string, importer: Importer, project: Project): Target {
  const builtIn = builtInName(specifier);
  if (builtIn !== null && specifier.startsWith('node:')) return { kind: 'built-in', name: builtIn };
  const problem = importer.settings.find((s) => s.problem !== null)?.problem ?? null;

  const alias = resolveAlias(specifier, importer.settings, project.files);
  if (alias?.isExplicit && alias.target !== MISSING) return alias.target;
  if (specifier.startsWith('#')) return resolvePackageImport(specifier, importer, project) ?? alias?.target ?? NOT_SUPPORTED;

  const name = specifier.includes(':') ? undefined : PACKAGE_NAME.exec(specifier)?.[0];
  if (name === undefined) return problem !== null ? unverified(problem) : (alias?.target ?? (importer.settings.length > 0 && !specifier.includes(':') ? unverified('No project setting explains this name') : NOT_SUPPORTED));

  const version = declaredVersion(name, importer.around);
  const workspace = resolveWorkspace(name, specifier, version, importer, project);
  if (alias && alias.target !== MISSING) {
    // `baseUrl` leads to a file, but a tool that does not read this setting takes the package.
    if (builtIn === null && version === null && workspace === null) return alias.target;
    if (alias.hasFile) return unverified('It can be a package or a file of the project, because both exist');
  }
  if (builtIn !== null) {
    const isClear = importer.settings.length > 0 && problem === null;
    return isClear || !canBeProjectFile(specifier, importer.path, project.files) ? { kind: 'built-in', name: builtIn } : DEPENDS_ON_SETTINGS;
  }
  if (workspace !== null) return workspace;
  if (version !== null) return { kind: 'external', name };
  if (problem !== null) return unverified(problem);
  if (alias) return alias.target;
  return resolveUndeclared(specifier, name, importer, project);
}

const DEPENDS_ON_SETTINGS = unverified('It can be a package or a file of the project, depending on project settings');

/**
 * `paths` and `baseUrl` of TypeScript. `null`: they do not say anything about this name.
 * `isExplicit`: an alias such as `@/*` names it. `baseUrl` and the alias `*` apply to every name.
 * `hasFile`: the project has a file at one of the places.
 */
function resolveAlias(specifier: string, settings: TypeScriptSettings[], files: ProjectFiles): { target: Target; isExplicit: boolean; hasFile: boolean } | null {
  const answers = settings.flatMap(({ paths, baseUrl }) => {
    const match = matchPattern([...paths.keys()], specifier);
    const isExplicit = match !== null && match.pattern !== '*';
    if (match === null && baseUrl === null) return [];
    const places = match === null ? [join(baseUrl ?? '', specifier)] : (paths.get(match.pattern) ?? []).map((p) => p?.replace('*', () => match.star) ?? null);
    const hasFile = places.some((place) => place !== null && files.matches(place).length > 0);
    const target = firstPlace(places, isExplicit || hasFile, specifier.includes('/'), files);
    return target === null ? [] : [{ target: target === MISSING ? MISSING : found(target, match === null ? 'base-url' : 'alias'), isExplicit, hasFile }];
  });
  const [first, another] = [...new Map(answers.map((a) => [JSON.stringify(a.target), a])).values()];
  if (first === undefined) return null;
  return another ? { target: unverified('Several project settings give different answers'), isExplicit: answers.some((a) => a.isExplicit), hasFile: answers.some((a) => a.hasFile) } : first;
}

/** TypeScript takes the first place with a file. An uncertain place before it makes the answer uncertain. */
function firstPlace(places: (string | null)[], isMeant: boolean, hasFolder: boolean, files: ProjectFiles): Place | null {
  let result: Place | null = null;
  for (const [i, written] of places.entries()) {
    if (written === null) return OUTSIDE;
    if (/(^|\/)node_modules\//.test(written)) return null; // the setting points to an installed package
    const place = normalise(written);
    if (place === null) return OUTSIDE;
    // With `baseUrl`, every package comes along here. Without a listed file, only a clear hint counts.
    if (!isMeant && (!hasFolder || files.findHint(place) === null)) continue;
    const answer = files.lookUp(place);
    // TypeScript does not find `a.json` for `a`, so it continues with the next place. Other tools stop here.
    const isUnusual = answer.kind === 'internal' && answer.path !== place && !/\.[jt]sx?$/.test(answer.path);
    if (isUnusual && places.slice(i + 1).some((p) => p !== null && files.matches(p).length > 0)) return SEVERAL;
    if (answer.kind === 'internal' || answer.status !== 'missing') return answer;
    result = MISSING;
  }
  return result;
}

/** A name with `#`: the nearest package.json lists it under `imports`. */
function resolvePackageImport(specifier: string, { around: [own] }: Importer, { files }: Project): Target | null {
  const targets = own ? targetsFor(own.imports, specifier) : null;
  if (!own || targets === null || targets.some((target) => !target.startsWith('./'))) return null;
  return found(files.lookUpEntries(own.folder, targets.map((target) => normalise(join(own.folder, target)))), 'package-imports');
}

/** `null`: no package folder of the project is meant. */
function resolveWorkspace(name: string, specifier: string, version: string | null, importer: Importer, project: Project): Target | null {
  const [, path] = /^(?:file|link|portal):(.*)$/.exec(version ?? '') ?? [];
  if (path !== undefined) return resolveLinkedFolder(path, name, specifier, importer, project);
  // `@shop/orders` is often in a folder `orders` or `shop-orders`.
  const usualFolders = [name.replace(/^.*\//, ''), name.replace('@', '').replace('/', '-')];
  const named = [...project.packages.values()].filter((p) => p.name === name);
  if (named.length === 0) {
    if (project.files.hasUnreadPackage(usualFolders)) return unverified('It can be an installed package or a package folder of the project');
    return version?.startsWith('workspace:') ? unverified('The package folder of the project was not found') : null;
  }
  const own = named.find((p) => p === importer.around[0]);
  if (own) return own.exports === undefined ? unverified('The package imports itself without offering entries') : lookUpPackage(own, name, specifier, project);

  const connected = version?.startsWith('workspace:') ? named : named.filter((p) => isConnected(p, name, importer));
  const [target, another] = connected;
  if (another) return unverified('Several package folders have this name');
  if (target === undefined) return version !== null && !named.some((p) => canBeConnected(p, project)) ? null : unverified('A package folder of the project has this name, but no setting connects it');
  if (version !== null && !version.startsWith('workspace:') && !allowsVersion(version, target.version)) return unverified('A package folder has this name, but another version may be installed');
  return lookUpPackage(target, name, specifier, project);
}

/** True if one package.json lists both the target and the package of the importing file in `workspaces`. */
function isConnected(target: PackageSettings, name: string, { around }: Importer): boolean {
  const importing = around.find((p) => p.declared.has(name)) ?? around.find((p) => p.name !== null) ?? around[0];
  return around.some((root) => isWorkspaceOf(root, target.folder) && (importing === root || (importing !== undefined && isWorkspaceOf(root, importing.folder))));
}

/** True if the folder is connected for other packages, or if another tool lists its packages in a file that is not read. */
function canBeConnected({ folder }: PackageSettings, { files, packages }: Project): boolean {
  return foldersOf(join(folder, 'x')).some((around) => {
    const root = packages.get(around);
    return (root !== undefined && isWorkspaceOf(root, folder)) || ['pnpm-workspace.yaml', 'lerna.json', 'rush.json'].some((file) => files.isListed(join(around, file)));
  });
}

/** A dependency such as `"file:../shared"`. The path starts at the package.json that declares it. */
function resolveLinkedFolder(path: string, name: string, specifier: string, importer: Importer, project: Project): Target | null {
  if (/\.(tgz|tar\.gz|tar)$/.test(path)) return null;
  const declaring = importer.around.find((p) => p.declared.has(name));
  const folder = path.startsWith('/') ? null : normalise(join(declaring?.folder ?? '', path));
  if (folder === null) return OUTSIDE;
  const linked = project.packages.get(folder.replace(/\/$/, ''));
  return linked ? lookUpPackage(linked, name, specifier, project) : unverified('The linked folder has no package.json that could be read');
}

/** The file behind `name` or `name/part` in a package folder of the project. */
function lookUpPackage(own: PackageSettings, name: string, specifier: string, { files, settingsFor }: Project): Target {
  const part = specifier.slice(name.length + 1);
  const inFolder = (path: string) => normalise(join(own.folder, path));
  const settings = settingsFor(join(own.folder, 'x'));
  if (own.exports === undefined && part !== '') {
    const place = inFolder(part);
    return place === null || !isInside(place, own.folder) ? OUTSIDE : found(files.lookUp(sourceOf(place, settings, files)), 'workspace', name);
  }
  const offered = own.exports === undefined ? null : targetsFor(own.exports, part === '' ? '.' : `./${part}`);
  if (own.exports !== undefined && offered === null) return unverified('The package does not offer this entry');
  const entries = offered?.map((target) => (target.startsWith('./') ? inFolder(target) : null)) ?? own.entries;
  if (entries.length === 0) return found(files.lookUp(join(own.folder, '')), 'workspace', name);
  return found(files.lookUpEntries(own.folder, entries.map((entry) => entry && sourceOf(entry, settings, files))), 'workspace', name);
}

/** `packages/a/dist/index.js` gives `packages/a/src/index.js` if TypeScript builds `src` into `dist`. */
function sourceOf(entry: string, settings: TypeScriptSettings[], files: ProjectFiles): string {
  const { outDir, rootDir } = settings.find((s) => s.outDir && isInside(entry, s.outDir)) ?? {};
  if (!outDir || typeof rootDir !== 'string' || files.matches(entry).length > 0) return entry;
  const source = join(rootDir, entry.slice(outDir.length + 1)).replace(/\.d\.([mc]?)ts$/, '.$1js');
  return files.lookUp(source).kind === 'internal' ? source : entry;
}

/** No setting explains the name. It is only a package if nothing speaks against it. */
function resolveUndeclared(specifier: string, name: string, importer: Importer, { files, packages }: Project): Target {
  if (canBeProjectFile(specifier.replace(/^@/, ''), importer.path, files)) return DEPENDS_ON_SETTINGS;
  const unread = foldersOf(importer.path).find((folder) => files.isListed(join(folder, 'package.json')) && !packages.has(folder));
  if (unread !== undefined) return unverified(`${join(unread, 'package.json')} could not be read`);
  if (importer.around.length > 0) return unverified('No package.json declares this package');
  // Without any package.json, a usual name is all that is known.
  return { kind: 'external', name };
}

/**
 * Only for names that no setting explains: a file at a usual place makes them uncertain, because
 * settings of other tools are not read. The usual places are `src` and all folders around the
 * importing file.
 *
 * A name with one part, such as `redis`, is mostly a package. So a file next to the importing
 * file says nothing, and hints are not used: `.env` in the root would make every package uncertain.
 */
function canBeProjectFile(name: string, importer: string, files: ProjectFiles): boolean {
  const own = folderOf(importer);
  const onePart = !name.includes('/');
  return ['src', ...foldersOf(importer)]
    .filter((folder) => !onePart || folder !== own || folder === '' || /(^|\/)src$/.test(folder))
    .some((folder) => {
      const matches = files.matches(join(folder, name));
      return matches.length > 0 ? matches.some((path) => path !== importer) : !onePart && files.findHint(join(folder, name)) !== null;
    });
}
