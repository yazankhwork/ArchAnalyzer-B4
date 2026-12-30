import type { SkipReason, SourceInput } from '@archanalyzer/contracts';
import type { PackageSettings } from './package-settings.ts';
import { folderOf, foldersOf, isInside, join, withoutSlash } from './paths.ts';
import { excluded, GENERATED, MISSING, SEVERAL, unverified, type Place } from './targets.ts';

/** Questions about the list of the project. The disk is never asked. */
export interface ProjectFiles {
  /** The file that `base` means, for example `src/menu.ts` or `src/menu/index.ts` for `src/menu`. */
  lookUp(base: string): Place;
  /** The one file that all entries of a package mean, such as `main` and `types`. The paths start at the project root. */
  lookUpEntries(folder: string, entries: (string | null)[]): Place;
  /** Every listed file that `base` could mean. */
  matches(base: string): string[];
  /** Why `base` may exist although no file matches. `null`: nothing in the lists points to it. */
  findHint(base: string): string | null;
  isListed(path: string): boolean;
  /** True if a folder with one of these names has a package.json that could not be read. */
  hasUnreadPackage(folders: string[]): boolean;
}

type Found = { path: string; skipped: SkipReason | null };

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
const DECLARATION = /\.d\.[mc]?ts$/;
const FOR_ONE_PLATFORM = /\.(ios|android|native|web|macos|windows)\.[^/.]+$/;
/** Files that a build or a framework creates, so they are often not part of the source code. */
const CREATED_BY_TOOLS = /(^|\/)(\$types|\+types|_{0,2}generated_{0,2}|dist|build|out|\.(next|nuxt|output|svelte-kit|astro|expo|react-router|vercel))(\/|\.|$)|\.(generated|gen)(\.[^/]*)?$/;

