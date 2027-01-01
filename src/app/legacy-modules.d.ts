export interface LegacyProject {
  id: string;
  name: string;
}
export type LegacyMatch =
  | { status: 'matched'; name: string; params: Record<string, string>; query: Record<string, string>; route: { feature: string; title: string } }
  | { status: 'redirect'; to: string }
  | { status: 'not-found' };
export interface LegacyRepositories {
  projects: { get(id: string): LegacyProject | null };
}
export type HrefFor = (name: string, params?: Record<string, string>, query?: Record<string, string>) => string;

export function matchRoute(hash: string): LegacyMatch;
export const hrefFor: HrefFor;
export function createStore(): { setState(patch: object): void };
export function initializeRepositories(options: { baseUrl: string; documentUrl: string }): Promise<LegacyRepositories>;
export const FEATURES: Record<string, { mount(container: HTMLElement, context: object): void | (() => void) }>;
