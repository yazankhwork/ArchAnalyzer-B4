import type { Coverage, SkipReason, SourceFileFacts, SourceInput } from '@archanalyzer/contracts';
import type { ResolvedImport } from './resolution/resolve-imports.ts';

/** Skipped content that may contain source code. The other reasons do not mean lost code. */
const LOST: SkipReason[] = ['too-large', 'unreadable', 'limit-reached'];

/** What is known and what is not. The rules are in the contract, at `Coverage`. */
export function coverageOf(input: SourceInput, files: SourceFileFacts[], imports: ResolvedImport[]): Coverage {
  const failedFiles = files.filter(({ status }) => status !== 'complete').map(({ path }) => path);
  const affected = new Set(failedFiles);
  const count = { missing: 0, excluded: 0, unverified: 0 };
  for (const { path, target } of imports) {
    if (target.kind !== 'unresolved') continue;
    count[target.status] += 1;
    if (target.status === 'unverified' || (target.skipReason !== undefined && LOST.includes(target.skipReason))) affected.add(path);
  }
  const isLost = input.skipped.some(({ reason }) => LOST.includes(reason));
  return {
    complete: input.listing === 'complete' && !isLost && failedFiles.length + count.missing + count.excluded + count.unverified === 0,
    analysedFiles: files.length - failedFiles.length,
    failedFiles,
    ...count,
    affectedComponentIds: files.filter(({ path }) => affected.has(path)).map(({ path }) => `component:${path}`),
  };
}

/** The same in sentences for the user. */
export function limitationsOf(input: SourceInput, { failedFiles }: Coverage): string[] {
  const skipped = (reason: SkipReason) => input.skipped.filter((entry) => entry.reason === reason).length;
  const say = (count: number, one: string, many: string) => (count === 0 ? [] : [count === 1 ? `1 ${one}` : `${count} ${many}`]);
  return [
    ...say(failedFiles.length, 'file could not be parsed', 'files could not be parsed'),
    ...say(skipped('too-large'), 'file was too large and was not analysed', 'files were too large and were not analysed'),
    ...say(skipped('unreadable'), 'file or folder could not be read', 'files or folders could not be read'),
    ...(input.listing === 'partial' ? ['The list of files is not complete'] : say(skipped('limit-reached'), 'file or folder was not analysed because of the limit', 'files or folders were not analysed because of the limit')),
  ];
}
