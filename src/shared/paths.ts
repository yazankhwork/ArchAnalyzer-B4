/** Addresses of the screens. Use these functions instead of writing addresses by hand. */
const project = (projectId: string) => `/projects/${encodeURIComponent(projectId)}`;

export const paths = {
  login: '/login',
  register: '/register',
  projects: '/projects',
  /** `key` is the key of a screen in app/project-screens.tsx, for example `graph` or `source`. */
  projectScreen: (projectId: string, key: string) => `${project(projectId)}/${key}`,
  /** Without an analysis ID: the newest analysis. */
  analysis: (projectId: string, analysisId?: string) => `${project(projectId)}/analysis${analysisId ? `/${encodeURIComponent(analysisId)}` : ''}`,
  history: (projectId: string) => `${project(projectId)}/history`,
  explanation: (projectId: string, analysisId: string, formulaKey: string, scopeId: string) =>
    `${project(projectId)}/analysis/${encodeURIComponent(analysisId)}/explanation?${new URLSearchParams({ formula: formulaKey, place: scopeId })}`,
};
