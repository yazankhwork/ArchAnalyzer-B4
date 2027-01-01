// The real dashboard and editor controllers on a fake DOM, with the real store
// and repositories: what the user is told when browser storage works or fails
// (F4), and which per-project state is dropped (F2).
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { FakeElement, installFakeDom } from './fake-dom.js';
import { diskFetch, memoryStorage, switchableStorage } from './helpers.js';
import { hrefFor } from '../../src/legacy/app/router.js';
import { createStore, INITIAL_STATE } from '../../src/legacy/app/state.js';
import { initializeRepositories } from '../../src/legacy/data/repositories/index.js';
import { mount as mountEditor } from '../../src/legacy/features/architecture-editor/index.js';
import { mount as mountProjects } from '../../src/legacy/features/projects/index.js';

beforeEach(installFakeDom);

/** Stands in for app/main.js: owns the context, the outlet and the visible message. */
async function createApp(state = {}) {
  const { backend, control } = switchableStorage();
  const repositories = await initializeRepositories({ fetchFn: diskFetch(), localBackend: backend, sessionBackend: memoryStorage() });
  const container = new FakeElement('main');
  document.body.append(container);
  const app = {
    control,
    container,
    repo: repositories.projects,
    store: createStore({ ...INITIAL_STATE, ...state }),
    message: null,
    path: null,
    open(mount, projectId = null) {
      const render = () => {
        app.message = null; // a new page replaces the message area, as in main.js
        container.replaceChildren();
        mount(container, {
          project: projectId && app.repo.get(projectId),
          repositories,
          store: app.store,
          hrefFor,
          refresh: render,
          showMessage: (text, tone = 'success') => (app.message = { text, tone }),
          navigate(path, { message = null, tone = 'success' } = {}) {
            app.path = path;
            app.message = message && { text: message, tone };
          },
        });
      };
      render();
      return app;
    },
  };
  return app;
}

/** The only button with this text or accessible name. */
function findButton(root, label) {
  const found = root.querySelectorAll('button').filter((b) => b.textContent === label || b.getAttribute('aria-label') === label);
  assert.equal(found.length, 1, `exactly one button "${label}"`);
  return found[0];
}

function press(root, label) {
  const target = findButton(root, label);
  assert.equal(target.disabled, false, `"${label}" is enabled`);
  target.click();
}

function dialog() {
  return document.body.querySelector('dialog') ?? assert.fail('no dialog is open');
}

/** Press a dialog button and let the controller continue after its await. */
async function answer(label) {
  press(dialog(), label);
  await new Promise(setImmediate);
  assert.equal(document.body.querySelector('dialog'), null, 'the dialog closed');
}

function fill(name, value) {
  dialog().querySelector('form').elements.namedItem(name).value = value;
}

function assertSuccess(app, text) {
  assert.deepEqual(app.message, { text, tone: 'success' });
}

/** The user is warned, the change is named, and no success wording is left. */
function assertWarned(app, change, success) {
  assert.ok(app.message, 'a message is shown');
  assert.equal(app.message.tone, 'warn');
  assert.ok(app.message.text.startsWith(`${change} could not be saved in this browser`), app.message.text);
  assert.ok(!app.message.text.includes(success), app.message.text);
}

/** A save result the repository denies: what a controller that ignores failures would show. */
function hideFailures(app) {
  Object.defineProperty(app.repo, 'hasUnstoredChanges', { get: () => false });
}

