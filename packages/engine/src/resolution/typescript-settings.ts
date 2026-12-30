import type { SourceInput } from '@archanalyzer/contracts';
import ts from 'typescript';
import { foldersOf, folderOf, isInside, join, normalise, withoutSlash } from './paths.ts';

/** The parts of one tsconfig.json or jsconfig.json that matter for imports, with everything it inherits. */
export interface TypeScriptSettings {
  /** The folder for names such as `components/menu`. `null`: not set, or outside of the project. */
  baseUrl: string | null;
  /** For each alias the possible places, in their order. `null`: outside of the project. */
  paths: Map<string, (string | null)[]>;
  /** TypeScript writes the result of `rootDir` into `outDir`. `null`: not set, or outside of the project. */
  outDir: string | null;
  rootDir: string | null;
  /** True if `rootDirs` or `moduleSuffixes` can lead to a file at another place. These rules are not followed. */
  hasOtherPlaces: boolean;
  /** Why these settings are not completely known. */
  problem: string | null;
}

/** Gives the settings for one file. Usually one, more if the nearest file refers to others, none if there is no such file. */
export type SettingsFor = (path: string) => TypeScriptSettings[];

/** An invented place for the project, so that a path outside of it can be recognised. */
const ROOT = '/<project>';
/** Messages about files to compile and about unknown or wrong options. They do not matter here. */
const HARMLESS = new Set([18002, 18003, 5023, 5025, 6046]);
const CIRCLE = 18000;
const PARENT_NOT_FOUND = [6053, 5083];
/** Only a protection against settings that are made to be slow. */
const MAX_ALIASES = 1000;
const MAX_PLACES = 50;

/** TypeScript itself reads the settings, but it only sees the texts in `settingsFiles`. Nothing is executed. */
export function readTypeScriptSettings({ settingsFiles }: SourceInput, isListed: (path: string) => boolean): SettingsFor {
  const texts = new Map(settingsFiles.map(({ path, text }) => [`${ROOT}/${path}`, text]));
  const host: ts.ParseConfigHost = {
    useCaseSensitiveFileNames: true,
    fileExists: (path) => texts.has(path),
    readFile: (path) => texts.get(path),
    readDirectory: () => [],
  };

  const read = (path: string): { settings: TypeScriptSettings; references: string[] } => {
    const nothing = { baseUrl: null, paths: new Map<string, (string | null)[]>(), outDir: null, rootDir: null, hasOtherPlaces: false };
    const text = texts.get(`${ROOT}/${path}`);
    if (text === undefined) return { settings: { ...nothing, problem: `${path} could not be read` }, references: [] };
    try {
      const { config, error } = ts.parseConfigFileTextToJson(path, text);
      if (error) return { settings: { ...nothing, problem: `${path} contains an error` }, references: [] };
      // The cache is needed for files that are inherited many times. It must be new for each file, because it hides repeated errors.
      const inherited = new Map<string, ts.ExtendedConfigCacheEntry>();
      const { options, errors, projectReferences = [] } = ts.parseJsonConfigFileContent(config, host, join(ROOT, folderOf(path)), undefined, `${ROOT}/${path}`, undefined, undefined, inherited);
      const codes = errors.map((e) => e.code).filter((code) => !HARMLESS.has(code));
      const isParentUnknown = codes.some((code) => code === CIRCLE || PARENT_NOT_FOUND.includes(code));
      const problem = codes.includes(CIRCLE) ? 'inherits from itself in a circle' : isParentUnknown ? 'inherits settings that could not be read' : codes.length > 0 ? 'contains an error' : null;
      if (Object.keys(options.paths ?? {}).length > MAX_ALIASES) return { settings: { ...nothing, problem: `${path} contains too many aliases` }, references: [] };
      return {
        settings: {
          baseUrl: inProject(options.baseUrl),
          paths: pathsOf(options, isParentUnknown),
          outDir: inProject(options.outDir),
          rootDir: inProject(options.rootDir),
          hasOtherPlaces: Boolean(options.rootDirs?.length || options.moduleSuffixes?.length),
          problem: problem && `${path} ${problem}`,
        },
        references: projectReferences.flatMap((r) => inProject(ts.resolveProjectReferencePath(r)) ?? []),
      };
    } catch {
      return { settings: { ...nothing, problem: `${path} could not be read` }, references: [] };
    }
  };

  const results = new Map<string, ReturnType<typeof read>>();
  const readOnce = (path: string) => {
    const result = results.get(path) ?? read(path);
    results.set(path, result);
    return result;
  };

  return (path) => {
    const nearest = foldersOf(path).flatMap((folder) => ['tsconfig.json', 'jsconfig.json'].map((name) => join(folder, name))).find(isListed);
    // A project often splits its settings: tsconfig.json then only refers to tsconfig.app.json and others.
    const all = new Set(nearest === undefined ? [] : [nearest]);
    for (const name of all) for (const other of readOnce(name).references) if (isInside(path, folderOf(other))) all.add(other);
    return [...all].map((name) => readOnce(name).settings);
  };
}

function pathsOf({ paths, baseUrl, pathsBasePath }: ts.CompilerOptions, isParentUnknown: boolean): Map<string, (string | null)[]> {
  const base = inProject(baseUrl ?? (typeof pathsBasePath === 'string' ? pathsBasePath : undefined));
  const result = new Map<string, (string | null)[]>();
  // The types promise lists of texts, but the file can contain anything.
  for (const [alias, places] of Object.entries((paths ?? {}) as Record<string, unknown>)) {
    if (!Array.isArray(places) || places.length > MAX_PLACES) continue;
    // `src/*` without `./` starts at `baseUrl`, and the unknown parent can contain it.
    if (isParentUnknown && baseUrl === undefined && places.some((place) => !/^\.\.?\//.test(String(place)))) continue;
    result.set(alias, places.map((place) => (typeof place !== 'string' ? null : place.startsWith('/') ? inProject(place) : base === null ? null : normalise(join(base, place)))));
  }
  return result;
}

/** From the invented place back to a path of the project. */
function inProject(path: string | undefined): string | null {
  if (path === ROOT) return '';
  if (path === undefined || !path.startsWith(`${ROOT}/`)) return null;
  const inside = normalise(path.slice(ROOT.length + 1));
  return inside && withoutSlash(inside);
}
