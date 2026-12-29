/**
 * Login and Register forms (views only: no validation or storage here).
 * Layout follows spec pages 2-3.
 */
import { el } from '../../shared/components/dom.js';
import { button, field, LINK_CLASS, passwordInput, textInput } from '../../shared/components/ui.js';

function heading(title, subtitle) {
  return el('div', { class: 'space-y-1' }, el('h1', { class: 'text-3xl font-bold' }, title), el('p', { class: 'text-muted' }, subtitle));
}

/**
 * @param {{registerHref: string, onSubmit: (form: HTMLFormElement) => void, onForgotPassword: () => void}} options
 */
export function loginView({ registerHref, onSubmit, onForgotPassword }) {
  const form = el(
    'form',
    { novalidate: true, class: 'space-y-5', 'aria-labelledby': 'login-title', on: { submit: (event) => { event.preventDefault(); onSubmit(form); } } },
    field({
      label: 'Email address',
      id: 'login-email',
      name: 'email',
      control: textInput({ id: 'login-email', name: 'email', type: 'email', autocomplete: 'email', placeholder: 'Enter email address', required: true }),
    }),
    field({
      label: 'Password',
      id: 'login-password',
      name: 'password',
      control: passwordInput({ id: 'login-password', name: 'password', autocomplete: 'current-password', placeholder: 'Enter password', required: true }),
    }),
    el(
      'div',
      { class: 'flex flex-wrap items-center justify-between gap-2 text-sm' },
      el(
        'label',
        { class: 'inline-flex items-center gap-2 text-muted' },
        el('input', { type: 'checkbox', name: 'remember', class: 'h-4 w-4 accent-control-checked' }),
        'Remember me',
      ),
      el('button', { type: 'button', class: LINK_CLASS, on: { click: onForgotPassword } }, 'Forgot password?'),
    ),
    button('Sign in', { type: 'submit', variant: 'primary', class: 'w-full' }),
  );

  return el(
    'div',
    { class: 'space-y-6' },
    el('div', { id: 'login-title' }, heading('Welcome back', 'Sign in to your architecture workspace')),
    form,
    el('p', { class: 'text-sm' }, el('a', { href: registerHref, class: LINK_CLASS }, 'New here? Create account')),
    el('p', { class: 'rounded-lg bg-app px-3 py-2 text-xs text-muted' }, 'Demo: any valid email address and password are accepted.'),
  );
}

/**
 * @param {{loginHref: string, onSubmit: (form: HTMLFormElement) => void}} options
 */
export function registerView({ loginHref, onSubmit }) {
  const form = el(
    'form',
    { novalidate: true, class: 'space-y-5', 'aria-labelledby': 'register-title', on: { submit: (event) => { event.preventDefault(); onSubmit(form); } } },
    field({
      label: 'Full name',
      id: 'register-name',
      name: 'fullName',
      control: textInput({ id: 'register-name', name: 'fullName', autocomplete: 'name', placeholder: 'Enter full name', maxlength: '60', required: true }),
    }),
    field({
      label: 'Email address',
      id: 'register-email',
      name: 'email',
      control: textInput({ id: 'register-email', name: 'email', type: 'email', autocomplete: 'email', placeholder: 'Enter email address', required: true }),
    }),
    field({
      label: 'Password',
      id: 'register-password',
      name: 'password',
      hint: 'At least 8 characters.',
      control: passwordInput({ id: 'register-password', name: 'password', autocomplete: 'new-password', placeholder: 'Enter password', required: true }),
    }),
    field({
      label: 'Confirm password',
      id: 'register-confirm',
      name: 'confirm',
      control: passwordInput({ id: 'register-confirm', name: 'confirm', autocomplete: 'new-password', placeholder: 'Enter confirm password', required: true }),
    }),
    button('Create account', { type: 'submit', variant: 'primary', class: 'w-full' }),
  );

  return el(
    'div',
    { class: 'space-y-6' },
    el('div', { id: 'register-title' }, heading('Create your account', 'Start improving your architecture')),
    form,
    el('p', { class: 'text-sm' }, el('a', { href: loginHref, class: LINK_CLASS }, 'Already have an account? Sign in')),
  );
}
