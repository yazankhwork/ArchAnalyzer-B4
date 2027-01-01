import type { Project } from '../../services/types.ts';

export type ProjectSort = 'updated' | 'name';

export const SORT_OPTIONS: readonly { value: ProjectSort; label: string }[] = [
  { value: 'updated', label: 'Last changed first' },
  { value: 'name', label: 'Name A to Z' },
];

/** Projects whose name or description contains the text, in the chosen order. */
export function selectProjects(projects: readonly Project[], { query, sort }: { query: string; sort: ProjectSort }): Project[] {
  const text = query.trim().toLowerCase();
  return projects
    .filter((p) => `${p.name}\n${p.description}`.toLowerCase().includes(text))
    .sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : Date.parse(b.updatedAt) - Date.parse(a.updatedAt)));
}
