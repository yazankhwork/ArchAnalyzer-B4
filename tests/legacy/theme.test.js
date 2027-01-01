// Light and dark mode: the saved choice, the early script in index.html, the
// button, and switching in the real application core (app/main.js) on a fake
// DOM. Painting, keyboard use and scroll position need a real browser.
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

import { FakeElement, installFakeDom } from './fake-dom.js';
import { diskFetch, memoryStorage, switchableStorage } from './helpers.js';
import { TOKENS } from './theme-tokens.js';
import { themeToggle } from '../../src/legacy/app/layout.js';
import { initializeRepositories } from '../../src/legacy/data/repositories/index.js';
import { PROJECTS_KEY } from '../../src/legacy/data/repositories/project-repository.js';
import { SESSION_KEY } from '../../src/legacy/data/repositories/session-repository.js';
import { createStorage } from '../../src/legacy/data/repositories/storage.js';
import { createThemeRepository, DEFAULT_THEME, THEME_KEY, THEMES } from '../../src/legacy/data/repositories/theme-repository.js';
import { el } from '../../src/legacy/shared/components/dom.js';
import { menuButton } from '../../src/legacy/shared/components/menu.js';

/** Saved texts that are not a mode: wrong word, wrong type, damaged JSON. */
const INVALID = ['dark', '"DARK"', '"blue"', '""', 'null', 'true', '1', '["dark"]', '{"theme":"dark"}', '"dark', ''];

const open = (backend) => createThemeRepository({ storage: createStorage(backend) });

describe('theme repository', () => {
  it('starts light when nothing is saved', () => {
    assert.deepEqual([THEME_KEY, DEFAULT_THEME, [...THEMES]], ['archanalyzer-b4:theme', 'light', ['light', 'dark']]);
    assert.equal(open(memoryStorage()).get(), 'light');
  });

  it('reads an invalid or damaged value as light', () => {
    for (const text of INVALID) assert.equal(open(memoryStorage({ [THEME_KEY]: text })).get(), 'light', text);
  });

  it('keeps the choice for the next visit', () => {
    const backend = memoryStorage();
    for (const theme of ['dark', 'light']) {
      assert.equal(open(backend).set(theme), true);
      assert.equal(backend.map.get(THEME_KEY), `"${theme}"`);
      assert.equal(open(backend).get(), theme);
    }
    assert.deepEqual([...backend.map.keys()], [THEME_KEY], 'no other key is written');
  });

  it('rejects an unknown mode and keeps the current one', () => {
    const repo = open(memoryStorage());
    repo.set('dark');
    for (const bad of ['blue', 'Dark', '', null, undefined]) assert.throws(() => repo.set(bad), /Unknown theme/, String(bad));
    assert.equal(repo.get(), 'dark');
  });

  it('switches in memory when storage is missing or refuses every write', () => {
    for (const backend of [null, memoryStorage({}, { failWrites: true })]) {
      const repo = open(backend);
      for (const theme of ['dark', 'light', 'dark']) {
        assert.equal(repo.set(theme), false);
        assert.equal(repo.get(), theme);
      }
    }
  });

  it('a refused write beats the older saved value, until a write works again', () => {
    const { backend, control } = switchableStorage();
    const repo = open(backend);
    repo.set('dark');
    control.failing = true;
    assert.equal(repo.set('light'), false);
    assert.equal(repo.get(), 'light');
    assert.equal(open(backend).get(), 'dark', 'after a reload only the saved value is left');

    control.failing = false;
    assert.equal(repo.set('light'), true);
    assert.equal(repo.get(), 'light');
    assert.equal(open(backend).get(), 'light');
  });

  it('signing out and resetting the projects keep the choice', async () => {
    const backend = memoryStorage();
    const repositories = await initializeRepositories({ fetchFn: diskFetch(), localBackend: backend, sessionBackend: memoryStorage() });
    repositories.theme.set('dark');
    repositories.session.signIn({ email: 'a@b.co', remember: true });
    repositories.projects.remove('online-store');
    repositories.session.signOut();
    repositories.projects.reset();
    assert.deepEqual([...backend.map.entries()], [[THEME_KEY, '"dark"']]);
  });
});

