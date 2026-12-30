/** Server only. It contains the TypeScript compiler. An object of this type is exported when Y3 to Y5 are finished. */
export type { SourceEngine } from '@archanalyzer/contracts';
// Not part of the public contract yet. The next tasks use them inside this package.
export { parseSource, parseSourceFile } from './parsing/parse-source.ts';
export { resolveImports, type Resolution, type ResolvedImport, type Target } from './resolution/resolve-imports.ts';
export { classify, type ClassificationResult } from './classification/classify.ts';
