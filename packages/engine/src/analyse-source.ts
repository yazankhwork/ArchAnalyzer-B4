import type { SourceAnalysis, SourceInput } from '@archanalyzer/contracts';
import { buildArchitecture, compare } from './build-architecture.ts';
import { classify } from './classification/classify.ts';
import { coverageOf, limitationsOf } from './coverage.ts';
import { componentFacts, FACTS_VERSION, parseSource } from './parsing/parse-source.ts';
import { resolveImports } from './resolution/resolve-imports.ts';

/** Y2 to Y6 in order. The result does not contain the source text and does not depend on the order of the input. */
export function analyseSource(unsorted: SourceInput): SourceAnalysis {
  const input = sortInput(unsorted);
  const files = parseSource(input);
  const { imports, externalPackages, unresolved } = resolveImports(input, files);
  const coverage = coverageOf(input, files, imports);
  return {
    architecture: {
      schemaVersion: 3,
      ...buildArchitecture(files, imports, classify(files, imports), componentFacts),
      coverage,
      files,
      factsVersion: FACTS_VERSION,
    },
    externalPackages,
    unresolved,
    limitations: limitationsOf(input, coverage),
  };
}

function sortInput(input: SourceInput): SourceInput {
  const sort = <T extends { path: string }>(list: T[]) => {
    // It would be unclear which entry counts, and two components would have the same ID.
    if (new Set(list.map(({ path }) => path)).size < list.length) throw new Error('A list of the input contains the same path twice');
    return [...list].sort((a, b) => compare(a.path, b.path));
  };
  return { ...input, files: sort(input.files), skipped: sort(input.skipped), settingsFiles: sort(input.settingsFiles), withheld: [...input.withheld].sort((a, b) => compare(a.folder, b.folder)) };
}
