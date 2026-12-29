/**
 * Projects feature (core view 1): the Project Dashboard.
 *
 * Controller: keeps the search/filter state, calls the project repository
 * and re-renders the table. Project creation from uploaded files or an
 * imported diagram is simulated: a copy of the sample architecture is used.
 */
import { render } from '../../shared/components/dom.js';
import { confirmDialog } from '../../shared/components/dialog.js';
import { saveOutcome } from '../../shared/utils/persistence.js';
import { dashboardView, projectTable } from './dashboard-view.js';
import { filterProjects, openTarget, projectStats, stateAfterRemoval, stateAfterReset } from './project-list.js';
import { confirmDeleteProject, openCreateProjectDialog, openRenameProjectDialog } from './project-dialogs.js';

const SAMPLE_DEMO_KEY = 'online-store';

export function mount(container, ctx) {
  const { repositories, store, hrefFor, navigate, showMessage, refresh } = ctx;
  const repo = repositories.projects;
  const filters = { query: '', status: 'all', sort: 'updated' };

  const hrefForOpen = (project) => {
    const target = openTarget(project);
    return hrefFor(target.route, { id: project.id }, target.query);
  };

  function renderTable(region) {
    const all = repo.list();
    render(
      region,
      projectTable({
        projects: filterProjects(all, filters),
        totalCount: all.length,
        hrefForOpen,
        onRename: rename,
        onDelete: remove,
        onClearFilters: () => {
          filters.query = '';
          filters.status = 'all';
          renderPage();
        },
      }),
    );
  }

  let tableRegion = null;
  function renderPage() {
    const page = dashboardView({
      stats: projectStats(repo.list()),
      filters,
      onCreate: create,
      onReset: resetDemoData,
      onFilterChange: (change) => {
        Object.assign(filters, change);
        renderTable(tableRegion);
      },
    });
    tableRegion = page.tableRegion;
    render(container, page.view);
    renderTable(tableRegion);
  }

  function create(kind) {
    openCreateProjectDialog(kind, {
      nameExists: (name) => repo.nameExists(name),
      onCreate: ({ name, description, fileCount }) => {
        const project = repo.create({ name, description, kind, fileCount, sampleScore: repositories.demo.sampleScore(SAMPLE_DEMO_KEY) });
        const messages = {
          upload: `Project "${project.name}" created from ${fileCount} selected ${fileCount === 1 ? 'file' : 'files'}. Extraction was simulated: the sample architecture was loaded.`,
          import: `Project "${project.name}" created. Diagram import was simulated: the sample planned architecture was loaded. Review it in the editor.`,
          design: `Project "${project.name}" created. Start by adding a logical group.`,
        };
        const target = openTarget(project);
        const { text, tone } = saveOutcome({ stored: !repo.hasUnstoredChanges, success: messages[kind], change: `The new project "${project.name}"` });
        navigate(hrefFor(target.route, { id: project.id }, target.query).slice(1), { message: text, tone });
      },
    });
  }

  function rename(project) {
    openRenameProjectDialog(project, {
      nameExists: (name) => repo.nameExists(name, project.id),
      onSave: (values) => {
        repo.update(project.id, values);
        // Refresh the whole route so the header shows the new name too.
        refresh();
        const { text, tone } = saveOutcome({
          stored: !repo.hasUnstoredChanges,
          success: `Project renamed to "${values.name}".`,
          change: `The update to project "${values.name}"`,
        });
        showMessage(text, tone);
      },
    });
  }

  async function remove(project) {
    if (!(await confirmDeleteProject(project))) return;
    repo.remove(project.id);
    store.setState(stateAfterRemoval(store.getState(), project.id));
    refresh();
    const { text, tone } = saveOutcome({
      stored: !repo.hasUnstoredChanges,
      success: `Project "${project.name}" was deleted.`,
      change: `The deletion of project "${project.name}"`,
    });
    showMessage(text, tone);
  }

  async function resetDemoData() {
    const confirmed = await confirmDialog({
      title: 'Reset demonstration data?',
      message: 'All projects return to the four original demonstration projects. Projects you created and editor changes are removed. Your sign-in is kept.',
      confirmLabel: 'Reset demo data',
      danger: true,
    });
    if (!confirmed) return;
    repo.reset();
    store.setState(stateAfterReset());
    refresh();
    const { text, tone } = saveOutcome({
      stored: !repo.hasUnstoredChanges,
      success: 'Demonstration data was reset.',
      change: 'The reset of the demonstration data',
    });
    showMessage(text, tone);
  }

  renderPage();
}
