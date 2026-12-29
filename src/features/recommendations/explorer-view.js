/**
 * Finding Explorer (spec page 8): the full-width detail view of one finding.
 * Source evidence is shown only for the implemented model and is labelled
 * as demonstration content; the planned model shows structural evidence.
 */
import { el } from '../../shared/components/dom.js';
import { button, card, dataTable, illustrativeTag, linkButton, sectionTitle, severityBadge, textLink, SEVERITY_LABELS } from '../../shared/components/ui.js';
import { graphLegend, renderArchitectureGraph } from '../../shared/components/graph.js';
import { componentName, findComponent, findDependency, groupName } from '../../shared/utils/architecture.js';

function list(items, cls = 'list-inside list-disc space-y-1 text-sm text-fg') {
  return el('ul', { class: cls }, items.map((item) => el('li', {}, item)));
}

export function explorerHeader({ finding, architecture, backHref }) {
  const primary = findComponent(architecture, finding.primaryComponentId);
  return el(
    'div',
    { class: 'space-y-3' },
    textLink('← Back to recommendations', backHref),
    el(
      'div',
      { class: 'flex flex-wrap items-center gap-3' },
      el('h1', { class: 'text-3xl font-bold' }, finding.title),
      severityBadge(finding.severity),
    ),
    el('p', { class: 'text-muted' }, `Finding ${finding.id} / ${finding.affectedLabel} / ${SEVERITY_LABELS[finding.severity]} priority`),
    primary &&
      card(
        [
          el(
            'p',
            { class: 'text-lg font-semibold text-link' },
            `${primary.name}  |  ${groupName(architecture, primary.groupId)}`,
            finding.candidateGroupId ? `  →  ${groupName(architecture, finding.candidateGroupId)} (candidate)` : '',
          ),
          el('p', { class: 'mt-1 text-sm text-muted' }, `${primary.path ?? 'No location recorded'}  |  ${primary.description || 'No responsibility recorded'}`),
        ],
        { class: 'py-4!' },
      ),
  );
}

export function evidencePanel({ finding, model }) {
  const s = finding.stats;
  const showSource = model === 'implemented' && finding.sourceEvidence.length > 0;
  return card(
    [
      sectionTitle('Dependency evidence'),
      el('p', { class: 'text-sm text-muted' }, `Incoming ${s.incoming}  |  Outgoing ${s.outgoing}  |  Internal ${s.internal}  |  External ${s.external}`),
      showSource
        ? el(
            'div',
            { class: 'space-y-2' },
            el('div', { class: 'flex items-center gap-2' }, el('h3', { class: 'text-sm font-semibold' }, 'Source evidence'), illustrativeTag('Demonstration content')),
            finding.sourceEvidence.map((line) =>
              el(
                'figure',
                { class: 'space-y-1' },
                el('figcaption', { class: 'text-xs text-muted' }, `${line.file}, line ${line.line}`),
                el('pre', { class: 'overflow-x-auto rounded-lg bg-app px-3 py-2 text-xs text-fg' }, el('code', {}, line.statement)),
              ),
            ),
            el('p', { class: 'text-xs text-muted' }, 'Illustrative only: no real source files were read.'),
          )
        : el(
            'div',
            { class: 'space-y-2' },
            el('h3', { class: 'text-sm font-semibold' }, 'Structural evidence'),
            list(finding.structuralEvidence),
            model === 'planned' && el('p', { class: 'text-xs text-muted' }, 'Planned model: evidence comes from the design structure, not from source files.'),
          ),
      el('h3', { class: 'text-sm font-semibold' }, 'Why this matters'),
      el('p', { class: 'text-sm text-fg' }, finding.explanation),
    ],
    { class: 'space-y-3' },
  );
}

export function explorerGraph({ finding, architecture }) {
  return card(
    [
      renderArchitectureGraph(architecture, {
        label: `Architecture diagram with the components affected by ${finding.id} highlighted`,
        highlight: { components: finding.componentIds, dependencies: finding.relatedDependencyIds },
      }),
      graphLegend([['highlight', 'Affected components and related dependencies']]),
    ],
    { class: 'min-w-0' },
  );
}

