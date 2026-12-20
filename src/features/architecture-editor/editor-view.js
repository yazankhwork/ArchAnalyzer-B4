/**
 * Architecture Editor views (spec page 5): toolbar, diagram, properties
 * panel and the "add" dialogs' fields. Views only build the UI and report
 * actions through the `on` callbacks.
 */
import { el } from '../../shared/components/dom.js';
import {
  badge,
  button,
  card,
  field,
  pageHeader,
  selectInput,
  textArea,
  textInput,
} from '../../shared/components/ui.js';
import { graphLegend, renderArchitectureGraph } from '../../shared/components/graph.js';
import {
  componentName,
  componentsInGroup,
  dependencyLabel,
  findComponent,
  findDependency,
  findGroup,
  groupName,
  incomingDependencies,
  outgoingDependencies,
} from '../../shared/utils/architecture.js';
import { LIMITS } from '../../shared/utils/validation.js';

const TOOL = 'px-3!';

/** unstored: saved changes exist only in memory because browser storage refused them. */
function saveBadge(dirty, unstored) {
  if (dirty) return badge('Unsaved changes', 'medium');
  return unstored ? badge('Not saved in this browser', 'high') : badge('All changes saved', 'good');
}

export function editorHeader({ dirty, unstored }) {
  return pageHeader({
    title: 'Architecture Editor',
    subtitle: 'Planned architecture / editable design model',
    actions: [saveBadge(dirty, unstored)],
  });
}

export function editorToolbar({ architecture, canUndo, canRedo, dirty, unstored, on }) {
  return el(
    'div',
    { role: 'toolbar', 'aria-label': 'Editor tools', class: 'flex flex-wrap items-center gap-2' },
    button('+ Logical group', { variant: 'primary', class: TOOL, onClick: on.addGroup, 'data-focus-key': 'tool:group' }),
    button('+ Component', {
      variant: 'primary',
      class: TOOL,
      onClick: on.addComponent,
      disabled: architecture.groups.length === 0,
      title: architecture.groups.length === 0 ? 'Add a logical group first' : false,
      'data-focus-key': 'tool:component',
    }),
    button('+ Dependency', {
      variant: 'primary',
      class: TOOL,
      onClick: () => on.addDependency(null),
      disabled: architecture.components.length < 2,
      title: architecture.components.length < 2 ? 'Add at least two components first' : false,
      'data-focus-key': 'tool:dependency',
    }),
    button('Undo', { class: TOOL, onClick: on.undo, disabled: !canUndo, 'data-focus-key': 'tool:undo' }),
    button('Redo', { class: TOOL, onClick: on.redo, disabled: !canRedo, 'data-focus-key': 'tool:redo' }),
    el('span', { class: 'flex-1' }),
    dirty && button('Discard changes', { variant: 'ghost', class: TOOL, onClick: on.discard }),
    button('Save', { class: TOOL, onClick: on.save, disabled: !dirty && !unstored, 'data-focus-key': 'tool:save' }),
    button('Save & Analyze', { variant: 'primary', onClick: on.saveAndAnalyze, 'data-focus-key': 'tool:analyze' }),
  );
}

export function editorCanvas({ architecture, selected, onSelect }) {
  if (architecture.groups.length === 0) {
    return el(
      'div',
      { class: 'flex min-h-72 flex-col items-center justify-center rounded-xl border border-dashed border-line p-8 text-center' },
      el('h2', { class: 'text-lg font-semibold' }, 'Empty architecture'),
      el('p', { class: 'mt-2 max-w-md text-muted' }, 'Start with "+ Logical group", then add components to the group and connect them with dependencies.'),
    );
  }
  return el(
    'div',
    {},
    renderArchitectureGraph(architecture, { label: 'Planned architecture diagram. Select an element to edit it.', selected, onSelect }),
    graphLegend([['selected', 'Selected element (blue outline)']]),
    el(
      'p',
      { class: 'mt-1 text-xs text-muted' },
      `${architecture.groups.length} logical components · ${architecture.components.length} components · ${architecture.dependencies.length} dependencies`,
    ),
  );
}

/* ---------- Properties panel ---------- */

function panelShell(title, ...content) {
  return card([el('h2', { class: 'text-xl font-semibold' }, title), ...content], { class: 'space-y-4', tag: 'section', 'aria-label': title });
}

function infoRow(label, value) {
  return el('div', {}, el('p', { class: 'text-xs text-muted' }, label), el('p', { class: 'text-fg' }, value));
}

