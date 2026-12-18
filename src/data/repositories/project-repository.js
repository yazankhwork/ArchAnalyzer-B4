/**
 * Project repository: the single owner of projects and their planned and
 * implemented architecture models.
 *
 * Data starts from the JSON fixtures. After the first change, projects and
 * architectures are saved to LocalStorage under one key and loaded from there
 * on the next visit. Reads always return copies, so a screen can never change
 * stored data by accident.
 *
 * In a future version these methods would call a server API instead.
 */
export const PROJECTS_KEY = 'archanalyzer-b4:projects';
export const SAVED_VERSION = 1;

/** Project created from uploaded files or an imported diagram reuses this sample. */
export const SAMPLE_PROJECT_ID = 'online-store';

export const PROJECT_NAME_MAX = 60;
export const DESCRIPTION_MAX = 200;

const copy = (value) => (value === null || value === undefined ? null : structuredClone(value));

function defaultCreateId() {
  return `p-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function isValidSaved(saved) {
  return (
    saved?.version === SAVED_VERSION &&
    Array.isArray(saved.projects) &&
    Array.isArray(saved.architectures) &&
    saved.projects.every((p) => typeof p?.id === 'string' && typeof p?.name === 'string')
  );
}

function cleanText(value, max) {
  return String(value ?? '').trim().slice(0, max);
}

/**
 * @param {object} options
 * @param {{projects: object[], architectures: object[]}} options.fixtures
 * @param {ReturnType<import('./storage.js').createStorage>} options.storage
 * @param {() => string} [options.now]
 * @param {() => string} [options.createId]
 */
export function createProjectRepository({ fixtures, storage, now = () => new Date().toISOString(), createId = defaultCreateId }) {
  const fromFixtures = () => ({ projects: copy(fixtures.projects), architectures: copy(fixtures.architectures) });

  const saved = storage.readJSON(PROJECTS_KEY);
  let data = isValidSaved(saved) ? { projects: saved.projects, architectures: saved.architectures } : fromFixtures();
  let lastSaveOk = true;

  function save() {
    lastSaveOk = storage.writeJSON(PROJECTS_KEY, { version: SAVED_VERSION, ...data });
    return lastSaveOk;
  }

  const findProject = (id) => data.projects.find((p) => p.id === id) ?? null;
  const findArchitecture = (id) => data.architectures.find((a) => a.id === id) ?? null;
  const sampleArchitecture = (type) =>
    fixtures.architectures.find((a) => a.projectId === SAMPLE_PROJECT_ID && a.type === type);

  function requireProject(id) {
    const project = findProject(id);
    if (!project) throw new Error(`Project "${id}" was not found.`);
    return project;
  }

  function validName(name, exceptId = null) {
    const clean = cleanText(name, PROJECT_NAME_MAX + 1);
    if (!clean) throw new Error('Project name is required.');
    if (clean.length > PROJECT_NAME_MAX) throw new Error(`Project name must be at most ${PROJECT_NAME_MAX} characters.`);
    if (repository.nameExists(clean, exceptId)) throw new Error('A project with this name already exists.');
    return clean;
  }

  function newArchitecture(projectId, type, source) {
    const base = source ? copy(source) : { groups: [], components: [], dependencies: [], demoKey: null };
    return {
      ...base,
      id: `arch-${projectId}-${type}`,
      projectId,
      type,
      notes: source ? `Copy of the ${SAMPLE_PROJECT_ID} sample ${type} model.` : 'New planned design.',
    };
  }

  const repository = {
    /** false when the last change could not be written to LocalStorage */
    get persisted() {
      return storage.available && lastSaveOk;
    },

    /**
     * true when changes exist only in memory: the last write or reset failed.
     * Each write stores everything, so the next successful one clears this.
     * Unlike `persisted`, it stays false while nothing has been changed.
     */
    get hasUnstoredChanges() {
      return !lastSaveOk;
    },

    list() {
      return copy(data.projects);
    },

    get(id) {
      return copy(findProject(id));
    },

    /** @param {'planned' | 'implemented'} type */
    getArchitecture(projectId, type) {
      const project = findProject(projectId);
      const architectureId = project?.[`${type}ArchitectureId`];
      return architectureId ? copy(findArchitecture(architectureId)) : null;
    },

    nameExists(name, exceptId = null) {
      const wanted = cleanText(name, 1000).toLowerCase();
      return data.projects.some((p) => p.id !== exceptId && p.name.toLowerCase() === wanted);
    },

    /**
     * Create a project for one of the three dashboard workflows.
     * - design: empty planned model, draft
     * - import: copy of the sample planned model (simulated diagram import), draft
     * - upload: copy of the sample implemented model (simulated code extraction), analyzed
     * Uploaded files are never stored: only how many were selected.
     * @param {{name: string, description?: string, kind: 'design'|'import'|'upload', fileCount?: number, sampleScore?: number|null}} input
     */
    create({ name, description = '', kind, fileCount = 0, sampleScore = null }) {
      if (!['design', 'import', 'upload'].includes(kind)) throw new Error(`Unknown project kind: ${kind}`);
      const id = createId();
      const project = {
        id,
        name: validName(name),
        description: cleanText(description, DESCRIPTION_MAX),
        status: kind === 'upload' ? 'analyzed' : 'draft',
        detail: 'full',
        origin: kind,
        score: kind === 'upload' ? sampleScore : null,
        plannedArchitectureId: null,
        implementedArchitectureId: null,
        fileCount: kind === 'design' ? 0 : Math.max(0, Math.floor(Number(fileCount) || 0)),
        updatedAt: now(),
      };
      if (kind === 'upload') {
        const implemented = newArchitecture(id, 'implemented', sampleArchitecture('implemented'));
        data.architectures.push(implemented);
        project.implementedArchitectureId = implemented.id;
      } else {
        const planned = newArchitecture(id, 'planned', kind === 'import' ? sampleArchitecture('planned') : null);
        data.architectures.push(planned);
        project.plannedArchitectureId = planned.id;
      }
      data.projects.unshift(project);
      save();
      return copy(project);
    },

    /** Rename a project and/or change its description. */
    update(id, { name, description }) {
      const project = requireProject(id);
      if (name !== undefined) project.name = validName(name, id);
      if (description !== undefined) project.description = cleanText(description, DESCRIPTION_MAX);
      project.updatedAt = now();
      save();
      return copy(project);
    },

    /** Delete a project and its own architecture models. */
    remove(id) {
      const project = requireProject(id);
      const ownIds = [project.plannedArchitectureId, project.implementedArchitectureId].filter(Boolean);
      data.architectures = data.architectures.filter((a) => !ownIds.includes(a.id));
      data.projects = data.projects.filter((p) => p.id !== id);
      save();
    },

    /**
     * Save the planned (editable) model. The implemented model is never
     * changed by the editor.
     */
    savePlanned(projectId, architecture) {
      const project = requireProject(projectId);
      const planned = { ...copy(architecture), id: `arch-${projectId}-planned`, projectId, type: 'planned' };
      data.architectures = data.architectures.filter((a) => a.id !== project.plannedArchitectureId && a.id !== planned.id);
      data.architectures.push(planned);
      project.plannedArchitectureId = planned.id;
      project.updatedAt = now();
      save();
      return copy(planned);
    },

    /** Record the result of "Save & Analyze" (the score is a predefined demonstration value or null). */
    setAnalysis(projectId, { status, score }) {
      const project = requireProject(projectId);
      project.status = status;
      project.score = score;
      project.updatedAt = now();
      save();
      return copy(project);
    },

    /** Restore the original demonstration projects. */
    reset() {
      data = fromFixtures();
      lastSaveOk = storage.remove(PROJECTS_KEY);
    },
  };

  return repository;
}
