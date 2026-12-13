/**
 * Search, filter and sort for the findings list (pure functions).
 */
export const SEVERITY_RANK = Object.freeze({ high: 3, medium: 2, low: 1 });

export const FINDING_SORTS = Object.freeze([
  { value: 'priority-desc', label: 'Priority: high to low' },
  { value: 'priority-asc', label: 'Priority: low to high' },
  { value: 'title', label: 'Title (A–Z)' },
]);

export const DEFAULT_FINDING_FILTERS = Object.freeze({ query: '', category: 'all', severity: 'all', groupId: 'all', sort: 'priority-desc' });

/** Distinct categories, in first-seen order. */
export function findingCategories(findings) {
  return [...new Set(findings.map((f) => f.category))];
}

/**
 * @param {object[]} findings
 * @param {{query?: string, category?: string, severity?: string, groupId?: string, sort?: string}} filters
 */
export function filterFindings(findings, filters = {}) {
  const { query, category, severity, groupId, sort } = { ...DEFAULT_FINDING_FILTERS, ...filters };
  const text = query.trim().toLowerCase();
  const result = findings.filter((f) => {
    if (category !== 'all' && f.category !== category) return false;
    if (severity !== 'all' && f.severity !== severity) return false;
    if (groupId !== 'all' && !f.groupIds.includes(groupId)) return false;
    if (!text) return true;
    return `${f.id} ${f.title} ${f.affectedLabel} ${f.summary} ${f.category}`.toLowerCase().includes(text);
  });

  const rank = (f) => SEVERITY_RANK[f.severity] ?? 0;
  const comparators = {
    'priority-desc': (a, b) => rank(b) - rank(a) || a.id.localeCompare(b.id),
    'priority-asc': (a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id),
    title: (a, b) => a.title.localeCompare(b.title),
  };
  return result.sort(comparators[sort] ?? comparators['priority-desc']);
}

/** Highest predefined score among the available improvements ("Estimated potential"). */
export function estimatedPotential(dataset) {
  const scores = (dataset?.improvements ?? []).map((i) => i.result.score);
  return scores.length ? Math.max(...scores) : null;
}
