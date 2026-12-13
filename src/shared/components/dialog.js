/**
 * Modal dialogs built on the native <dialog> element, which already provides
 * focus trapping, the Escape key and a backdrop.
 */
import { el } from '../utils/dom.js';
import { button } from './ui.js';

let dialogCounter = 0;

/**
 * Open a modal dialog.
 * @param {object} options
 * @param {string} options.title
 * @param {Node|Node[]|string} [options.body]
 * @param {(close: () => void) => Node[]} [options.actions] buttons for the footer
 * @param {() => void} [options.onClose]
 * @param {'md' | 'lg'} [options.size]
 * @returns {{close: () => void, element: HTMLDialogElement}}
 */
export function openDialog({ title, body = null, actions = null, onClose = null, size = 'md' }) {
  const titleId = `dialog-title-${(dialogCounter += 1)}`;
  const opener = document.activeElement;
  const dialog = el('dialog', {
    'aria-labelledby': titleId,
    class: `m-auto w-[calc(100%-2rem)] ${size === 'lg' ? 'max-w-2xl' : 'max-w-lg'} rounded-xl border border-line bg-panel p-0 text-fg shadow-2xl backdrop:bg-black/60`,
  });

  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    if (dialog.open) dialog.close();
    dialog.remove();
    onClose?.();
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
  }

  dialog.append(
    el(
      'div',
      { class: 'space-y-4 p-6' },
      el('h2', { id: titleId, class: 'text-xl font-semibold' }, title),
      body,
      actions && el('div', { class: 'flex flex-wrap justify-end gap-2 pt-2' }, actions(close)),
    ),
  );
  dialog.addEventListener('close', close);
  document.body.append(dialog);
  dialog.showModal();
  return { close, element: dialog };
}

/**
 * Ask the user to confirm an action.
 * @returns {Promise<boolean>}
 */
export function confirmDialog({ title, message, confirmLabel = 'Confirm', danger = false }) {
  return new Promise((resolve) => {
    let answer = false;
    openDialog({
      title,
      body: el('p', { class: 'text-muted' }, message),
      onClose: () => resolve(answer),
      actions: (close) => [
        button('Cancel', { onClick: close }),
        button(confirmLabel, {
          variant: danger ? 'danger' : 'primary',
          onClick: () => {
            answer = true;
            close();
          },
        }),
      ],
    });
  });
}

/**
 * Dialog containing a form. onSubmit receives the form; return true to close.
 * @param {{title: string, intro?: Node|string, fields: Node[], submitLabel: string,
 *          onSubmit: (form: HTMLFormElement) => boolean, size?: 'md'|'lg'}} options
 */
export function formDialog({ title, intro = null, fields, submitLabel, onSubmit, size = 'md' }) {
  const form = el('form', { novalidate: true, class: 'space-y-4' }, intro, fields);
  const handle = openDialog({
    title,
    size,
    body: form,
    actions: (close) => [
      button('Cancel', { onClick: close }),
      button(submitLabel, { variant: 'primary', onClick: () => form.requestSubmit() }),
    ],
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (onSubmit(form)) handle.close();
  });
  form.querySelector('input, select, textarea')?.focus();
  return handle;
}
