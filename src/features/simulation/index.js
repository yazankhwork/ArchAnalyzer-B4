/**
 * Simulation feature (core view 5): Architecture Comparison & Simulation.
 *
 * Controller: chooses the comparison mode, keeps the selected improvements in
 * the shared state (so the Finding Explorer can preselect one), and builds the
 * temporary proposed model with simulation-model.js. Stored models are never
 * changed. All scores and metrics are predefined demonstration values.
 */
import { el, render, renderKeepingFocus } from '../../shared/components/dom.js';
import { button, card, emptyState, linkButton, metricCard, notice, pageHeader, sectionTitle, dataTable } from '../../shared/components/ui.js';
import { componentName, withComponentMoved } from '../../shared/utils/architecture.js';
import { buildProposed, findingOutcomes, normalizeMode } from './simulation-model.js';
import { changesAndOutcomes, improvementsPanel, metricsTable, modeSwitcher, scoreCards, sideBySide } from './simulation-view.js';

const TITLE = 'Architecture Comparison & Simulation';
const MODEL_LABEL = { planned: 'Planned architecture', implemented: 'Implemented architecture' };

export function mount(container, { route, project, repositories, store, hrefFor }) {
  const repo = repositories.projects;
  const mode = normalizeMode(route.query.mode);
  const header = el('div', { class: 'space-y-3' }, pageHeader({ title: TITLE, subtitle: mode.label }), modeSwitcher({ projectId: project.id, mode, hrefFor }));
  const unavailable = (title, message) =>
    render(
      container,
      el(
        'div',
        { class: 'space-y-5' },
        header,
        emptyState({
          title,
          message,
          actions: [linkButton('Open Online Store', hrefFor('simulation', { id: 'online-store' }), { variant: 'primary' }), linkButton('Back to Projects', hrefFor('projects'))],
        }),
      ),
    );

  if (project.detail === 'summary') {
    unavailable('Simulation is not included for this project', `${project.name} is a summary demonstration project. The Online Store project contains the simulation demonstration.`);
    return;
  }

  const original = repo.getArchitecture(project.id, mode.original);
  if (!original) {
    unavailable(`No ${mode.original} model`, `This project has no ${mode.original} model to compare. Try another comparison above.`);
    return;
  }
  const dataset = repositories.demo.forArchitecture(original);
  if (!dataset) {
    unavailable(
      'No predefined simulation for this model',
      `Predefined simulation results exist only for the unmodified sample architecture. Simulation of your own models will be available when the analysis engine is implemented.`,
    );
    return;
  }

  const hrefForFinding = (id) => hrefFor('finding', { id: project.id, findingId: id }, { model: mode.original });

  if (mode.other === 'implemented') {
    mountPlannedVsImplemented(container, { header, project, repo, repositories, planned: original, dataset, showExampleInitially: route.query.example === 'mismatch' });
    return;
  }

  const selectedIds = () => store.getState().simulation[project.id] ?? [];
  const setSelected = (ids) => store.setState({ simulation: { ...store.getState().simulation, [project.id]: ids } });

  function renderAll() {
    const ids = selectedIds();
    const proposed = buildProposed(original, dataset, ids);
    const hasChanges = proposed.improvements.length > 0;
    renderKeepingFocus(
      container,
      el(
        'div',
        { class: 'space-y-5' },
        header,
        ['upload', 'import'].includes(project.origin) && notice('Sample simulation for the sample Online Store architecture.', 'demo'),
        scoreCards({ before: dataset.baseline.score, after: proposed.result?.score ?? null }),
        improvementsPanel({
          dataset,
          selectedIds: ids,
          onToggle: (id) => setSelected(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]),
          onReset: () => setSelected([]),
        }),
        sideBySide(
          {
            title: 'Original architecture',
            subtitle: `${MODEL_LABEL[mode.original]} (unchanged)`,
            architecture: original,
            highlight: { components: proposed.movedComponentIds, dependencies: proposed.changedDependencyIds },
            legend: hasChanges ? [['highlight', 'Component to be moved']] : null,
          },
          {
            title: 'Proposed architecture',
            subtitle: hasChanges ? 'Temporary copy with the selected improvements' : 'Same as the original until an improvement is selected',
            architecture: proposed.architecture,
            changed: { components: proposed.movedComponentIds, dependencies: proposed.changedDependencyIds },
            placeLast: proposed.movedComponentIds,
            legend: hasChanges ? [['changed', 'Moved component and its dependencies']] : null,
          },
        ),
        el(
          'div',
          { class: 'grid gap-5' },
          metricsTable({ architecture: original, before: dataset.baseline, after: proposed.result }),
          changesAndOutcomes({ architecture: original, improvements: proposed.improvements, outcomes: findingOutcomes(dataset, ids), hrefForFinding }),
        ),
        el('p', { class: 'text-xs text-muted' }, 'The proposed graph is a temporary copy and is never applied automatically. Scores and metrics are predefined demonstration values, not optimisation or evaluation results.'),
      ),
    );
  }

  renderAll();
  return store.subscribe((next, previous) => {
    if (next.simulation !== previous.simulation && store.getState().route?.name === 'simulation') renderAll();
  });
}

