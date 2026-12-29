/**
 * Message for the result of saving a change (pure function). A failed write
 * keeps the change in memory only, and the user must be told so.
 *
 * @param {object} options
 * @param {boolean} options.stored true when the change was written to browser storage
 * @param {string} options.success message when it was stored
 * @param {string} options.change what could not be stored; starts the sentence, e.g. 'The planned architecture'
 * @returns {{text: string, tone: 'success' | 'warn'}}
 */
export function saveOutcome({ stored, success, change }) {
  if (stored) return { text: success, tone: 'success' };
  return {
    text: `${change} could not be saved in this browser because storage is full or blocked. This change lasts only until the page is closed.`,
    tone: 'warn',
  };
}
