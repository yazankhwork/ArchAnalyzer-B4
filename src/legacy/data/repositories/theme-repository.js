/**
 * Light or dark mode, chosen by the user. Light is the default; the system
 * preference is ignored on purpose.
 *
 * index.html reads the same key before the first paint, so keep the key and
 * the saved format (a JSON string) in step with the script there.
 */
export const THEME_KEY = 'archanalyzer-b4:theme';
export const DEFAULT_THEME = 'light';
export const THEMES = Object.freeze(['light', 'dark']);

/**
 * @param {{storage: object}} options result of createStorage()
 */
export function createThemeRepository({ storage }) {
  let unsaved = null; // the choice, when browser storage refused to keep it

  return {
    /** @returns {'light' | 'dark'} */
    get() {
      const theme = unsaved ?? storage.readJSON(THEME_KEY);
      return THEMES.includes(theme) ? theme : DEFAULT_THEME;
    },

    /** @returns {boolean} true if the choice was saved */
    set(theme) {
      if (!THEMES.includes(theme)) throw new Error(`Unknown theme "${theme}"`);
      const stored = storage.writeJSON(THEME_KEY, theme);
      unsaved = stored ? null : theme;
      return stored;
    },
  };
}
