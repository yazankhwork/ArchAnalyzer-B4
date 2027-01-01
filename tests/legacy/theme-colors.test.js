// Colours of the light and dark mode, calculated from the tokens in main.css:
// contrast, the approved dark palette, and no colours outside the tokens. Also
// which colour classes form controls and diagram elements get.
// What a browser really paints needs a browser check.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { FakeElement, installFakeDom } from './fake-dom.js';
import { diskFetch, memoryStorage, sampleArchitecture } from './helpers.js';
import { contrast, CSS_OUTSIDE_TOKENS, CSS_TEXT, TOKENS } from './theme-tokens.js';
import { hrefFor, matchRoute } from '../../src/legacy/app/router.js';
import { createStore } from '../../src/legacy/app/state.js';
import { initializeRepositories } from '../../src/legacy/data/repositories/index.js';
import { mount as mountAnalysis } from '../../src/legacy/features/analysis/index.js';
import { mount as mountEditor } from '../../src/legacy/features/architecture-editor/index.js';
import { mount as mountAuth } from '../../src/legacy/features/auth/index.js';
import { mount as mountProjects } from '../../src/legacy/features/projects/index.js';
import { mount as mountRecommendations } from '../../src/legacy/features/recommendations/index.js';
import { mount as mountSimulation } from '../../src/legacy/features/simulation/index.js';
import { renderArchitectureGraph } from '../../src/legacy/shared/components/graph.js';
import { buttonClass } from '../../src/legacy/shared/components/ui.js';

const SRC = fileURLToPath(new URL('../../src/legacy/', import.meta.url));
const sources = Object.fromEntries(
  readdirSync(SRC, { recursive: true })
    .filter((f) => f.endsWith('.js'))
    .map((f) => [f.split(sep).join('/'), readFileSync(`${SRC}${f}`, 'utf8')]),
);
const indexHtml = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');

/* ---------- Which colours meet on the screens ---------- */

const SURFACES = ['app', 'panel', 'panel-raised'];
const FILLS = ['blue', 'purple', 'cyan', 'green'].map((color) => `group-${color}-fill`);
const tint = (token, percent = 10) => [`${token}/${percent} on app`, `${token}/${percent} on panel`];
const NOTICE_TINTS = ['link', 'notice', 'score-good', 'danger'].flatMap((token) => tint(token));
const EXAMPLE_BOX = 'highlight/5 on panel'; // mismatch example in the Analysis
const EMPTY_STATE = 'panel/60 on app';

/** Text token -> the backgrounds it is shown on. Limit 4.5:1. */
const TEXT = {
  heading: [...SURFACES, EMPTY_STATE],
  fg: [...SURFACES, ...tint('link'), 'score-good/10 on panel', EXAMPLE_BOX, 'node'],
  muted: [...SURFACES, EMPTY_STATE, 'link/10 on panel', 'score-good/10 on panel', EXAMPLE_BOX, ...FILLS],
  link: [...SURFACES, EMPTY_STATE, ...NOTICE_TINTS, EXAMPLE_BOX],
  'primary-fg': ['primary', 'primary-hover', 'active'],
  'score-warn': ['panel', ...tint('score-warn')],
  'score-good': ['panel', ...tint('score-good'), 'group-green-fill'],
  danger: ['panel', 'panel-raised', ...tint('danger')],
  notice: tint('notice'),
  highlight: ['panel', EXAMPLE_BOX, 'highlight-fill'],
  ...Object.fromEntries(['blue', 'purple', 'cyan', 'green'].map((c) => [`group-${c}-label`, [`group-${c}-fill`]])),
};

/** Diagrams are drawn on a card, or on the page itself in the editor. */
const CANVAS = ['app', 'panel'];

/**
 * Graphics that carry meaning -> what they are drawn on. Limit 3:1.
 * Not checked here: DECORATIVE_BORDERS below, disabled controls, the tick
 * inside a checked box, which the browser draws, and the shape of the active
 * tab and of hovered primary buttons (active, primary-hover): in dark, the
 * original blue is about 2.4 to 2.8:1 there, but its white label is checked.
 */
