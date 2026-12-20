/**
 * Small drop-down menu (for example "More" on a project row, or the user
 * menu in the header). Closes on selection, Escape or a click outside, except
 * on a control marked data-keeps-menus-open (it changes nothing on the page
 * that the menu depends on).
 */
import { el } from './dom.js';

let menuCounter = 0;

/**
 * @param {object} options
 * @param {string} options.label visible button text
 * @param {string} [options.ariaLabel] accessible name when the label is short
 * @param {{label: string, onSelect: () => void, danger?: boolean}[]} options.items
 * @param {string} [options.buttonClass]
 */
export function menuButton({ label, ariaLabel, items, buttonClass = 'text-link hover:underline' }) {
  const menuId = `menu-${(menuCounter += 1)}`;
  let open = false;

  const trigger = el(
    'button',
    {
      type: 'button',
      class: `rounded px-1 ${buttonClass}`,
      'aria-haspopup': 'menu',
      'aria-expanded': 'false',
      'aria-controls': menuId,
      'aria-label': ariaLabel ?? false,
      on: { click: () => (open ? hide() : show()) },
    },
    label,
  );

  const entries = items.map((item) =>
    el(
      'button',
      {
        type: 'button',
        role: 'menuitem',
        tabindex: '-1',
        class: `block w-full px-4 py-2 text-left text-sm hover:bg-panel-raised focus:bg-panel-raised ${item.danger ? 'text-danger' : 'text-fg'}`,
        on: {
          click: () => {
            hide(true);
            item.onSelect();
          },
        },
      },
      item.label,
    ),
  );

  const list = el(
    'div',
    {
      id: menuId,
      role: 'menu',
      hidden: true,
      class: 'absolute right-0 z-20 mt-1 min-w-40 overflow-hidden rounded-lg border border-line bg-panel py-1 shadow-xl',
      on: {
        keydown: (event) => {
          const index = entries.indexOf(document.activeElement);
          if (event.key === 'ArrowDown') entries[(index + 1) % entries.length].focus();
          else if (event.key === 'ArrowUp') entries[(index - 1 + entries.length) % entries.length].focus();
          else if (event.key === 'Tab') {
            hide();
            return;
          } else return;
          event.preventDefault();
        },
      },
    },
    entries,
  );

  function onOutside(event) {
    if (event.target.closest?.('[data-keeps-menus-open]')) return;
    if (!wrapper.contains(event.target)) hide();
  }

  // On the document, because the focus can be outside the open menu (see
  // data-keeps-menus-open).
  function onEscape(event) {
    if (event.key === 'Escape') hide(true);
  }

  function show() {
    open = true;
    list.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    entries[0]?.focus();
    document.addEventListener('click', onOutside, true);
    document.addEventListener('keydown', onEscape, true);
  }

  function hide(returnFocus = false) {
    open = false;
    list.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    document.removeEventListener('click', onOutside, true);
    document.removeEventListener('keydown', onEscape, true);
    if (returnFocus && trigger.isConnected) trigger.focus();
  }

  const wrapper = el('div', { class: 'relative inline-block' }, trigger, list);
  return wrapper;
}