function propertiesForm(onSubmit, fields, submitLabel = 'Apply changes') {
  const form = el(
    'form',
    { novalidate: true, class: 'space-y-3', on: { submit: (event) => { event.preventDefault(); onSubmit(form); } } },
    fields,
    button(submitLabel, { type: 'submit', variant: 'primary', class: 'w-full', 'data-focus-key': 'panel:apply' }),
  );
  return form;
}

function dependencyList(architecture, dependencies, direction, on) {
  if (dependencies.length === 0) return el('p', { class: 'text-sm text-muted' }, 'None');
  return el(
    'ul',
    { class: 'space-y-1' },
    dependencies.map((dependency) =>
      el(
        'li',
        { class: 'flex items-center justify-between gap-2 text-sm' },
        el(
          'button',
          { type: 'button', class: 'text-left text-link hover:underline', on: { click: () => on.select('dependency', dependency.id) } },
          direction === 'out' ? `→ ${componentName(architecture, dependency.targetId)}` : `← ${componentName(architecture, dependency.sourceId)}`,
        ),
        button('Remove', {
          variant: 'ghost',
          class: 'px-2! py-0.5! text-xs text-danger',
          'aria-label': `Remove dependency ${dependencyLabel(architecture, dependency)}`,
          onClick: () => on.removeDependency(dependency.id),
        }),
      ),
    ),
  );
}

function componentPanel(architecture, component, on) {
  const groupOptions = architecture.groups.map((g) => ({ value: g.id, label: g.name }));
  return panelShell(
    'Component properties',
    propertiesForm((form) => on.updateComponent(component.id, form), [
      field({
        label: 'Name',
        id: 'prop-name',
        name: 'name',
        control: textInput({ id: 'prop-name', name: 'name', value: component.name, maxlength: String(LIMITS.elementNameMax), 'data-focus-key': 'panel:name' }),
      }),
      field({
        label: 'Logical group',
        id: 'prop-group',
        name: 'groupId',
        hint: 'Choose another group to move this component.',
        control: selectInput(groupOptions, component.groupId, { id: 'prop-group', name: 'groupId', 'data-focus-key': 'panel:group' }),
      }),
      field({
        label: 'Location (path)',
        id: 'prop-path',
        name: 'path',
        control: textInput({ id: 'prop-path', name: 'path', value: component.path ?? '', placeholder: 'src/…', 'data-focus-key': 'panel:path' }),
      }),
      field({
        label: 'Responsibility',
        id: 'prop-description',
        name: 'description',
        control: textArea({ id: 'prop-description', name: 'description', maxlength: String(LIMITS.descriptionMax), 'data-focus-key': 'panel:description' }, component.description ?? ''),
      }),
    ]),
    infoRow('Type', component.type ?? 'JavaScript module'),
    el(
      'div',
      { class: 'space-y-2' },
      el('h3', { class: 'text-sm font-semibold' }, 'Dependencies (uses)'),
      dependencyList(architecture, outgoingDependencies(architecture, component.id), 'out', on),
      el('h3', { class: 'text-sm font-semibold' }, 'Used by'),
      dependencyList(architecture, incomingDependencies(architecture, component.id), 'in', on),
      button('+ Add dependency from this component', { variant: 'ghost', class: 'px-0!', onClick: () => on.addDependency(component.id) }),
    ),
    button('Delete component', { variant: 'danger', class: 'w-full', onClick: () => on.removeComponent(component.id) }),
  );
}

function groupPanel(architecture, group, on) {
  const members = componentsInGroup(architecture, group.id);
  return panelShell(
    'Logical group properties',
    propertiesForm((form) => on.updateGroup(group.id, form), [
      field({
        label: 'Name',
        id: 'prop-name',
        name: 'name',
        control: textInput({ id: 'prop-name', name: 'name', value: group.name, maxlength: String(LIMITS.elementNameMax), 'data-focus-key': 'panel:name' }),
      }),
      field({
        label: 'Description',
        id: 'prop-description',
        name: 'description',
        control: textArea({ id: 'prop-description', name: 'description', maxlength: String(LIMITS.descriptionMax), 'data-focus-key': 'panel:description' }, group.description ?? ''),
      }),
      el(
        'label',
        { class: 'flex items-center gap-2 text-sm' },
        el('input', { type: 'checkbox', name: 'isShared', checked: group.isShared, class: 'h-4 w-4 accent-control-checked', 'data-focus-key': 'panel:shared' }),
        'Shared library (used intentionally by several groups)',
      ),
    ]),
    el(
      'div',
      { class: 'space-y-1' },
      el('h3', { class: 'text-sm font-semibold' }, `Components (${members.length})`),
      members.length
        ? el(
            'ul',
            { class: 'space-y-1' },
            members.map((c) =>
              el('li', {}, el('button', { type: 'button', class: 'text-sm text-link hover:underline', on: { click: () => on.select('component', c.id) } }, c.name)),
            ),
          )
        : el('p', { class: 'text-sm text-muted' }, 'No components yet.'),
    ),
    button('Delete group', {
      variant: 'danger',
      class: 'w-full',
      disabled: members.length > 0,
      onClick: () => on.removeGroup(group.id),
    }),
    members.length > 0 && el('p', { class: 'text-xs text-muted' }, 'Only empty groups can be deleted. Move or delete its components first.'),
  );
}