/* ---------- index.html ---------- */

const indexHtml = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const headScript = /<head>[\s\S]*?<script>([\s\S]*?)<\/script>[\s\S]*?<\/head>/.exec(indexHtml)?.[1] ?? assert.fail('index.html has no inline script in its head');

/** Add what index.html contains to the fake DOM: the root, the meta tags and <html>. */
function installPage() {
  installFakeDom();
  const metas = [...indexHtml.matchAll(/<meta name="([\w-]+)" content="([^"]*)"/g)].map(([, name, content]) => {
    const meta = new FakeElement('meta');
    meta.setAttribute('name', name);
    meta.setAttribute('content', content);
    return Object.defineProperty(meta, 'content', { get: () => meta.getAttribute('content'), set: (value) => meta.setAttribute('content', value) });
  });
  const root = new FakeElement('div');
  root.setAttribute('id', 'app');
  document.body.append(root);
  document.baseURI = 'https://host/nested/index.html';
  document.documentElement = Object.assign(new FakeElement('html'), { dataset: {} });
  document.querySelector = (selector) => {
    const [, name] = /^meta\[name="([\w-]+)"\]$/.exec(selector) ?? [];
    return name ? (metas.find((meta) => meta.getAttribute('name') === name) ?? null) : document.body.querySelector(selector);
  };
  return root;
}

/** What the page shows: data-theme (missing means light) and the two meta tags. */
const shown = () => [
  document.documentElement.dataset.theme ?? 'light',
  document.querySelector('meta[name="color-scheme"]').content,
  document.querySelector('meta[name="theme-color"]').content,
];
const LIGHT = ['light', 'light', TOKENS.light.app];
const DARK = ['dark', 'dark', TOKENS.dark.app];

/** Run the script of index.html. `getStorage` throws when the browser blocks storage. */
function runHeadScript(getStorage) {
  runInNewContext(headScript, Object.defineProperty({ document }, 'localStorage', { get: getStorage }));
}
const blocked = () => {
  throw new Error('SecurityError');
};

describe('early script in index.html', () => {
  beforeEach(installPage);

  it('runs before the application and after the meta tags it changes', () => {
    const at = (text) => {
      assert.ok(indexHtml.includes(text), text);
      return indexHtml.indexOf(text);
    };
    assert.ok(at('<meta name="color-scheme"') < at('<script>') && at('<meta name="theme-color"') < at('<script>'));
    assert.ok(at('<script>') < at('<body>') && at('<body>') < at('<script type="module"'));
  });

  it('applies the value the repository saves', () => {
    const backend = memoryStorage();
    open(backend).set('light');
    runHeadScript(() => backend);
    assert.deepEqual(shown(), LIGHT);

    open(backend).set('dark');
    runHeadScript(() => backend);
    assert.deepEqual(shown(), DARK);
  });

  it('stays light with nothing saved or an invalid value, like the repository', () => {
    for (const saved of [{}, ...INVALID.map((text) => ({ [THEME_KEY]: text })), { theme: '"dark"' }]) {
      installPage();
      runHeadScript(() => memoryStorage(saved));
      assert.deepEqual(shown(), LIGHT, JSON.stringify(saved));
    }
  });

  it('stays light without an error when storage is blocked', () => {
    runHeadScript(blocked);
    runHeadScript(() => ({ getItem: blocked }));
    runHeadScript(() => null);
    assert.deepEqual(shown(), LIGHT);
  });
});

/* ---------- The button ---------- */

const describeToggle = (toggle) => [toggle.textContent, toggle.getAttribute('aria-label')];
const TO_DARK = ['Dark mode', 'Switch to dark mode'];
const TO_LIGHT = ['Light mode', 'Switch to light mode'];

