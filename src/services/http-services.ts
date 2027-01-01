import type { Step } from '@archanalyzer/contracts';
import { ApiError } from './api-error.ts';
import { unwrap, type HttpClient } from './http-client.ts';
import type { AnalysisRun, AnalysisService, AnalysisSummary, AuthService, Project, ProjectService, User } from './types.ts';

/** The server uses the column names of the database here. */
interface ServerProject {
  id: string;
  name: string;
  description: string;
  created_at: string;
  updated_at: string;
}

const toUser = ({ id, name, email }: User): User => ({ id, name, email });
const toProject = (p: ServerProject): Project => ({ id: p.id, name: p.name, description: p.description, createdAt: p.created_at, updatedAt: p.updated_at });
const segment = encodeURIComponent;

export function createHttpAuth(client: HttpClient): AuthService {
  return {
    async currentUser(signal) {
      try {
        return toUser(unwrap<User>(await client.get('/api/auth/me', { signal, reportExpiredSession: false }), 'user'));
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
    signIn: async (body) => toUser(unwrap<User>(await client.post('/api/auth/login', { body, reportExpiredSession: false }), 'user')),
    register: async (body) => toUser(unwrap<User>(await client.post('/api/auth/register', { body, reportExpiredSession: false }), 'user')),
    signOut: async () => void (await client.post('/api/auth/logout', { reportExpiredSession: false })),
  };
}

export function createHttpProjects(client: HttpClient): ProjectService {
  return {
    list: async (signal) => unwrap<ServerProject[]>(await client.get('/api/projects', { signal }), 'projects').map(toProject),
    get: async (id, signal) => toProject(unwrap<ServerProject>(await client.get(`/api/projects/${segment(id)}`, { signal }), 'project')),
    create: async (body) => toProject(unwrap<ServerProject>(await client.post('/api/projects', { body }), 'project')),
    update: async (id, body) => toProject(unwrap<ServerProject>(await client.patch(`/api/projects/${segment(id)}`, { body }), 'project')),
    remove: async (id) => void (await client.delete(`/api/projects/${segment(id)}`)),
  };
}

/** Written against the proposal in the README, because B5 does not exist yet. */
export function createHttpAnalyses(client: HttpClient): AnalysisService {
  const base = (projectId: string) => `/api/projects/${segment(projectId)}/analyses`;
  return {
    list: async (projectId, signal) => unwrap<AnalysisSummary[]>(await client.get(base(projectId), { signal }), 'analyses'),
    get: async (projectId, id, signal) => unwrap<AnalysisRun>(await client.get(`${base(projectId)}/${segment(id)}`, { signal }), 'analysis'),
    recalculate: async (projectId) => unwrap<AnalysisSummary>(await client.post(base(projectId)), 'analysis'),
    explain: async (projectId, id, formulaKey, scopeId, signal) => {
      const query = new URLSearchParams({ formulaKey, scopeId });
      return unwrap<Step>(await client.get(`${base(projectId)}/${segment(id)}/explanation?${query}`, { signal }), 'explanation');
    },
  };
}
