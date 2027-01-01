/**
 * What the screens need from the server. Screens use only these interfaces,
 * so they work with the real server and with the stand-ins in the same way.
 */
import type { Analysis, Architecture, Configuration, MeasurementDefinition, Outcome, Step } from '@archanalyzer/contracts';

export interface User {
  id: string;
  name: string;
  email: string;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectInput {
  name: string;
  description: string;
}

/** The value of the formula that the configuration names as `headline`, ready to display. */
export interface Headline {
  name: string;
  outcome: Outcome;
  label: string | null;
  unit: string;
  decimals: number;
}

/** One row of the analysis history. Proposed for B5: see "Proposed analysis API" in the README. */
export interface AnalysisSummary {
  id: string;
  projectId: string;
  createdAt: string;
  /** Where the source code came from, for example "GitHub: owner/repository @ 1a2b3c4". */
  sourceLabel: string;
  /** True if the architecture or the active formulas changed after this analysis. The server decides. */
  outdated: boolean;
  /** `null` if no headline formula is configured, or if the analysis has errors. */
  headline: Headline | null;
  findingCount: number;
  errorCount: number;
}

/** One saved analysis with everything that is needed to show it, also after later changes. */
export interface AnalysisRun extends AnalysisSummary {
  analysis: Analysis;
  /** The formula versions that were used. */
  configuration: Configuration;
  /** The architecture as it was when this analysis ran. */
  architecture: Architecture;
  /** Labels and descriptions of the measurements. */
  catalogue: MeasurementDefinition[];
}

export interface AuthService {
  /** The signed-in user, or `null`. */
  currentUser(signal?: AbortSignal): Promise<User | null>;
  signIn(input: { email: string; password: string }): Promise<User>;
  register(input: { name: string; email: string; password: string }): Promise<User>;
  signOut(): Promise<void>;
}

export interface ProjectService {
  list(signal?: AbortSignal): Promise<Project[]>;
  get(id: string, signal?: AbortSignal): Promise<Project>;
  create(input: ProjectInput): Promise<Project>;
  update(id: string, input: ProjectInput): Promise<Project>;
  remove(id: string): Promise<void>;
}

export interface AnalysisService {
  /** Newest first. */
  list(projectId: string, signal?: AbortSignal): Promise<AnalysisSummary[]>;
  get(projectId: string, analysisId: string, signal?: AbortSignal): Promise<AnalysisRun>;
  /** Calculates again with the saved architecture and the active formulas. Needs no new upload. */
  recalculate(projectId: string): Promise<AnalysisSummary>;
  explain(projectId: string, analysisId: string, formulaKey: string, scopeId: string, signal?: AbortSignal): Promise<Step>;
}

export type ServiceName = 'auth' | 'projects' | 'analyses';

export interface Services {
  auth: AuthService;
  projects: ProjectService;
  analyses: AnalysisService;
  /** Services that answer with example data. The application shows a notice if this is not empty. */
  standIns: readonly ServiceName[];
  /** Called when the server no longer accepts the session. Returns a function that stops listening. */
  onSessionExpired(listener: () => void): () => void;
}
