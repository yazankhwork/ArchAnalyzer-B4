import type { ImportFact, SourceFileFacts } from '@archanalyzer/contracts';
import { nameHint } from './names.ts';
import { packageHint } from './packages.ts';
import type { Evidence, Hint, Role, SignalName } from './settings.ts';

/** One import with its target, as the resolver gives it. */
export interface ImportWithTarget {
  path: string;
  fact: ImportFact;
  target: { kind: 'internal'; path: string } | { kind: 'external' | 'built-in'; name: string } | { kind: 'unresolved' };
}

/** What can be seen in one file alone. The signal `dependencies` follows later, because it needs the other files. */
export function evidenceOf(file: SourceFileFacts, imports: ImportWithTarget[]): Evidence[] {
  return [...fromImports(file, imports), ...fromStructure(file), ...fromDirectory(file.path), ...fromFilename(file.path)];
}

export function toEvidence(signal: SignalName, hint: Hint, reason: string, factor = 1): Evidence[] {
  return Object.entries(hint).map(([role, strength]) => ({ signal, role: role as Role, strength: strength * factor, reason }));
}

/** Types alone are weaker evidence, because the file does not use the package while it runs. */
const TYPES_ONLY = 0.7;

function fromImports(file: SourceFileFacts, imports: ImportWithTarget[]): Evidence[] {
  const mayHideJsx = !/^\.[cm]?ts$/.test(file.extension);
  return imports.flatMap(({ fact, target }) => {
    if (target.kind === 'internal' || fact.specifier === null) return [];
    const name = target.kind === 'built-in' ? `node:${target.name}` : fact.specifier;
    const hint = packageHint(name, fact.symbols.map((s) => s.imported), mayHideJsx);
    return toEvidence('imports', hint, `It imports "${fact.specifier}"`, fact.typeOnly ? TYPES_ONLY : 1);
  });
}

const words = (text: string) => new Set(text.split(' '));
const TEST_CALLS = words('describe it test expect beforeEach afterEach beforeAll afterAll suite vi jest cy');
const SCREEN = words('document customElements getComputedStyle requestAnimationFrame MutationObserver IntersectionObserver ResizeObserver HTMLElement DOMParser');
const BROWSER = words('window navigator location history alert matchMedia');
const STORAGE = words('fetch XMLHttpRequest localStorage sessionStorage indexedDB caches WebSocket EventSource');
const HTTP_METHODS = words('GET POST PUT PATCH DELETE HEAD OPTIONS');

function fromStructure({ extension, structure, exports, exportsKnown, imports }: SourceFileFacts): Evidence[] {
  const say = (hint: Hint, reason: string) => toEvidence('structure', hint, reason);
  if (structure === null) return /^\.(vue|svelte|astro)$/.test(extension) ? say({ view: 1 }, `A ${extension} file describes a view`) : [];
  const { functions, classes, types, hasJsx, directives, globals } = structure;
  const used = (names: Set<string>) => globals.filter((name) => names.has(name));
  const list = (names: string[]) => names.slice(0, 3).join(', ');
  const result: Evidence[] = [];

  if (used(TEST_CALLS).length > 1) result.push(...say({ test: 1 }, `It calls test functions: ${list(used(TEST_CALLS))}`));
  if (hasJsx) result.push(...say({ view: 1 }, 'It contains JSX'));
  if (used(SCREEN).length > 0) result.push(...say({ view: 0.9 }, `It works with the page: ${list(used(SCREEN))}`));
  else if (used(BROWSER).length > 0) result.push(...say({ view: 0.4 }, `It uses the browser: ${list(used(BROWSER))}`));
  if (used(STORAGE).length > 0) result.push(...say({ 'data-access': 0.8 }, `It loads or stores data: ${list(used(STORAGE))}`));
  const methods = exports.filter((e) => HTTP_METHODS.has(e.name) && (e.kind !== 'value' || functions > 0)).map((e) => e.name);
  if (methods.length > 0) result.push(...say({ endpoint: 1 }, `It exports functions for HTTP methods: ${list(methods)}`));
  if (directives.includes('use client')) result.push(...say({ view: 0.6 }, 'It is marked with "use client"'));
  if (directives.includes('use server')) result.push(...say({ endpoint: 0.6 }, 'It is marked with "use server"'));
  const hook = exports.find((e) => e.from === null && /^use[A-Z]/.test(e.name));
  if (hook && !hasJsx) result.push(...say({ service: 0.7 }, `It exports the hook ${hook.name}`));
  if (result.length > 0) return result;

  if (functions + classes === 0) {
    if (extension.startsWith('.d.')) return say({ model: 0.8 }, 'It contains only type declarations');
    if (types > 0) return say({ model: 0.9 }, 'It declares types and contains no functions');
    if (exports.some((e) => e.kind === 'enum')) return say({ model: 0.9 }, 'It declares enums and contains no functions');
    if (exports.some((e) => e.from === null)) return say({ model: 0.4, configuration: 0.3 }, 'It exports values and contains no functions').map((e) => ({ ...e, isGeneral: true }));
    return [];
  }
  if (exports.length === 0 && exportsKnown && imports.length > 0) return say({ entry: 0.5, configuration: 0.2 }, 'It runs code and exports nothing');
  return say({ service: 0.3, utility: 0.15 }, `It contains ${classes > 0 ? 'classes' : 'functions'}, and nothing shows a page or stored data`).map((e) => ({ ...e, isGeneral: true }));
}

/** The nearest folder says most. Every folder further away counts half as much. */
function fromDirectory(path: string): Evidence[] {
  const folders = path.split('/').slice(0, -1).reverse();
  const found = folders.flatMap((folder, distance) => {
    const name = folder === 'apps' ? null : nameHint(folder); // `apps` only holds packages
    return name ? [{ folder, hint: name.hint, factor: 0.5 ** distance }] : [];
  });
  const tests = found.find(({ hint }) => hint.test !== undefined);
  if (tests) return toEvidence('directory', tests.hint, `It is in the folder "${tests.folder}"`);
  return found.flatMap(({ folder, hint, factor }) => toEvidence('directory', hint, `It is in the folder "${folder}"`, factor));
}

export const hasFolderName = (path: string): boolean => nameHint(path.split('/').at(-2) ?? '') !== null;

function fromFilename(path: string): Evidence[] {
  const file = path.slice(path.lastIndexOf('/') + 1);
  const name = nameHint(file.replace(/(\.d)?\.[^.]+$/, ''));
  return name ? toEvidence('filename', name.hint, `The file name contains "${name.word}"`) : [];
}
