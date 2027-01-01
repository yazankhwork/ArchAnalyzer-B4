import { createHttpClient } from './http-client.ts';
import { createHttpAnalyses, createHttpAuth, createHttpProjects } from './http-services.ts';
import type { ServiceName, Services } from './types.ts';

const NAMES: readonly ServiceName[] = ['auth', 'projects', 'analyses'];
export const DEFAULT_API_URL = 'http://localhost:4000';

/** "analyses, auth" -> ["auth", "analyses"]. A wrong name is a mistake in the settings, so it throws. */
export function parseStandIns(value: string | undefined): ServiceName[] {
  const wanted = (value ?? '').split(',').map((name) => name.trim()).filter(Boolean);
  const unknown = wanted.find((name) => !NAMES.includes(name as ServiceName));
  if (unknown) throw new Error(`VITE_STAND_IN contains the unknown service "${unknown}"`);
  return NAMES.filter((name) => wanted.includes(name));
}

/** Everything comes from the server, except the services that VITE_STAND_IN names. */
export async function createServices({ apiUrl = DEFAULT_API_URL, standIn }: { apiUrl?: string | undefined; standIn?: string | undefined } = {}): Promise<Services> {
  const listeners = new Set<() => void>();
  const client = createHttpClient({ baseUrl: apiUrl.replace(/\/+$/, ''), onUnauthorized: () => listeners.forEach((listener) => listener()) });
  const standIns = parseStandIns(standIn);
  const services: Services = {
    auth: createHttpAuth(client),
    projects: createHttpProjects(client),
    analyses: createHttpAnalyses(client),
    standIns,
    onSessionExpired(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  if (standIns.length === 0) return services;

  // Loaded only when needed, so the examples are not part of the normal start.
  const examples = await import('./stand-in/index.ts');
  if (standIns.includes('auth')) services.auth = examples.createStandInAuth();
  if (standIns.includes('projects')) services.projects = examples.createStandInProjects();
  if (standIns.includes('analyses')) services.analyses = examples.createStandInAnalyses({ everyProject: !standIns.includes('projects') });
  return services;
}
