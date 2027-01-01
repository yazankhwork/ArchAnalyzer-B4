// Form validation used by Login, Register, project dialogs and the editor.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { DESCRIPTION_MAX, PROJECT_NAME_MAX } from '../../src/legacy/data/repositories/project-repository.js';
import {
  collectErrors,
  LIMITS,
  validateElementName,
  validateEmail,
  validateFullName,
  validateLoginPassword,
  validateNewPassword,
  validatePasswordConfirmation,
  validateProjectName,
} from '../../src/legacy/shared/utils/validation.js';

describe('email', () => {
  it('accepts well-formed addresses', () => {
    for (const ok of ['demo.user@example.com', 'a@b.co', '  x@y.org  ']) assert.equal(validateEmail(ok), '', ok);
  });
  it('rejects empty and malformed addresses', () => {
    assert.match(validateEmail(''), /required/);
    for (const bad of ['plain', 'a@b', '@b.co', 'a b@c.co', `${'a'.repeat(250)}@b.co`]) assert.match(validateEmail(bad), /valid email/, bad);
  });
});

describe('passwords', () => {
  it('login only requires a password to be typed', () => {
    assert.match(validateLoginPassword(''), /required/);
    assert.equal(validateLoginPassword('x'), '');
  });
  it('registration requires 8 to 128 characters', () => {
    assert.match(validateNewPassword('short'), /at least 8/);
    assert.match(validateNewPassword('x'.repeat(129)), /at most 128/);
    assert.equal(validateNewPassword('long enough'), '');
  });
  it('confirmation must match', () => {
    assert.match(validatePasswordConfirmation('abcdefgh', ''), /confirm/);
    assert.match(validatePasswordConfirmation('abcdefgh', 'abcdefgx'), /do not match/);
    assert.equal(validatePasswordConfirmation('abcdefgh', 'abcdefgh'), '');
  });
});

describe('names', () => {
  it('full name: 2 to 60 characters', () => {
    assert.match(validateFullName(' '), /required/);
    assert.match(validateFullName('A'), /at least 2/);
    assert.match(validateFullName('A'.repeat(61)), /at most 60/);
    assert.equal(validateFullName('Dana Levi'), '');
  });
  it('project name: required, at most 60, unique', () => {
    assert.match(validateProjectName(''), /required/);
    assert.match(validateProjectName('x'.repeat(61)), /at most 60/);
    assert.match(validateProjectName('Shop', (n) => n === 'Shop'), /already exists/);
    assert.equal(validateProjectName('Shop'), '');
  });
  it('editor element names: required, at most 40, unique ignoring case', () => {
    assert.match(validateElementName('', [], 'Component name'), /Component name is required/);
    assert.match(validateElementName('x'.repeat(41)), /at most 40/);
    assert.match(validateElementName('login.JS', ['Login.js']), /already exists/);
    assert.equal(validateElementName('Orders.js', ['Login.js']), '');
  });
  it('treats markup in names as plain text (rendering always uses text nodes)', () => {
    assert.equal(validateProjectName('<img src=x onerror=alert(1)>'), '');
  });
});

describe('limits shared with the project repository', () => {
  it('the form and the repository allow the same project name length', () => {
    assert.ok(Number.isInteger(PROJECT_NAME_MAX));
    assert.equal(LIMITS.nameMax, PROJECT_NAME_MAX);
  });
  it('the form and the repository allow the same description length', () => {
    assert.ok(Number.isInteger(DESCRIPTION_MAX));
    assert.equal(LIMITS.descriptionMax, DESCRIPTION_MAX);
  });
});

describe('collectErrors', () => {
  it('keeps only failing fields', () => {
    assert.deepEqual(collectErrors({ a: '', b: 'Bad', c: '' }), { b: 'Bad' });
  });
});