function dependencyPanel(architecture, dependency, on) {
  const source = findComponent(architecture, dependency.sourceId);
  const target = findComponent(architecture, dependency.targetId);
  return panelShell(
    'Dependency properties',
    infoRow('Dependency', dependencyLabel(architecture, dependency)),
    infoRow('From', `${source?.name} (${groupName(architecture, source?.groupId)})`),
    infoRow('To', `${target?.name} (${groupName(architecture, target?.groupId)})`),
    infoRow('Direction', `${source?.name} uses ${target?.name}`),
    button('Delete dependency', { variant: 'danger', class: 'w-full', onClick: () => on.removeDependency(dependency.id) }),
  );
}

export function propertiesPanel({ architecture, selected, on }) {
  if (selected?.type === 'component') {
    const component = findComponent(architecture, selected.id);
    if (component) return componentPanel(architecture, component, on);
  }
  if (selected?.type === 'group') {
    const group = findGroup(architecture, selected.id);
    if (group) return groupPanel(architecture, group, on);
  }
  if (selected?.type === 'dependency') {
    const dependency = findDependency(architecture, selected.id);
    if (dependency) return dependencyPanel(architecture, dependency, on);
  }
  return panelShell(
    'Component properties',
    el('p', { class: 'text-muted' }, 'Select a logical group, a component or a dependency arrow in the diagram to see and edit its properties.'),
    el(
      'ul',
      { class: 'list-inside list-disc space-y-1 text-sm text-muted' },
      el('li', {}, 'Use the Logical group field to move a component.'),
      el('li', {}, 'Mark a group as a shared library in its properties.'),
      el('li', {}, 'Deleting a component also removes its dependencies.'),
    ),
  );
}

/* ---------- Fields for the "add" dialogs ---------- */

export function groupDialogFields() {
  return [
    field({ label: 'Group name', id: 'new-group-name', name: 'name', control: textInput({ id: 'new-group-name', name: 'name', maxlength: String(LIMITS.elementNameMax), placeholder: 'e.g. Order Management' }) }),
    field({ label: 'Description (optional)', id: 'new-group-description', name: 'description', control: textArea({ id: 'new-group-description', name: 'description', maxlength: String(LIMITS.descriptionMax) }) }),
    el(
      'label',
      { class: 'flex items-center gap-2 text-sm' },
      el('input', { type: 'checkbox', name: 'isShared', class: 'h-4 w-4 accent-control-checked' }),
      'Shared library',
    ),
  ];
}

export function componentDialogFields(architecture, defaultGroupId) {
  const groupOptions = architecture.groups.map((g) => ({ value: g.id, label: g.name }));
  return [
    field({ label: 'Component name', id: 'new-component-name', name: 'name', control: textInput({ id: 'new-component-name', name: 'name', maxlength: String(LIMITS.elementNameMax), placeholder: 'e.g. OrderService.js' }) }),
    field({ label: 'Logical group', id: 'new-component-group', name: 'groupId', control: selectInput(groupOptions, defaultGroupId, { id: 'new-component-group', name: 'groupId' }) }),
    field({ label: 'Responsibility (optional)', id: 'new-component-description', name: 'description', control: textArea({ id: 'new-component-description', name: 'description', maxlength: String(LIMITS.descriptionMax) }) }),
  ];
}

export function dependencyDialogFields(architecture, sourceId) {
  const options = architecture.components.map((c) => ({ value: c.id, label: `${c.name} (${groupName(architecture, c.groupId)})` }));
  const first = sourceId ?? options[0]?.value;
  const second = options.find((o) => o.value !== first)?.value;
  return [
    field({ label: 'From (the component that depends on another)', id: 'new-dep-source', name: 'sourceId', control: selectInput(options, first, { id: 'new-dep-source', name: 'sourceId' }) }),
    field({ label: 'To (the component it uses)', id: 'new-dep-target', name: 'targetId', control: selectInput(options, second, { id: 'new-dep-target', name: 'targetId' }) }),
  ];
}
