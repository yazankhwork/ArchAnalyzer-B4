/**
 * Architecture Comparison & Simulation views (spec page 9).
 */
import { el } from '../../shared/components/dom.js';
import { badge, button, card, dataTable, formatScore, illustrativeTag, metricCard, scoreTone, sectionTitle, segmentedControl } from '../../shared/components/ui.js';
import { graphLegend, renderArchitectureGraph } from '../../shared/components/graph.js';
import { componentName, groupName } from '../../shared/utils/architecture.js';
import { COMPARISON_MODES, formatDifference } from './simulation-model.js';

export function modeSwitcher({ projectId, mode, hrefFor }) {
  return segmentedControl({
    label: 'Comparison',
    current: mode.value,
    options: COMPARISON_MODES.map((m) => ({ value: m.value, label: m.label, href: hrefFor('simulation', { id: projectId }, { mode: m.value }) })),
  });
}

export function scoreCards({ before, after, beforeLabel = 'Baseline score', afterLabel = 'Proposed score' }) {
  const diff = formatDifference(before, after);
  return el(
    'div',
    { class: 'grid gap-4 md:grid-cols-3' },
    metricCard({ label: beforeLabel, value: formatScore(before), tone: scoreTone(before), note: 'Illustrative' }),
    metricCard({ label: afterLabel, value: formatScore(after), tone: scoreTone(after), note: after === null ? 'No predefined value for this combination' : 'Illustrative' }),
    metricCard({ label: 'Difference', value: diff, tone: diff.startsWith('+') ? 'good' : 'plain' }),
  );
}

export function sideBySide(left, right) {
  return el(
    'div',
    { class: 'grid gap-5 xl:grid-cols-2' },
    graphCard(left),
    graphCard(right),
  );
}

function graphCard({ title, subtitle, architecture, highlight, changed, legend, placeLast }) {
  return card(
    [
      el('h2', { class: 'text-lg font-semibold' }, title),
      subtitle && el('p', { class: 'mb-2 text-xs text-muted' }, subtitle),
      renderArchitectureGraph(architecture, { label: `${title} diagram`, highlight, changed, placeLast }),
      legend && graphLegend(legend),
    ],
    { class: 'min-w-0' },
  );
}

export function improvementsPanel({ dataset, selectedIds, onToggle, onReset }) {
  const base = dataset.baseline.counts;
  return card(
    [
      el('div', { class: 'flex flex-wrap items-center justify-between gap-2' }, sectionTitle('Available improvements'), button('Reset simulation', { variant: 'ghost', onClick: onReset, disabled: selectedIds.length === 0 })),
      el(
        'ul',
        { class: 'space-y-2' },
        dataset.improvements.map((improvement) => {
          const r = improvement.result.counts;
          const checked = selectedIds.includes(improvement.id);
          return el(
            'li',
            {},
            el(
              'label',
              { class: `flex cursor-pointer flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border p-3 ${checked ? 'border-score-good bg-score-good/10' : 'border-line hover:bg-panel-raised'}` },
              el('input', {
                type: 'checkbox',
                checked,
                class: 'h-4 w-4 accent-control-checked',
                'data-focus-key': `improvement:${improvement.id}`,
                on: { change: () => onToggle(improvement.id) },
              }),
              el('span', { class: 'font-medium text-fg' }, improvement.title),
              el('span', { class: 'text-sm text-muted' }, `Internal ${base.internal} → ${r.internal}   External ${base.external} → ${r.external}   Total ${base.dependencies} → ${r.dependencies}`),
              el('span', { class: 'w-full text-xs text-muted' }, `${improvement.description} Addresses ${improvement.findingIds.join(', ')}.`),
            ),
          );
        }),
      ),
      el('p', { class: 'text-xs text-muted' }, 'Simulation only: the original models and source code remain unchanged. The proposed model is a temporary copy.'),
    ],
    { class: 'space-y-3' },
  );
}

export function metricsTable({ architecture, before, after }) {
  const value = (v, suffix = '') => (v === null || v === undefined ? '--' : `${v}${suffix}`);
  const rows = [
    ['Overall score', value(before.score), value(after?.score)],
    ['Cohesion', value(before.cohesion, '%'), value(after?.cohesion, '%')],
    ['Coupling', value(before.coupling, '%'), value(after?.coupling, '%')],
    ['Internal dependencies', value(before.counts.internal), value(after?.counts.internal)],
    ['External dependencies', value(before.counts.external), value(after?.counts.external)],
    ['Total dependencies', value(before.counts.dependencies), value(after?.counts.dependencies)],
    ...before.groups.map((g) => {
      const a = after?.groups.find((x) => x.groupId === g.groupId);
      const text = (row) => (row ? `${row.components} RCs · ${row.internal} int · ${row.external} ext · score ${row.score}` : '--');
      return [groupName(architecture, g.groupId), text(g), text(a)];
    }),
  ];
  return card(
    [
      el('div', { class: 'flex items-center justify-between' }, sectionTitle('Original and proposed metrics'), illustrativeTag()),
      dataTable({
        caption: 'Original and proposed metrics',
        columns: [{ label: 'Metric' }, { label: 'Original' }, { label: 'Proposed' }],
        rows: rows.map(([label, a, b]) => [label, a, el('span', { class: a !== b ? 'font-semibold text-score-good' : '' }, b)]),
      }),
    ],
    { class: 'space-y-3' },
  );
}

export function changesAndOutcomes({ architecture, improvements, outcomes, hrefForFinding }) {
  const STATUS = {
    open: ['Open', 'neutral'],
    resolved: ['Resolved (demo)', 'good'],
    reassess: ['Requires reassessment', 'medium'],
    unchanged: ['Unchanged', 'low'],
  };
  return el(
    'div',
    { class: 'grid gap-5 lg:grid-cols-2' },
    card(
      [
        sectionTitle('Structural changes'),
        improvements.length
          ? el(
              'ul',
              { class: 'space-y-1 text-sm' },
              improvements.map((i) =>
                el('li', {}, `${componentName(architecture, i.move.componentId)}: ${groupName(architecture, i.move.fromGroupId)} → ${groupName(architecture, i.move.toGroupId)}. Its dependencies are kept.`),
              ),
            )
          : el('p', { class: 'text-sm text-muted' }, 'No changes yet. Select an improvement to see the proposed architecture.'),
      ],
      { class: 'space-y-3' },
    ),
    card(
      [
        sectionTitle('Remaining observations'),
        el(
          'ul',
          { class: 'space-y-2' },
          outcomes.map(({ finding, status, note }) =>
            el(
              'li',
              { class: 'text-sm' },
              el('div', { class: 'flex flex-wrap items-center gap-2' }, el('a', { href: hrefForFinding(finding.id), class: 'font-medium text-link hover:underline' }, `${finding.id} ${finding.title}`), badge(...STATUS[status])),
              el('p', { class: 'text-xs text-muted' }, note),
            ),
          ),
        ),
      ],
      { class: 'space-y-3' },
    ),
  );
}
