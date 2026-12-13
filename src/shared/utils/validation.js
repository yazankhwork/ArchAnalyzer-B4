/**
 * Form validation used by the demonstration forms. Each validator returns an
 * error message, or '' when the value is valid. No value is ever sent anywhere.
 */
export const LIMITS = Object.freeze({
  nameMax: 60,
  emailMax: 254,
  passwordMin: 8,
  passwordMax: 128,
  elementNameMax: 40,
  descriptionMax: 200,
});

// Deliberately simple: something@something.tld, no spaces.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmail(value) {
  const email = String(value ?? '').trim();
  if (!email) return 'Email address is required.';
  if (email.length > LIMITS.emailMax || !EMAIL_PATTERN.test(email)) return 'Enter a valid email address.';
  return '';
}

/** Login only checks that a password was typed: it is not stored or verified. */
export function validateLoginPassword(value) {
  return String(value ?? '') ? '' : 'Password is required.';
}

export function validateNewPassword(value) {
  const password = String(value ?? '');
  if (!password) return 'Password is required.';
  if (password.length < LIMITS.passwordMin) return `Password must be at least ${LIMITS.passwordMin} characters.`;
  if (password.length > LIMITS.passwordMax) return `Password must be at most ${LIMITS.passwordMax} characters.`;
  return '';
}

export function validatePasswordConfirmation(password, confirmation) {
  if (!String(confirmation ?? '')) return 'Please confirm your password.';
  return password === confirmation ? '' : 'Passwords do not match.';
}

export function validateFullName(value) {
  const name = String(value ?? '').trim();
  if (!name) return 'Full name is required.';
  if (name.length < 2) return 'Full name must be at least 2 characters.';
  if (name.length > LIMITS.nameMax) return `Full name must be at most ${LIMITS.nameMax} characters.`;
  return '';
}

/**
 * @param {string} value
 * @param {(name: string) => boolean} [exists] returns true when the name is already taken
 */
export function validateProjectName(value, exists = () => false) {
  const name = String(value ?? '').trim();
  if (!name) return 'Project name is required.';
  if (name.length > LIMITS.nameMax) return `Project name must be at most ${LIMITS.nameMax} characters.`;
  if (exists(name)) return 'A project with this name already exists.';
  return '';
}

/** Names of logical components and components in the editor. */
export function validateElementName(value, existingNames = [], label = 'Name') {
  const name = String(value ?? '').trim();
  if (!name) return `${label} is required.`;
  if (name.length > LIMITS.elementNameMax) return `${label} must be at most ${LIMITS.elementNameMax} characters.`;
  const lower = name.toLowerCase();
  if (existingNames.some((existing) => existing.toLowerCase() === lower)) return `"${name}" already exists.`;
  return '';
}

/** Run several validators; returns { field: message } for the failing ones only. */
export function collectErrors(checks) {
  return Object.fromEntries(Object.entries(checks).filter(([, message]) => message));
}
