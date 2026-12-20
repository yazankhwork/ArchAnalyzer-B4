/**
 * Architecture Analysis views (spec page 6). All scores, per-group values
 * and dependency types come from the predefined demonstration dataset.
 */
import { el } from '../../shared/components/dom.js';
import {
  button,
  card,
  dataTable,
  formatScore,
  illustrativeTag,
  linkButton,
  metricCard,
  scoreTone,
  sectionTitle,
  segmentedControl,
} from '../../shared/components/ui.js';
import { graphLegend, renderArchitectureGraph } from '../../shared/components/graph.js';
import {
  componentName,
  componentsInGroup,
  findComponent,
  findGroup,
  groupName,
  incomingDependencies,
  outgoingDependencies,
} from '../../shared/utils/architecture.js';

export const HIGHLIGHT_MODES = [
  { value: 'findings', label: 'Finding-related' },
  { value: 'external', label: 'Cross-group dependencies' },
  { value: 'shared', label: 'Shared library' },
  { value: 'none', label: 'None' },
];

export const ENGINE_PENDING_MESSAGE = 'Architecture evaluation will be available when the analysis engine is implemented.';

/** Which graph elements to highlight for a mode (predefined lists, nothing calculated). */
export function highlightFor(mode, architecture, baseline) {
  if (!baseline) return {};
  if (mode === 'findings') return { components: baseline.findingComponentIds, dependencies: baseline.findingDependencyIds };
  if (mode === 'external') return { dependencies: baseline.externalDependencyIds };
  if (mode === 'shared') {
    return { dependencies: baseline.sharedDependencyIds, groups: architecture.groups.filter((g) => g.isShared).map((g) => g.id) };
  }
  return {};
}

export function modelSwitcher({ projectId, model, hrefFor }) {
  return segmentedControl({
    label: 'Architecture model',
    current: model,
    options: [
      { value: 'planned', label: 'Planned', href: hrefFor('analysis', { id: projectId }, { model: 'planned' }) },
      { value: 'implemented', label: 'Implemented', href: hrefFor('analysis', { id: projectId }, { model: 'implemented' }) },
    ],
  });
}

export function metricRow(baseline, findingsCount, recommendationsHref) {
  return el(
    'div',
    { class: 'grid gap-4 sm:grid-cols-2 lg:grid-cols-4' },
    metricCard({ label: 'Architecture score', value: formatScore(baseline.score), tone: scoreTone(baseline.score), note: 'Illustrative' }),
    metricCard({ label: 'Cohesion', value: `${baseline.cohesion}%`, tone: 'good', note: 'Illustrative' }),
    metricCard({ label: 'Coupling', value: `${baseline.coupling}%`, tone: 'warn', note: 'Illustrative' }),
    el(
      'a',
      { href: recommendationsHref, class: 'block rounded-xl bg-panel px-5 py-4 hover:bg-panel-raised' },
      el('p', { class: 'text-sm text-muted' }, 'Findings'),
      el('p', { class: 'mt-1 text-3xl font-bold text-link' }, String(findingsCount)),
      el('p', { class: 'mt-1 text-xs text-muted' }, 'View recommendations →'),
    ),
  );
}

export function graphSection({ architecture, baseline, highlightMode, selected, onHighlight, onSelect, model }) {
  return card(
    [
      el(
        'div',
        { class: 'mb-3 flex flex-wrap items-center justify-between gap-2' },
        sectionTitle(`${model === 'planned' ? 'Planned' : 'Implemented'} architecture`),
        baseline &&
          el(
            'label',
            { class: 'flex items-center gap-2 text-sm text-muted' },
            'Highlight',
            el(
              'select',
              {
                class: 'rounded-lg border border-control bg-app px-2 py-1.5 text-sm text-fg',
                'data-focus-key': 'highlight',
                on: { change: (event) => onHighlight(event.target.value) },
              },
              HIGHLIGHT_MODES.map((m) => el('option', { value: m.value, selected: m.value === highlightMode }, m.label)),
            ),
          ),
      ),
      renderArchitectureGraph(architecture, {
        label: `${model} architecture diagram. Select a group or component for details.`,
        highlight: highlightFor(highlightMode, architecture, baseline),
        selected,
        onSelect,
      }),
      baseline && graphLegend([['highlight', 'Highlighted'], ['selected', 'Selected']]),
    ],
    { class: 'min-w-0' },
  );
}

