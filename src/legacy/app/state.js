/**
 * Minimal centralized store.
 *
 * State is replaced, never mutated: setState merges a patch into a new frozen
 * object and notifies subscribers with (nextState, previousState).
 */

/**
 * Initial application state. Only small, cross-screen values live here;
 * project and architecture data is owned by the repositories.
 */
export const INITIAL_STATE = Object.freeze({
  /** Demo user { name, email }, or null when signed out. */
  session: null,
  /** The current matched route, set by the application core. */
  route: null,
  /** Last opened project: keeps the project tabs available on the Projects page. */
  currentProjectId: null,
  /** One-time message shown after the next navigation: { text, tone }. */
  flash: null,
  /** Selected what-if improvements per project: { [projectId]: string[] }. */
  simulation: Object.freeze({}),
  /** Unsaved editor work per project, so switching tabs does not lose edits: { [projectId]: history }. */
  editorDrafts: Object.freeze({}),
  /** false when LocalStorage cannot be used (changes last until the tab closes). */
  storageAvailable: true,
  /** Colour mode: 'light' or 'dark'. */
  theme: 'light',
});

export function createStore(initialState = INITIAL_STATE) {
  let state = Object.freeze({ ...initialState });
  const listeners = new Set();

  return {
    getState() {
      return state;
    },

    /** @param {object | ((state: object) => object)} update a patch, or a function returning one */
    setState(update) {
      const patch = typeof update === 'function' ? update(state) : update;
      if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
        throw new TypeError('setState expects an object patch or a function returning one');
      }
      const previous = state;
      state = Object.freeze({ ...state, ...patch });
      // Copy so listeners can unsubscribe while being notified.
      for (const listener of [...listeners]) listener(state, previous);
    },

    /** @returns {() => void} unsubscribe */
    subscribe(listener) {
      if (typeof listener !== 'function') throw new TypeError('subscribe expects a function');
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
