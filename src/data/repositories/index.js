/**
 * Data access entry point: loads the JSON fixtures once and creates the
 * repositories that screens use through ctx.repositories.
 */
import { loadFixtures } from './fixture-loader.js';
import { createStorage, detectBrowserStorage } from './storage.js';
import { createProjectRepository } from './project-repository.js';
import { createSessionRepository } from './session-repository.js';
import { createDemoAnalysisRepository } from './demo-analysis-repository.js';
import { createThemeRepository } from './theme-repository.js';

/**
 * @param {object} [options]
 * @param {Function} [options.fetchFn]
 * @param {string} [options.baseUrl] Vite's import.meta.env.BASE_URL
 * @param {string} [options.documentUrl] document.baseURI
 * @param {Storage|null} [options.localBackend]
 * @param {Storage|null} [options.sessionBackend]
 */
export async function initializeRepositories({
  fetchFn,
  baseUrl,
  documentUrl,
  localBackend = detectBrowserStorage('localStorage'),
  sessionBackend = detectBrowserStorage('sessionStorage'),
} = {}) {
  const fixtures = await loadFixtures({ fetchFn, baseUrl, documentUrl });
  const local = createStorage(localBackend);
  const session = createStorage(sessionBackend);

  return {
    storageAvailable: local.available,
    projects: createProjectRepository({ fixtures, storage: local }),
    session: createSessionRepository({ local, session }),
    demo: createDemoAnalysisRepository(fixtures.datasets),
    theme: createThemeRepository({ storage: local }),
  };
}
