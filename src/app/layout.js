/**
 * Page layouts.
 *
 * - Authentication layout: centred blue brand above a panel, no navigation
 *   (spec pages 2-3).
 * - Application layout: brand, "project / user" context with a user menu,
 *   and the five main navigation tabs (spec pages 4-9).
 *
 * Each layout renders into the root element and returns the outlet where the
 * active feature mounts. Both contain <main id="main-content">, the skip-link
 * target, a live region (#app-messages) for status messages, and the button
 * that switches between light and dark mode.
 */
import { el, render } from '../shared/components/dom.js';
import { menuButton } from '../shared/components/menu.js';
import { button, notice, textLink } from '../shared/components/ui.js';

export const APP_NAME = 'ArchAnalyzer';
export const MESSAGES_ID = 'app-messages';

const PROJECT_HINT_ID = 'project-required-hint';

/**
 * The five main navigation tabs, in wireframe order. Tabs that need a project
 * are unavailable until a project has been opened.
 */
export const MAIN_NAV = Object.freeze(
  [
    { key: 'projects', label: 'Projects', route: 'projects', needsProject: false },
    { key: 'editor', label: 'Editor', route: 'editor', needsProject: true },
    { key: 'analysis', label: 'Analysis', route: 'analysis', needsProject: true, query: { model: 'planned' } },
    { key: 'recommendations', label: 'Recommendations', route: 'recommendations', needsProject: true },
    { key: 'simulation', label: 'Proposed Architecture', route: 'simulation', needsProject: true },
  ].map((item) => Object.freeze(item)),
);

/**
 * Pure navigation model (no DOM): one entry per main tab.
 * @param {{projectId?: string|null, activeKey?: string|null, hrefFor: Function}} options
 * @returns {{key: string, label: string, active: boolean, available: boolean, href: string|null}[]}
 */
export function buildNavItems({ projectId = null, activeKey = null, hrefFor }) {
  return MAIN_NAV.map((item) => {
    const available = !item.needsProject || Boolean(projectId);
    let href = null;
    if (available) {
      href = item.needsProject ? hrefFor(item.route, { id: projectId }, item.query) : hrefFor(item.route);
    }
    return { key: item.key, label: item.label, active: item.key === activeKey, available, href };
  });
}

const TAB_BASE = 'inline-flex items-center rounded-lg px-4 py-2 text-sm font-medium';
const TAB_ACTIVE = `${TAB_BASE} bg-active text-primary-fg`;
const TAB_INACTIVE = `${TAB_BASE} bg-panel text-fg hover:bg-panel-raised`;
const TAB_UNAVAILABLE = `${TAB_BASE} cursor-not-allowed bg-panel text-muted opacity-60`;

function renderTab(item) {
  if (item.available) {
    return el(
      'a',
      { href: item.href, class: item.active ? TAB_ACTIVE : TAB_INACTIVE, 'aria-current': item.active ? 'page' : false },
      item.label,
    );
  }
  // Not a link: there is no destination without a project. aria-disabled keeps
  // it focusable so keyboard and screen-reader users reach the explanation.
  return el(
    'button',
    {
      type: 'button',
      class: TAB_UNAVAILABLE,
      'aria-disabled': 'true',
      'aria-describedby': PROJECT_HINT_ID,
      on: { click: () => document.getElementById(PROJECT_HINT_ID)?.focus() },
    },
    item.label,
  );
}

/** Message area: a one-time flash message plus any persistent notices. */
function messageArea(messages) {
  return el(
    'div',
    { id: MESSAGES_ID, role: 'status', 'aria-live': 'polite', class: 'space-y-2 empty:hidden' },
    messages.map((message) => messageNotice(message)),
  );
}

function messageNotice({ text, tone = 'success' }) {
  const box = notice(
    el(
      'div',
      { class: 'flex items-start justify-between gap-4' },
      el('span', {}, text),
      button('Dismiss', {
        variant: 'ghost',
        class: 'px-2! py-0.5! text-xs',
        'aria-label': 'Dismiss message',
        onClick: () => box.remove(),
      }),
    ),
    tone,
  );
  return box;
}

