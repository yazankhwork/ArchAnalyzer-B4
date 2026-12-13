/**
 * Demonstration session. There is no real authentication.
 *
 * Only a display name and email address are kept, never a password, hash or
 * token. "Remember me" keeps the session in localStorage; otherwise it lives
 * in sessionStorage and ends when the browser tab is closed.
 */
export const SESSION_KEY = 'archanalyzer-b4:session';
export const ACCOUNT_KEY = 'archanalyzer-b4:demo-account';
export const DEFAULT_DISPLAY_NAME = 'Demo User';

function isUser(value) {
  return typeof value?.name === 'string' && typeof value?.email === 'string';
}

/**
 * @param {{local: object, session: object}} storages results of createStorage()
 */
export function createSessionRepository({ local, session }) {
  let memory = null; // used when browser storage is unavailable

  function store(user, remember) {
    memory = user;
    local.remove(SESSION_KEY);
    session.remove(SESSION_KEY);
    (remember ? local : session).writeJSON(SESSION_KEY, user);
  }

  return {
    /** @returns {{name: string, email: string} | null} */
    getCurrent() {
      const saved = session.readJSON(SESSION_KEY) ?? local.readJSON(SESSION_KEY);
      if (isUser(saved)) return { name: saved.name, email: saved.email };
      return memory ? { ...memory } : null;
    },

    /**
     * Demo sign-in: any well-formed email and password are accepted. The
     * password is not stored or checked.
     */
    signIn({ email, remember = false }) {
      const account = local.readJSON(ACCOUNT_KEY);
      const normalized = String(email).trim().toLowerCase();
      const name = isUser(account) && account.email === normalized ? account.name : DEFAULT_DISPLAY_NAME;
      const user = { name, email: normalized };
      store(user, remember);
      return { ...user };
    },

    /** Demo registration: remembers the name and email only, then signs in. */
    register({ fullName, email }) {
      const user = { name: String(fullName).trim(), email: String(email).trim().toLowerCase() };
      local.writeJSON(ACCOUNT_KEY, user);
      store(user, false);
      return { ...user };
    },

    signOut() {
      memory = null;
      local.remove(SESSION_KEY);
      session.remove(SESSION_KEY);
    },
  };
}
