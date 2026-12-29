/**
 * Editing operations for the planned architecture (pure functions).
 *
 * Every operation returns a new architecture and leaves its input unchanged,
 * which also makes undo/redo a simple list of snapshots. Each operation
 * checks the basic integrity rules from the specification: unique names,
 * valid group membership, existing dependency endpoints, no self- or
 * duplicate dependencies, and incident dependencies removed with a component.
 *
 * Any edit removes the model's demonstration key, because the predefined
 * results only describe the unmodified sample model. Undo restores it.
 */
import { cloneArchitecture, findComponent, findGroup } from '../../shared/utils/architecture.js';
import { validateElementName } from '../../shared/utils/validation.js';

export class EditorError extends Error {
  constructor(message, field = null) {
    super(message);
    this.name = 'EditorError';
    this.field = field;
  }
}

function slug(text) {
  return String(text).toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'item';
}

/** A readable ID that is unique within the architecture, e.g. "rc-order-service-2". */
export function createElementId(architecture, prefix, name) {
  const used = new Set([...architecture.groups, ...architecture.components, ...architecture.dependencies].map((item) => item.id));
  const base = `${prefix}-${slug(name)}`;
  let id = base;
  for (let n = 2; used.has(id); n += 1) id = `${base}-${n}`;
  return id;
}

/** Copy the model for an edit and drop its demonstration key. */
function edit(architecture) {
  const next = cloneArchitecture(architecture);
  next.demoKey = null;
  return next;
}

function checkName(names, value, label, field = 'name') {
  const message = validateElementName(value, names, label);
  if (message) throw new EditorError(message, field);
  return String(value).trim();
}

/* ---------- Logical components (groups) ---------- */

export function addGroup(architecture, { name, description = '', isShared = false }) {
  const clean = checkName(architecture.groups.map((g) => g.name), name, 'Group name');
  const next = edit(architecture);
  const id = createElementId(next, 'lc', clean);
  next.groups.push({ id, name: clean, description: String(description).trim(), isShared: Boolean(isShared) });
  return { architecture: next, id };
}

export function updateGroup(architecture, groupId, { name, description, isShared }) {
  const group = findGroup(architecture, groupId);
  if (!group) throw new EditorError('This logical component no longer exists.');
  const others = architecture.groups.filter((g) => g.id !== groupId).map((g) => g.name);
  const next = edit(architecture);
  const target = findGroup(next, groupId);
  if (name !== undefined) target.name = checkName(others, name, 'Group name');
  if (description !== undefined) target.description = String(description).trim();
  if (isShared !== undefined) target.isShared = Boolean(isShared);
  return next;
}

/** Only empty groups can be deleted, so components are never removed by surprise. */
export function removeGroup(architecture, groupId) {
  if (!findGroup(architecture, groupId)) throw new EditorError('This logical component no longer exists.');
  const members = architecture.components.filter((c) => c.groupId === groupId).length;
  if (members > 0) {
    throw new EditorError(`Move or delete its ${members} ${members === 1 ? 'component' : 'components'} before deleting this group.`);
  }
  const next = edit(architecture);
  next.groups = next.groups.filter((g) => g.id !== groupId);
  return next;
}

/* ---------- Individual components ---------- */

export function addComponent(architecture, { name, groupId, description = '', path = '' }) {
  if (!findGroup(architecture, groupId)) throw new EditorError('Choose a logical group.', 'groupId');
  const clean = checkName(architecture.components.map((c) => c.name), name, 'Component name');
  const next = edit(architecture);
  const id = createElementId(next, 'rc', clean);
  next.components.push({
    id,
    name: clean,
    groupId,
    path: String(path).trim() || null,
    type: 'JavaScript module',
    description: String(description).trim(),
  });
  return { architecture: next, id };
}

/** Change name, responsibility, path and/or logical group (moving a component). */
export function updateComponent(architecture, componentId, { name, description, path, groupId }) {
  if (!findComponent(architecture, componentId)) throw new EditorError('This component no longer exists.');
  if (groupId !== undefined && !findGroup(architecture, groupId)) throw new EditorError('Choose a logical group.', 'groupId');
  const others = architecture.components.filter((c) => c.id !== componentId).map((c) => c.name);
  const next = edit(architecture);
  const target = findComponent(next, componentId);
  if (name !== undefined) target.name = checkName(others, name, 'Component name');
  if (description !== undefined) target.description = String(description).trim();
  if (path !== undefined) target.path = String(path).trim() || null;
  if (groupId !== undefined) target.groupId = groupId;
  return next;
}

export function moveComponent(architecture, componentId, groupId) {
  return updateComponent(architecture, componentId, { groupId });
}

/** Delete a component together with every dependency that starts or ends at it. */
export function removeComponent(architecture, componentId) {
  if (!findComponent(architecture, componentId)) throw new EditorError('This component no longer exists.');
  const next = edit(architecture);
  const before = next.dependencies.length;
  next.components = next.components.filter((c) => c.id !== componentId);
  next.dependencies = next.dependencies.filter((d) => d.sourceId !== componentId && d.targetId !== componentId);
  return { architecture: next, removedDependencies: before - next.dependencies.length };
}

/* ---------- Dependencies ---------- */

export function addDependency(architecture, { sourceId, targetId }) {
  const source = findComponent(architecture, sourceId);
  const target = findComponent(architecture, targetId);
  if (!source) throw new EditorError('Choose the component that depends on another.', 'sourceId');
  if (!target) throw new EditorError('Choose the component it depends on.', 'targetId');
  if (sourceId === targetId) throw new EditorError('A component cannot depend on itself.', 'targetId');
  if (architecture.dependencies.some((d) => d.sourceId === sourceId && d.targetId === targetId)) {
    throw new EditorError(`${source.name} → ${target.name} already exists.`, 'targetId');
  }
  const next = edit(architecture);
  const id = createElementId(next, 'dep', `${source.name}-${target.name}`);
  next.dependencies.push({ id, sourceId, targetId, evidence: null });
  return { architecture: next, id };
}

export function removeDependency(architecture, dependencyId) {
  if (!architecture.dependencies.some((d) => d.id === dependencyId)) throw new EditorError('This dependency no longer exists.');
  const next = edit(architecture);
  next.dependencies = next.dependencies.filter((d) => d.id !== dependencyId);
  return next;
}

/* ---------- Undo / redo ---------- */

export const HISTORY_LIMIT = 50;

export function createHistory(present) {
  return { past: [], present, future: [] };
}

export function commit(history, next) {
  return { past: [...history.past, history.present].slice(-HISTORY_LIMIT), present: next, future: [] };
}

export function undo(history) {
  if (history.past.length === 0) return history;
  return { past: history.past.slice(0, -1), present: history.past.at(-1), future: [history.present, ...history.future] };
}

export function redo(history) {
  if (history.future.length === 0) return history;
  return { past: [...history.past, history.present], present: history.future[0], future: history.future.slice(1) };
}
