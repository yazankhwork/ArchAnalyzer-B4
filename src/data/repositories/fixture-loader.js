/**
 * Loads the demonstration JSON files from public/data/ with the Fetch API.
 *
 * URLs are relative to the application's base path, so the files load both
 * from the development server and from a build served in a nested folder.
 * This is the only module that fetches data.
 */
export const FIXTURE_FILES = Object.freeze({
  projects: 'projects.json',
  architectures: 'architectures.json',
  demoAnalysis: 'demo-analysis.json',
});

export class FixtureLoadError extends Error {
  constructor(file, message) {
    super(message);
    this.name = 'FixtureLoadError';
    this.file = file;
  }
}

/**
 * "./" + "projects.json" -> "./data/projects.json", resolved against the
 * document URL when one is given.
 */
export function fixtureUrl(file, { baseUrl = './', documentUrl } = {}) {
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const relative = `${base}data/${file}`;
  return documentUrl ? new URL(relative, documentUrl).href : relative;
}

async function loadJson(file, { fetchFn, baseUrl, documentUrl }) {
  let response;
  try {
    response = await fetchFn(fixtureUrl(file, { baseUrl, documentUrl }));
  } catch {
    throw new FixtureLoadError(file, `Could not download ${file}. Check that the development server is running.`);
  }
  if (!response.ok) throw new FixtureLoadError(file, `${file} could not be loaded (HTTP ${response.status}).`);
  try {
    return JSON.parse(await response.text());
  } catch {
    throw new FixtureLoadError(file, `${file} does not contain valid JSON.`);
  }
}

/**
 * @param {{fetchFn?: Function, baseUrl?: string, documentUrl?: string}} options
 * @returns {Promise<{projects: object[], architectures: object[], datasets: Record<string, object>}>}
 */
export async function loadFixtures({ fetchFn = globalThis.fetch, baseUrl = './', documentUrl } = {}) {
  const options = { fetchFn, baseUrl, documentUrl };
  const [projects, architectures, demoAnalysis] = await Promise.all([
    loadJson(FIXTURE_FILES.projects, options),
    loadJson(FIXTURE_FILES.architectures, options),
    loadJson(FIXTURE_FILES.demoAnalysis, options),
  ]);

  if (!Array.isArray(projects?.projects)) throw new FixtureLoadError(FIXTURE_FILES.projects, 'Missing "projects" list.');
  if (!Array.isArray(architectures?.architectures)) {
    throw new FixtureLoadError(FIXTURE_FILES.architectures, 'Missing "architectures" list.');
  }
  if (!demoAnalysis?.datasets || typeof demoAnalysis.datasets !== 'object') {
    throw new FixtureLoadError(FIXTURE_FILES.demoAnalysis, 'Missing "datasets" object.');
  }

  return {
    projects: projects.projects,
    architectures: architectures.architectures,
    datasets: demoAnalysis.datasets,
  };
}
