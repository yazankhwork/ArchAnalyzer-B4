import type { ImportFact, SkipReason, SourceFileFacts, SourceInput, UnresolvedImport, UnresolvedStatus } from '@archanalyzer/contracts';
import { builtInName } from './built-in-modules.ts';
import { createProjectFiles, foldersOf, folderOf, join, type ProjectFiles } from './project-files.ts';

export type Target =
  /** A file in `SourceInput.files`. */
  | { kind: 'internal'; path: string }
  /** Code from outside: the name of an installed package, or the address of a web import. */
  | { kind: 'external'; name: string }
  /** Part of Node.js, without `node:`. */
  | { kind: 'built-in'; name: string }
  | { kind: 'unresolved'; status: UnresolvedStatus; reason: string };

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

/** Y3: finds the target of every import. It uses only its two arguments and never reads a disk or a network. */
export function resolveImports(input: SourceInput, files: SourceFileFacts[]): Resolution {
  const project = createProjectFiles(input);
  const imports = files.flatMap(({ path, imports: facts }) => facts.map((fact) => ({ path, fact, target: resolveTarget(fact.specifier, path, project, input.listing) })));
  return {
    imports,
    externalPackages: [...new Set(imports.flatMap(({ target }) => (target.kind === 'external' ? target.name : [])))].sort(),
    unresolved: imports.flatMap(({ path, fact, target }) =>
      target.kind === 'unresolved' ? { path, line: fact.line, specifier: fact.specifier ?? '', status: target.status, reason: target.reason } : [],
    ),
  };
}

/** Decides by the first characters of the name what kind of target it can be. */
export function resolveTarget(specifier: string | null, importer: string, project: ProjectFiles, listing: SourceInput['listing']): Target {
  if (specifier === null) return unverified('The name is calculated while the program runs');
  if (/^\.\.?(\/|$)/.test(specifier) && !specifier.includes('\\') && !specifier.includes('!')) return resolveRelative(specifier, importer, project, listing);
  if (/^https?:\/\/./i.test(specifier)) return { kind: 'external', name: specifier };
  return resolvePackage(specifier, importer, project);
}

function resolveRelative(specifier: string, importer: string, project: ProjectFiles, listing: SourceInput['listing']): Target {
  const base = normalise(join(folderOf(importer), specifier));
  if (base === null) return unverified('The target is outside of the project');
  const [found, another] = project.find(base);
  if (another) return unverified('Several files match, and tools would choose differently');
  if (found) return found.skipped === null ? { kind: 'internal', path: found.path } : { kind: 'unresolved', status: 'excluded', reason: EXCLUDED[found.skipped] };
  const uncertain = project.findHint(base) ?? (listing === 'partial' ? 'The list of files is not complete' : null);
  return uncertain === null ? { kind: 'unresolved', status: 'missing', reason: 'The project contains no such file' } : unverified(uncertain);
}

/** `pg` for `pg/lib/client`, and `@scope/name` for `@scope/name/part`. */
const PACKAGE_NAME = /^(?:@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*(?=\/|$)/i;

function resolvePackage(specifier: string, importer: string, project: ProjectFiles): Target {
  const name = PACKAGE_NAME.exec(specifier)?.[0];
  const builtIn = builtInName(specifier);
  if (builtIn !== null && specifier.startsWith('node:')) return { kind: 'built-in', name: builtIn };
  // For example `@/a`, `~/a`, `#a`, `/a` or `virtual:a`: they need project settings, which belong to Y4.
  if (name === undefined || /[:!\\]/.test(specifier)) return unverified('This form of import is not supported yet');
  if (canBeProjectFile(specifier.replace(/^@/, ''), importer, project)) return unverified('It can be a package or a file of the project, depending on project settings');
  if (builtIn !== null) return { kind: 'built-in', name: builtIn };
  // `@shop/orders` is often in a folder `orders` or `shop-orders`.
  if (project.hasPackageFolder([name.replace(/^.*\//, ''), name.replace('@', '').replace('/', '-')])) return unverified('It can be an installed package or a package folder of the project');
  return { kind: 'external', name };
}

/**
 * With a setting such as `baseUrl`, `components/menu` means a file of the project. The setting is
 * not read yet, so a file at such a place makes the target uncertain. The usual places are `src`
 * and all folders around the importing file.
 *
 * A name with one part, such as `redis`, is mostly a package. So a file next to the importing
 * file says nothing, and hints are not used: `.env` in the root would make every package uncertain.
 */
function canBeProjectFile(name: string, importer: string, project: ProjectFiles): boolean {
  const own = folderOf(importer);
  const onePart = !name.includes('/');
  return ['src', ...foldersOf(importer)]
    .filter((folder) => !onePart || folder !== own || folder === '' || /(^|\/)src$/.test(folder))
    .some((folder) => {
      const found = project.find(join(folder, name));
      return found.length > 0 ? found.some((f) => f.path !== importer) : !onePart && project.findHint(join(folder, name)) !== null;
    });
}

/** Removes `.` and `..`. Returns `null` if the path leaves the project. A final `/` stays, because it means a folder. */
function normalise(path: string): string | null {
  const parts: string[] = [];
  for (const part of path.split('/')) {
    if (part === '..' && parts.pop() === undefined) return null;
    if (part !== '' && part !== '.' && part !== '..') parts.push(part);
  }
  const isFolder = /(^|\/)\.{0,2}$/.test(path) && parts.length > 0;
  return parts.join('/') + (isFolder ? '/' : '');
}

const EXCLUDED: Record<SkipReason, string> = {
  'too-large': 'The file is too large',
  'unsupported-type': 'The file type is not analysed',
  'dependency-folder': 'The file belongs to an installed package',
  'build-output': 'The file was created by a build',
  unreadable: 'The file could not be read',
  'limit-reached': 'The limit for the number of files was reached',
};

function unverified(reason: string): Target {
  return { kind: 'unresolved', status: 'unverified', reason };
}