export function createProjectFiles({ files, skipped, withheld, listing, settingsFiles }: SourceInput, packages: Map<string, PackageSettings>): ProjectFiles {
  const known = new Map<string, Found>();
  for (const { path } of files) known.set(path, { path, skipped: null });
  for (const { path, kind, reason } of skipped) if (kind === 'file' && !known.has(path)) known.set(path, { path, skipped: reason });
  for (const { path } of settingsFiles) if (!known.has(path)) known.set(path, { path, skipped: 'unsupported-type' });

  // Hints ignore upper and lower case, because some computers do so too.
  const names = new Set([...known.keys()].map(ignoreCase));
  const skippedFolders = new Set(skipped.filter((s) => s.kind === 'folder').map((s) => ignoreCase(s.path)));
  const withheldFolders = new Set(withheld.map((w) => (w.folder === '.' ? '' : ignoreCase(w.folder))));
  /** `src/panel` for a skipped `src/panel.vue`, and `src/button` for `src/button.ios.tsx`. */
  const similar = new Set<string>();
  for (const { path, skipped: reason } of known.values())
    if (reason !== null || FOR_ONE_PLATFORM.test(path)) for (const start of beginnings(ignoreCase(path))) similar.add(start);

  const unreadPackages = new Set([...known.keys()].filter((path) => path.endsWith('/package.json') && !packages.has(folderOf(path))).map((path) => folderOf(path).split('/').at(-1)));

  const hasTypeScript = files.some(({ path }) => /\.[mc]?tsx?$/.test(path) && !DECLARATION.test(path));

  const listed = (paths: string[]): Found[] => paths.flatMap((path) => known.get(path) ?? []);

  /**
   * `isSure`: no file outside of the list would be a better answer. In a project with TypeScript,
   * a JavaScript file is never sure, because it can be the result of an unlisted `.ts` file.
   */
  const decide = (base: string, found: Found[], isSure: boolean): Place => {
    const code = found.filter((f) => !DECLARATION.test(f.path)); // `a.d.ts` only describes `a.js`
    const [file, another] = code.length > 0 ? code : found;
    if (file === undefined) return MISSING;
    if (another) return SEVERAL;
    const isJavaScript = hasTypeScript && /\.[mc]?jsx?$/.test(file.path);
    if ((isJavaScript || (file.path !== base && (!isSure || code.length === 0))) && (listing === 'partial' || withheldFolders.has(ignoreCase(folderOf(base)))))
      return unverified('A file matches, but the list is not complete and a better match may exist');
    return file.skipped === null ? { kind: 'internal', path: file.path } : excluded(file.skipped);
  };

  /** The file that a folder means, or `null`. */
  const lookUpFolder = (base: string, isEntry: boolean): Place | null => {
    const folder = withoutSlash(base);
    if (known.has(join(folder, 'package.json'))) {
      const settings = packages.get(folder);
      if (!settings) return unverified('The folder has its own package.json, which could not be read');
      // Like Node.js, an entry does not lead to a second package.json with another entry.
      if (settings.entries.length > 0) return isEntry ? NO_ENTRY : lookUpEntries(folder, settings.entries);
    }
    const index = join(folder, 'index');
    const [usual, rare] = [USUAL, RARE].map((ends) => listed(ends.map((end) => index + end)));
    const found = usual?.length ? usual : (rare ?? []);
    // `menu/` can only be a folder, but for `menu` an unlisted file `menu.ts` would be better.
    return found.length === 0 ? null : decide(base, found, base !== folder || base === '');
  };

  const search = (base: string, isEntry: boolean): Place => {
    const { written, usual, rare } = candidates(base);
    const exact = listed(written);
    const hasEnding = base.lastIndexOf('.') > base.lastIndexOf('/');
    if (exact.length > 0 && hasEnding) {
      // `./a.ts` with `a.d.ts` and `a.tsx`: tools disagree which one it means.
      const isGuess = !known.has(base) && exact.every((f) => DECLARATION.test(f.path));
      const others = isGuess ? listed(USUAL.map((end) => base.replace(CODE_ENDING, end))).filter((f) => !DECLARATION.test(f.path)) : [];
      return others.length > 0 ? SEVERAL : decide(base, exact, true);
    }
    const files = listed(usual);
    if (files.length > 0) return decide(base, [...exact, ...files], true);
    // Tools disagree whether these come before a folder.
    const others = [...exact, ...listed(rare)];
    const inFolder = lookUpFolder(base, isEntry);
    if (others.length > 0) return inFolder === null ? decide(base, others, false) : SEVERAL;
    if (inFolder !== null) return inFolder;
    const hint = findHint(base);
    if (hint !== null) return unverified(hint);
    if (CREATED_BY_TOOLS.test(base)) return GENERATED;
    return listing === 'partial' ? unverified('The list of files is not complete') : MISSING;
  };

  const lookUpEntries = (folder: string, entries: (string | null)[]): Place => {
    const code = entries.filter((entry) => entry === null || !DECLARATION.test(entry));
    const places = (code.length > 0 ? code : entries).map((entry) => (entry !== null && isInside(withoutSlash(entry), folder) && entry !== '' ? search(entry, true) : OUTSIDE_PACKAGE));
    const [first, another] = [...new Map(places.map((place) => [JSON.stringify(place), place])).values()];
    if (first === undefined) return NO_ENTRY;
    if (another) return places.every((p) => p.kind === 'internal') ? unverified('The package has several entry files, and tools would choose differently') : NO_ENTRY;
    return first.kind === 'unresolved' && first.status === 'missing' ? NO_ENTRY : first;
  };

  const findHint = (written: string): string | null => {
    const base = ignoreCase(written);
    if (foldersOf(join(base, 'x')).some((folder) => skippedFolders.has(folder))) return 'The target is inside a skipped folder';
    if (candidates(base).all.some((path) => names.has(path)) || (names.has(join(base, 'package.json')) && !known.has(join(withoutSlash(written), 'package.json')))) return 'A file exists, but its name differs in upper and lower case';
    const withoutEnding = base.replace(CODE_ENDING, '');
    if (similar.has(base) || similar.has(join(base, 'index')) || (withoutEnding !== base && [...USUAL, ...RARE].some((end) => names.has(withoutEnding + end))))
      return 'Only a file with another ending exists, which may be the target';
    return withheldFolders.has(folderOf(base)) || withheldFolders.has(withoutSlash(base)) ? 'Files were withheld in this folder' : null;
  };

  const results = new Map<string, Place>();
  const lookUp = (base: string): Place => {
    const place = results.get(base) ?? search(base, false);
    results.set(base, place);
    return place;
  };

  return { lookUp, lookUpEntries, findHint, matches: (base) => listed(candidates(base).all).map((f) => f.path), isListed: (path) => known.has(path), hasUnreadPackage: (folders) => folders.some((folder) => unreadPackages.has(folder)) };
}

const NO_ENTRY = unverified('The entry file of the package is not in the project, for example because a build creates it');
const OUTSIDE_PACKAGE = unverified('The package names an entry outside of its folder');

function candidates(base: string): { written: string[]; usual: string[]; rare: string[]; all: string[] } {
  const isFolder = base === '' || base.endsWith('/');
  const [ending = ''] = CODE_ENDING.exec(base) ?? [];
  const written = isFolder ? [] : [base, ...(WRITTEN_AS[ending] ?? []).map((end) => base.slice(0, -ending.length) + end)];
  const usual = isFolder ? [] : USUAL.map((end) => base + end);
  const rare = isFolder ? [] : RARE.map((end) => base + end);
  return { written, usual, rare, all: [...written, ...usual, ...rare, ...[...USUAL, ...RARE].map((end) => join(base, 'index') + end)] };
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