describe('theme button', () => {
  beforeEach(installFakeDom);

  it('is a real button whose name contains its visible text', () => {
    for (const [theme, expected] of [['light', TO_DARK], ['dark', TO_LIGHT]]) {
      const toggle = themeToggle({ theme, onToggleTheme() {} });
      assert.deepEqual([toggle.tag, toggle.getAttribute('type'), toggle.disabled, toggle.getAttribute('tabindex')], ['button', 'button', false, null]);
      assert.deepEqual(describeToggle(toggle), expected);
      const [text, name] = expected;
      assert.ok(name.toLowerCase().includes(text.toLowerCase()));
    }
  });

  it('asks for the other mode on each press and updates its name', () => {
    const asked = [];
    const toggle = themeToggle({ theme: 'light', onToggleTheme: (theme) => asked.push(theme) });
    const names = [1, 2, 3].map(() => {
      toggle.click();
      return describeToggle(toggle);
    });
    assert.deepEqual(asked, ['dark', 'light', 'dark']);
    assert.deepEqual(names, [TO_LIGHT, TO_DARK, TO_LIGHT]);
  });

  it('offers the dark mode when no mode is given', () => {
    assert.deepEqual(describeToggle(themeToggle({})), TO_DARK);
  });
});

describe('menus and the theme button', () => {
  const isOpen = (menu) => {
    const [trigger] = menu.querySelectorAll('button');
    const expanded = trigger.getAttribute('aria-expanded') === 'true';
    assert.equal(menu.querySelector('[role="menu"]').hidden, !expanded, 'aria-expanded matches the list');
    return expanded;
  };
  let menu;
  let trigger;

  beforeEach(() => {
    installFakeDom();
    menu = menuButton({ label: 'More', items: ['Rename', 'Delete'].map((label) => ({ label, onSelect() {} })) });
    trigger = menu.querySelector('button');
    document.body.append(menu);
    trigger.click();
    assert.ok(isOpen(menu));
  });

  it('an open menu survives the theme button, and still closes on the next click outside', () => {
    const toggle = themeToggle({});
    const other = el('button', { type: 'button' }, 'Other');
    document.body.append(toggle, other);
    toggle.click();
    toggle.click();
    assert.ok(isOpen(menu));
    other.click();
    assert.ok(!isOpen(menu));
    trigger.click();
    assert.ok(isOpen(menu), 'it can be opened again');
  });

  it('a click on something inside a marked control keeps the menu open too', () => {
    const inner = el('span', {}, 'text');
    document.body.append(el('button', { 'data-keeps-menus-open': true }, inner));
    inner.click();
    assert.ok(isOpen(menu));
  });

  it('closes on other controls, the page itself, a second menu and its own button', () => {
    const second = menuButton({ label: 'Other', items: [{ label: 'x', onSelect() {} }] });
    document.body.append(second);
    for (const target of [second.querySelector('button'), document.body, trigger]) {
      if (!isOpen(menu)) trigger.click();
      target.click();
      assert.ok(!isOpen(menu));
    }
  });

  /** Press a key where the focus is. Returns false if the browser's own action was prevented. */
  const pressKey = (key) => document.activeElement.fire('keydown', { key });
  const items = () => menu.querySelectorAll('[role="menuitem"]');
  const focused = () => document.activeElement.textContent;

  /** Switch the mode with the mouse: browsers move the focus to a clicked button. */
  function clickToggle() {
    const toggle = themeToggle({});
    document.body.append(toggle);
    toggle.focus();
    toggle.click();
    assert.ok(isOpen(menu) && document.activeElement === toggle);
    return toggle;
  }

  it('Escape on the theme button closes the open menu and returns the focus to its trigger', () => {
    clickToggle();
    pressKey('Escape');
    assert.equal(trigger.getAttribute('aria-expanded'), 'false');
    assert.ok(!isOpen(menu));
    assert.ok(document.activeElement === trigger);
  });

  it('that Escape never reaches the list, so a key handler on the list alone cannot close the menu', () => {
    const seen = [];
    menu.querySelector('[role="menu"]').addEventListener('keydown', (event) => seen.push(event.key));
    pressKey('x');
    assert.deepEqual(seen, ['x'], 'the list does see keys pressed on its items');
    clickToggle();
    // As before the fix: no keydown listener on the document.
    document.captureListeners = document.captureListeners.filter((l) => l.type !== 'keydown');
    pressKey('Escape');
    assert.deepEqual(seen, ['x']);
    assert.ok(isOpen(menu), 'the old behaviour: the menu stays open');
  });

  it('Escape inside the menu closes it and returns the focus once', () => {
    assert.ok(document.activeElement === items()[0]);
    let returned = 0;
    trigger.focus = () => {
      returned += 1;
      document.activeElement = trigger;
    };
    pressKey('Escape');
    assert.ok(!isOpen(menu));
    assert.ok(document.activeElement === trigger);
    assert.equal(returned, 1);
  });

  it('other keys outside the menu neither close it nor move the focus', () => {
    const toggle = clickToggle();
    for (const key of ['Tab', 'Enter', ' ', 'ArrowDown', 'ArrowUp', 'a']) {
      assert.equal(pressKey(key), true, `"${key}" keeps its normal action`);
      assert.ok(isOpen(menu), key);
      assert.ok(document.activeElement === toggle, key);
    }
  });

  it('inside the menu, arrow keys move between the items and Tab closes it without returning the focus', () => {
    const moves = ['ArrowDown', 'ArrowDown', 'ArrowUp', 'ArrowUp'].map((key) => {
      assert.equal(pressKey(key), false, 'the page does not scroll');
      return focused();
    });
    assert.deepEqual(moves, ['Delete', 'Rename', 'Delete', 'Rename']);
    assert.ok(isOpen(menu));

    assert.equal(pressKey('Tab'), true, 'the browser moves the focus on');
    assert.ok(!isOpen(menu));
    assert.ok(document.activeElement === items()[0], 'not the trigger');
  });

  it('a closed menu leaves no listener on the document, and Escape then moves no focus', () => {
    const other = el('button', { type: 'button' }, 'Other');
    document.body.append(other);
    const waysToClose = {
      Escape: () => pressKey('Escape'),
      Tab: () => pressKey('Tab'),
      'click outside': () => other.click(),
      'own button': () => trigger.click(),
      selection: () => items()[0].click(),
    };
    for (const [name, close] of Object.entries(waysToClose)) {
      if (!isOpen(menu)) trigger.click();
      assert.deepEqual(document.captureListeners.map((l) => l.type).sort(), ['click', 'keydown'], `open, before ${name}`);
      close();
      assert.ok(!isOpen(menu), name);
      assert.deepEqual(document.captureListeners, [], name);
      other.focus();
      pressKey('Escape');
      assert.ok(document.activeElement === other, name);
    }
  });
});

