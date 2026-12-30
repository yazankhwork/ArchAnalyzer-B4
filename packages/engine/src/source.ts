import type { SourceEngine } from '@archanalyzer/contracts';
import { analyseSource } from './analyse-source.ts';

/** Server only. It contains the TypeScript compiler. */
export const sourceEngine: SourceEngine = { analyseSource };
export type { SourceEngine };
