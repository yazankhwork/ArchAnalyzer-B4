/**
 * Shared UI components: buttons, cards, metric tiles, badges, form fields,
 * notices and empty states. They know nothing about specific features, so
 * every screen looks and behaves the same way.
 */
import { el } from '../utils/dom.js';

const BUTTON_VARIANTS = {
  primary: 'bg-primary text-primary-fg hover:bg-primary-hover',
  secondary: 'border border-line bg-panel text-fg hover:bg-panel-raised',
  ghost: 'text-link hover:bg-panel-raised',
  danger: 'border border-danger/50 text-danger hover:bg-danger/10',
};
const BUTTON_BASE =
  'inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50';

export function buttonClass(variant = 'secondary', extra = '') {
  return `${BUTTON_BASE} ${BUTTON_VARIANTS[variant]} ${extra}`.trim();
}

/**
 * @param {string} label
 * @param {{variant?: string, onClick?: Function, type?: string, disabled?: boolean, class?: string} & object} [options]
 */
export function button(label, { variant = 'secondary', onClick, type = 'button', class: extra = '', ...attrs } = {}) {
  return el('button', { type, class: buttonClass(variant, extra), on: onClick ? { click: onClick } : {}, ...attrs }, label);
}

/** A link that looks like a button (for navigation). */
export function linkButton(label, href, { variant = 'secondary', class: extra = '', ...attrs } = {}) {
  return el('a', { href, class: buttonClass(variant, extra), ...attrs }, label);
}

export const LINK_CLASS = 'text-link underline-offset-4 hover:underline';

export function textLink(label, href, attrs = {}) {
  return el('a', { href, class: LINK_CLASS, ...attrs }, label);
}

export function pageHeader({ title, subtitle, actions = null }) {
  return el(
    'div',
    { class: 'flex flex-wrap items-end justify-between gap-4' },
    el('div', {}, el('h1', { class: 'text-3xl font-bold' }, title), subtitle && el('p', { class: 'mt-1 text-muted' }, subtitle)),
    actions && el('div', { class: 'flex flex-wrap gap-2' }, actions),
  );
}

export function card(children, { class: extra = '', tag = 'div', ...attrs } = {}) {
  return el(tag, { class: `rounded-xl bg-panel p-5 ${extra}`.trim(), ...attrs }, children);
}

export function sectionTitle(text, level = 'h2') {
  return el(level, { class: 'text-lg font-semibold' }, text);
}

const TONES = {
  warn: 'text-score-warn',
  good: 'text-score-good',
  info: 'text-link',
  muted: 'text-muted',
  plain: 'text-heading',
};

/** Colour for an illustrative score: green from 80, yellow below. */
export function scoreTone(score) {
  if (score === null || score === undefined) return 'muted';
  return score >= 80 ? 'good' : 'warn';
}

/** "74/100", or "--" when there is no score. */
export function formatScore(score) {
  return score === null || score === undefined ? '--' : `${score}/100`;
}

export function metricCard({ label, value, tone = 'plain', note = null }) {
  return el(
    'div',
    { class: 'rounded-xl bg-panel px-5 py-4' },
    el('p', { class: 'text-sm text-muted' }, label),
    el('p', { class: `mt-1 text-3xl font-bold ${TONES[tone]}` }, value),
    note && el('p', { class: 'mt-1 text-xs text-muted' }, note),
  );
}

const BADGE_TONES = {
  high: 'border-danger/60 bg-danger/10 text-danger',
  medium: 'border-score-warn/60 bg-score-warn/10 text-score-warn',
  low: 'border-link/50 bg-link/10 text-link',
  good: 'border-score-good/60 bg-score-good/10 text-score-good',
  neutral: 'border-line bg-panel-raised text-muted',
};

export function badge(text, tone = 'neutral') {
  return el('span', { class: `inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${BADGE_TONES[tone]}` }, text);
}

export const SEVERITY_LABELS = { high: 'High', medium: 'Medium', low: 'Low' };

export function severityBadge(severity) {
  return badge(SEVERITY_LABELS[severity] ?? severity, severity);
}

/** Small marker for predefined demonstration values. */
export function illustrativeTag(text = 'Illustrative') {
  return el('span', { class: 'rounded border border-line px-1.5 py-0.5 text-[11px] font-medium uppercase tracking-wide text-muted' }, text);
}

const NOTICE_TONES = {
  info: 'border-link/40 bg-link/10 text-fg',
  demo: 'border-line bg-panel text-muted',
  warn: 'border-notice/40 bg-notice/10 text-notice',
  success: 'border-score-good/40 bg-score-good/10 text-score-good',
  error: 'border-danger/50 bg-danger/10 text-danger',
};

export function notice(content, tone = 'info', attrs = {}) {
  return el('div', { class: `rounded-lg border px-4 py-3 text-sm ${NOTICE_TONES[tone]}`, ...attrs }, content);
}

export function emptyState({ title, message, actions = null }) {
  return el(
    'div',
    { class: 'rounded-xl border border-dashed border-line bg-panel/60 px-6 py-10 text-center' },
    el('h2', { class: 'text-xl font-semibold' }, title),
    message && el('p', { class: 'mx-auto mt-2 max-w-xl text-muted' }, message),
    actions && el('div', { class: 'mt-5 flex flex-wrap justify-center gap-2' }, actions),
  );
}

