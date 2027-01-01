// Architecture Editor operations: integrity rules, immutability and undo/redo.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { sampleArchitecture } from './helpers.js';
import * as model from '../../src/legacy/features/architecture-editor/editor-model.js';

const empty = () => ({ id: 'a', type: 'planned', demoKey: null, groups: [], components: [], dependencies: [] });

describe('groups', () => {
  it('adds a group with a unique readable ID', () => {
    const first = model.addGroup(empty(), { name: 'Order Management', isShared: false });
    assert.equal(first.id, 'lc-order-management');
    const second = model.addGroup(first.architecture, { name: 'Order-Management' });
    assert.equal(second.id, 'lc-order-management-2');
  });

  it('rejects empty and duplicate names', () => {
    assert.throws(() => model.addGroup(empty(), { name: ' ' }), /required/);
    const { architecture } = model.addGroup(empty(), { name: 'Core' });
    assert.throws(() => model.addGroup(architecture, { name: 'core' }), /already exists/);
  });

  it('renames a group and marks it shared', () => {
    const next = model.updateGroup(sampleArchitecture('planned'), 'lc-purchase-management', { name: 'Purchasing', isShared: true });
    const group = next.groups.find((g) => g.id === 'lc-purchase-management');
    assert.deepEqual([group.name, group.isShared], ['Purchasing', true]);
  });

  it('only deletes empty groups', () => {
    const sample = sampleArchitecture('planned');
    assert.throws(() => model.removeGroup(sample, 'lc-user-management'), /Move or delete its 4 components/);
    const { architecture, id } = model.addGroup(sample, { name: 'Empty' });
    assert.equal(model.removeGroup(architecture, id).groups.length, 3);
  });
});

describe('components', () => {
  it('adds a component to an existing group only', () => {
    const sample = sampleArchitecture('planned');
    const { architecture, id } = model.addComponent(sample, { name: 'OrderExport.js', groupId: 'lc-purchase-management' });
    assert.equal(id, 'rc-orderexport');
    assert.equal(architecture.components.length, 9);
    assert.throws(() => model.addComponent(sample, { name: 'X.js', groupId: 'missing' }), /Choose a logical group/);
    assert.throws(() => model.addComponent(sample, { name: 'Login.js', groupId: 'lc-user-management' }), /already exists/);
  });

  it('moves a component between groups (the CartValidator relocation)', () => {
    const next = model.moveComponent(sampleArchitecture('planned'), 'rc-cart-validator', 'lc-purchase-management');
    assert.equal(next.components.find((c) => c.id === 'rc-cart-validator').groupId, 'lc-purchase-management');
    assert.equal(next.dependencies.length, 7, 'dependencies are kept');
  });

  it('edits name, path and responsibility', () => {
    const next = model.updateComponent(sampleArchitecture('planned'), 'rc-cart', { name: 'ShoppingCart.js', path: 'src/cart.js', description: 'Cart UI' });
    const c = next.components.find((x) => x.id === 'rc-cart');
    assert.deepEqual([c.name, c.path, c.description], ['ShoppingCart.js', 'src/cart.js', 'Cart UI']);
  });

  it('deleting a component removes its incident dependencies and nothing else', () => {
    const { architecture, removedDependencies } = model.removeComponent(sampleArchitecture('planned'), 'rc-cart-service');
    assert.equal(removedDependencies, 4);
    assert.equal(architecture.components.length, 7);
    assert.equal(architecture.dependencies.length, 3);
    assert.ok(architecture.dependencies.every((d) => d.sourceId !== 'rc-cart-service' && d.targetId !== 'rc-cart-service'));
  });
});

describe('dependencies', () => {
  it('adds a directed dependency between existing components', () => {
    const { architecture, id } = model.addDependency(sampleArchitecture('planned'), { sourceId: 'rc-login', targetId: 'rc-db-connection' });
    assert.equal(architecture.dependencies.length, 8);
    assert.deepEqual(architecture.dependencies.find((d) => d.id === id), { id, sourceId: 'rc-login', targetId: 'rc-db-connection', evidence: null });
  });

  it('rejects self, duplicate and dangling dependencies', () => {
    const sample = sampleArchitecture('planned');
    assert.throws(() => model.addDependency(sample, { sourceId: 'rc-login', targetId: 'rc-login' }), /itself/);
    assert.throws(() => model.addDependency(sample, { sourceId: 'rc-login', targetId: 'rc-user-service' }), /already exists/);
    assert.throws(() => model.addDependency(sample, { sourceId: 'rc-login', targetId: 'nope' }), /Choose the component it depends on/);
  });

  it('allows the reverse direction (cycles are valid data)', () => {
    assert.doesNotThrow(() => model.addDependency(sampleArchitecture('planned'), { sourceId: 'rc-user-service', targetId: 'rc-login' }));
  });

  it('removes a dependency', () => {
    assert.equal(model.removeDependency(sampleArchitecture('planned'), 'dep-login-user-service').dependencies.length, 6);
    assert.throws(() => model.removeDependency(sampleArchitecture('planned'), 'missing'), /no longer exists/);
  });
});

describe('isolation and demonstration results', () => {
  it('never changes the input model', () => {
    const sample = sampleArchitecture('planned');
    const before = JSON.stringify(sample);
    model.moveComponent(sample, 'rc-cart-validator', 'lc-purchase-management');
    model.removeComponent(sample, 'rc-cart');
    model.addGroup(sample, { name: 'New' });
    assert.equal(JSON.stringify(sample), before);
  });

  it('any edit removes the demonstration key, so sample results are not reused', () => {
    const sample = sampleArchitecture('planned');
    assert.equal(sample.demoKey, 'online-store');
    assert.equal(model.updateComponent(sample, 'rc-cart', { description: 'x' }).demoKey, null);
  });
});

describe('undo / redo', () => {
  it('walks back and forward through snapshots and restores the demonstration key', () => {
    const sample = sampleArchitecture('planned');
    let history = model.createHistory(sample);
    history = model.commit(history, model.moveComponent(sample, 'rc-cart-validator', 'lc-purchase-management'));
    assert.equal(history.present.demoKey, null);
    history = model.undo(history);
    assert.equal(history.present, sample);
    assert.equal(history.present.demoKey, 'online-store');
    history = model.redo(history);
    assert.equal(history.present.components.find((c) => c.id === 'rc-cart-validator').groupId, 'lc-purchase-management');
    assert.equal(model.redo(history), history, 'nothing to redo');
  });

  it('a new edit clears the redo list and history is bounded', () => {
    let history = model.createHistory(empty());
    for (let i = 0; i < model.HISTORY_LIMIT + 5; i += 1) history = model.commit(history, model.addGroup(history.present, { name: `G${i}` }).architecture);
    assert.equal(history.past.length, model.HISTORY_LIMIT);
    history = model.undo(history);
    history = model.commit(history, history.present);
    assert.equal(history.future.length, 0);
  });
});
