/**
 * Small read/copy helpers for architecture models, shared by the editor,
 * analysis, recommendations and simulation screens.
 *
 * Model shape:
 *   { id, type, demoKey, groups: [{ id, name, description, isShared }],
 *     components: [{ id, name, groupId, path, type, description }],
 *     dependencies: [{ id, sourceId, targetId, evidence }] }
 *
 * These are lookups only: no metrics or quality values are calculated here.
 */

export function cloneArchitecture(architecture) {
  return structuredClone(architecture);
}

export function findGroup(architecture, id) {
  return architecture?.groups.find((group) => group.id === id) ?? null;
}

export function findComponent(architecture, id) {
  return architecture?.components.find((component) => component.id === id) ?? null;
}

export function findDependency(architecture, id) {
  return architecture?.dependencies.find((dependency) => dependency.id === id) ?? null;
}

export function componentsInGroup(architecture, groupId) {
  return architecture.components.filter((component) => component.groupId === groupId);
}

export function groupName(architecture, groupId) {
  return findGroup(architecture, groupId)?.name ?? 'Unknown group';
}

export function componentName(architecture, componentId) {
  return findComponent(architecture, componentId)?.name ?? 'Unknown component';
}

/** "Login.js → UserService.js" */
export function dependencyLabel(architecture, dependency) {
  return `${componentName(architecture, dependency.sourceId)} → ${componentName(architecture, dependency.targetId)}`;
}

export function outgoingDependencies(architecture, componentId) {
  return architecture.dependencies.filter((dependency) => dependency.sourceId === componentId);
}

export function incomingDependencies(architecture, componentId) {
  return architecture.dependencies.filter((dependency) => dependency.targetId === componentId);
}

export function isEmptyArchitecture(architecture) {
  return !architecture || (architecture.groups.length === 0 && architecture.components.length === 0);
}

/**
 * Return a copy with one component placed in another logical component.
 * Used for the predefined what-if relocation and the comparison example.
 */
export function withComponentMoved(architecture, componentId, groupId) {
  const result = cloneArchitecture(architecture);
  const component = findComponent(result, componentId);
  if (component && findGroup(result, groupId)) component.groupId = groupId;
  return result;
}
