/**
 * Architecture Analysis feature (core view 3).
 *
 * Controller: chooses the planned or implemented model from the route,
 * looks up predefined demonstration results for it, and manages the
 * highlight and selection state. Nothing is calculated: if no predefined
 * results exist for the model (for example after editing it), the screen
 * says that evaluation will come with the future analysis engine.
 */
import { el, renderKeepingFocus } from '../../shared/components/dom.js';
import { componentName } from '../../shared/utils/architecture.js';
import { emptyState, formatScore, linkButton, metricCard, notice, pageHeader, scoreTone } from '../../shared/components/ui.js';
import {
  comparisonCard,
  ENGINE_PENDING_MESSAGE,
  graphSection,
  groupEvaluation,
  metricRow,
  modelSwitcher,
  selectionDetails,
  summaryTables,
} from './analysis-view.js';

export function mount(container, { route, project, repositories, hrefFor }) {
  const model = route.query.model;
  const header = (subtitle) =>
    el('div', { class: 'space-y-3' }, pageHeader({ title: 'Architecture Analysis', subtitle }), modelSwitcher({ projectId: project.id, model, hrefFor }));

  if (project.detail === 'summary') {
    renderKeepingFocus(
      container,
      el(
        'div',
        { class: 'space-y-5' },
        pageHeader({ title: 'Architecture Analysis', subtitle: `${project.name} / summary demonstration project` }),
        el('div', { class: 'grid gap-4 sm:grid-cols-3' }, metricCard({ label: 'Architecture score', value: formatScore(project.score), tone: scoreTone(project.score), note: 'Illustrative' })),
        emptyState({
          title: 'Detailed analysis is not included for this project',
          message: 'Summary projects show only an illustrative score on the dashboard. The Online Store project contains the full interactive demonstration.',
          actions: [linkButton('Open Online Store', hrefFor('editor', { id: 'online-store' }), { variant: 'primary' }), linkButton('Back to Projects', hrefFor('projects'))],
        }),
      ),
    );
    return;
  }

  const repo = repositories.projects;
  const architecture = repo.getArchitecture(project.id, model);
  const otherModel = model === 'planned' ? 'implemented' : 'planned';

  if (!architecture) {
    const hasOther = Boolean(repo.getArchitecture(project.id, otherModel));
    renderKeepingFocus(
      container,
      el(
        'div',
        { class: 'space-y-5' },
        header(`${project.name} has no ${model} model`),
        emptyState({
          title: `No ${model} architecture`,
          message:
            model === 'planned'
              ? 'This project has no planned design yet. You can create one in the Architecture Editor.'
              : 'This project has no implemented model. In the full product it would be extracted from uploaded source code.',
          actions: [
            hasOther && linkButton(`View the ${otherModel} model`, hrefFor('analysis', { id: project.id }, { model: otherModel }), { variant: 'primary' }),
            linkButton('Open the editor', hrefFor('editor', { id: project.id })),
          ],
        }),
      ),
    );
    return;
  }

  const dataset = repositories.demo.forArchitecture(architecture);
  const baseline = dataset?.baseline ?? null;
  const other = repo.getArchitecture(project.id, otherModel);
  const comparisonAvailable = Boolean(dataset && other && repositories.demo.forArchitecture(other));
  const recommendationsHref = hrefFor('recommendations', { id: project.id }, { model });

  const initialComponent = route.query.component;
  const state = {
    highlight: baseline ? 'findings' : 'none',
    selected: initialComponent && architecture.components.some((c) => c.id === initialComponent) ? { type: 'component', id: initialComponent } : null,
    showExample: false,
  };

  const onSelect = (type, id) => {
    state.selected = type ? { type, id } : null;
    renderAll();
  };

  function renderAll() {
    if (architecture.components.length === 0) {
      renderKeepingFocus(
        container,
        el(
          'div',
          { class: 'space-y-5' },
          header(`${project.name} / ${model} model`),
          emptyState({
            title: 'Nothing to analyze yet',
            message: 'This architecture has no components. Add logical groups, components and dependencies in the editor first.',
            actions: [linkButton('Open the editor', hrefFor('editor', { id: project.id }), { variant: 'primary' })],
          }),
        ),
      );
      return;
    }

    renderKeepingFocus(
      container,
      el(
        'div',
        { class: 'space-y-5' },
        header(`${project.name} / ${model === 'planned' ? 'planned design model' : 'implemented model (simulated extraction)'}`),
        dataset && ['upload', 'import'].includes(project.origin) &&
          notice('Sample results: this project uses the sample Online Store architecture, so the predefined sample results are shown. They are not an analysis of your files.', 'demo'),
        baseline
          ? metricRow(baseline, dataset.findings.length, recommendationsHref)
          : notice(`${ENGINE_PENDING_MESSAGE} Predefined demonstration results exist only for the unmodified sample model, so no score is shown for this model.`, 'info'),
        el(
          'div',
          { class: `grid gap-5 ${baseline ? 'lg:grid-cols-[minmax(0,1fr)_360px]' : ''}` },
          graphSection({
            architecture,
            baseline,
            model,
            highlightMode: state.highlight,
            selected: state.selected,
            onSelect,
            onHighlight: (mode) => {
              state.highlight = mode;
              renderAll();
            },
          }),
          baseline &&
            el(
              'div',
              { class: 'space-y-5' },
              groupEvaluation({ architecture, baseline, selected: state.selected, onSelect, recommendationsHref }),
              selectionDetails({ architecture, baseline, selected: state.selected, onSelect }),
            ),
        ),
        !baseline && selectionDetails({ architecture, baseline, selected: state.selected, onSelect }),
        dataset &&
          comparisonCard({
            comparison: dataset.comparison,
            comparisonAvailable,
            showExample: state.showExample,
            onToggleExample: () => {
              state.showExample = !state.showExample;
              renderAll();
            },
            simulationHref: hrefFor('simulation', { id: project.id }, { mode: 'planned-implemented' }),
            exampleHref: hrefFor('simulation', { id: project.id }, { mode: 'planned-implemented', example: 'mismatch' }),
            nameOf: (id) => componentName(architecture, id),
          }),
        summaryTables({ architecture, baseline, model, onSelect }),
        el(
          'p',
          { class: 'text-xs text-muted' },
          baseline
            ? 'Scores, per-group values and dependency counts are predefined demonstration values for the sample model, not calculations. External counts per group include incident edges, so a cross-group edge can count for two groups. Shared dependencies remain visible.'
            : 'The diagram and tables show your model as entered. No values are calculated in this prototype.',
        ),
      ),
    );
  }

  renderAll();
}