const GRAPHICS = {
  edge: [...CANVAS, ...FILLS],
  highlight: [...CANVAS, ...FILLS],
  'score-good': [...CANVAS, ...FILLS],
  focus: [...SURFACES, ...FILLS, 'node', 'highlight-fill', 'link/10 on panel', 'score-good/10 on panel', EXAMPLE_BOX],
  'node-border': FILLS,
  danger: ['panel', 'app'], // border of an invalid field
  link: ['panel', 'app'], // border of the selected approach
  primary: CANVAS, // the shape of primary buttons
  control: [...SURFACES, EMPTY_STATE], // border of fields and secondary buttons
  'control-checked': ['panel', 'panel-raised', 'link/10 on panel', 'score-good/10 on panel'], // also on selected rows
  ...Object.fromEntries(['blue', 'purple', 'cyan', 'green'].map((c) => [`group-${c}`, [...CANVAS, `group-${c}-fill`]])),
};

/**
 * Borders without a contrast limit, because nothing depends on seeing them:
 * dividers and the edges of cards, menus and tags (line), and the soft border
 * around badges, notices and danger buttons, whose text carries the meaning.
 */
const DECORATIVE_BORDERS = [
  'line',
  'line/60',
  'danger/50',
  'danger/60',
  'score-warn/60',
  'score-good/40',
  'score-good/60',
  'link/40',
  'link/50',
  'notice/40',
  'highlight/40',
];

/** "token on background: ratio" for each pair below the limit. */
function tooLow(pairs, limit, tokens) {
  return Object.entries(pairs).flatMap(([token, backgrounds]) =>
    backgrounds
      .map((background) => [background, contrast(token, background, tokens)])
      .filter(([, ratio]) => ratio < limit)
      .map(([background, ratio]) => `${token} on ${background}: ${ratio.toFixed(2)}`),
  );
}

describe('contrast calculation', () => {
  it('matches known WCAG values, also for tints', () => {
    const tokens = { white: '#ffffff', black: '#000000', gray: '#767676', red: '#ff0000' };
    assert.equal(contrast('white', 'black', tokens), 21);
    assert.equal(contrast('black', 'white', tokens), 21);
    assert.equal(contrast('gray', 'gray', tokens), 1);
    assert.equal(contrast('gray', 'white', tokens).toFixed(2), '4.54');
    assert.equal(contrast('red', 'white', tokens).toFixed(2), '4.00');
    // 50% black on white is rgb(127.5 127.5 127.5).
    assert.equal(contrast('black/50 on white', 'white', tokens).toFixed(2), '3.98');
    assert.equal(contrast('black/0 on white', 'white', tokens), 1);
  });

  it('detects a bad pair, on a plain surface and on a tint', () => {
    const bad = { ...TOKENS.light, muted: '#94a3b8', danger: '#f87171' };
    const found = tooLow(TEXT, 4.5, bad);
    for (const pair of ['muted on panel:', 'danger on danger/10 on app:']) assert.ok(found.some((text) => text.startsWith(pair)), pair);
    assert.ok(tooLow(GRAPHICS, 3, { ...TOKENS.light, edge: TOKENS.light.line }).some((text) => text.startsWith('edge on panel:')));
  });

  it('detects the colours that were too weak before 2026-12-20', () => {
    const before = { ...TOKENS.dark, 'node-border': '#64748b', control: TOKENS.dark.line, 'control-checked': TOKENS.dark.primary };
    const found = tooLow(GRAPHICS, 3, before).map((text) => text.split(':')[0]);
    assert.deepEqual(found, [
      ...['blue', 'cyan', 'green'].map((c) => `node-border on group-${c}-fill`),
      ...GRAPHICS.control.map((surface) => `control on ${surface}`),
      ...['panel-raised', 'link/10 on panel', 'score-good/10 on panel'].map((surface) => `control-checked on ${surface}`),
    ]);
  });
});

describe('contrast of the design tokens', () => {
  for (const mode of ['light', 'dark']) {
    it(`${mode}: text and button colours reach 4.5:1`, () => assert.deepEqual(tooLow(TEXT, 4.5, TOKENS[mode]), []));
    it(`${mode}: meaningful graphics reach 3:1`, () => assert.deepEqual(tooLow(GRAPHICS, 3, TOKENS[mode]), []));
  }

  it('every colour class in src is covered by the pairs above', () => {
    const names = Object.keys(TOKENS.light).sort((a, b) => b.length - a.length).join('|');
    const used = (prefix) =>
      [...Object.values(sources).join('\n').matchAll(new RegExp(`(?<![\\w-])${prefix}-(${names})(?:/(\\d+))?(?![\\w-])`, 'g'))].map((m) => (m[2] ? `${m[1]}/${m[2]}` : m[1]));
    const backgrounds = new Set([...Object.values(TEXT), ...Object.values(GRAPHICS)].flat().map((spec) => spec.split(' on ')[0]));

    assert.ok(used('text').includes('muted') && used('bg').includes('danger/10') && used('stroke').includes('edge'), 'classes were found');
    for (const token of used('text')) assert.ok(token in TEXT, `text-${token}`);
    for (const token of used('bg')) assert.ok(backgrounds.has(token), `bg-${token}`);
    for (const token of used('fill')) assert.ok(token in TEXT || token in GRAPHICS || backgrounds.has(token), `fill-${token}`);
    for (const token of used('stroke')) assert.ok(token in GRAPHICS || FILLS.includes(token), `stroke-${token}`);

    for (const token of used('accent')) assert.equal(token, 'control-checked', `accent-${token}`);
    for (const token of used('border')) assert.ok(token in GRAPHICS || DECORATIVE_BORDERS.includes(token), `border-${token}`);
    for (const token of DECORATIVE_BORDERS) assert.ok(used('border').includes(token), `border-${token} is still used`);
  });
});

