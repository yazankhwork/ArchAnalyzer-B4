/**
 * Application core: loads the demonstration data, creates the store and the
 * router, and renders the layout and the active feature for each route.
 *
 * Features are reached only through their public entry points
 * (features/<name>/index.js -> mount(container, ctx)). Everything a feature
 * needs is passed in ctx: the route, the repositories, the store and a
 * navigation function. Features never import each other.
 */
import '../../styles/main.css';

import { createStore, INITIAL_STATE } from './state.js';
import { createRouter, hrefFor } from './router.js';
import {
  APP_NAME,
  renderAppLayout,
  renderAuthLayout,
  renderDataError,
  renderLoading,
  renderNotFound,
  renderProjectNotFound,
  showMessage,
} from './layout.js';
import { initializeRepositories } from '../data/repositories/index.js';

import * as auth from '../features/auth/index.js';
import * as projects from '../features/projects/index.js';
import * as architectureEditor from '../features/architecture-editor/index.js';
import * as analysis from '../features/analysis/index.js';
import * as recommendations from '../features/recommendations/index.js';
import * as simulation from '../features/simulation/index.js';

const FEATURES = {
  auth,
  projects,
  'architecture-editor': architectureEditor,
  analysis,
  recommendations,
  simulation,
};

const LAYOUTS = { auth: renderAuthLayout, app: renderAppLayout };

const root = document.getElementById('app');
const store = createStore(INITIAL_STATE);
let repositories = null;
let cleanup = null;
let firstRender = true;

/** Route guards: return true to allow, or a path to redirect to. */
const guards = {
  auth: () => (store.getState().session ? true : '/login'),
  guest: () => (store.getState().session ? '/projects' : true),
  // Missing projects are handled in onRoute with a clear message instead.
  project: () => true,
};

const router = createRouter({ guards, getContext: () => store.getState(), onRoute, onNotFound });

/** Navigate, optionally showing a message on the next page. */
function navigate(path, { message = null, tone = 'success' } = {}) {
  if (message) store.setState({ flash: { text: message, tone } });
  router.navigate(path);
}

function signOut() {
  repositories.session.signOut();
  store.setState({ session: null, currentProjectId: null, simulation: {} });
  navigate('/login', { message: 'You have been signed out.' });
}

/** Show a colour mode. The colours themselves are tokens in main.css. */
function applyTheme(theme) {
  const page = document.documentElement;
  page.dataset.theme = theme;
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', theme);
  const background = getComputedStyle(page).getPropertyValue('--color-app').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', background);
  store.setState({ theme });
}

/**
 * Switch the colour mode without rendering the route again, so unsaved input
 * is kept. If the choice cannot be saved, it lasts until the page is closed.
 */
function changeTheme(theme) {
  repositories.theme.set(theme);
  applyTheme(theme);
}

/** The project shown in the header: the route's project, or the last opened one. */
function contextProject(match) {
  const id = match?.params?.id ?? store.getState().currentProjectId;
  const project = id ? repositories.projects.get(id) : null;
  if (!project && store.getState().currentProjectId) store.setState({ currentProjectId: null });
  return project;
}

function onRoute(match) {
  const routeProject = match.params.id ? repositories.projects.get(match.params.id) : null;
  store.setState({ route: match, ...(routeProject ? { currentProjectId: routeProject.id } : {}) });

  runCleanup();
  const layout = LAYOUTS[match.route.layout];
  const outlet = layout(root, {
    match,
    state: store.getState(),
    hrefFor,
    project: contextProject(match),
    onSignOut: signOut,
    onToggleTheme: changeTheme,
  });
  store.setState({ flash: null }); // a flash message is shown once

  if (match.params.id && !routeProject) {
    renderProjectNotFound(outlet, match.params.id, { hrefFor });
    afterRender('Project not found');
    return;
  }

  const ctx = {
    route: match,
    project: routeProject,
    repositories,
    store,
    hrefFor,
    navigate,
    showMessage,
    /** Re-render the current route (e.g. after renaming the project shown in the header). */
    refresh: () => router.resolve(),
  };
  const result = FEATURES[match.route.feature].mount(outlet, ctx);
  cleanup = typeof result === 'function' ? result : null;
  afterRender(match.route.title);
}

function onNotFound(match) {
  store.setState({ route: null });
  runCleanup();
  const outlet = renderAppLayout(root, {
    match: null,
    state: store.getState(),
    hrefFor,
    project: contextProject(null),
    onSignOut: signOut,
    onToggleTheme: changeTheme,
  });
  renderNotFound(outlet, match, { hrefFor });
  afterRender('Page not found');
}

function runCleanup() {
  if (cleanup) cleanup();
  cleanup = null;
}

/** Update the title and move focus to the new page's heading. */
function afterRender(title) {
  document.title = `${title} · ${APP_NAME}`;
  window.scrollTo(0, 0);
  // On first load, leave focus where the browser put it.
  if (firstRender) {
    firstRender = false;
    return;
  }
  focusMain();
}

function focusMain() {
  const main = document.getElementById('main-content');
  if (!main) return;
  const heading = main.querySelector('h1');
  const target = heading ?? main;
  if (heading && !heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
  target.focus({ preventScroll: true });
}

// The skip link must not change the hash: that would be read as a route.
document.querySelector('[data-skip-link]')?.addEventListener('click', (event) => {
  event.preventDefault();
  focusMain();
});

/**
 * Load the demonstration data, the saved session and the colour mode, then
 * start routing. Until then, the script in index.html has set the colours.
 */
async function boot() {
  renderLoading(root);
  try {
    repositories = await initializeRepositories({ baseUrl: import.meta.env.BASE_URL, documentUrl: document.baseURI });
  } catch (error) {
    renderDataError(root, error, boot);
    return;
  }
  store.setState({ session: repositories.session.getCurrent(), storageAvailable: repositories.storageAvailable });
  // Full storage can still be readable: then keep the mode that the script in
  // index.html found, because the repository cannot read it.
  const shownTheme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  applyTheme(repositories.storageAvailable ? repositories.theme.get() : shownTheme);
  router.start();
}

boot();
