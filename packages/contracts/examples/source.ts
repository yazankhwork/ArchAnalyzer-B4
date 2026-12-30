import { completeFiles, incompleteFiles, skippedFileFiles, skippedImportFiles } from './source-facts.ts';
import type { Architecture, Component, Dependency, ImportForm, SourceAnalysis, SourceInput } from '@archanalyzer/contracts';

/** All example files contain only code lines. `null`: not known, because the file has errors. */
const moduleOf = (path: string, groupId: string, lines: number, imports: number | null, exports: number | null): Component => ({
  id: `component:${path}`,
  name: path.slice(path.lastIndexOf('/') + 1),
  description: '',
  groupId,
  path,
  kind: 'module',
  isShared: null,
  tierId: null,
  groupOrigin: 'suggested',
  kindOrigin: 'suggested',
  tierOrigin: 'suggested',
  facts: {
    lines_total: lines, lines_code: lines, lines_comment: 0, lines_blank: 0,
    ...(imports === null ? {} : { imports_total: imports }), ...(exports === null ? {} : { exports_total: exports }),
  },
});

const dependency = (from: string, to: string, line: number, specifier: string, form: ImportForm = 'import'): Dependency => ({
  id: `dependency:${from}>${to}`,
  sourceId: `component:${from}`,
  targetId: `component:${to}`,
  evidence: [{ path: from, line, specifier, form }],
});

// ---------------------------------------------------------------- complete coverage

export const completeInput: SourceInput = {
  files: [
    { path: 'src/app.ts', text: "import { showTasks } from './tasks/task-list';\nimport { signIn } from './users/sign-in';\nexport * from './tasks/task-list';\nsignIn();\nshowTasks();\n" },
    { path: 'src/shared/format.ts', text: 'export const formatDate = (value: string) => value.slice(0, 10);\n' },
    { path: 'src/tasks/task-list.ts', text: "import { loadTasks } from './task-store';\nimport type { User } from '../users/user';\nexport { formatDate } from '../shared/format';\nexport const showTasks = (user?: User) => loadTasks(user?.id);\n" },
    { path: 'src/tasks/task-store.ts', text: "import { Pool } from 'pg';\nexport const loadTasks = (id?: string) => new Pool().query('select 1', [id]);\n" },
    { path: 'src/users/sign-in.ts', text: "import type { User } from './user';\nimport { formatDate } from '../shared/format';\nexport const signIn = (): User => ({ id: formatDate('2027-01-01') });\n" },
    { path: 'src/users/user.ts', text: 'export interface User { id: string }\n' },
  ],
  skipped: [],
  withheld: [],
  settingsFiles: [],
  listing: 'complete',
};

