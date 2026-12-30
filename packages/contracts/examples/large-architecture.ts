import type { Architecture } from '@archanalyzer/contracts';
import { importOf, exportOf, fileFacts } from './source-facts.ts';

const number = (i: number) => String(i + 1).padStart(3, '0');

/** One line for each import and one for the export. */
const linesOf = (i: number) => [i + 1, i + 7].filter((t) => t < 100).length + 1;

/** 100 components in 10 groups, for layout and exploration. Always the same result. */
export const largeArchitecture: Architecture = {
  schemaVersion: 3,
  tiers: [],
  groups: Array.from({ length: 10 }, (_, g) => ({
    id: `group:g${number(g)}`, name: `Group ${g + 1}`, description: '', isShared: false, tierId: null, origin: 'suggested' as const,
  })),
  components: Array.from({ length: 100 }, (_, i) => ({
    id: `component:src/c${number(i)}.ts`, name: `c${number(i)}.ts`, description: '', groupId: `group:g${number(Math.floor(i / 10))}`,
    path: `src/c${number(i)}.ts`, kind: 'module' as const, isShared: null, tierId: null,
    groupOrigin: 'suggested' as const, kindOrigin: 'suggested' as const, tierOrigin: 'suggested' as const,
    facts: { lines_total: linesOf(i), lines_code: linesOf(i), lines_comment: 0, lines_blank: 0, imports_total: linesOf(i) - 1, exports_total: 1 },
  })),
  // Every component depends on the next one and on the one 7 places later.
  dependencies: Array.from({ length: 100 }, (_, i) => i).flatMap((i) =>
    [i + 1, i + 7].filter((t) => t < 100).map((t, k) => ({
      id: `dependency:src/c${number(i)}.ts>src/c${number(t)}.ts`,
      sourceId: `component:src/c${number(i)}.ts`, targetId: `component:src/c${number(t)}.ts`,
      evidence: [{ path: `src/c${number(i)}.ts`, line: k + 1, specifier: `./c${number(t)}`, form: 'import' as const }],
    })),
  ),
  otherImports: [],
  coverage: { complete: true, analysedFiles: 100, failedFiles: [], missing: 0, excluded: 0, unverified: 0, affectedComponentIds: [] },
  files: Array.from({ length: 100 }, (_, i) => {
    const targets = [i + 1, i + 7].filter((t) => t < 100);
    const imports = targets.map((t, k) => importOf(k + 1, `./c${number(t)}`, `c${number(t)}`, targets.length + 1));
    return fileFacts(`src/c${number(i)}.ts`, targets.length + 1, imports, [exportOf(`c${number(i)}`, 'value', targets.length + 1)], {});
  }),
  factsVersion: '1',
  classifications: [],
};
