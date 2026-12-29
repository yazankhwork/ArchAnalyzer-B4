/**
 * Project Dashboard view ("My Projects", spec page 4). Renders what it is
 * given and reports user actions through callbacks.
 */
import { el } from '../../shared/components/dom.js';
import {
  badge,
  button,
  dataTable,
  emptyState,
  formatScore,
  INPUT_CLASS,
  metricCard,
  pageHeader,
  scoreTone,
  selectInput,
} from '../../shared/components/ui.js';
import { menuButton } from '../../shared/components/menu.js';
import { SORT_OPTIONS, STATUS_FILTERS } from './project-list.js';

const CREATE_OPTIONS = [
  { kind: 'upload', title: 'Upload Source Code', text: 'Analyze existing code' },
  { kind: 'import', title: 'Import Architecture', text: 'Import existing diagram' },
  { kind: 'design', title: 'Design Architecture', text: 'Create a planned design' },
];

const SCORE_CLASS = { good: 'text-score-good', warn: 'text-score-warn', muted: 'text-muted' };
const STATUS_LABEL = { analyzed: 'Analyzed', draft: 'Draft' };
const ORIGIN_TAG = { upload: 'Sample architecture', import: 'Sample architecture' };

/** Page skeleton. The table region is filled separately so typing in search keeps focus. */
export function dashboardView({ stats, filters, onCreate, onFilterChange, onReset }) {
  const tableRegion = el('div', { id: 'project-table-region' });
  const view = el(
    'div',
    { class: 'space-y-6' },
    pageHeader({ title: 'My Projects', subtitle: 'Manage, evaluate and improve your software architectures' }),
    el(
      'div',
      { class: 'grid gap-4 md:grid-cols-3' },
      CREATE_OPTIONS.map((option) =>
        el(
          'button',
          {
            type: 'button',
            class: 'rounded-xl border border-line bg-panel p-5 text-left hover:border-link hover:bg-panel-raised',
            on: { click: () => onCreate(option.kind) },
          },
          el('span', { class: 'block text-xl font-bold text-link' }, option.title),
          el('span', { class: 'mt-1 block text-sm text-muted' }, option.text),
        ),
      ),
    ),
    el(
      'div',
      { class: 'grid gap-4 md:grid-cols-3' },
      metricCard({ label: 'Total projects', value: String(stats.total) }),
      metricCard({ label: 'Analyzed', value: String(stats.analyzed) }),
      metricCard({ label: 'Draft designs', value: String(stats.drafts) }),
    ),
    el(
      'section',
      { class: 'space-y-4 rounded-xl bg-panel p-5', 'aria-labelledby': 'project-list-title' },
      el('h2', { id: 'project-list-title', class: 'sr-only' }, 'Project list'),
      el(
        'div',
        { class: 'grid gap-3 md:grid-cols-[1fr_auto_auto]' },
        el(
          'label',
          { class: 'block' },
          el('span', { class: 'sr-only' }, 'Search projects'),
          el('input', {
            type: 'search',
            value: filters.query,
            placeholder: 'Search projects...',
            class: INPUT_CLASS,
            on: { input: (event) => onFilterChange({ query: event.target.value }) },
          }),
        ),
        el(
          'label',
          { class: 'block' },
          el('span', { class: 'sr-only' }, 'Filter by status'),
          selectInput(STATUS_FILTERS, filters.status, { on: { change: (event) => onFilterChange({ status: event.target.value }) } }),
        ),
        el(
          'label',
          { class: 'block' },
          el('span', { class: 'sr-only' }, 'Sort projects'),
          selectInput(SORT_OPTIONS, filters.sort, { on: { change: (event) => onFilterChange({ sort: event.target.value }) } }),
        ),
      ),
      tableRegion,
    ),
    el(
      'div',
      { class: 'flex flex-wrap items-center justify-between gap-3 text-sm text-muted' },
      el('p', {}, 'Scores are illustrative demonstration values, not the result of a real analysis.'),
      button('Reset demo data', { variant: 'ghost', onClick: onReset }),
    ),
  );
  return { view, tableRegion };
}

/**
 * @param {{projects: object[], totalCount: number, hrefForOpen: (p: object) => string,
 *          onRename: Function, onDelete: Function, onClearFilters: Function}} options
 */
export function projectTable({ projects, totalCount, hrefForOpen, onRename, onDelete, onClearFilters }) {
  if (totalCount === 0) {
    return emptyState({
      title: 'No projects yet',
      message: 'Create a project with one of the three options above, or restore the demonstration projects with "Reset demo data".',
    });
  }
  if (projects.length === 0) {
    return emptyState({
      title: 'No matching projects',
      message: 'No project matches the current search and filter.',
      actions: [button('Clear search and filter', { onClick: onClearFilters })],
    });
  }

  return el(
    'div',
    {},
    el('p', { class: 'sr-only', role: 'status' }, `${projects.length} of ${totalCount} projects shown`),
    dataTable({
      caption: 'Projects',
      columns: [{ label: 'Project' }, { label: 'Score' }, { label: 'Status' }, { label: 'Action', class: 'text-right' }],
      rows: projects.map((project) => [
        el(
          'div',
          {},
          el('a', { href: hrefForOpen(project), class: 'font-medium text-heading hover:text-link' }, project.name),
          ORIGIN_TAG[project.origin] && el('span', { class: 'ml-2' }, badge(ORIGIN_TAG[project.origin])),
          project.detail === 'summary' && el('span', { class: 'ml-2' }, badge('Summary only')),
          project.description && el('p', { class: 'mt-0.5 max-w-md truncate text-xs text-muted' }, project.description),
        ),
        el('span', { class: `font-semibold ${SCORE_CLASS[scoreTone(project.score)]}` }, formatScore(project.score)),
        el('span', { class: 'text-muted' }, STATUS_LABEL[project.status] ?? project.status),
        el(
          'div',
          { class: 'flex items-center justify-end gap-1 whitespace-nowrap' },
          el('a', { href: hrefForOpen(project), class: 'rounded px-1 text-link hover:underline', 'aria-label': `Open ${project.name}` }, 'Open'),
          el('span', { class: 'text-muted', 'aria-hidden': 'true' }, '/'),
          menuButton({
            label: 'More',
            ariaLabel: `More actions for ${project.name}`,
            items: [
              { label: 'Rename', onSelect: () => onRename(project) },
              { label: 'Delete', danger: true, onSelect: () => onDelete(project) },
            ],
          }),
        ),
      ]),
    }),
  );
}
