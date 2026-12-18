/**
 * Architecture Editor feature (core view 2).
 *
 * Controller: holds the working copy of the planned model with undo/redo,
 * applies editing operations from editor-model.js, and saves through the
 * project repository. The implemented model is never changed here.
 * Unsaved work is kept in the store while the user visits other tabs.
 */
import { el, renderKeepingFocus } from '../../shared/components/dom.js';
import { button, emptyState, linkButton, notice, setFieldErrors } from '../../shared/components/ui.js';
import { confirmDialog, formDialog } from '../../shared/components/dialog.js';
import { findComponent } from '../../shared/utils/architecture.js';
import { saveOutcome } from '../../shared/utils/persistence.js';
import * as model from './editor-model.js';
import {
  componentDialogFields,
  dependencyDialogFields,
  editorCanvas,
  editorHeader,
  editorToolbar,
  groupDialogFields,
  propertiesPanel,
} from './editor-view.js';

function formValues(form) {
  const values = Object.fromEntries(new FormData(form));
  values.isShared = form.elements.namedItem('isShared')?.checked ?? false;
  return values;
}

/** Run an edit; show EditorError messages next to the right field. */
function tryEdit(form, action) {
  try {
    action();
    return true;
  } catch (error) {
    if (!(error instanceof model.EditorError)) throw error;
    setFieldErrors(form, { [error.field ?? 'name']: error.message });
    return false;
  }
}

export function mount(container, ctx) {
  const { project, repositories, store, hrefFor, navigate, showMessage } = ctx;
  const repo = repositories.projects;
  const planned = repo.getArchitecture(project.id, 'planned');

  if (!planned) return renderMissingPlanned(container, ctx);

  const draft = store.getState().editorDrafts[project.id];
  let saved = planned;
  let history = draft ?? model.createHistory(planned);
  let selected = null;

  const current = () => history.present;
  const isDirty = () => JSON.stringify(current()) !== JSON.stringify(saved);

  function apply(next, select = selected) {
    history = model.commit(history, next);
    selected = select;
    renderAll();
  }

  function rememberDraft() {
    const drafts = { ...store.getState().editorDrafts };
    if (isDirty()) drafts[project.id] = history;
    else delete drafts[project.id];
    store.setState({ editorDrafts: drafts });
  }

  function save() {
    saved = repo.savePlanned(project.id, current());
    history = { ...history, present: saved };
    rememberDraft();
  }

  const plannedSaveOutcome = () =>
    saveOutcome({ stored: !repo.hasUnstoredChanges, success: 'Planned architecture saved.', change: 'The planned architecture' });

  const on = {
    select(type, id) {
      selected = type ? { type, id } : null;
      renderAll();
    },
    addGroup() {
      formDialog({
        title: 'Add logical group',
        fields: groupDialogFields(),
        submitLabel: 'Add group',
        onSubmit: (form) =>
          tryEdit(form, () => {
            const result = model.addGroup(current(), formValues(form));
            apply(result.architecture, { type: 'group', id: result.id });
          }),
      });
    },
    addComponent() {
      const preferredGroup =
        selected?.type === 'group' ? selected.id : findComponent(current(), selected?.id)?.groupId ?? current().groups[0]?.id;
      formDialog({
        title: 'Add component',
        fields: componentDialogFields(current(), preferredGroup),
        submitLabel: 'Add component',
        onSubmit: (form) =>
          tryEdit(form, () => {
            const result = model.addComponent(current(), formValues(form));
            apply(result.architecture, { type: 'component', id: result.id });
          }),
      });
    },
    addDependency(sourceId) {
      formDialog({
        title: 'Add dependency',
        intro: el('p', { class: 'text-sm text-muted' }, 'A dependency means the first component uses the second one (for example, imports it).'),
        fields: dependencyDialogFields(current(), sourceId),
        submitLabel: 'Add dependency',
        onSubmit: (form) =>
          tryEdit(form, () => {
            const result = model.addDependency(current(), formValues(form));
            apply(result.architecture, { type: 'dependency', id: result.id });
          }),
      });
    },
    updateComponent(id, form) {
      const values = formValues(form);
      const before = findComponent(current(), id);
      const changed =
        values.name.trim() !== before.name ||
        values.groupId !== before.groupId ||
        (values.path.trim() || null) !== (before.path ?? null) ||
        values.description.trim() !== (before.description ?? '');
      if (!changed) return;
      tryEdit(form, () => {
        apply(model.updateComponent(current(), id, values));
        showMessage(`${values.name.trim()} updated.`);
      });
    },
    updateGroup(id, form) {
      const values = formValues(form);
      const before = current().groups.find((g) => g.id === id);
      const changed = values.name.trim() !== before.name || values.description.trim() !== (before.description ?? '') || values.isShared !== before.isShared;
      if (!changed) return;
      tryEdit(form, () => {
        apply(model.updateGroup(current(), id, values));
        showMessage(`${values.name.trim()} updated.`);
      });
    },
    async removeComponent(id) {
      const component = findComponent(current(), id);
      const count = current().dependencies.filter((d) => d.sourceId === id || d.targetId === id).length;
      const ok = await confirmDialog({
        title: 'Delete component?',
        message: `${component.name} will be deleted${count ? ` together with its ${count} ${count === 1 ? 'dependency' : 'dependencies'}` : ''}. You can undo this.`,
        confirmLabel: 'Delete component',
        danger: true,
      });
      if (!ok) return;
      apply(model.removeComponent(current(), id).architecture, null);
      showMessage(`${component.name} deleted.`);
    },
    removeGroup(id) {
      try {
        apply(model.removeGroup(current(), id), null);
      } catch (error) {
        if (error instanceof model.EditorError) showMessage(error.message, 'error');
        else throw error;
      }
    },
    removeDependency(id) {
      apply(model.removeDependency(current(), id), selected?.type === 'dependency' ? null : selected);
      showMessage('Dependency removed.');
    },
    undo() {
      history = model.undo(history);
      renderAll();
    },
    redo() {
      history = model.redo(history);
      renderAll();
    },
    async discard() {
      const ok = await confirmDialog({
        title: 'Discard unsaved changes?',
        message: 'The planned architecture returns to its last saved version.',
        confirmLabel: 'Discard changes',
        danger: true,
      });
      if (!ok) return;
      history = model.createHistory(saved);
      selected = null;
      rememberDraft();
      renderAll();
      showMessage('Unsaved changes discarded.');
    },
    save() {
      save();
      renderAll();
      const { text, tone } = plannedSaveOutcome();
      showMessage(text, tone);
    },
    saveAndAnalyze() {
      save();
      // Draft projects become "analyzed" only when predefined results exist for the model.
      const sampleScore = repositories.demo.forArchitecture(saved)?.baseline.score ?? null;
      if (project.status === 'draft' && sampleScore !== null) repo.setAnalysis(project.id, { status: 'analyzed', score: sampleScore });
      const { text, tone } = plannedSaveOutcome();
      navigate(hrefFor('analysis', { id: project.id }, { model: 'planned' }).slice(1), { message: text, tone });
    },
  };

  function renderAll() {
    const architecture = current();
    const dirty = isDirty();
    const unstored = repo.hasUnstoredChanges;
    renderKeepingFocus(
      container,
      el(
        'div',
        { class: 'space-y-5' },
        editorHeader({ dirty, unstored }),
        architecture.demoKey &&
          notice(
            project.origin === 'import'
              ? 'Imported (simulated): this is the sample planned architecture, not a reading of your diagram. Editing it removes its predefined analysis results; Undo restores them.'
              : 'This is the sample planned architecture. Editing it removes its predefined analysis results; Undo restores them.',
            'demo',
          ),
        editorToolbar({ architecture, canUndo: history.past.length > 0, canRedo: history.future.length > 0, dirty, unstored, on }),
        el(
          'div',
          { class: 'grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]' },
          el('div', { class: 'min-w-0' }, editorCanvas({ architecture, selected, onSelect: on.select })),
          propertiesPanel({ architecture, selected, on }),
        ),
        el('p', { class: 'text-xs text-muted' }, 'Edits change only the planned model. The implemented model is read-only and is never modified by the editor.'),
      ),
    );
  }

  renderAll();
  // Called when leaving the page: keep unsaved work for this session.
  return rememberDraft;
}

