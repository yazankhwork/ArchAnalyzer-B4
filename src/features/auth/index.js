/**
 * Authentication feature (supplementary screens): Login and Register.
 *
 * Controller: validates the forms and starts a demonstration session through
 * the session repository. Passwords are checked for format only and are never
 * stored or sent anywhere.
 */
import { el, render } from '../../shared/utils/dom.js';
import { button, setFieldErrors } from '../../shared/components/ui.js';
import { openDialog } from '../../shared/components/dialog.js';
import {
  collectErrors,
  validateEmail,
  validateFullName,
  validateLoginPassword,
  validateNewPassword,
  validatePasswordConfirmation,
} from '../../shared/utils/validation.js';
import { loginView, registerView } from './auth-views.js';

function showPasswordRecoveryInfo() {
  openDialog({
    title: 'Password recovery (prototype)',
    body: el(
      'p',
      { class: 'text-muted' },
      'In the full product this would email you a password reset link. This prototype has no real accounts or email service, so nothing is sent.',
    ),
    actions: (close) => [button('OK', { variant: 'primary', onClick: close })],
  });
}

export function mount(container, { route, repositories, store, navigate, hrefFor }) {
  const startSession = (user, message) => {
    store.setState({ session: user });
    navigate('/projects', { message });
  };

  if (route.name === 'register') {
    render(
      container,
      registerView({
        loginHref: hrefFor('login'),
        onSubmit: (form) => {
          const values = Object.fromEntries(new FormData(form));
          const errors = collectErrors({
            fullName: validateFullName(values.fullName),
            email: validateEmail(values.email),
            password: validateNewPassword(values.password),
            confirm: validatePasswordConfirmation(values.password, values.confirm),
          });
          if (!setFieldErrors(form, errors)) return;
          const user = repositories.session.register({ fullName: values.fullName, email: values.email });
          startSession(user, `Account created. Welcome, ${user.name}! (Demonstration account: only your name and email are kept in this browser.)`);
        },
      }),
    );
    return;
  }

  render(
    container,
    loginView({
      registerHref: hrefFor('register'),
      onForgotPassword: showPasswordRecoveryInfo,
      onSubmit: (form) => {
        const values = Object.fromEntries(new FormData(form));
        const errors = collectErrors({
          email: validateEmail(values.email),
          password: validateLoginPassword(values.password),
        });
        if (!setFieldErrors(form, errors)) return;
        const user = repositories.session.signIn({ email: values.email, remember: values.remember === 'on' });
        startSession(user, `Signed in as ${user.name} (demonstration session).`);
      },
    }),
  );
}
