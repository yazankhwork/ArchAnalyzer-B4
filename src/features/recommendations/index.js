/**
 * Recommendations feature (core view 4): the Architecture Improvement Center
 * and, nested inside it, the Finding Explorer.
 *
 * Controller: shows the predefined findings for the selected model, handles
 * search/filter/sort and, in the explorer, the chosen approach. Choosing an
 * approach with a what-if preview stores the improvement in the shared state
 * and navigates to the simulation (no direct import of that feature).
 */
import { el, render, renderKeepingFocus } from '../../shared/components/dom.js';
import { emptyState, linkButton, notice, pageHeader, segmentedControl } from '../../shared/components/ui.js';
import { DEFAULT_FINDING_FILTERS, estimatedPotential, filterFindings, findingCategories } from './finding-filters.js';
import { filterBar, findingList, overviewSummary } from './overview-view.js';
import { approachesCard, dependencyTable, detailsGrid, evidencePanel, explorerActions, explorerGraph, explorerHeader } from './explorer-view.js';

const ENGINE_PENDING = 'Findings will be generated when the analysis engine is implemented.';

export function mount(container, ctx) {
  const { route, project, repositories, hrefFor } = ctx;
  const repo = repositories.projects;

  // Model whose evidence is shown; fall back to the model the project has.
  let model = route.query.model === 'planned' ? 'planned' : 'implemented';
  let architecture = repo.getArchitecture(project.id, model);
  if (!architecture) {
    model = model === 'planned' ? 'implemented' : 'planned';
    architecture = repo.getArchitecture(project.id, model);
  }
  const dataset = architecture ? repositories.demo.forArchitecture(architecture) : null;

  if (!dataset) {
    render(
      container,
      el(
        'div',
        { class: 'space-y-5' },
        pageHeader({ title: 'Architecture Improvement Center', subtitle: 'Understand evidence, affected components and potential improvements' }),
        emptyState({
          title: 'No findings available',
          message:
            project.detail === 'summary'
              ? `${project.name} is a summary demonstration project without detailed findings. Open the Online Store project to explore findings.`
              : `Predefined findings exist only for the unmodified sample architecture. ${ENGINE_PENDING}`,
          actions: [
            project.detail !== 'summary' && linkButton('Open the editor', hrefFor('editor', { id: project.id })),
            linkButton('Back to Projects', hrefFor('projects'), { variant: 'primary' }),
          ],
        }),
      ),
    );
    return;
  }

  const hrefForFinding = (findingOrId) =>
    hrefFor('finding', { id: project.id, findingId: typeof findingOrId === 'string' ? findingOrId : findingOrId.id }, { model });

  if (route.name === 'finding') {
    mountExplorer(container, { ...ctx, model, architecture, dataset, hrefForFinding });
    return;
  }

  const filters = { ...DEFAULT_FINDING_FILTERS };
  const listRegion = el('div');

  function renderList() {
    renderKeepingFocus(
      listRegion,
      findingList({
        findings: filterFindings(dataset.findings, filters),
        totalCount: dataset.findings.length,
        hrefForFinding,
        onClear: () => {
          Object.assign(filters, DEFAULT_FINDING_FILTERS);
          renderPage();
        },
      }),
    );
  }

  function renderPage() {
    render(
      container,
      el(
        'div',
        { class: 'space-y-5' },
        pageHeader({
          title: 'Architecture Improvement Center',
          subtitle: 'Understand evidence, affected components and potential improvements',
          actions: [
            segmentedControl({
              label: 'Evidence for model',
              current: model,
              options: ['implemented', 'planned']
                .filter((m) => repo.getArchitecture(project.id, m))
                .map((m) => ({ value: m, label: m === 'implemented' ? 'Implemented' : 'Planned', href: hrefFor('recommendations', { id: project.id }, { model: m }) })),
            }),
          ],
        }),
        ['upload', 'import'].includes(project.origin) && notice('Sample findings for the sample Online Store architecture, not observations about your files.', 'demo'),
        overviewSummary({ score: dataset.baseline.score, potential: estimatedPotential(dataset), count: dataset.findings.length }),
        filterBar({
          filters,
          categories: findingCategories(dataset.findings),
          groups: architecture.groups,
          onChange: (change) => {
            Object.assign(filters, change);
            renderList();
          },
        }),
        listRegion,
      ),
    );
    renderList();
  }

  renderPage();
}

function mountExplorer(container, { route, project, store, hrefFor, navigate, model, architecture, dataset, hrefForFinding }) {
  const finding = dataset.findings.find((f) => f.id === route.params.findingId);
  const backHref = hrefFor('recommendations', { id: project.id }, { model });

  if (!finding) {
    render(
      container,
      emptyState({
        title: 'Finding not found',
        message: `There is no finding "${route.params.findingId}" for this project.`,
        actions: [linkButton('Back to recommendations', backHref, { variant: 'primary' })],
      }),
    );
    return;
  }

  let selectedApproach = finding.approaches[0]?.id ?? null;

  function openSimulation() {
    const approach = finding.approaches.find((a) => a.id === selectedApproach);
    if (!approach?.improvementId) return;
    const { simulation } = store.getState();
    store.setState({ simulation: { ...simulation, [project.id]: [approach.improvementId] } });
    const mode = model === 'planned' ? 'planned-proposed' : 'implemented-proposed';
    navigate(hrefFor('simulation', { id: project.id }, { mode }).slice(1));
  }

  function renderAll() {
    const approach = finding.approaches.find((a) => a.id === selectedApproach);
    const improvement = dataset.improvements.find((i) => i.id === approach?.improvementId);
    renderKeepingFocus(
      container,
      el(
        'div',
        { class: 'space-y-5' },
        explorerHeader({ finding, architecture, backHref }),
        el(
          'div',
          { class: 'grid gap-5 lg:grid-cols-[minmax(0,1fr)_420px]' },
          explorerGraph({ finding, architecture }),
          evidencePanel({ finding, model }),
        ),
        explorerActions({
          locateHref: hrefFor('analysis', { id: project.id }, { model, component: finding.primaryComponentId }),
          simulationEnabled: Boolean(improvement),
          onOpenSimulation: openSimulation,
          impactText: improvement
            ? `Mock score: ${dataset.baseline.score} → ${improvement.result.score}  |  External: ${dataset.baseline.counts.external} → ${improvement.result.counts.external}`
            : null,
        }),
        el(
          'div',
          { class: 'grid gap-5 lg:grid-cols-2' },
          approachesCard({
            finding,
            selectedId: selectedApproach,
            onSelect: (id) => {
              selectedApproach = id;
              renderAll();
            },
          }),
          dependencyTable({ finding, architecture, baseline: dataset.baseline, model }),
        ),
        detailsGrid({ finding, hrefForFinding }),
        el('p', { class: 'text-xs text-muted' }, 'This finding is a predefined demonstration observation. In the full product, findings, evidence and suggestions will be produced by the analysis engine. No automatic fix is applied.'),
      ),
    );
  }

  renderAll();
}