export function groupEvaluation({ architecture, baseline, selected, onSelect, recommendationsHref }) {
  const c = baseline.counts;
  return card(
    [
      el('div', { class: 'flex items-center justify-between gap-2' }, sectionTitle('Logical component evaluation'), illustrativeTag()),
      dataTable({
        caption: 'Logical component evaluation',
        columns: [{ label: 'Group' }, { label: 'RCs', class: 'text-right' }, { label: 'Int', class: 'text-right' }, { label: 'Ext', class: 'text-right' }, { label: 'Score', class: 'text-right' }],
        rows: baseline.groups.map((row) => [
          el(
            'button',
            {
              type: 'button',
              class: `text-left hover:underline ${selected?.type === 'group' && selected.id === row.groupId ? 'font-semibold text-link' : 'text-fg'}`,
              'aria-pressed': String(selected?.type === 'group' && selected.id === row.groupId),
              'data-focus-key': `row:${row.groupId}`,
              on: { click: () => onSelect('group', row.groupId) },
            },
            groupName(architecture, row.groupId),
          ),
          String(row.components),
          String(row.internal),
          String(row.external),
          el('span', { class: scoreTone(row.score) === 'good' ? 'text-score-good' : 'text-score-warn' }, String(row.score)),
        ]),
      }),
      el(
        'div',
        { class: 'space-y-0.5 text-sm text-muted' },
        el('p', {}, `${c.groups} LCs / ${c.components} RCs / ${c.dependencies} edges`),
        el('p', {}, `${c.internal} internal / ${c.external} external`),
        el('p', {}, `${c.sharedGroups} shared group${c.sharedGroups === 1 ? '' : 's'}`),
      ),
      linkButton('View Recommendations', recommendationsHref, { variant: 'primary', class: 'w-full' }),
    ],
    { class: 'space-y-4' },
  );
}

/** Details of the selected group or component (plain model data). */
export function selectionDetails({ architecture, baseline, selected, onSelect }) {
  if (selected?.type === 'component') {
    const component = findComponent(architecture, selected.id);
    if (!component) return null;
    const uses = outgoingDependencies(architecture, component.id).map((d) => componentName(architecture, d.targetId));
    const usedBy = incomingDependencies(architecture, component.id).map((d) => componentName(architecture, d.sourceId));
    return card(
      [
        el('div', { class: 'flex items-center justify-between' }, sectionTitle(component.name), button('Clear', { variant: 'ghost', class: 'px-2!', onClick: () => onSelect(null, null) })),
        detail('Logical component', groupName(architecture, component.groupId)),
        detail('Location', component.path ?? 'Not specified'),
        detail('Responsibility', component.description || 'Not specified'),
        detail('Uses', uses.join(', ') || 'Nothing'),
        detail('Used by', usedBy.join(', ') || 'Nothing'),
        baseline?.findingComponentIds.includes(component.id) && el('p', { class: 'text-sm text-highlight' }, 'Related to a finding: see Recommendations.'),
      ],
      { class: 'space-y-2' },
    );
  }
  if (selected?.type === 'group') {
    const group = findGroup(architecture, selected.id);
    if (!group) return null;
    const row = baseline?.groups.find((g) => g.groupId === group.id);
    return card(
      [
        el('div', { class: 'flex items-center justify-between' }, sectionTitle(group.name), button('Clear', { variant: 'ghost', class: 'px-2!', onClick: () => onSelect(null, null) })),
        detail('Description', group.description || 'Not specified'),
        detail('Shared library', group.isShared ? 'Yes' : 'No'),
        detail('Components', componentsInGroup(architecture, group.id).map((c) => c.name).join(', ') || 'None'),
        row && detail('Illustrative values', `${row.internal} internal, ${row.external} external dependencies, score ${row.score}`),
      ],
      { class: 'space-y-2' },
    );
  }
  return null;
}