/* ---------- Switching in the real application core ---------- */

/**
 * The text of app/main.js as a module that Node can load: without the CSS
 * import and Vite's import.meta.env, with absolute imports, and loaded only
 * when boot() has finished. Everything else is the real code.
 */
const mainModule = (() => {
  const url = new URL('../../src/legacy/app/main.js', import.meta.url);
  const replaceOnce = (text, from, to) => {
    assert.equal(text.split(from).length, 2, `main.js contains ${JSON.stringify(from)} once`);
    return text.replace(from, () => to);
  };
  let text = readFileSync(url, 'utf8').replaceAll('\r\n', '\n');
  text = replaceOnce(text, "import '../../styles/main.css';", '');
  text = replaceOnce(text, 'import.meta.env.BASE_URL', "'./'");
  text = replaceOnce(text, '\nboot();\n', '\nawait boot();\n');
  return text.replace(/(\bfrom )'(\.[^']+)'/g, (_, from, path) => `${from}'${new URL(path, url).href}'`);
})();

const setGlobal = (name, descriptor) => Object.defineProperty(globalThis, name, { configurable: true, ...descriptor });
let starts = 0;

/** Load the page as a browser does: the early script, then main.js. `local` is a Storage or a throwing getter. */
async function startApp({ hash = '#/projects', local = memoryStorage(), signedIn = true, fetchFn = diskFetch() } = {}) {
  const root = installPage();
  const getLocal = typeof local === 'function' ? local : () => local;
  const session = memoryStorage(signedIn ? { [SESSION_KEY]: JSON.stringify({ name: 'Dana', email: 'dana@example.com' }) } : {});
  const onHashChange = [];
  const location = {
    get hash() {
      return hash;
    },
    set hash(value) {
      hash = value;
      for (const listener of onHashChange) listener();
    },
  };
  const history = { replaceState: (_state, _title, url) => (hash = url) };
  setGlobal('window', { value: { location, history, scrollTo() {}, addEventListener: (_type, listener) => onHashChange.push(listener) } });
  setGlobal('localStorage', { get: getLocal });
  setGlobal('sessionStorage', { get: () => session });
  setGlobal('fetch', { value: fetchFn });
  setGlobal('getComputedStyle', {
    value: (element) => ({ getPropertyValue: (name) => ` ${TOKENS[element.dataset.theme === 'dark' ? 'dark' : 'light'][name.replace('--color-', '')]}` }),
  });

  runHeadScript(getLocal);
  const early = shown();
  await import(`data:text/javascript,${encodeURIComponent(`${mainModule}// start ${(starts += 1)}`)}`);
  return { root, early, location };
}

const toggleOf = (root) => {
  const found = root.querySelectorAll('[data-keeps-menus-open]');
  assert.equal(found.length, 1, 'the page has exactly one theme button');
  return found[0];
};

function press(root, label) {
  const found = root.querySelectorAll('button').filter((b) => b.textContent === label || b.getAttribute('aria-label') === label);
  assert.equal(found.length, 1, `exactly one button "${label}"`);
  assert.equal(found[0].disabled, false, `"${label}" is enabled`);
  found[0].click();
  return found[0];
}

describe('switching in the application', () => {
  const visited = { signIn: '#/login', register: '#/register', projects: '#/projects', editor: '#/projects/online-store/editor', simulation: '#/projects/online-store/simulation', notFound: '#/nothing/here' };

  for (const [name, hash] of Object.entries(visited)) {
    it(`${name}: changes the colours and the button, and renders nothing again`, async () => {
      const { root } = await startApp({ hash, signedIn: !['signIn', 'register'].includes(name) });
      assert.deepEqual(shown(), LIGHT);
      const toggle = toggleOf(root);
      assert.deepEqual(describeToggle(toggle), TO_DARK);

      const before = root.querySelectorAll('[class]');
      assert.ok(before.length > 5);
      toggle.focus();
      toggle.click();
      assert.deepEqual(shown(), DARK);
      assert.deepEqual(describeToggle(toggle), TO_LIGHT);
      const after = root.querySelectorAll('[class]');
      assert.ok(after.length === before.length && after.every((element, i) => element === before[i]), 'the same elements are on the page');
      assert.ok(document.activeElement === toggle && toggle.isConnected, 'the focus stays on the button');

      toggle.click();
      assert.deepEqual(shown(), LIGHT);
    });
  }

  it('the "same elements" check detects a page that was rendered again', async () => {
    const { root, location } = await startApp();
    const [before] = root.querySelectorAll('[class]');
    location.hash = '#/projects';
    assert.ok(root.querySelectorAll('[class]')[0] !== before);
  });

  it('keeps typed text, the undo history and unsaved changes', async () => {
    const login = await startApp({ hash: '#/login', signedIn: false });
    const email = login.root.querySelector('[name="email"]');
    email.value = 'half@typ';
    toggleOf(login.root).click();
    assert.equal(login.root.querySelector('[name="email"]').value, 'half@typ');

    const { root } = await startApp({ hash: visited.editor });
    press(root, '+ Logical group');
    const dialog = document.body.querySelector('dialog');
    dialog.querySelector('[name="name"]').value = 'Payments';
    toggleOf(root).click();
    assert.ok(dialog.open && dialog.isConnected, 'an open dialog stays open');
    assert.equal(dialog.querySelector('[name="name"]').value, 'Payments');
    press(dialog, 'Add group');
    toggleOf(root).click();
    assert.ok(root.textContent.includes('Unsaved changes') && root.textContent.includes('Payments'));
    press(root, 'Undo');
    assert.ok(!root.textContent.includes('Unsaved changes'));
  });

  it('keeps an open menu open; another click outside closes it', async () => {
    const { root } = await startApp();
    const trigger = press(root, 'More actions for Online Store');
    toggleOf(root).click();
    assert.equal(trigger.getAttribute('aria-expanded'), 'true');
    root.querySelector('h1').click();
    assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  });

  it('the choice survives other pages, reset, sign-out and a reload', async () => {
    const local = memoryStorage();
    const { root, location } = await startApp({ local });
    toggleOf(root).click();
    const check = (step) => {
      assert.deepEqual(shown(), DARK, step);
      assert.deepEqual(describeToggle(toggleOf(root)), TO_LIGHT, step);
      assert.equal(local.map.get(THEME_KEY), '"dark"', step);
    };
    location.hash = visited.editor;
    check('another page');

    location.hash = '#/projects';
    local.setItem(PROJECTS_KEY, '{}');
    press(root, 'Reset demo data');
    press(document.body.querySelector('dialog'), 'Reset demo data');
    await new Promise(setImmediate);
    assert.equal(local.map.has(PROJECTS_KEY), false, 'the reset happened');
    check('reset');

    press(root, 'User menu for Dana');
    press(root, 'Sign out');
    assert.equal(location.hash, '#/login');
    check('sign-out');

    const reloaded = await startApp({ local, hash: '#/login', signedIn: false });
    assert.deepEqual(reloaded.early, DARK, 'before the application starts');
    assert.deepEqual(shown(), DARK);
    assert.deepEqual(describeToggle(toggleOf(reloaded.root)), TO_LIGHT);
  });

  it('starts light with an invalid saved value', async () => {
    const { root, early } = await startApp({ local: memoryStorage({ [THEME_KEY]: '{damaged' }) });
    assert.deepEqual([early, shown()], [LIGHT, LIGHT]);
    assert.deepEqual(describeToggle(toggleOf(root)), TO_DARK);
  });

  it('switches with blocked or refusing storage, also across pages', async () => {
    for (const local of [blocked, memoryStorage({}, { failWrites: true })]) {
      const { root, location } = await startApp({ local });
      toggleOf(root).click();
      location.hash = visited.editor;
      assert.deepEqual(shown(), DARK);
      assert.deepEqual(describeToggle(toggleOf(root)), TO_LIGHT);
      toggleOf(root).click();
      assert.deepEqual(shown(), LIGHT);
    }
  });

  it('keeps a saved dark mode when the demonstration data cannot be loaded', async () => {
    const local = memoryStorage({ [THEME_KEY]: '"dark"' });
    const { root } = await startApp({ local, fetchFn: diskFetch({ 'projects.json': new Error('offline') }) });
    assert.ok(root.textContent.includes('could not be loaded'));
    assert.deepEqual(shown(), DARK);
  });

  it('keeps a saved dark mode when storage is readable but full at startup', async () => {
    const local = memoryStorage({ [THEME_KEY]: '"dark"' }, { failWrites: true });
    const { early } = await startApp({ local });
    assert.deepEqual(early, DARK, 'the early script reads it');
    assert.deepEqual(shown(), DARK, 'the application keeps it');
  });
});
