// Tests for the DOM-free URL policy in dom.js. el() and render() need a real
// browser DOM and are covered by the manual browser checks instead.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { isSafeUrl } from '../../src/legacy/shared/components/dom.js';

describe('isSafeUrl: allowed', () => {
  const allowed = [
    '#/projects',
    '#/projects/p1/analysis?model=planned',
    '#main-content',
    '',
    './assets/x.png',
    '../up',
    '/absolute/path',
    'relative/path',
    'projects/a:b', // colon after a slash is part of a path, not a scheme
    '?q=1',
    '//cdn.example.com/x.js', // protocol-relative: same as http(s), which is allowed
    'http://example.com',
    'https://example.com/path?x=1#y',
    'HTTPS://EXAMPLE.COM',
    'mailto:team@example.com',
    'javascript&colon;alert(1)', // entities are not decoded by setAttribute: a relative path
    ' javascript:alert(1)', // non-ASCII space is not stripped by browsers: a relative path
  ];

  for (const value of allowed) {
    it(JSON.stringify(value), () => assert.equal(isSafeUrl(value), true));
  }
});

describe('isSafeUrl: rejected schemes', () => {
  const rejected = [
    'javascript:alert(1)',
    'JavaScript:alert(1)',
    'JAVASCRIPT:alert(1)',
    ' javascript:alert(1)',
    'javascript :alert(1)',
    '\tjavascript:alert(1)',
    'java\tscript:alert(1)',
    'java\nscript:alert(1)',
    'java\rscript:alert(1)',
    '\u0000javascript:alert(1)',
    'javas\u0001cript:alert(1)',
    '\u007fjavascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'DATA:image/svg+xml;base64,AAAA',
    'vbscript:msgbox(1)',
    'file:///etc/passwd',
    'blob:https://example.com/uuid',
    'ftp://example.com',
    'tel:+1234',
    'custom-scheme:payload',
  ];

  for (const value of rejected) {
    it(JSON.stringify(value), () => assert.equal(isSafeUrl(value), false));
  }
});

describe('isSafeUrl: malformed input', () => {
  it('rejects non-string values', () => {
    for (const value of [null, undefined, 0, 1, true, false, {}, [], () => 'https://x']) {
      assert.equal(isSafeUrl(value), false, String(value));
    }
  });

  it('rejects objects whose toString returns a safe URL (no implicit conversion)', () => {
    const tricky = { toString: () => 'https://example.com' };
    assert.equal(isSafeUrl(tricky), false);
  });
});