export const completeAnalysis: SourceAnalysis = {
  architecture: {
    schemaVersion: 3,
    tiers: [
      { id: 'tier:interface', name: 'Interface', order: 1 },
      { id: 'tier:logic', name: 'Logic', order: 2 },
      { id: 'tier:data', name: 'Data', order: 3 },
    ],
    groups: [
      { id: 'group:app', name: 'App', description: '', isShared: false, tierId: 'tier:interface', origin: 'suggested' },
      { id: 'group:data', name: 'Data sources', description: '', isShared: false, tierId: 'tier:data', origin: 'suggested' },
      { id: 'group:shared', name: 'Shared', description: '', isShared: true, tierId: null, origin: 'suggested' },
      { id: 'group:tasks', name: 'Tasks', description: '', isShared: false, tierId: 'tier:logic', origin: 'suggested' },
      { id: 'group:users', name: 'Users', description: '', isShared: false, tierId: 'tier:logic', origin: 'suggested' },
    ],
    components: [
      moduleOf('src/app.ts', 'group:app', 5, 3, 1),
      moduleOf('src/shared/format.ts', 'group:shared', 1, 0, 1),
      moduleOf('src/tasks/task-list.ts', 'group:tasks', 4, 3, 2),
      moduleOf('src/tasks/task-store.ts', 'group:tasks', 2, 1, 1),
      moduleOf('src/users/sign-in.ts', 'group:users', 3, 2, 1),
      moduleOf('src/users/user.ts', 'group:users', 1, 0, 1),
      { ...moduleOf('/postgresql', 'group:data', 0, null, null), name: 'PostgreSQL', path: null, kind: 'data-source', facts: {} },
    ],
    dependencies: [
      {
        // Two imports of the same file are one dependency with two pieces of evidence.
        ...dependency('src/app.ts', 'src/tasks/task-list.ts', 1, './tasks/task-list'),
        evidence: [
          { path: 'src/app.ts', line: 1, specifier: './tasks/task-list', form: 'import' },
          { path: 'src/app.ts', line: 3, specifier: './tasks/task-list', form: 're-export' },
        ],
      },
      dependency('src/app.ts', 'src/users/sign-in.ts', 2, './users/sign-in'),
      dependency('src/tasks/task-list.ts', 'src/shared/format.ts', 3, '../shared/format', 're-export'),
      dependency('src/tasks/task-list.ts', 'src/tasks/task-store.ts', 1, './task-store'),
      dependency('src/tasks/task-list.ts', 'src/users/user.ts', 2, '../users/user', 'type-import'),
      dependency('src/tasks/task-store.ts', '/postgresql', 1, 'pg'),
      dependency('src/users/sign-in.ts', 'src/shared/format.ts', 2, '../shared/format'),
      dependency('src/users/sign-in.ts', 'src/users/user.ts', 1, './user', 'type-import'),
    ],
    otherImports: [{ path: 'src/tasks/task-store.ts', line: 1, specifier: 'pg', form: 'import', target: 'external', name: 'pg' }],
    coverage: { complete: true, analysedFiles: 6, failedFiles: [], missing: 0, excluded: 0, unverified: 0, affectedComponentIds: [] },
    files: completeFiles,
    factsVersion: '1',
    // Signal names, weights and confidence values are placeholders. Y5 decides the real ones.
    classifications: [
      {
        target: 'component', targetId: 'component:src/tasks/task-list.ts', field: 'groupId', value: 'group:tasks', confidence: 0.75,
        signals: [
          { signal: 'folder-name', description: 'The file is in the folder "tasks"', supports: 'group:tasks', weight: 3 },
          { signal: 'imports', description: 'It imports from the folder "users"', supports: 'group:users', weight: 1 },
        ],
      },
      {
        target: 'component', targetId: 'component:/postgresql', field: 'kind', value: 'data-source', confidence: null,
        signals: [{ signal: 'package-name', description: 'The package "pg" connects to PostgreSQL', supports: 'data-source', weight: 1 }],
      },
      {
        target: 'group', targetId: 'group:shared', field: 'isShared', value: true, confidence: null,
        signals: [{ signal: 'folder-name', description: 'The folder is called "shared"', supports: true, weight: 1 }],
      },
      {
        // The signals disagree, so the engine does not decide. The group has no tier.
        target: 'group', targetId: 'group:shared', field: 'tierId', value: null, confidence: null,
        signals: [
          { signal: 'used-by', description: 'It is used by the group "Tasks"', supports: 'tier:logic', weight: 1 },
          { signal: 'content', description: 'It formats values for display', supports: 'tier:interface', weight: 1 },
        ],
      },
    ],
  },
  externalPackages: ['pg'],
  unresolved: [],
  limitations: [],
};

/** A person has set the tier of the group "Shared". The undecided classification stays as evidence. */
export const correctedArchitecture: Architecture = {
  ...completeAnalysis.architecture,
  groups: completeAnalysis.architecture.groups.map((g) =>
    g.id === 'group:shared' ? { ...g, tierId: 'tier:logic', origin: 'corrected' } : g,
  ),
};

// ---------------------------------------------------------------- a file was skipped, but nothing imports it

/** No import is unresolved. The coverage is still incomplete, because `src/main.ts` is unknown. */
export const skippedFileInput: SourceInput = {
  files: [{ path: 'src/user.ts', text: 'export interface User { id: string }\n' }],
  skipped: [
    { path: 'node_modules', kind: 'folder', reason: 'dependency-folder' },
    { path: 'src/main.ts', kind: 'file', reason: 'too-large' },
  ],
  withheld: [],
  settingsFiles: [],
  listing: 'complete',
};
export const skippedFileAnalysis: SourceAnalysis = {
  architecture: {
    schemaVersion: 3, tiers: [],
    groups: [{ id: 'group:app', name: 'App', description: '', isShared: false, tierId: null, origin: 'suggested' }],
    components: [moduleOf('src/user.ts', 'group:app', 1, 0, 1)],
    dependencies: [],
    otherImports: [],
    coverage: { complete: false, analysedFiles: 1, failedFiles: [], missing: 0, excluded: 0, unverified: 0, affectedComponentIds: [] },
    files: skippedFileFiles,
    factsVersion: '1',
    classifications: [],
  },
  externalPackages: [], unresolved: [], limitations: ['1 file was too large and was not analysed'],
};

/** Here a file imports the file that is too large, so its own dependencies are not fully known. */
export const skippedImportInput: SourceInput = {
  ...skippedFileInput,
  files: [{ path: 'src/user.ts', text: "import { start } from './main';\nstart();\n" }],
};
export const skippedImportAnalysis: SourceAnalysis = {
  ...skippedFileAnalysis,
  architecture: {
    ...skippedFileAnalysis.architecture,
    coverage: { ...skippedFileAnalysis.architecture.coverage, excluded: 1, affectedComponentIds: ['component:src/user.ts'] },
    files: skippedImportFiles,
    components: [moduleOf('src/user.ts', 'group:app', 2, 1, 0)],
    otherImports: [{ path: 'src/user.ts', line: 1, specifier: './main', form: 'import', target: 'excluded', name: null }],
  },
  unresolved: [{ path: 'src/user.ts', line: 1, specifier: './main', status: 'excluded', reason: 'The file is too large' }],
};