/** Show a status message on the current page (used by features after an action). */
export function showMessage(text, tone = 'success') {
  const area = document.getElementById(MESSAGES_ID);
  if (!area) return;
  area.replaceChildren(messageNotice({ text, tone }));
}

const THEME_SWITCH = {
  light: { next: 'dark', text: 'Dark mode', name: 'Switch to dark mode' },
  dark: { next: 'light', text: 'Light mode', name: 'Switch to light mode' },
};

/**
 * Button that switches the colour mode; it shows the mode it switches to.
 * It updates its own text, so the page is not rendered again and the focus,
 * open menus and anything the user typed stay as they are.
 * @param {{theme?: 'light'|'dark', onToggleTheme?: (next: 'light'|'dark') => void}} options
 * @returns {HTMLButtonElement}
 */
export function themeToggle({ theme = 'light', onToggleTheme }) {
  let current = theme;
  const toggle = button(THEME_SWITCH[current].text, {
    class: 'px-2.5! py-1! text-xs!',
    'aria-label': THEME_SWITCH[current].name,
    'data-keeps-menus-open': true,
    onClick: () => {
      const { next } = THEME_SWITCH[current];
      onToggleTheme?.(next);
      current = next;
      toggle.textContent = THEME_SWITCH[current].text;
      toggle.setAttribute('aria-label', THEME_SWITCH[current].name);
    },
  });
  return toggle;
}

/**
 * @param {HTMLElement} root
 * @param {{state?: object, onToggleTheme?: Function}} [ctx]
 * @returns {HTMLElement} outlet for the feature
 */
export function renderAuthLayout(root, { state, onToggleTheme } = {}) {
  const outlet = el('div', { class: 'rounded-xl bg-panel p-6 sm:p-8' });
  render(
    root,
    el(
      'div',
      { class: 'flex min-h-screen items-center justify-center px-4 py-10' },
      el(
        'main',
        { id: 'main-content', tabindex: '-1', class: 'w-full max-w-lg space-y-5' },
        el('p', { class: 'text-center text-3xl font-bold text-link' }, APP_NAME),
        messageArea(state?.flash ? [state.flash] : []),
        outlet,
        el('p', { class: 'text-center text-xs text-muted' }, 'Prototype: demonstration sign-in only. No real accounts or passwords are stored.'),
        el('div', { class: 'text-center' }, themeToggle({ theme: state?.theme, onToggleTheme })),
      ),
    ),
  );
  return outlet;
}

/**
 * @param {HTMLElement} root
 * @param {{match: object|null, state: object, hrefFor: Function, project: object|null, onSignOut: Function, onToggleTheme: Function}} ctx
 * @returns {HTMLElement} outlet for the feature
 */
