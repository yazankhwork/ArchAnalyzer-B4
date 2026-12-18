/**
 * Small, safe wrapper around browser storage (localStorage or sessionStorage).
 *
 * - Only keys that start with "archanalyzer-b4:" can be used, so data that
 *   belongs to other applications is never read, changed or removed.
 * - localStorage.clear() is never called.
 * - If storage is unavailable (private mode, blocked, quota full) the methods
 *   fail softly: reads return null and writes return false.
 */
export const STORAGE_PREFIX = 'archanalyzer-b4:';

function checkKey(key) {
  if (typeof key !== 'string' || !key.startsWith(STORAGE_PREFIX)) {
    throw new Error(`Storage key must start with "${STORAGE_PREFIX}"`);
  }
}

/**
 * Return window[name] if it can actually be used, otherwise null.
 * @param {'localStorage' | 'sessionStorage'} name
 */
export function detectBrowserStorage(name) {
  try {
    const backend = globalThis[name];
    if (!backend) return null;
    const probe = `${STORAGE_PREFIX}probe`;
    backend.setItem(probe, '1');
    backend.removeItem(probe);
    return backend;
  } catch {
    return null;
  }
}

/**
 * @param {Storage | null} backend a Storage object, or null for "unavailable"
 */
export function createStorage(backend) {
  return {
    available: Boolean(backend),

    /** @returns {unknown | null} the parsed value, or null if missing, unreadable or invalid JSON */
    readJSON(key) {
      checkKey(key);
      if (!backend) return null;
      try {
        const text = backend.getItem(key);
        return text === null ? null : JSON.parse(text);
      } catch {
        return null;
      }
    },

    /** @returns {boolean} true if the value was saved */
    writeJSON(key, value) {
      checkKey(key);
      if (!backend) return false;
      try {
        backend.setItem(key, JSON.stringify(value));
        return true;
      } catch {
        return false;
      }
    },

    /** @returns {boolean} false only if storage refused to remove the value */
    remove(key) {
      checkKey(key);
      if (!backend) return true;
      try {
        backend.removeItem(key);
        return true;
      } catch {
        return false;
      }
    },
  };
}
