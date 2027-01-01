/**
 * Stand-ins for a server that does not exist yet or is not running.
 *
 * They calculate nothing. Every analysis is one of the hand-written examples
 * of packages/contracts. Changes last until the page is reloaded, and
 * passwords are never kept.
 */
import type { Analysis, Configuration, SourceAnalysis, Step } from '@archanalyzer/contracts';
import * as example from '@archanalyzer/contracts/examples';
import { ApiError } from '../api-error.ts';
import type { AnalysisRun, AnalysisService, AnalysisSummary, AuthService, Project, ProjectService, User } from '../types.ts';

const copy = <T>(value: T): T => structuredClone(value);
const notFound = () => new ApiError('http', 'This was not found. It may have been deleted.', { status: 404 });

export function createStandInAuth(): AuthService {
  let user: User | null = null;
  const enter = (name: string, email: string) => (user = { id: 'example-user', name, email: email.trim().toLowerCase() });
  return {
    currentUser: async () => user,
    signIn: async ({ email }) => enter(email.split('@')[0] ?? email, email),
    register: async ({ name, email }) => enter(name.trim(), email),
    signOut: async () => void (user = null),
  };
}

export const EXAMPLE_PROJECTS: readonly Project[] = [
  { id: 'example-complete', name: 'Task board', description: 'Example: the complete source code was read.', createdAt: '2026-12-20T09:00:00.000Z', updatedAt: '2026-12-30T15:20:00.000Z' },
  { id: 'example-incomplete', name: 'Task board, partly read', description: 'Example: some files and imports could not be read.', createdAt: '2026-12-21T09:00:00.000Z', updatedAt: '2026-12-29T10:00:00.000Z' },
  { id: 'example-new', name: 'New project', description: '', createdAt: '2026-12-28T09:00:00.000Z', updatedAt: '2026-12-28T09:00:00.000Z' },
];

export function createStandInProjects(): ProjectService {
  let projects: Project[] = copy([...EXAMPLE_PROJECTS]);
  let counter = 0;
  const find = (id: string) => {
    const project = projects.find((p) => p.id === id);
    if (!project) throw notFound();
    return project;
  };
  const checkName = (name: string, ownId?: string) => {
    if (projects.some((p) => p.id !== ownId && p.name.toLowerCase() === name.toLowerCase())) {
      throw new ApiError('http', 'A project with this name already exists', { status: 409 });
    }
  };
  return {
    list: async () => copy(projects),
    get: async (id) => copy(find(id)),
    async create({ name, description }) {
      checkName(name);
      const now = new Date().toISOString();
      const project = { id: `example-created-${(counter += 1)}`, name, description, createdAt: now, updatedAt: now };
      projects = [project, ...projects];
      return copy(project);
    },
    async update(id, { name, description }) {
      checkName(name, id);
      const project = { ...find(id), name, description, updatedAt: new Date().toISOString() };
      projects = projects.map((p) => (p.id === id ? project : p));
      return copy(project);
    },
    async remove(id) {
      find(id);
      projects = projects.filter((p) => p.id !== id);
    },
  };
}

interface RunInput {
  id: string;
  projectId: string;
  createdAt: string;
  outdated: boolean;
  source: SourceAnalysis;
  configuration: Configuration;
  analysis: Analysis;
}

/** Puts the examples of the contracts together the way the server should. */
export function exampleRun({ id, projectId, createdAt, outdated, source, configuration, analysis }: RunInput): AnalysisRun {
  const formula = configuration.formulas.find((f) => f.key === configuration.headline);
  const result = analysis.results.find((r) => r.formulaKey === configuration.headline && r.scope === 'architecture');
  return copy({
    id, projectId, createdAt, outdated,
    sourceLabel: 'Example source code',
    headline: formula && result ? { name: formula.name, outcome: result.outcome, label: result.label, unit: formula.unit, decimals: formula.decimals } : null,
    findingCount: analysis.findings.length,
    errorCount: analysis.errors.length,
    analysis, configuration,
    architecture: source.architecture,
    catalogue: example.exampleCatalogue,
  });
}

