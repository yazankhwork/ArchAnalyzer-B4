/** The same limits as the server (apps/api auth routes), except the longer minimum for new passwords. */
export const PASSWORD_MIN = 8;
const PASSWORD_MAX_BYTES = 72;
const EMAIL_MAX = 254;

// Deliberately simple: something@something.tld, no spaces. The server checks again.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const bytes = (text: string) => new TextEncoder().encode(text).length;

const checkEmail = (value: string) => {
  const email = value.trim();
  if (!email) return 'Enter your email address.';
  return email.length > EMAIL_MAX || !EMAIL.test(email) ? 'Enter a valid email address, such as name@example.com.' : '';
};

const checkName = (value: string) => {
  const name = value.trim();
  if (name.length < 2) return 'Enter your name with at least 2 characters.';
  return name.length > 100 ? 'The name can have at most 100 characters.' : '';
};

const checkNewPassword = (value: string) => {
  if (value.length < PASSWORD_MIN) return `The password needs at least ${PASSWORD_MIN} characters.`;
  // The server limits bytes. A Hebrew letter takes 2 bytes, most emoji take 4.
  return bytes(value) > PASSWORD_MAX_BYTES ? 'The password is too long. Use at most 72 characters, or 36 in Hebrew.' : '';
};

const onlyErrors = <K extends string>(checks: Record<K, string>) =>
  Object.fromEntries(Object.entries(checks).filter(([, message]) => message)) as Partial<Record<K, string>>;

export const validateSignIn = (v: { email: string; password: string }) =>
  onlyErrors({ email: checkEmail(v.email), password: v.password ? '' : 'Enter your password.' });

export const validateRegistration = (v: { name: string; email: string; password: string; confirm: string }) =>
  onlyErrors({
    name: checkName(v.name),
    email: checkEmail(v.email),
    password: checkNewPassword(v.password),
    confirm: v.confirm === v.password ? '' : 'The passwords are not the same.',
  });