/* ---------- Colour classes of real elements ---------- */

const classesOf = (element) => (element.getAttribute('class') ?? '').split(/\s+/);

describe('form controls', () => {
  const FEATURES = {
    '#/login': mountAuth,
    '#/register': mountAuth,
    '#/projects': mountProjects,
    '#/projects/online-store/editor': mountEditor,
    '#/projects/online-store/analysis?model=implemented': mountAnalysis,
    '#/projects/online-store/recommendations': mountRecommendations,
    '#/projects/online-store/recommendations/F001': mountRecommendations,
    '#/projects/online-store/simulation': mountSimulation,
  };

  async function openScreen(hash) {
    installFakeDom();
    const route = matchRoute(hash);
    assert.equal(route.status, 'matched', hash);
    const repositories = await initializeRepositories({ fetchFn: diskFetch(), localBackend: memoryStorage(), sessionBackend: memoryStorage() });
    const container = new FakeElement('main');
    document.body.append(container);
    const project = route.params.id ? repositories.projects.get(route.params.id) : null;
    FEATURES[hash](container, { route, project, repositories, store: createStore(), hrefFor, navigate() {}, showMessage() {}, refresh() {} });
    return container;
  }

  /** Fields, ticked boxes and secondary buttons on the page whose colour class is wrong; counts what was checked. */
  function wrongControls(checked) {
    const wrong = [];
    const check = (kind, element, needed) => {
      checked[kind] = (checked[kind] ?? 0) + 1;
      const classes = classesOf(element);
      if (!classes.includes(needed) || classes.includes('border-line')) wrong.push(`${kind}: ${classes.join(' ')}`);
    };
    for (const element of document.body.querySelectorAll('input, select, textarea')) {
      const type = element.getAttribute('type');
      if (type === 'checkbox' || type === 'radio') check(type, element, 'accent-control-checked');
      else if (type !== 'file') check(element.tag, element, 'border-control'); // a file field has no border
    }
    const secondary = buttonClass('secondary').split(' ');
    for (const element of document.body.querySelectorAll('button, a')) {
      if (secondary.every((name) => classesOf(element).includes(name))) check('secondary button', element, 'border-control');
    }
    return wrong;
  }

  it('detects a field with the divider colour', () => {
    installFakeDom();
    const field = new FakeElement('input');
    field.setAttribute('class', 'border border-line');
    document.body.append(field);
    assert.deepEqual(wrongControls({}), ['input: border border-line']);
  });

  it('fields and secondary buttons use border-control, ticked boxes accent-control-checked, on every screen', async () => {
    assert.ok(buttonClass('secondary').split(' ').includes('border-control'));
    assert.equal(buttonClass(), buttonClass('secondary'), 'secondary is the default button');
    const checked = {};
    for (const hash of Object.keys(FEATURES)) {
      const container = await openScreen(hash);
      assert.deepEqual(wrongControls(checked), [], hash);
      if (FEATURES[hash] !== mountEditor) continue;
      for (const type of ['component', 'group']) {
        container.querySelectorAll('[data-focus-key]').find((e) => e.getAttribute('data-focus-key').startsWith(`${type}:`)).click();
        assert.ok(container.querySelector('textarea'), `the properties of a ${type} are shown`);
        assert.deepEqual(wrongControls(checked), [], `${hash} ${type}`);
      }
      container.querySelector('[data-focus-key="tool:group"]').click();
      assert.ok(document.body.querySelector('dialog'));
      assert.deepEqual(wrongControls(checked), [], `${hash} dialog`);
    }
    assert.deepEqual(Object.keys(checked).sort(), ['checkbox', 'input', 'radio', 'secondary button', 'select', 'textarea'], 'every kind was found');
  });
});