const EXPLANATIONS: [formulaKey: string, scopeId: string, step: Step][] = [
  ['example_ratio', 'group:tasks', example.ratioExplanation],
  ['example_ratio', 'group:users', example.usersRatioExplanation],
  ['example_ratio', 'group:shared', example.undefinedExplanation],
  ['example_sum', 'group:tasks', example.sumExplanation],
  ['example_average', 'architecture', example.averageExplanation],
];

const exampleRuns = (): AnalysisRun[] => [
  exampleRun({ id: 'run-2', projectId: 'example-complete', createdAt: '2026-12-30T15:20:00.000Z', outdated: false, source: example.completeAnalysis, configuration: example.configurationBefore, analysis: example.analysisBefore }),
  exampleRun({ id: 'run-1', projectId: 'example-complete', createdAt: '2026-12-28T08:05:00.000Z', outdated: true, source: example.completeAnalysis, configuration: example.configurationAfter, analysis: example.analysisAfter }),
  exampleRun({ id: 'run-3', projectId: 'example-incomplete', createdAt: '2026-12-29T10:00:00.000Z', outdated: true, source: example.incompleteAnalysis, configuration: example.configurationSumOnly, analysis: example.analysisIncomplete }),
];

const toSummary = ({ id, projectId, createdAt, sourceLabel, outdated, headline, findingCount, errorCount }: AnalysisRun): AnalysisSummary =>
  copy({ id, projectId, createdAt, sourceLabel, outdated, headline, findingCount, errorCount });

/**
 * @param everyProject Show the example analyses in every project. Used when the projects are real:
 *   their IDs are not known here. The application then says that the analyses are examples.
 */
export function createStandInAnalyses({ everyProject = false, runs = exampleRuns() }: { everyProject?: boolean; runs?: AnalysisRun[] } = {}): AnalysisService {
  let counter = 0;
  const added = new Map<string, AnalysisRun[]>();
  const runsOf = (projectId: string) => {
    const source = everyProject ? runs.filter((r) => r.projectId === 'example-complete').map((r) => ({ ...r, projectId })) : runs.filter((r) => r.projectId === projectId);
    return [...(added.get(projectId) ?? []), ...source];
  };
  const find = (projectId: string, id: string) => {
    const run = runsOf(projectId).find((r) => r.id === id);
    if (!run) throw notFound();
    return run;
  };
  return {
    list: async (projectId) => runsOf(projectId).map(toSummary),
    get: async (projectId, id) => copy(find(projectId, id)),
    async recalculate(projectId) {
      const latest = runsOf(projectId)[0];
      if (!latest) throw new ApiError('http', 'This project has no source code yet.', { status: 409 });
      const run = { ...copy(latest), id: `run-new-${(counter += 1)}`, createdAt: new Date().toISOString(), outdated: false };
      added.set(projectId, [run, ...(added.get(projectId) ?? [])]);
      return toSummary(run);
    },
    async explain(projectId, id, formulaKey, scopeId) {
      const { analysis } = find(projectId, id);
      // The explanations belong to the formula versions of `analysisBefore`.
      const result = analysis.results.find((r) => r.formulaKey === formulaKey && r.scopeId === scopeId);
      const step = EXPLANATIONS.find(([key, scope, s]) => key === formulaKey && scope === scopeId && s.source?.type === 'formula' && s.source.versionId === result?.versionId)?.[2];
      // `example_average` keeps its version when `example_ratio` changes, so compare the value too.
      if (!step || JSON.stringify(step.outcome) !== JSON.stringify(result?.outcome)) {
        throw new ApiError('http', 'The example data contains no explanation for this value.', { status: 501 });
      }
      return copy(step);
    },
  };
}
