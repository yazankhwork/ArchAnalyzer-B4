import type { Hint } from './settings.ts';

/** Words in names of folders and files. Plural forms and other spellings such as `useCases` are found too. */
const WORDS: [Hint, string][] = [
  [{ view: 1 }, 'component view page screen widget ui layout template dialog modal form icon style theme presentation frontend client-ui storybook'],
  [{ endpoint: 1 }, 'controller route endpoint handler middleware resolver gateway webhook rest graphql rpc http command cli bin guard interceptor'],
  [{ entry: 0.8 }, 'main bootstrap server entry entrypoint router routing'],
  [{ entry: 0.5 }, 'app web'],
  [{ service: 1 }, 'service usecase domain business logic engine algorithm workflow policy rule calculator hook reducer slice composable saga manager processor application interactor'],
  [{ service: 0.5 }, 'state core job worker parser validator validation'],
  [{ model: 1 }, 'model entity type schema dto interface contract enum constant vo value-object'],
  [{ 'data-access': 1 }, 'repository repo dao database db persistence storage migration prisma query data-access datasource gateway-db orm cache dal'],
  [{ 'data-access': 0.6 }, 'data infrastructure infra adapter client seed'],
  [{ endpoint: 0.5, 'data-access': 0.5 }, 'api'],
  [{ service: 0.5, 'data-access': 0.5 }, 'store'],
  [{ utility: 1 }, 'util utility helper logger logging format formatter'],
  [{ utility: 0.5 }, 'common shared'],
  [{ configuration: 1 }, 'config configuration setting env environment script tool tooling build setup'],
  [{ test: 1 }, 'test spec e2e mock fixture stub stories cypress playwright'],
];

const byWord = new Map(WORDS.flatMap(([hint, words]) => words.split(' ').map((word) => [normal(word), hint] as const)));

export interface NameHint {
  word: string;
  hint: Hint;
}

/**
 * Reads the words of one name from the end, because the last word usually says what it is:
 * `user-service` is a service. A word for tests always wins: `user.service.test` is a test.
 */
export function nameHint(name: string): NameHint | null {
  const words = name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').split(/[^A-Za-z0-9]+/).filter(Boolean);
  const found: NameHint[] = [];
  for (let i = words.length - 1; i >= 0; i -= 1) {
    const pair = `${words[i - 1] ?? ''}${words[i]}`;
    const isPair = i > 0 && byWord.has(normal(pair));
    const hint = byWord.get(normal(isPair ? pair : (words[i] ?? '')));
    if (hint) found.push({ word: isPair ? `${words[i - 1]}-${words[i]}` : (words[i] ?? ''), hint });
  }
  return found.find(({ hint }) => hint.test !== undefined) ?? found[0] ?? null;
}

/** `Repositories` and `repository` are the same word. */
function normal(word: string): string {
  const letters = word.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (letters === 'stories') return letters; // files of Storybook, but a `story` can be anything
  return letters.replace(/ies$/, 'y').replace(/([^s])s$/, '$1');
}

/** Folder names that say that many parts of the project use the content. */
const SHARED = new Set(['shared', 'common', 'lib', 'util', 'utility', 'helper', 'ui']);

export const isSharedName = (name: string): boolean => SHARED.has(normal(name));