function detail(label, value) {
  return el('div', {}, el('p', { class: 'text-xs text-muted' }, label), el('p', { class: 'text-sm text-fg' }, value));
}

/** Individual component and dependency summaries (model data + predefined dependency types). */
export function summaryTables({ architecture, baseline, model, onSelect }) {
  const external = new Set(baseline?.externalDependencyIds ?? []);
  return el(
    'div',
    { class: 'grid gap-5 xl:grid-cols-2' },
    card(
      [
        sectionTitle('Individual components'),
        dataTable({
          caption: 'Individual components',
          columns: [{ label: 'Component' }, { label: 'Group' }, { label: 'Location' }],
          rows: architecture.components.map((c) => [
            el('button', { type: 'button', class: 'text-left text-link hover:underline', on: { click: () => onSelect('component', c.id) } }, c.name),
            groupName(architecture, c.groupId),
            el('span', { class: 'break-all text-xs text-muted' }, c.path ?? '—'),
          ]),
        }),
      ],
      { class: 'space-y-3' },
    ),
    card(
      [
        sectionTitle('Dependencies'),
        dataTable({
          caption: 'Dependencies',
          columns: [{ label: 'From' }, { label: 'To' }, { label: 'Type' }, { label: 'Evidence' }],
          rows: architecture.dependencies.map((d) => [
            componentName(architecture, d.sourceId),
            componentName(architecture, d.targetId),
            baseline ? (external.has(d.id) ? 'External' : 'Internal') : '—',
            el('span', { class: 'text-xs text-muted' }, model === 'implemented' && d.evidence ? `import, line ${d.evidence.line} (demo)` : 'Structural'),
          ]),
        }),
      ],
      { class: 'space-y-3' },
    ),
  );
}

/** Planned-versus-implemented summary with the predefined CartValidator mismatch example. */
export function comparisonCard({ comparison, comparisonAvailable, showExample, onToggleExample, simulationHref, exampleHref, nameOf }) {
  const example = comparison.mismatchExample;
  return card(
    [
      el('div', { class: 'flex items-center justify-between gap-2' }, sectionTitle('Planned vs implemented'), illustrativeTag('Demonstration')),
      comparisonAvailable
        ? el('p', { class: 'text-sm text-score-good' }, `✓ ${comparison.summary}`)
        : el('p', { class: 'text-sm text-muted' }, `One of the models was edited, so the predefined comparison no longer applies. ${ENGINE_PENDING_MESSAGE}`),
      el(
        'div',
        { class: 'flex flex-wrap gap-2' },
        button(showExample ? 'Hide mismatch example' : 'Show mismatch example', { onClick: onToggleExample, 'aria-expanded': String(showExample), 'data-focus-key': 'toggle-example' }),
        linkButton('Open comparison view', simulationHref, { variant: 'ghost' }),
      ),
      showExample &&
        el(
          'div',
          { class: 'space-y-3 rounded-lg border border-highlight/40 bg-highlight/5 p-4' },
          el('h3', { class: 'font-semibold text-highlight' }, example.title),
          el('p', { class: 'text-sm text-muted' }, example.description),
          dataTable({
            caption: 'Mismatch example',
            columns: [{ label: 'Component' }, { label: 'Planned' }, { label: 'Implemented' }, { label: 'Note' }],
            rows: example.differences.map((d) => [nameOf(d.componentId), d.planned, d.implemented, el('span', { class: 'text-xs text-muted' }, d.note)]),
          }),
          el('p', { class: 'text-xs text-muted' }, 'Planned components that are simply not implemented yet are not treated as mismatches.'),
          linkButton('See this example side by side', exampleHref, { variant: 'primary' }),
        ),
    ],
    { class: 'space-y-3' },
  );
}