/** Planned vs. Implemented: the current models, or the predefined mismatch example. */
function mountPlannedVsImplemented(container, { header, project, repo, repositories, planned, dataset, showExampleInitially }) {
  const implemented = repo.getArchitecture(project.id, 'implemented');
  if (!implemented || !repositories.demo.forArchitecture(implemented)) {
    render(
      container,
      el(
        'div',
        { class: 'space-y-5' },
        header,
        emptyState({
          title: implemented ? 'No predefined comparison for these models' : 'No implemented model',
          message: implemented
            ? 'The implemented model differs from the sample, so the predefined comparison does not apply. Automatic comparison will be available when the analysis engine is implemented.'
            : 'This project has only a planned design. Comparison with an implementation becomes possible once source code is analyzed. Planned components that are not implemented yet are not treated as mismatches.',
        }),
      ),
    );
    return;
  }

  let showExample = showExampleInitially;
  const example = dataset.comparison.mismatchExample;

  function renderAll() {
    const left = showExample ? withComponentMoved(planned, example.plannedMove.componentId, example.plannedMove.toGroupId) : planned;
    const highlight = showExample ? { components: example.differences.map((d) => d.componentId) } : {};
    renderKeepingFocus(
      container,
      el(
        'div',
        { class: 'space-y-5' },
        header,
        el(
          'div',
          { class: 'grid gap-4 md:grid-cols-3' },
          metricCard({ label: 'Comparison', value: showExample ? 'Mismatch' : 'Match', tone: showExample ? 'warn' : 'good', note: showExample ? example.title : 'Current project models' }),
          metricCard({ label: 'Components compared', value: String(implemented.components.length) }),
          metricCard({ label: 'Differences', value: String(showExample ? example.differences.length : 0), tone: showExample ? 'warn' : 'good' }),
        ),
        card(
          [
            el(
              'div',
              { class: 'flex flex-wrap items-center justify-between gap-2' },
              sectionTitle(showExample ? example.title : 'Current models'),
              button(showExample ? 'Show current models' : 'Show mismatch example', { variant: 'primary', 'data-focus-key': 'toggle-example', onClick: () => { showExample = !showExample; renderAll(); } }),
            ),
            el('p', { class: 'text-sm text-muted' }, showExample ? example.description : dataset.comparison.summary),
            showExample &&
              dataTable({
                caption: 'Differences',
                columns: [{ label: 'Component' }, { label: 'Planned' }, { label: 'Implemented' }, { label: 'Note' }],
                rows: example.differences.map((d) => [componentName(implemented, d.componentId), d.planned, d.implemented, el('span', { class: 'text-xs text-muted' }, d.note)]),
              }),
            el('p', { class: 'text-xs text-muted' }, 'Only models that exist are compared. Planned components that are not implemented yet are not treated as mismatches.'),
          ],
          { class: 'space-y-3' },
        ),
        sideBySide(
          { title: showExample ? 'Planned architecture (example)' : 'Planned architecture', architecture: left, highlight, placeLast: highlight.components ?? [], legend: showExample ? [['highlight', 'Placed differently']] : null },
          { title: 'Implemented architecture', architecture: implemented, highlight, legend: showExample ? [['highlight', 'Placed differently']] : null },
        ),
        el('p', { class: 'text-xs text-muted' }, 'Comparison results are predefined demonstration data. A real comparison engine is future work.'),
      ),
    );
  }

  renderAll();
}