export function dependencyTable({ finding, architecture, baseline, model }) {
  const external = new Set(baseline.externalDependencyIds);
  const rows = finding.relatedDependencyIds
    .map((id) => findDependency(architecture, id))
    .filter(Boolean)
    .map((d) => [
      componentName(architecture, d.sourceId),
      componentName(architecture, d.targetId),
      external.has(d.id) ? 'External' : 'Internal',
      model === 'implemented' && d.evidence ? `import, line ${d.evidence.line} (demo)` : 'Structural',
    ]);
  return card(
    [sectionTitle('Related dependencies'), dataTable({ caption: 'Related dependencies', columns: [{ label: 'From' }, { label: 'To' }, { label: 'Type' }, { label: 'Evidence' }], rows })],
    { class: 'space-y-3' },
  );
}

/** Suggested approaches as a radio group; the selection decides what "Open What-if simulation" opens. */
export function approachesCard({ finding, selectedId, onSelect }) {
  return card(
    [
      sectionTitle('Suggested approaches'),
      el('p', { class: 'text-sm text-muted' }, 'Options to consider. Nothing is changed automatically.'),
      el(
        'fieldset',
        { class: 'space-y-2' },
        el('legend', { class: 'sr-only' }, 'Choose an approach'),
        finding.approaches.map((approach) =>
          el(
            'label',
            {
              class: `flex cursor-pointer gap-3 rounded-lg border p-3 ${approach.id === selectedId ? 'border-link bg-link/10' : 'border-line hover:bg-panel-raised'}`,
            },
            el('input', {
              type: 'radio',
              name: 'approach',
              value: approach.id,
              checked: approach.id === selectedId,
              class: 'mt-1 accent-control-checked',
              'data-focus-key': `approach:${approach.id}`,
              on: { change: () => onSelect(approach.id) },
            }),
            el(
              'span',
              {},
              el('span', { class: 'block font-medium text-fg' }, approach.title),
              el('span', { class: 'block text-sm text-muted' }, approach.description),
              el('span', { class: 'mt-1 block text-xs text-muted' }, approach.improvementId ? 'Can be previewed in the what-if simulation.' : 'No simulation for this option.'),
            ),
          ),
        ),
      ),
    ],
    { class: 'space-y-3' },
  );
}

export function detailsGrid({ finding, hrefForFinding }) {
  return el(
    'div',
    { class: 'grid gap-5 md:grid-cols-3' },
    card([sectionTitle('Potential benefits'), list(finding.benefits)], { class: 'space-y-3' }),
    card([sectionTitle('Limitations and trade-offs'), list(finding.limitations)], { class: 'space-y-3' }),
    card(
      [
        el('div', { class: 'flex items-center justify-between' }, sectionTitle('Impact on metrics'), illustrativeTag()),
        el(
          'p',
          { class: 'text-sm text-fg' },
          finding.impact.scoreAfter === null ? `Score ${finding.impact.scoreBefore}: no predicted change` : `Mock score: ${finding.impact.scoreBefore} → ${finding.impact.scoreAfter}`,
        ),
        list(finding.impact.details),
        finding.relatedFindingIds.length > 0 &&
          el('p', { class: 'text-sm text-muted' }, 'Related: ', finding.relatedFindingIds.map((id, i) => [i > 0 && ', ', textLink(id, hrefForFinding(id))])),
      ],
      { class: 'space-y-3' },
    ),
  );
}

export function explorerActions({ locateHref, simulationEnabled, onOpenSimulation, impactText }) {
  return el(
    'div',
    { class: 'flex flex-wrap items-center gap-3' },
    linkButton('Locate in architecture', locateHref, { variant: 'primary' }),
    button('Open What-if simulation', {
      variant: 'primary',
      disabled: !simulationEnabled,
      onClick: onOpenSimulation,
      'aria-describedby': simulationEnabled ? false : 'simulation-unavailable',
    }),
    simulationEnabled
      ? impactText && el('p', { class: 'text-sm text-score-good' }, impactText)
      : el('p', { id: 'simulation-unavailable', class: 'text-sm text-muted' }, 'Select an approach that can be previewed to open the simulation.'),
  );
}