/* ---------- Form controls ---------- */

export const INPUT_CLASS =
  'w-full rounded-lg border border-line bg-app px-3 py-2.5 text-sm text-fg placeholder:text-muted aria-[invalid=true]:border-danger';

export function textInput(attrs = {}) {
  return el('input', { type: 'text', class: INPUT_CLASS, ...attrs });
}

export function textArea(attrs = {}, value = '') {
  return el('textarea', { rows: '3', class: INPUT_CLASS, ...attrs }, value);
}

/**
 * @param {{value: string, label: string}[]} options
 */
export function selectInput(options, value, attrs = {}) {
  return el(
    'select',
    { class: INPUT_CLASS, ...attrs },
    options.map((option) => el('option', { value: option.value, selected: option.value === value }, option.label)),
  );
}

/** Password input with a Show/Hide button. */
export function passwordInput(attrs = {}) {
  const input = el('input', { type: 'password', class: `${INPUT_CLASS} pr-16`, ...attrs });
  const toggle = el(
    'button',
    {
      type: 'button',
      class: 'absolute inset-y-0 right-0 rounded-r-lg px-3 text-xs font-semibold text-link hover:bg-panel-raised',
      'aria-controls': attrs.id,
      'aria-pressed': 'false',
      'aria-label': 'Show password',
      on: {
        click: () => {
          const show = input.type === 'password';
          input.type = show ? 'text' : 'password';
          toggle.textContent = show ? 'Hide' : 'Show';
          toggle.setAttribute('aria-pressed', String(show));
          toggle.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
        },
      },
    },
    'Show',
  );
  return el('div', { class: 'relative' }, input, toggle);
}

/**
 * Label + control + error message. The control must have id and name.
 * The error text is filled in later by setFieldErrors().
 */
export function field({ label, control, id, name, hint = null }) {
  const errorId = `${id}-error`;
  const hintId = hint ? `${id}-hint` : null;
  const input = control.matches('input, select, textarea') ? control : control.querySelector('input, select, textarea');
  input.setAttribute('aria-describedby', [hintId, errorId].filter(Boolean).join(' '));
  return el(
    'div',
    { class: 'space-y-1.5' },
    el('label', { for: id, class: 'block text-sm font-medium text-fg' }, label),
    control,
    hint && el('p', { id: hintId, class: 'text-xs text-muted' }, hint),
    el('p', { id: errorId, 'data-error-for': name, class: 'text-xs text-danger empty:hidden' }),
  );
}

/**
 * Show validation messages in a form built with field().
 * @param {HTMLFormElement} form
 * @param {Record<string, string>} errors field name -> message ('' or missing = valid)
 * @returns {boolean} true when there are no errors
 */
export function setFieldErrors(form, errors) {
  let first = null;
  for (const output of form.querySelectorAll('[data-error-for]')) {
    const name = output.getAttribute('data-error-for');
    const message = errors[name] ?? '';
    output.textContent = message;
    const input = form.elements.namedItem(name);
    if (input && 'setAttribute' in input) {
      if (message) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
      if (message && !first) first = input;
    }
  }
  first?.focus();
  return !first;
}

/** Pill-style switch between a few options (links or buttons). */
export function segmentedControl({ label, options, current }) {
  return el(
    'div',
    { role: 'group', 'aria-label': label, class: 'inline-flex flex-wrap gap-1 rounded-lg bg-panel p-1' },
    options.map((option) => {
      const active = option.value === current;
      const cls = `rounded-md px-3 py-1.5 text-sm font-medium ${active ? 'bg-active text-primary-fg' : 'text-muted hover:bg-panel-raised hover:text-fg'}`;
      return option.href
        ? el('a', { href: option.href, class: cls, 'aria-current': active ? 'true' : false }, option.label)
        : el(
            'button',
            { type: 'button', class: cls, 'aria-pressed': String(active), 'data-focus-key': `seg:${option.value}`, on: { click: option.onClick } },
            option.label,
          );
    }),
  );
}

/** Simple data table. columns: [{ label, class? }], rows: arrays of cell content. */
export function dataTable({ caption, columns, rows, rowAttrs = () => ({}) }) {
  return el(
    'div',
    { class: 'overflow-x-auto' },
    el(
      'table',
      { class: 'w-full text-left text-sm' },
      caption && el('caption', { class: 'sr-only' }, caption),
      el(
        'thead',
        {},
        el('tr', { class: 'border-b border-line' }, columns.map((c) => el('th', { scope: 'col', class: `px-3 py-2 text-xs font-semibold uppercase tracking-wide text-link ${c.class ?? ''}` }, c.label))),
      ),
      el(
        'tbody',
        {},
        rows.map((cells, index) =>
          el('tr', { class: 'border-b border-line/60 last:border-0', ...rowAttrs(index) }, cells.map((cell, i) => el('td', { class: `px-3 py-2.5 ${columns[i].class ?? ''}` }, cell))),
        ),
      ),
    ),
  );
}
