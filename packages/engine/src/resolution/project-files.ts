import type { SkipReason, SourceInput } from '@archanalyzer/contracts';

/** What the list of the project says about one path. The disk is never asked. */
export type Found = { path: string; skipped: SkipReason | null };

export interface ProjectFiles {
  /** The files that `base` can mean. More than one result: tools would choose differently. */
  find(base: string): Found[];
  /** Why `base` may exist although `find` found nothing. `null`: nothing in the lists points to it. */
  findHint(base: string): string | null;
  /** True if a folder with one of these names has its own package.json, as in a project with several packages. */
  hasPackageFolder(names: string[]): boolean;
}

/** Every tool tries these before it looks for a folder. */
const USUAL = ['.ts', '.tsx', '.js', '.jsx', '.d.ts'];
/** Only some tools add these endings. */
const RARE = ['.mts', '.cts', '.mjs', '.cjs', '.d.mts', '.d.cts', '.json', '.node'];
/** In TypeScript, `./a.js` can mean the source file `a.ts`, and `./a.ts` the declaration file `a.d.ts`. */
const WRITTEN_AS: Record<string, string[]> = {
  '.js': ['.ts', '.tsx', '.d.ts'],
  '.jsx': ['.tsx', '.ts', '.d.ts'],
  '.mjs': ['.mts', '.d.mts'],
  '.cjs': ['.cts', '.d.cts'],
  '.ts': ['.d.ts'],
  '.tsx': ['.d.ts'],
  '.mts': ['.d.mts'],
  '.cts': ['.d.cts'],
};
const CODE_ENDING = /\.[mc]?[jt]sx?$/;
const FOR_ONE_PLATFORM = /\.(ios|android|native|web|macos|windows)\.[^/.]+$/;

export function createProjectFiles({ files, skipped, withheld }: SourceInput): ProjectFiles {
  const known = new Map<string, Found>();
  for (const { path } of files) known.set(path, { path, skipped: null });
  for (const { path, kind, reason } of skipped) if (kind === 'file' && !known.has(path)) known.set(path, { path, skipped: reason });

  // Hints ignore upper and lower case, because some computers do so too.
  const names = new Set([...known.keys()].map(ignoreCase));
  const skippedFolders = new Set(skipped.filter((s) => s.kind === 'folder').map((s) => ignoreCase(s.path)));
  const withheldFolders = new Set(withheld.map((w) => (w.folder === '.' ? '' : ignoreCase(w.folder))));
  const packageFolders = new Set([...known.keys()].filter((path) => path.endsWith('/package.json')).map((path) => folderOf(path).split('/').at(-1)));
  /** `src/panel` for a skipped `src/panel.vue`, and `src/button` for `src/button.ios.tsx`. */
  const similar = new Set<string>();
  for (const { path, skipped: reason } of known.values())
    if (reason !== null || FOR_ONE_PLATFORM.test(path)) for (const start of beginnings(ignoreCase(path))) similar.add(start);

  const search = (base: string): Found[] => {
    const found: Found[] = [];
    for (const { paths, final } of candidates(base)) {
      found.push(...paths.flatMap((path) => known.get(path) ?? []));
      if (final && found.length > 0) break;
    }
    // A folder with its own package.json can name another entry file. Reading it belongs to Y4.
    if (known.has(join(base, 'package.json')) && found.some((f) => folderOf(f.path) === withoutSlash(base))) return [];
    const code = found.filter((f) => !/\.d\.[mc]?ts$/.test(f.path)); // `a.d.ts` only describes `a.js`
    return code.length > 0 ? code : found;
  };
  const results = new Map<string, Found[]>();

  return {
    find: (base) => {
      const found = results.get(base) ?? search(base);
      results.set(base, found);
      return found;
    },
    findHint: (written) => {
      const base = ignoreCase(written);
      if (foldersOf(join(base, 'x')).some((folder) => skippedFolders.has(folder))) return 'The target is inside a skipped folder';
      if (names.has(join(base, 'package.json'))) return 'The folder has its own package.json, which is not read yet';
      if (candidates(base).some(({ paths }) => paths.some((path) => names.has(path)))) return 'A file exists, but its name differs in upper and lower case';
      const withoutEnding = base.replace(CODE_ENDING, '');
      if (similar.has(base) || similar.has(join(base, 'index')) || (withoutEnding !== base && [...USUAL, ...RARE].some((end) => names.has(withoutEnding + end))))
        return 'Only a file with another ending exists, which may be the target';
      return withheldFolders.has(folderOf(base)) || withheldFolders.has(withoutSlash(base)) ? 'Files were withheld in this folder' : null;
    },
    hasPackageFolder: (folders) => folders.some((folder) => packageFolders.has(folder)),
  };
}

/**
 * Possible paths, best first. `final`: if a file was found up to here, every tool stops searching.
 * `menu.ts` therefore wins over `menu/index.ts`, but `menu.json` does not.
 */
function candidates(base: string): { paths: string[]; final: boolean }[] {
  const index = join(base, 'index');
  const inFolder = [{ paths: USUAL.map((end) => index + end), final: true }, { paths: RARE.map((end) => index + end), final: true }];
  if (base === '' || base.endsWith('/')) return inFolder;
  const [ending = ''] = CODE_ENDING.exec(base) ?? [];
  const sources = (WRITTEN_AS[ending] ?? []).map((end) => base.slice(0, -ending.length) + end);
  const hasEnding = base.lastIndexOf('.') > base.lastIndexOf('/');
  return [{ paths: [base, ...sources], final: hasEnding }, { paths: USUAL.map((end) => base + end), final: true }, { paths: RARE.map((end) => base + end), final: false }, ...inFolder];
}

/** Also makes the two ways to store a letter such as `é` equal. */
function ignoreCase(path: string): string {
  return path.normalize('NFC').toLowerCase();
}

/** `src/a.ios.tsx` gives `src/a.ios` and `src/a`. */
function beginnings(path: string): string[] {
  const starts: string[] = [];
  for (let dot = path.lastIndexOf('.'); dot > path.lastIndexOf('/') + 1; dot = path.lastIndexOf('.', dot - 1)) starts.push(path.slice(0, dot));
  return starts;
}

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
function withoutSlash(path: string): string {
  return path.replace(/\/$/, '');
}