/** No planned model yet (summary projects and projects created from uploaded files). */
function renderMissingPlanned(container, { project, repositories, hrefFor, refresh, showMessage }) {
  const repo = repositories.projects;
  const implemented = repo.getArchitecture(project.id, 'implemented');

  if (project.detail === 'summary') {
    renderKeepingFocus(
      container,
      emptyState({
        title: 'No editable architecture in this demonstration',
        message: `${project.name} is a summary demonstration project: only its illustrative score is included. Open the Online Store project to try the editor.`,
        actions: [linkButton('View summary', hrefFor('analysis', { id: project.id }, { model: 'implemented' })), linkButton('Back to Projects', hrefFor('projects'), { variant: 'primary' })],
      }),
    );
    return;
  }

  renderKeepingFocus(
    container,
    emptyState({
      title: 'This project has no planned architecture yet',
      message: 'Its implemented model is read-only. Start a planned design from scratch, or start from a copy of the implemented model.',
      actions: [
        button('Start an empty design', {
          onClick: () => {
            repo.savePlanned(project.id, { groups: [], components: [], dependencies: [], demoKey: null, notes: 'New planned design.' });
            refresh();
          },
        }),
        implemented &&
          button('Copy the implemented model', {
            variant: 'primary',
            onClick: () => {
              // A planned model has no source evidence: drop the demonstration import lines.
              const dependencies = implemented.dependencies.map((d) => ({ ...d, evidence: null }));
              repo.savePlanned(project.id, { ...implemented, dependencies, notes: 'Planned design copied from the implemented model.' });
              refresh();
              const { text, tone } = saveOutcome({
                stored: !repo.hasUnstoredChanges,
                success: 'Planned design created from a copy of the implemented model.',
                change: 'The planned design copied from the implemented model',
              });
              showMessage(text, tone);
            },
          }),
      ],
    }),
  );
}