describe('projects controller', () => {
  const perProject = () => ({ 'online-store': ['a'], 'booking-system': ['b'] });
  const openDashboard = async () =>
    (await createApp({ simulation: perProject(), editorDrafts: perProject(), currentProjectId: 'online-store' })).open(mountProjects);

  async function remove(app, confirm = 'Delete project') {
    const trigger = findButton(app.container, 'More actions for Online Store');
    trigger.click();
    press(trigger.parentNode, 'Delete');
    await answer(confirm);
  }

  async function reset(app, confirm = 'Reset demo data') {
    press(app.container, 'Reset demo data');
    await answer(confirm);
  }

  async function rename(app) {
    const trigger = findButton(app.container, 'More actions for Online Store');
    trigger.click();
    press(trigger.parentNode, 'Rename');
    fill('name', 'Web Shop');
    await answer('Save changes');
  }

  const CREATE = {
    design: { card: 'Design Architecture', submit: 'Create and open editor', files: 0, success: 'Project "New" created. Start by adding a logical group.', route: 'editor' },
    import: {
      card: 'Import Architecture',
      submit: 'Import and open editor',
      files: 1,
      success: 'Project "New" created. Diagram import was simulated: the sample planned architecture was loaded. Review it in the editor.',
      route: 'editor',
    },
    upload: {
      card: 'Upload Source Code',
      submit: 'Create project',
      files: 2,
      success: 'Project "New" created from 2 selected files. Extraction was simulated: the sample architecture was loaded.',
      route: 'analysis?model=implemented',
    },
  };

  async function create(app, kind) {
    const { card, submit, files } = CREATE[kind];
    const cardButton = app.container.querySelectorAll('button').find((b) => b.textContent.startsWith(card));
    cardButton.click();
    fill('name', 'New');
    if (files) dialog().querySelector('[type="file"]').files = Array.from({ length: files }, (_, i) => ({ name: `${i}.js`, size: 1 }));
    await answer(submit);
    const project = app.repo.list().find((p) => p.name === 'New');
    assert.equal(app.path, `/projects/${project.id}/${CREATE[kind].route}`);
  }

  it('delete: confirms success and drops only that project\'s draft and simulation', async () => {
    const app = await openDashboard();
    await remove(app);
    assertSuccess(app, 'Project "Online Store" was deleted.');
    assert.equal(app.repo.get('online-store'), null);
    const { editorDrafts, simulation, currentProjectId } = app.store.getState();
    assert.deepEqual({ editorDrafts, simulation, currentProjectId }, { editorDrafts: { 'booking-system': ['b'] }, simulation: { 'booking-system': ['b'] }, currentProjectId: null });
  });

  it('delete with failing storage: warns and still drops the draft', async () => {
    const app = await openDashboard();
    app.control.failing = true;
    await remove(app);
    assertWarned(app, 'The deletion of project "Online Store"', 'was deleted');
    assert.deepEqual(Object.keys(app.store.getState().editorDrafts), ['booking-system']);
  });

  it('reset: confirms success and drops every draft and simulation', async () => {
    const app = await openDashboard();
    app.repo.update('online-store', { name: 'Old name' });
    await reset(app);
    assertSuccess(app, 'Demonstration data was reset.');
    assert.ok(app.container.textContent.includes('Online Store'), 'the page shows the restored data');
    const { editorDrafts, simulation, currentProjectId } = app.store.getState();
    assert.deepEqual({ editorDrafts, simulation, currentProjectId }, { editorDrafts: {}, simulation: {}, currentProjectId: null });
  });

  it('reset with a refused removal: warns and still drops every draft', async () => {
    const app = await openDashboard();
    app.repo.update('online-store', { name: 'Old name' });
    app.control.refuseRemoval = true;
    await reset(app);
    assertWarned(app, 'The reset of the demonstration data', 'was reset');
    assert.deepEqual(app.store.getState().editorDrafts, {});
  });

  it('cancelling delete or reset changes nothing and shows no message', async () => {
    const app = await openDashboard();
    const before = app.store.getState();
    await remove(app, 'Cancel');
    await reset(app, 'Cancel');
    assert.equal(app.store.getState(), before);
    assert.ok(app.repo.get('online-store'));
    assert.equal(app.message, null);
  });

  it('rename: confirms success, or warns with failing storage', async () => {
    const working = await openDashboard();
    await rename(working);
    assertSuccess(working, 'Project renamed to "Web Shop".');
    assert.ok(working.container.textContent.includes('Web Shop'));

    installFakeDom();
    const failing = await openDashboard();
    failing.control.failing = true;
    await rename(failing);
    assertWarned(failing, 'The update to project "Web Shop"', 'renamed');
  });

  for (const kind of Object.keys(CREATE)) {
    it(`create (${kind}): confirms success, or warns with failing storage`, async () => {
      const working = await openDashboard();
      await create(working, kind);
      assertSuccess(working, CREATE[kind].success);

      installFakeDom();
      const failing = await openDashboard();
      failing.control.failing = true;
      await create(failing, kind);
      assertWarned(failing, 'The new project "New"', 'created');
    });
  }

  it('the warning check detects a controller that ignores the failed write', async () => {
    const app = await openDashboard();
    hideFailures(app);
    app.control.failing = true;
    await rename(app);
    assert.throws(() => assertWarned(app, 'The update to project "Web Shop"', 'renamed'), assert.AssertionError);
  });
});

