import type { ExportFact, ImportFact, ImportForm, ImportedSymbol, SourceFileFacts, StructureFacts } from '@archanalyzer/contracts';

// Written by hand for the inputs in `source.ts`. The engine tests compare them with the real parser.

const symbol = (imported: string, local: string | null, line: number, kind: 'value' | 'type' | 'export'): ImportedSymbol => ({
  imported, local, typeOnly: kind === 'type', usage: 'referenced', uncertainty: null, references: [{ line, kind }],
});

/** `import { name } from 'specifier'`, used as a value on the line `usedOn`. */
export const importOf = (line: number, specifier: string, name: string, usedOn: number): ImportFact => ({
  line, specifier, form: 'import', typeOnly: false, symbols: [symbol(name, name, usedOn, 'value')], symbolsKnown: true,
});
const withForm = (form: ImportForm, line: number, specifier: string, symbols: ImportedSymbol[]): ImportFact => ({
  line, specifier, form, typeOnly: form === 'type-import', symbols, symbolsKnown: true,
});

export const exportOf = (name: string, kind: ExportFact['kind'], line: number, from: string | null = null): ExportFact => ({ name, original: name, kind, line, from });

export const fileFacts = (path: string, lines: number, imports: ImportFact[], exports: ExportFact[], structure: Partial<StructureFacts>): SourceFileFacts => ({
  path, language: 'typescript', extension: '.ts', status: 'complete', failure: null, errorCount: 0, firstErrorLine: null,
  lines: { total: lines, code: lines, comment: 0, blank: 0 }, imports, exports, exportsKnown: true,
  structure: { functions: 0, classes: 0, types: 0, hasJsx: false, directives: [], globals: [], ...structure },
});

export const completeFiles: SourceFileFacts[] = [
  fileFacts('src/app.ts', 5, [
    importOf(1, './tasks/task-list', 'showTasks', 5),
    importOf(2, './users/sign-in', 'signIn', 4),
    withForm('re-export', 3, './tasks/task-list', [symbol('*', null, 3, 'export')]),
  ], [exportOf('*', 'unknown', 3, './tasks/task-list')], {}),
  fileFacts('src/shared/format.ts', 1, [], [exportOf('formatDate', 'function', 1)], { functions: 1 }),
  fileFacts('src/tasks/task-list.ts', 4, [
    importOf(1, './task-store', 'loadTasks', 4),
    withForm('type-import', 2, '../users/user', [symbol('User', 'User', 4, 'type')]),
    withForm('re-export', 3, '../shared/format', [symbol('formatDate', null, 3, 'export')]),
  ], [exportOf('formatDate', 'unknown', 3, '../shared/format'), exportOf('showTasks', 'function', 4)], { functions: 1 }),
  fileFacts('src/tasks/task-store.ts', 2, [importOf(1, 'pg', 'Pool', 2)], [exportOf('loadTasks', 'function', 2)], { functions: 1 }),
  fileFacts('src/users/sign-in.ts', 3, [
    withForm('type-import', 1, './user', [symbol('User', 'User', 3, 'type')]),
    importOf(2, '../shared/format', 'formatDate', 3),
  ], [exportOf('signIn', 'function', 3)], { functions: 1 }),
  fileFacts('src/users/user.ts', 1, [], [exportOf('User', 'type', 1)], { types: 1 }),
];

export const skippedFileFiles: SourceFileFacts[] = [fileFacts('src/user.ts', 1, [], [exportOf('User', 'type', 1)], { types: 1 })];
export const skippedImportFiles: SourceFileFacts[] = [fileFacts('src/user.ts', 2, [importOf(1, './main', 'start', 2)], [], {})];

export const incompleteFiles: SourceFileFacts[] = [
  fileFacts('src/app.ts', 7, [
    importOf(1, './tasks/task-list', 'showTasks', 7),
    withForm('side-effect-import', 2, './styles.css', []),
    importOf(3, './generated/client', 'client', 7),
    importOf(4, '@/shared/format', 'formatDate', 7),
    importOf(5, './config/settings', 'settings', 7),
    importOf(6, './old-panel', 'OldPanel', 7),
  ], [], {}),
  { ...fileFacts('src/broken.ts', 1, [], [], {}), status: 'incomplete', errorCount: 1, exportsKnown: false, firstErrorLine: 1 },
  fileFacts('src/tasks/task-list.ts', 1, [], [exportOf('showTasks', 'function', 1)], { functions: 1 }),
];
