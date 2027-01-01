import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { INITIAL_STATE, createStore } from '../../src/legacy/app/state.js';

describe('createStore: initialization', () => {
  it('starts from INITIAL_STATE by default', () => {
    assert.deepEqual(createStore().getState(), {
      session: null,
      route: null,
      currentProjectId: null,
      flash: null,
      simulation: {},
      editorDrafts: {},
      storageAvailable: true,
      theme: 'light',
    });
  });

  it('INITIAL_STATE itself is frozen', () => {
    assert.ok(Object.isFrozen(INITIAL_STATE));
  });

  it('accepts a custom initial state', () => {
    assert.deepEqual(createStore({ a: 1 }).getState(), { a: 1 });
  });

  it('copies the initial object, so later changes to it do not leak in', () => {
    const initial = { a: 1 };
    const store = createStore(initial);
    initial.a = 2;
    initial.b = 3;
    assert.deepEqual(store.getState(), { a: 1 });
  });
});

describe('createStore: getState', () => {
  it('returns the same object until the state changes', () => {
    const store = createStore();
    assert.equal(store.getState(), store.getState());
  });

  it('returns a frozen top-level object', () => {
    const store = createStore({ a: 1 });
    assert.ok(Object.isFrozen(store.getState()));
    assert.throws(() => {
      'use strict';
      store.getState().a = 2;
    }, TypeError);
  });

  it('freezes only the top level (shallow contract): nested objects are not frozen', () => {
    const store = createStore({ nested: { x: 1 } });
    assert.equal(Object.isFrozen(store.getState().nested), false);
  });
});

describe('createStore: setState', () => {
  it('merges an object patch into a new state object', () => {
    const store = createStore({ a: 1, b: 2 });
    const before = store.getState();
    store.setState({ b: 3, c: 4 });
    assert.deepEqual(store.getState(), { a: 1, b: 3, c: 4 });
    assert.notEqual(store.getState(), before);
    assert.deepEqual(before, { a: 1, b: 2 }, 'previous state is untouched');
    assert.ok(Object.isFrozen(store.getState()));
  });

  it('accepts a function that receives the current state and returns a patch', () => {
    const store = createStore({ count: 1 });
    store.setState((state) => ({ count: state.count + 1 }));
    store.setState((state) => ({ count: state.count * 10 }));
    assert.equal(store.getState().count, 20);
  });

  it('rejects patches that are not plain objects', () => {
    const store = createStore({ a: 1 });
    for (const bad of [null, undefined, 1, 'x', true, [1]]) {
      assert.throws(() => store.setState(bad), TypeError, String(bad));
      assert.throws(() => store.setState(() => bad), TypeError, `fn -> ${String(bad)}`);
    }
    assert.deepEqual(store.getState(), { a: 1 }, 'state unchanged after rejected patches');
  });
});

describe('createStore: subscribe', () => {
  it('notifies subscribers with (nextState, previousState)', () => {
    const store = createStore({ a: 1 });
    const calls = [];
    store.subscribe((next, prev) => calls.push([next, prev]));
    const prev = store.getState();
    store.setState({ a: 2 });
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], store.getState());
    assert.equal(calls[0][1], prev);
  });

  it('notifies every subscriber once per update, in subscription order', () => {
    const store = createStore({});
    const order = [];
    store.subscribe(() => order.push('first'));
    store.subscribe(() => order.push('second'));
    store.setState({ x: 1 });
    assert.deepEqual(order, ['first', 'second']);
  });

  it('stops notifying after unsubscribe', () => {
    const store = createStore({});
    let count = 0;
    const unsubscribe = store.subscribe(() => (count += 1));
    store.setState({ x: 1 });
    unsubscribe();
    store.setState({ x: 2 });
    assert.equal(count, 1);
  });

  it('lets a subscriber unsubscribe while being notified without skipping others', () => {
    const store = createStore({});
    const seen = [];
    const unsubscribeA = store.subscribe(() => {
      seen.push('a');
      unsubscribeA();
    });
    store.subscribe(() => seen.push('b'));
    store.setState({ x: 1 });
    store.setState({ x: 2 });
    assert.deepEqual(seen, ['a', 'b', 'b']);
  });

  it('rejects non-function subscribers', () => {
    assert.throws(() => createStore().subscribe('nope'), TypeError);
  });
});

describe('createStore: independent instances', () => {
  it('keeps state and subscribers separate between stores', () => {
    const one = createStore({ v: 1 });
    const two = createStore({ v: 1 });
    let twoNotified = false;
    two.subscribe(() => (twoNotified = true));
    one.setState({ v: 2 });
    assert.equal(one.getState().v, 2);
    assert.equal(two.getState().v, 1);
    assert.equal(twoNotified, false);
  });
});