describe('editor controller', () => {
  const SAVED = 'Planned architecture saved.';
  const CHANGE = 'The planned architecture';
  const BADGES = ['Unsaved changes', 'Not saved in this browser', 'All changes saved'];
  const badges = (app) => app.container.querySelectorAll('span').map((s) => s.textContent).filter((text) => BADGES.includes(text));

  async function openEdited() {
    const app = (await createApp()).open(mountEditor, 'online-store');
    assert.deepEqual(badges(app), ['All changes saved']);
    press(app.container, '+ Logical group');
    fill('name', 'Payments');
    await answer('Add group');
    assert.deepEqual(badges(app), ['Unsaved changes']);
    return app;
  }

  /** A project created before storage started to fail. */
  async function openNewProject(kind) {
    const app = await createApp();
    const { id } = app.repo.create({ name: 'New', kind, fileCount: 1, sampleScore: 74 });
    app.id = id;
    return app.open(mountEditor, id);
  }

  it('Save: confirms success and shows "All changes saved"', async () => {
    const app = await openEdited();
    press(app.container, 'Save');
    assertSuccess(app, SAVED);
    assert.deepEqual(badges(app), ['All changes saved']);
    assert.equal(findButton(app.container, 'Save').disabled, true);
  });

  it('Save with failing storage: warns and shows "Not saved"; a successful retry clears it', async () => {
    const app = await openEdited();
    app.control.failing = true;
    press(app.container, 'Save');
    assertWarned(app, CHANGE, SAVED);
    assert.deepEqual(badges(app), ['Not saved in this browser']);

    app.control.failing = false;
    press(app.container, 'Save'); // must still be enabled, or there is no way to retry
    assertSuccess(app, SAVED);
    assert.deepEqual(badges(app), ['All changes saved']);
  });

  it('Save & Analyze: opens the analysis with a success message, or a warning', async () => {
    for (const failing of [false, true]) {
      installFakeDom();
      const app = await openEdited();
      app.control.failing = failing;
      press(app.container, 'Save & Analyze');
      assert.equal(app.path, '/projects/online-store/analysis?model=planned');
      if (failing) assertWarned(app, CHANGE, SAVED);
      else assertSuccess(app, SAVED);
    }
  });

  it('Save & Analyze on a draft: the message reflects the second write too', async () => {
    // [design write fails, analysis write fails]; each write stores everything.
    for (const [first, second] of [[false, false], [false, true], [true, false], [true, true]]) {
      installFakeDom();
      const app = await openNewProject('import');
      const setAnalysis = app.repo.setAnalysis;
      app.repo.setAnalysis = (...args) => {
        app.control.failing = second;
        return setAnalysis(...args);
      };
      app.control.failing = first;
      press(app.container, 'Save & Analyze');
      assert.equal(app.repo.get(app.id).status, 'analyzed', 'both writes happened');
      if (second) assertWarned(app, CHANGE, SAVED);
      else assertSuccess(app, SAVED);
    }
  });

  it('copied design: confirms success, or warns and shows "Not saved"', async () => {
    for (const failing of [false, true]) {
      installFakeDom();
      const app = await openNewProject('upload');
      app.control.failing = failing;
      press(app.container, 'Copy the implemented model');
      assert.ok(app.repo.getArchitecture(app.id, 'planned').components.length > 0);
      const success = 'Planned design created from a copy of the implemented model.';
      if (failing) assertWarned(app, 'The planned design copied from the implemented model', success);
      else assertSuccess(app, success);
      assert.deepEqual(badges(app), [failing ? 'Not saved in this browser' : 'All changes saved']);
    }
  });

  it('empty design with failing storage: the editor badge says it is not saved', async () => {
    const app = await openNewProject('upload');
    app.control.failing = true;
    press(app.container, 'Start an empty design');
    assert.deepEqual(badges(app), ['Not saved in this browser']);
    assert.notEqual(app.message?.tone, 'success');
  });

  it('the checks detect a controller that ignores the failed write', async () => {
    const app = await openEdited();
    hideFailures(app);
    app.control.failing = true;
    press(app.container, 'Save');
    assert.throws(() => assertWarned(app, CHANGE, SAVED), assert.AssertionError);
    assert.deepEqual(badges(app), ['All changes saved'], 'the badge would be wrong too');
  });
});