export function renderAppLayout(root, { match, state, hrefFor, project = null, onSignOut, onToggleTheme }) {
  const projectId = project?.id ?? null;
  const activeKey = match?.route?.nav ?? null;
  const items = buildNavItems({ projectId, activeKey, hrefFor });

  const messages = [];
  if (state?.flash) messages.push(state.flash);
  if (state?.storageAvailable === false) {
    messages.push({ text: 'Browser storage is unavailable: your changes will last only until this page is closed.', tone: 'warn' });
  }

  const outlet = el('div', { class: 'space-y-6' });
  const userName = state?.session?.name ?? null;

  render(
    root,
    el(
      'div',
      { class: 'flex min-h-screen flex-col' },
      el(
        'header',
        { class: 'mx-auto w-full max-w-7xl px-4 pt-5 sm:px-6' },
        el(
          'div',
          { class: 'flex flex-wrap items-center justify-between gap-x-6 gap-y-2' },
          el('a', { href: hrefFor('projects'), class: 'rounded-md text-xl font-bold text-heading' }, APP_NAME),
          el(
            'div',
            { class: 'flex flex-wrap items-center gap-1 text-sm text-muted' },
            el('span', { class: 'sr-only' }, 'Current context: '),
            el('span', {}, `${project?.name ?? 'No project selected'} /`),
            userName
              ? menuButton({
                  label: `${userName} ▾`,
                  ariaLabel: `User menu for ${userName}`,
                  buttonClass: 'text-muted hover:text-fg',
                  items: [{ label: 'Sign out', onSelect: onSignOut }],
                })
              : el('span', {}, 'Not signed in'),
            el('div', { class: 'ml-2' }, themeToggle({ theme: state?.theme, onToggleTheme })),
          ),
        ),
        el(
          'nav',
          { 'aria-label': 'Primary', class: 'mt-4' },
          el(
            'ul',
            { class: 'flex flex-wrap gap-2' },
            items.map((item) => el('li', {}, renderTab(item))),
          ),
        ),
        !projectId &&
          el(
            'p',
            { id: PROJECT_HINT_ID, tabindex: '-1', role: 'note', class: 'mt-3 text-sm text-muted' },
            'Open a project to use the Editor, Analysis, Recommendations and Proposed Architecture views.',
          ),
      ),
      el(
        'main',
        { id: 'main-content', tabindex: '-1', class: 'mx-auto w-full max-w-7xl flex-1 space-y-4 px-4 py-6 sm:px-6' },
        messageArea(messages),
        outlet,
      ),
      el(
        'footer',
        { class: 'px-4 py-4 text-center text-xs text-muted' },
        'ArchAnalyzer prototype (Team B4). Analysis results are predefined demonstration data.',
      ),
    ),
  );
  return outlet;
}

/** Shown while the demonstration data loads. */
export function renderLoading(root) {
  render(
    root,
    el(
      'main',
      { id: 'main-content', tabindex: '-1', class: 'flex min-h-screen items-center justify-center px-4' },
      el('p', { role: 'status', class: 'text-muted' }, 'Loading demonstration data…'),
    ),
  );
}

/**
 * Shown when the demonstration data cannot be loaded.
 * @param {Error & {file?: string}} error
 * @param {() => void} onRetry
 */
export function renderDataError(root, error, onRetry) {
  render(
    root,
    el(
      'main',
      { id: 'main-content', tabindex: '-1', class: 'flex min-h-screen items-center justify-center px-4' },
      el(
        'section',
        { role: 'alert', class: 'w-full max-w-lg space-y-4 rounded-xl bg-panel p-6' },
        el('h1', { class: 'text-xl font-semibold' }, 'Demonstration data could not be loaded'),
        el('p', { class: 'text-muted' }, error?.message ?? 'Unknown error'),
        button('Try again', { variant: 'primary', onClick: onRetry }),
      ),
    ),
  );
}

/** Content for unknown or malformed addresses. */
export function renderNotFound(outlet, match, { hrefFor }) {
  render(
    outlet,
    el(
      'section',
      { class: 'space-y-4' },
      el('h1', { class: 'text-2xl font-semibold' }, 'Page not found'),
      el(
        'p',
        { class: 'text-muted' },
        'The address ',
        el('code', { class: 'rounded bg-panel px-1.5 py-0.5 text-fg' }, `#${match.path.replace(/^#/, '')}`),
        ' does not match any page.',
      ),
      textLink('Go to Projects', hrefFor('projects')),
    ),
  );
}

/** Content when a project address names a project that does not exist. */
export function renderProjectNotFound(outlet, projectId, { hrefFor }) {
  render(
    outlet,
    el(
      'section',
      { class: 'space-y-4' },
      el('h1', { class: 'text-2xl font-semibold' }, 'Project not found'),
      el('p', { class: 'text-muted' }, `There is no project with the ID "${projectId}". It may have been deleted.`),
      textLink('Go to Projects', hrefFor('projects')),
    ),
  );
}
