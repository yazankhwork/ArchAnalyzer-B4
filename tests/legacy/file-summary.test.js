// Regression test for the selected-files summary in the create-project dialog
// (F1: the word "false" was shown for 1 to 6 files). It runs the real
// openCreateProjectDialog() on the fake DOM. Layout, focus and the native file
// picker need a real browser.
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { installFakeDom } from './fake-dom.js';
import { openCreateProjectDialog } from '../../src/legacy/features/projects/project-dialogs.js';

beforeEach(installFakeDom);

const makeFiles = (count) => Array.from({ length: count }, (_, i) => ({ name: `file-${i + 1}.js`, size: 100 }));

function openDialogWithFiles(kind = 'upload') {
  openCreateProjectDialog(kind, { nameExists: () => false, onCreate: () => {} });
  const input = document.body.querySelector('[type="file"]');
  const summary = document.body.querySelector('[aria-live]');
  assert.ok(input && summary, 'the dialog has a file input and a summary');
  return {
    summary,
    select(count) {
      input.files = makeFiles(count);
      input.fire('change');
      return summary.textContent;
    },
  };
}

const assertNoFalse = (text) => assert.doesNotMatch(text, /false/i);

describe('selected files summary', () => {
  it('the fake DOM turns false into the text "false", and the check detects it', () => {
    const { summary } = openDialogWithFiles();
    summary.replaceChildren('Selected: 1 file', false);
    assert.equal(summary.textContent, 'Selected: 1 filefalse');
    assert.throws(() => assertNoFalse(summary.textContent), assert.AssertionError);
  });

  for (let count = 1; count <= 6; count += 1) {
    it(`${count} selected: lists every name, without "false" or "more"`, () => {
      const text = openDialogWithFiles().select(count);
      assert.match(text, new RegExp(`Selected: ${count} files?, `));
      for (const file of makeFiles(count)) assert.ok(text.includes(file.name), file.name);
      assertNoFalse(text);
      assert.doesNotMatch(text, /more/);
    });
  }

  it('7 selected: lists six names and "…and 1 more"', () => {
    const text = openDialogWithFiles().select(7);
    assert.ok(text.includes('file-6.js'));
    assert.ok(!text.includes('file-7.js'));
    assert.ok(text.includes('…and 1 more'));
    assertNoFalse(text);
  });

  it('replaces the previous selection, also when it is cleared', () => {
    const dialog = openDialogWithFiles();
    dialog.select(7);
    const text = dialog.select(1);
    assert.ok(!text.includes('file-2.js'));
    assert.doesNotMatch(text, /more/);
    assert.equal(dialog.select(0), 'No file selected.');
  });

  it('the import dialog uses the same summary', () => {
    const text = openDialogWithFiles('import').select(1);
    assert.ok(text.includes('file-1.js'));
    assertNoFalse(text);
  });
});
