/**
 * Search, filter, sort and summary counts for the project list, and the
 * shared state left after a delete or reset (pure functions, used by the
 * dashboard controller and the tests).
 */
export const STATUS_FILTERS = Object.freeze([
  { value: 'all', label: 'All statuses' },
  { value: 'analyzed', label: 'Analyzed' },
  { value: 'draft', label: 'Draft' },
]);

export const SORT_OPTIONS = Object.freeze([
  { value: 'updated', label: 'Recently updated' },
  { value: 'name', label: 'Name (A–Z)' },
  { value: 'score', label: 'Score (high to low)' },
]);

/**
 * @param {object[]} projects
 * @param {{query?: string, status?: string, sort?: string}} options
 */
export function filterProjects(projects, { query = '', status = 'all', sort = 'updated' } = {}) {
  const text = query.trim().toLowerCase();
  const result = projects.filter((project) => {
    if (status !== 'all' && project.status !== status) return false;
    if (!text) return true;
    return `${project.name} ${project.description ?? ''}`.toLowerCase().includes(text);
  });

  const byName = (a, b) => a.name.localeCompare(b.name);
  const comparators = {
    name: byName,
    // Projects without a score go last.
    score: (a, b) => (b.score ?? -1) - (a.score ?? -1) || byName(a, b),
    updated: (a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)) || byName(a, b),
  };
  return result.sort(comparators[sort] ?? comparators.updated);
}

/** Counts for the three summary tiles (spec page 4). */
export function projectStats(projects) {
  return {
    total: projects.length,
    analyzed: projects.filter((p) => p.status === 'analyzed').length,
    drafts: projects.filter((p) => p.status === 'draft').length,
  };
}

/**
 * Where "Open" leads: projects with only an implemented model (uploads) and
 * summary-only projects open in Analysis; the others open in the Editor.
 */
export function openTarget(project) {
  if (project.detail === 'summary' || (!project.plannedArchitectureId && project.implementedArchitectureId)) {
    return { route: 'analysis', query: { model: 'implemented' } };
  }
  return { route: 'editor', query: {} };
}

/**
 * Store patch after deleting a project: forget its simulation, its unsaved
 * editor work and, if it was open, the current project. The input is not changed.
 */
export function stateAfterRemoval({ simulation, editorDrafts, currentProjectId }, projectId) {
  const without = (entries) => Object.fromEntries(Object.entries(entries).filter(([id]) => id !== projectId));
  return {
    simulation: without(simulation),
    editorDrafts: without(editorDrafts),
    currentProjectId: currentProjectId === projectId ? null : currentProjectId,
  };
}

/** Store patch after "Reset demo data": nothing from the previous projects is kept. */
export function stateAfterReset() {
  return { simulation: {}, editorDrafts: {}, currentProjectId: null };
}

/** "3 files, 12.4 KB" */
export function describeFiles(files) {
  const list = Array.from(files ?? []);
  const bytes = list.reduce((sum, file) => sum + (file.size ?? 0), 0);
  const size = bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${list.length} ${list.length === 1 ? 'file' : 'files'}, ${size}`;
}