// ---------------------------------------------------------------- incomplete coverage

const appText = [
  "import { showTasks } from './tasks/task-list';",
  "import './styles.css';",
  "import { client } from './generated/client';",
  "import { formatDate } from '@/shared/format';",
  "import { settings } from './config/settings';",
  "import { OldPanel } from './old-panel';",
  'showTasks(client, formatDate, settings, OldPanel);',
  '',
].join('\n');

/** The list of files is complete, but some files were not analysed. */
export const incompleteInput: SourceInput = {
  files: [
    { path: 'src/app.ts', text: appText },
    { path: 'src/broken.ts', text: 'export const = ;\n' },
    { path: 'src/tasks/task-list.ts', text: 'export const showTasks = (...values: unknown[]) => values.length;\n' },
  ],
  skipped: [
    { path: 'src/generated', kind: 'folder', reason: 'build-output' },
    { path: 'src/styles.css', kind: 'file', reason: 'unsupported-type' },
  ],
  withheld: [{ folder: 'src/config', count: 1 }],
  settingsFiles: [],
  listing: 'complete',
};

export const incompleteAnalysis: SourceAnalysis = {
  architecture: {
    schemaVersion: 3,
    tiers: [],
    groups: [
      { id: 'group:app', name: 'App', description: '', isShared: false, tierId: null, origin: 'suggested' },
      { id: 'group:tasks', name: 'Tasks', description: '', isShared: false, tierId: null, origin: 'suggested' },
    ],
    components: [
      moduleOf('src/app.ts', 'group:app', 7, 6, 0),
      moduleOf('src/broken.ts', 'group:app', 1, null, null),
      moduleOf('src/tasks/task-list.ts', 'group:tasks', 1, 0, 1),
    ],
    dependencies: [dependency('src/app.ts', 'src/tasks/task-list.ts', 1, './tasks/task-list')],
    otherImports: [
      { path: 'src/app.ts', line: 2, specifier: './styles.css', form: 'side-effect-import', target: 'excluded', name: null },
      { path: 'src/app.ts', line: 3, specifier: './generated/client', form: 'import', target: 'unverified', name: null },
      { path: 'src/app.ts', line: 4, specifier: '@/shared/format', form: 'import', target: 'unverified', name: null },
      { path: 'src/app.ts', line: 5, specifier: './config/settings', form: 'import', target: 'unverified', name: null },
      { path: 'src/app.ts', line: 6, specifier: './old-panel', form: 'import', target: 'missing', name: null },
    ],
    coverage: {
      complete: false, analysedFiles: 2, failedFiles: ['src/broken.ts'],
      missing: 1, excluded: 1, unverified: 3,
      affectedComponentIds: ['component:src/app.ts', 'component:src/broken.ts'],
    },
    files: incompleteFiles,
    factsVersion: '1',
    classifications: [],
  },
  externalPackages: [],
  unresolved: [
    { path: 'src/app.ts', line: 2, specifier: './styles.css', status: 'excluded', reason: 'The file type is not analysed' },
    { path: 'src/app.ts', line: 3, specifier: './generated/client', status: 'unverified', reason: 'The target is inside a skipped folder' },
    { path: 'src/app.ts', line: 4, specifier: '@/shared/format', status: 'unverified', reason: 'This form of import is not supported yet' },
    { path: 'src/app.ts', line: 5, specifier: './config/settings', status: 'unverified', reason: 'Files were withheld in this folder' },
    { path: 'src/app.ts', line: 6, specifier: './old-panel', status: 'missing', reason: 'The project contains no such file' },
  ],
  limitations: ['1 file could not be parsed'],
};

/** The same files, but not all files of the project are known. Nothing may be called missing. */
export const partialInput: SourceInput = {
  ...incompleteInput,
  skipped: [...incompleteInput.skipped, { path: 'src/zoom', kind: 'folder', reason: 'limit-reached' }],
  listing: 'partial',
};

export const partialAnalysis: SourceAnalysis = {
  ...incompleteAnalysis,
  architecture: {
    ...incompleteAnalysis.architecture,
    coverage: { ...incompleteAnalysis.architecture.coverage, missing: 0, unverified: 4 },
    otherImports: incompleteAnalysis.architecture.otherImports.map((i) => (i.target === 'missing' ? { ...i, target: 'unverified' } : i)),
  },
  unresolved: incompleteAnalysis.unresolved.map((item) =>
    item.status === 'missing' ? { ...item, status: 'unverified', reason: 'The list of files is not complete' } : item,
  ),
  limitations: ['1 file could not be parsed', 'The list of files is not complete'],
};
