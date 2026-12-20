// Test helper: a small fake DOM for running real dialogs and controllers under
// node:test. It supports only what they use; unknown selectors fail loudly.
// It has no layout, focus order or native widgets: those need a real browser.
import assert from 'node:assert/strict';

export class FakeNode {
  childNodes = [];
  parentNode = null;

  /** Like browsers: everything that is not a Node becomes text, so false -> "false". */
  append(...items) {
    for (const item of items) {
      const node = item instanceof FakeNode ? item : new FakeText(String(item));
      node.remove();
      node.parentNode = this;
      this.childNodes.push(node);
    }
  }

  replaceChildren(...items) {
    for (const child of [...this.childNodes]) child.remove();
    this.append(...items);
  }

  remove() {
    if (this.parentNode) this.parentNode.childNodes = this.parentNode.childNodes.filter((n) => n !== this);
    this.parentNode = null;
  }

  contains(node) {
    for (let current = node; current; current = current.parentNode) if (current === this) return true;
    return false;
  }

  get isConnected() {
    return document.body.contains(this);
  }

  get textContent() {
    return this.childNodes.map((n) => n.textContent).join('');
  }

  set textContent(value) {
    this.replaceChildren(...(value === '' ? [] : [value]));
  }
}

class FakeText extends FakeNode {
  constructor(data) {
    super();
    this.data = data;
  }

  get textContent() {
    return this.data;
  }
}

const CONTROLS = 'input, select, textarea';

export class FakeElement extends FakeNode {
  attributes = new Map();
  listeners = [];
  open = false;
  #value = null;

  constructor(tag) {
    super();
    this.tag = tag;
  }

  setAttribute(name, value) {
    this.attributes.set(name, String(value));
  }

  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }

  hasAttribute(name) {
    return this.attributes.has(name);
  }

  removeAttribute(name) {
    this.attributes.delete(name);
  }

  get hidden() {
    return this.attributes.has('hidden');
  }

  set hidden(value) {
    if (value) this.attributes.set('hidden', '');
    else this.attributes.delete('hidden');
  }

  addEventListener(type, listener) {
    this.listeners.push({ type, listener });
  }

  /**
   * Dispatch an event: first the document's capture listeners, then bubbling like in browsers ("close" does not).
   * @returns {boolean} false if a listener called preventDefault(), like dispatchEvent()
   */
  fire(type, init = {}) {
    let stopped = false;
    let prevented = false;
    const event = { ...init, type, target: this, preventDefault: () => (prevented = true), stopPropagation: () => (stopped = true) };
    if (this.isConnected) for (const entry of document.captureListeners.filter((l) => l.type === type)) entry.listener(event);
    for (let node = this; node && !stopped; node = type === 'close' ? null : node.parentNode) {
      for (const entry of node.listeners.filter((l) => l.type === type)) entry.listener(event);
    }
    return !prevented;
  }

  get disabled() {
    return this.attributes.has('disabled');
  }

  click() {
    if (!this.disabled) this.fire('click');
  }

  focus() {
    document.activeElement = this;
  }

  /** Supports "tag", "[attribute]", '[attribute="value"]' and comma lists. */
  matches(selector) {
    return selector.split(',').some((part) => {
      const [, tag, name, value] =
        /^(?:([a-z][a-z0-9]*)|\[([a-z-]+)(?:="([^"]*)")?\])$/.exec(part.trim()) ?? assert.fail(`fake DOM: unsupported selector ${part}`);
      if (tag) return this.tag === tag;
      return value === undefined ? this.attributes.has(name) : this.getAttribute(name) === value;
    });
  }

  closest(selector) {
    for (let node = this; node; node = node.parentNode) if (node.matches(selector)) return node;
    return null;
  }

  querySelectorAll(selector) {
    return this.childNodes
      .filter((n) => n instanceof FakeElement)
      .flatMap((n) => [...(n.matches(selector) ? [n] : []), ...n.querySelectorAll(selector)]);
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  /* ---------- Form controls and forms ---------- */

  get value() {
    if (this.#value !== null) return this.#value;
    if (this.tag === 'textarea') return this.textContent;
    if (this.tag !== 'select') return this.getAttribute('value') ?? '';
    const options = this.querySelectorAll('option');
    return (options.find((o) => o.attributes.has('selected')) ?? options[0])?.getAttribute('value') ?? '';
  }

  set value(value) {
    this.#value = String(value);
  }

  get checked() {
    return this.attributes.has('checked');
  }

  get elements() {
    return { namedItem: (name) => this.querySelectorAll(CONTROLS).find((c) => c.getAttribute('name') === name) ?? null };
  }

  requestSubmit() {
    this.fire('submit');
  }

  /* ---------- <dialog> ---------- */

  showModal() {
    this.open = true;
  }

  close() {
    this.open = false;
    this.fire('close');
  }
}

/** Text fields and checked boxes only; files are never read through FormData in this app. */
class FakeFormData extends Map {
  constructor(form) {
    super();
    for (const control of form.querySelectorAll(CONTROLS)) {
      const name = control.getAttribute('name');
      const type = control.getAttribute('type');
      if (!name || type === 'file' || (type === 'checkbox' && !control.checked)) continue;
      this.set(name, type === 'checkbox' ? 'on' : control.value);
    }
  }

  get(name) {
    return super.get(name) ?? null;
  }
}

/**
 * Install the fake globals with an empty page. Call it before each test;
 * node --test runs every test file in its own process, so nothing leaks.
 */
export function installFakeDom() {
  globalThis.Node = FakeNode;
  globalThis.HTMLElement = FakeElement;
  globalThis.FormData = FakeFormData;
  globalThis.CSS = { escape: (text) => text };
  globalThis.document = {
    body: new FakeElement('body'),
    activeElement: null,
    createElement: (tag) => new FakeElement(tag),
    createElementNS: (_namespace, tag) => new FakeElement(tag),
    createTextNode: (data) => new FakeText(data),
    getElementById: (id) => document.body.querySelector(`[id="${id}"]`),
    // Only used by menus, to close on a click outside or Escape (in the capture phase).
    captureListeners: [],
    addEventListener(type, listener, capture) {
      assert.equal(capture, true, 'fake DOM: only capture listeners are supported on document');
      if (!this.captureListeners.some((l) => l.type === type && l.listener === listener)) this.captureListeners.push({ type, listener });
    },
    removeEventListener(type, listener) {
      this.captureListeners = this.captureListeners.filter((l) => l.type !== type || l.listener !== listener);
    },
  };
}
