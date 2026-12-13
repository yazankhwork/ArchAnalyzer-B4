/**
 * Safe DOM construction helpers.
 *
 * Content is always inserted as text nodes and attributes through
 * setAttribute, so user or file data can never be interpreted as HTML.
 * There is deliberately no way to set innerHTML through these helpers.
 */

const URL_ATTRIBUTES = new Set(['href', 'src', 'action', 'formaction', 'xlink:href']);
const FORBIDDEN_PROPS = new Set(['innerHTML', 'outerHTML', 'srcdoc']);
const ALLOWED_SCHEMES = new Set(['http:', 'https:', 'mailto:']);

/**
 * URL policy for href/src-like attributes.
 *
 * Allowed:
 * - URLs without a scheme: relative paths, "#/route", "?query", "" and
 *   protocol-relative "//host" (equivalent to http(s), which is allowed)
 * - http:, https: and mailto: (any letter case)
 *
 * Rejected:
 * - every other scheme (javascript:, data:, vbscript:, file:, blob:, ...),
 *   including variants hidden with letter case, whitespace or control
 *   characters, which browsers strip before reading the scheme
 * - non-string values
 */
export function isSafeUrl(value) {
  if (typeof value !== 'string') return false;
  // Browsers ignore ASCII whitespace and control characters around and inside
  // the scheme, so remove them all before checking.
  // eslint-disable-next-line no-control-regex
  const compact = value.replace(/[\u0000- \u007f]/g, '');
  const scheme = /^([a-z][a-z0-9+.-]*:)/i.exec(compact);
  return !scheme || ALLOWED_SCHEMES.has(scheme[1].toLowerCase());
}

/**
 * Create an element.
 *
 *   el('a', { href: '#/projects', class: 'link' }, 'Projects')
 *   el('button', { type: 'button', on: { click: handler } }, 'Save')
 *
 * Props:
 * - class: class string
 * - on: { eventName: handler }
 * - any other key: attribute; true -> empty attribute; false/null/undefined -> omitted
 * Children: strings/numbers (as text), Nodes, arrays, or null/false (skipped).
 */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  applyProps(node, props);
  append(node, children);
  return node;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Create an SVG element with the same safety rules as el().
 *   svg('rect', { x: 0, y: 0, width: 10, height: 10, class: 'fill-panel' })
 */
export function svg(tag, props = {}, ...children) {
  const node = document.createElementNS(SVG_NS, tag);
  applyProps(node, props);
  append(node, children);
  return node;
}

function applyProps(node, props) {
  for (const [key, value] of Object.entries(props ?? {})) {
    if (FORBIDDEN_PROPS.has(key)) throw new Error(`el(): "${key}" is not allowed`);
    if (key === 'on') {
      for (const [event, handler] of Object.entries(value)) node.addEventListener(event, handler);
      continue;
    }
    if (/^on/i.test(key)) throw new Error(`el(): use the "on" prop instead of the "${key}" attribute`);
    if (value === false || value === null || value === undefined) continue;
    if (key === 'class') {
      // setAttribute works for both HTML and SVG elements.
      node.setAttribute('class', String(value));
      continue;
    }
    // Convert once, so the checked string is exactly the string that is set
    // (an object's toString could return different values on each call).
    const text = value === true ? '' : String(value);
    if (URL_ATTRIBUTES.has(key) && !isSafeUrl(text)) throw new Error(`el(): unsafe URL for "${key}"`);
    node.setAttribute(key, text);
  }
}

function append(parent, children) {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (Array.isArray(child)) append(parent, child);
    else if (child instanceof Node) parent.append(child);
    else parent.append(document.createTextNode(String(child)));
  }
}

/** Replace all of a container's content with the given children. */
export function render(container, ...children) {
  container.replaceChildren();
  append(container, children);
  return container;
}

/**
 * Re-render a region and give focus back to the element the user was on.
 * Elements opt in with a data-focus-key attribute that stays the same
 * between renders.
 */
export function renderKeepingFocus(container, ...children) {
  const active = document.activeElement;
  const key = active && container.contains(active) ? active.getAttribute('data-focus-key') : null;
  render(container, ...children);
  if (key) container.querySelector(`[data-focus-key="${CSS.escape(key)}"]`)?.focus();
  return container;
}