describe('selection and focus in diagrams', () => {
  const architecture = sampleArchitecture();
  const [component] = architecture.components;
  const [group] = architecture.groups;
  const [dependency] = architecture.dependencies;

  /** The stroke colour classes of the visible box or line of one element. */
  function strokes(type, id, options = {}) {
    installFakeDom();
    const diagram = renderArchitectureGraph(architecture, { onSelect() {}, ...options });
    const item = diagram.querySelector(`[data-focus-key="${type}:${id}"]`);
    const shape = item.querySelectorAll(type === 'dependency' ? 'line' : 'rect').at(-1);
    return classesOf(shape).filter((name) => name.startsWith('stroke-'));
  }

  const marks = (kind) => ({ [kind]: { components: [component.id], dependencies: [dependency.id], groups: [group.id] } });

  it('unselected elements keep their own colour', () => {
    const other = { selected: { type: 'component', id: architecture.components[1].id } };
    for (const options of [{}, other]) {
      assert.deepEqual(strokes('component', component.id, options), ['stroke-node-border']);
      assert.deepEqual(strokes('component', component.id, { ...options, ...marks('highlight') }), ['stroke-highlight']);
      assert.deepEqual(strokes('component', component.id, { ...options, ...marks('changed') }), ['stroke-score-good']);
      assert.deepEqual(strokes('dependency', dependency.id, options), ['stroke-edge']);
      assert.match(strokes('group', group.id, options).join(' '), /^stroke-group-(blue|purple|cyan|green)$/);
    }
  });

  for (const [type, { id }] of Object.entries({ component, group, dependency })) {
    it(`a selected ${type} has only the selection colour, also when highlighted or changed`, () => {
      for (const extra of [{}, marks('highlight'), marks('changed'), { ...marks('highlight'), ...marks('changed') }]) {
        assert.deepEqual(strokes(type, id, { selected: { type, id }, ...extra }), ['stroke-focus'], Object.keys(extra).join());
      }
    });
  }

  /** CSS without the contents of "@layer name { ... }" blocks. */
  function outsideLayers(css) {
    let result = '';
    let rest = css;
    for (let start; (start = /@layer[^{;]*\{/.exec(rest)); ) {
      result += rest.slice(0, start.index);
      let end = start.index + start[0].length;
      for (let depth = 1; depth > 0; end += 1) {
        assert.ok(end < rest.length, 'the braces of the layer are balanced');
        if (rest[end] === '{') depth += 1;
        else if (rest[end] === '}') depth -= 1;
      }
      rest = rest.slice(end);
    }
    return result + rest;
  }

  // Tailwind puts its utilities, such as stroke-edge, in "@layer utilities",
  // which comes after "base". A rule in "base" therefore loses to them however
  // specific it is; a rule outside all layers wins over every layer.
  it('the keyboard focus rule is outside every layer, so it wins over the stroke utilities', () => {
    const RULE = /svg \.graph-item:focus-visible > rect,\s*svg \.graph-item:focus-visible > line:last-of-type\s*\{\s*stroke: var\(--color-focus\);\s*stroke-width: 3;\s*\}/;
    const rule = RULE.exec(CSS_TEXT)?.[0] ?? assert.fail('main.css has the focus rule');
    assert.match(CSS_TEXT, /@import "tailwindcss";/, 'the default import, which uses layers');

    assert.equal(outsideLayers(`a {} @layer base { b { c: d } ${rule} } e {}`), 'a {}  e {}', 'a rule inside a layer is detected');
    const unlayered = outsideLayers(CSS_TEXT);
    assert.match(unlayered, RULE);
    assert.equal(CSS_TEXT.split('.graph-item:focus-visible').length, 3, 'there is no second, layered copy');
    assert.match(unlayered, /:root\[data-theme="dark"\]/, 'the dark tokens win over the light ones for the same reason');
  });
});

describe('dark palette', () => {
  // The owner approved exactly these changes on 2026-12-20, to reach 3:1. Every
  // other value is the one from before the light mode.
  const APPROVED = { 'node-border': '#697990', control: '#66768d', 'control-checked': '#3576ef' };

  it('keeps every value it had before the light mode, except the approved ones', () => {
    assert.deepEqual(TOKENS.dark, {
      app: '#0b1120',
      panel: '#172033',
      'panel-raised': '#1e293b',
      line: '#334155',
      heading: '#ffffff',
      fg: '#e2e8f0',
      muted: '#94a3b8',
      link: '#60a5fa',
      primary: '#2563eb',
      'primary-hover': '#1d4ed8',
      'primary-fg': '#ffffff',
      active: '#1d4ed8',
      focus: '#93c5fd',
      'group-blue': '#60a5fa',
      'group-blue-fill': '#1c2b45',
      'group-blue-label': '#93c5fd',
      'group-purple': '#a78bfa',
      'group-purple-fill': '#2a2140',
      'group-purple-label': '#c4b5fd',
      'group-cyan': '#22d3ee',
      'group-cyan-fill': '#10303a',
      'group-cyan-label': '#67e8f9',
      'group-green': '#4ade80',
      'group-green-fill': '#12302a',
      'group-green-label': '#86efac',
      node: '#334155',
      edge: '#94a3b8',
      highlight: '#fbbf24',
      'highlight-fill': '#78350f',
      'score-warn': '#fbbf24',
      'score-good': '#4ade80',
      danger: '#f87171',
      notice: '#fbbf24',
      ...APPROVED,
    });
  });

  it('light defines the same tokens, so no colour falls back to the other mode', () => {
    assert.deepEqual(Object.keys(TOKENS.light).sort(), Object.keys(TOKENS.dark).sort());
  });

  it('native controls follow the mode (color-scheme)', () => {
    assert.match(CSS_TEXT, /:root\[data-theme="dark"\]\s*\{\s*color-scheme:\s*dark;/);
    assert.match(CSS_TEXT, /\bhtml\s*\{\s*color-scheme:\s*light;/);
  });
});

describe('no colours outside the tokens', () => {
  const LITERAL =
    /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b|\b(?:rgb|hsl|hwb|lab|lch|oklab|oklch|color-mix)a?\([^)]*\)|\b(?:fill|stroke|color|background(?:-color)?)['"]?\s*:\s*['"](?!transparent|none|currentColor)[a-z]+['"]/gi;
  const PALETTE =
    /(?<![\w-])(?:[\w-]+:)*(?:bg|text|border|fill|stroke|outline|ring|accent|from|via|to|decoration|caret|divide|placeholder|shadow)-(?:black|white|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d+)(?:\/\d+)?/g;
  const colorsIn = (text) => [...(text.match(LITERAL) ?? []), ...(text.match(PALETTE) ?? [])];

  it('detects hex values, colour functions, named SVG colours and palette classes', () => {
    for (const bad of ['#fff', '#0b1120', 'rgb(1 2 3 / 0.5)', "fill: 'red'", 'hover:text-slate-400', 'bg-white', 'bg-[#123456]']) assert.ok(colorsIn(bad).length > 0, bad);
    for (const good of ['text-muted', 'border-group-blue', "stroke: 'transparent'", "'#/projects'", 'text-center', 'url(#arrow)']) assert.deepEqual(colorsIn(good), [], good);
  });

  it('src uses only tokens, except the documented dialog backdrop', () => {
    const found = Object.entries(sources).flatMap(([file, text]) => colorsIn(text).map((color) => `${file}: ${color}`));
    assert.deepEqual(found, ['shared/components/dialog.js: backdrop:bg-black/60']);
    assert.deepEqual(colorsIn(CSS_OUTSIDE_TOKENS), ['rgb(0 0 0 / 0.6)']);
    assert.match(CSS_OUTSIDE_TOKENS, /dialog::backdrop\s*\{\s*background-color: rgb\(0 0 0 \/ 0\.6\);/);
  });

  it('index.html repeats only the two page backgrounds, with the token values', () => {
    assert.deepEqual(colorsIn(indexHtml), [TOKENS.light.app, TOKENS.dark.app]);
    assert.ok(indexHtml.includes(`<meta name="theme-color" content="${TOKENS.light.app}" />`));
  });
});

describe('the system preference is ignored', () => {
  // Tailwind's "dark:" variant follows the system preference unless configured.
  const PREFERENCE = /prefers-color-scheme|matchMedia|light-dark\(|(?<![\w-])dark:[a-z]/;

  it('nothing in src or index.html reads it', () => {
    for (const bad of ['@media (prefers-color-scheme: dark)', 'hover dark:bg-panel']) assert.match(bad, PREFERENCE);
    for (const [file, text] of Object.entries({ ...sources, 'main.css': CSS_TEXT, 'index.html': indexHtml })) assert.doesNotMatch(text, PREFERENCE, file);
  });
});
