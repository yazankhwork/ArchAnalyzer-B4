/**
 * Reusable SVG architecture diagram.
 *
 * Draws logical components (coloured groups), individual components (boxes)
 * and directed dependencies (arrows). Used by the Editor, Analysis, Finding
 * Explorer and Simulation screens.
 *
 * Options:
 *   label        accessible name of the diagram
 *   columns      ordinary groups per row (see graph-layout.js)
 *   selected     { type: 'group' | 'component' | 'dependency', id } or null
 *   highlight    { components: [], dependencies: [], groups: [] }  amber
 *   changed      { components: [], dependencies: [] }              green (simulation)
 *   onSelect     (type, id) => void; when given, elements are focusable buttons
 *   placeLast    component IDs drawn on their own bottom row (see graph-layout.js)
 */
import { el, svg } from './dom.js';
import { LAYOUT, computeGraphLayout, edgePoints } from './graph-layout.js';

// Complete class names (not built from parts) so Tailwind can find them.
const GROUP_STYLES = {
  blue: { fill: 'fill-group-blue-fill', border: 'stroke-group-blue', label: 'fill-group-blue-label stroke-group-blue-fill' },
  purple: { fill: 'fill-group-purple-fill', border: 'stroke-group-purple', label: 'fill-group-purple-label stroke-group-purple-fill' },
  cyan: { fill: 'fill-group-cyan-fill', border: 'stroke-group-cyan', label: 'fill-group-cyan-label stroke-group-cyan-fill' },
  green: { fill: 'fill-group-green-fill', border: 'stroke-group-green', label: 'fill-group-green-label stroke-group-green-fill' },
};
const ORDINARY_COLORS = ['blue', 'purple', 'cyan'];

const NODE_STYLES = {
  normal: { fill: 'fill-node', border: 'stroke-node-border', text: 'fill-fg' },
  highlight: { fill: 'fill-highlight-fill', border: 'stroke-highlight', text: 'fill-highlight' },
  changed: { fill: 'fill-group-green-fill', border: 'stroke-score-good', text: 'fill-score-good' },
};
const EDGE_STYLES = {
  normal: { line: 'stroke-edge', head: 'fill-edge' },
  highlight: { line: 'stroke-highlight', head: 'fill-highlight' },
  changed: { line: 'stroke-score-good', head: 'fill-score-good' },
};
// Replaces the normal border or line class: with two stroke classes, their
// order in the CSS would decide which colour is shown.
const SELECTED_OUTLINE = 'stroke-focus';

let diagramCounter = 0;

/** Colour of each group: shared groups are green; others cycle blue, purple, cyan. */
export function groupColors(architecture) {
  const colors = {};
  let index = 0;
  for (const group of architecture.groups) {
    colors[group.id] = group.isShared ? 'green' : ORDINARY_COLORS[index++ % ORDINARY_COLORS.length];
  }
  return colors;
}

function truncate(text, max) {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function interactive(onSelect, type, id, label, isSelected) {
  if (!onSelect) return {};
  const activate = (event) => {
    event.stopPropagation();
    onSelect(type, id);
  };
  return {
    role: 'button',
    tabindex: '0',
    'aria-label': label,
    'aria-pressed': isSelected ? 'true' : 'false',
    'data-focus-key': `${type}:${id}`,
    class: 'cursor-pointer graph-item',
    on: {
      click: activate,
      keydown: (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          activate(event);
        }
      },
    },
  };
}

/**
 * @returns {HTMLElement} a scrollable wrapper containing the <svg>
 */
export function renderArchitectureGraph(architecture, options = {}) {
  const { label = 'Architecture diagram', columns = 2, selected = null, onSelect = null } = options;
  const highlight = {
    components: new Set(options.highlight?.components ?? []),
    dependencies: new Set(options.highlight?.dependencies ?? []),
    groups: new Set(options.highlight?.groups ?? []),
  };
  const changed = {
    components: new Set(options.changed?.components ?? []),
    dependencies: new Set(options.changed?.dependencies ?? []),
  };
  const isSelected = (type, id) => selected?.type === type && selected?.id === id;

  const layout = computeGraphLayout(architecture, { columns, placeLast: options.placeLast ?? [] });
  const colors = groupColors(architecture);
  const prefix = `arch-graph-${(diagramCounter += 1)}`;
  const names = Object.fromEntries(architecture.components.map((c) => [c.id, c.name]));

  const markers = svg(
    'defs',
    {},
    Object.entries(EDGE_STYLES).map(([kind, style]) =>
      svg(
        'marker',
        {
          id: `${prefix}-${kind}`,
          viewBox: '0 0 10 10',
          refX: '9',
          refY: '5',
          markerWidth: '7',
          markerHeight: '7',
          orient: 'auto-start-reverse',
        },
        svg('path', { d: 'M 0 0 L 10 5 L 0 10 z', class: style.head }),
      ),
    ),
  );

  const groupElements = architecture.groups.map((group) => {
    const box = layout.groups[group.id];
    const style = GROUP_STYLES[colors[group.id]];
    const memberCount = architecture.components.filter((c) => c.groupId === group.id).length;
    const groupSelected = isSelected('group', group.id);
    const strong = groupSelected || highlight.groups.has(group.id);
    return svg(
      'g',
      interactive(onSelect, 'group', group.id, `Logical component ${group.name}${group.isShared ? ' (shared)' : ''}`, groupSelected),
      svg('title', {}, `${group.name}${group.isShared ? ' (shared)' : ''}`),
      svg('rect', {
        x: box.x,
        y: box.y,
        width: box.width,
        height: box.height,
        rx: '10',
        class: `${style.fill} ${groupSelected ? SELECTED_OUTLINE : style.border}`,
        'stroke-width': strong ? '3' : '1.5',
      }),
      memberCount === 0 &&
        svg(
          'text',
          { x: box.x + box.width / 2, y: box.y + 64, 'font-size': '12', 'text-anchor': 'middle', class: 'fill-muted' },
          'No components yet',
        ),
    );
  });

  const pairs = new Set(architecture.dependencies.map((d) => `${d.sourceId}>${d.targetId}`));
  const edgeElements = architecture.dependencies
    .filter((d) => layout.nodes[d.sourceId] && layout.nodes[d.targetId])
    .map((dependency) => {
      const reverse = pairs.has(`${dependency.targetId}>${dependency.sourceId}`);
      const p = edgePoints(layout.nodes[dependency.sourceId], layout.nodes[dependency.targetId], reverse ? 5 : 0);
      let kind = 'normal';
      if (changed.dependencies.has(dependency.id)) kind = 'changed';
      else if (highlight.dependencies.has(dependency.id)) kind = 'highlight';
      const depSelected = isSelected('dependency', dependency.id);
      const text = `Dependency ${names[dependency.sourceId]} to ${names[dependency.targetId]}`;
      return svg(
        'g',
        interactive(onSelect, 'dependency', dependency.id, text, depSelected),
        svg('title', {}, `${names[dependency.sourceId]} → ${names[dependency.targetId]}`),
        // Wide invisible line: an easier target for the mouse.
        onSelect && svg('line', { ...p, stroke: 'transparent', 'stroke-width': '12' }),
        svg('line', {
          ...p,
          class: depSelected ? SELECTED_OUTLINE : EDGE_STYLES[kind].line,
          'stroke-width': depSelected || kind !== 'normal' ? '2.5' : '1.5',
          'marker-end': `url(#${prefix}-${kind})`,
        }),
      );
    });

  const nodeElements = architecture.components
    .filter((c) => layout.nodes[c.id])
    .map((component) => {
      const box = layout.nodes[component.id];
      let kind = 'normal';
      if (changed.components.has(component.id)) kind = 'changed';
      else if (highlight.components.has(component.id)) kind = 'highlight';
      const nodeSelected = isSelected('component', component.id);
      return svg(
        'g',
        interactive(onSelect, 'component', component.id, `Component ${component.name}`, nodeSelected),
        svg('title', {}, component.name),
        svg('rect', {
          x: box.x,
          y: box.y,
          width: box.width,
          height: box.height,
          rx: '6',
          class: `${NODE_STYLES[kind].fill} ${nodeSelected ? SELECTED_OUTLINE : NODE_STYLES[kind].border}`,
          'stroke-width': nodeSelected ? '3' : '1.5',
        }),
        svg(
          'text',
          { x: box.x + 10, y: box.y + box.height / 2 + 4.5, 'font-size': '13', class: NODE_STYLES[kind].text },
          truncate(component.name, 17),
        ),
      );
    });

  // Group names are drawn above the arrows, with an outline in the group's
  // fill colour, so arrows never make them unreadable.
  const labelElements = architecture.groups.map((group) => {
    const box = layout.groups[group.id];
    return svg(
      'text',
      {
        x: box.x + 14,
        y: box.y + 24,
        'font-size': '14',
        'paint-order': 'stroke',
        'stroke-width': '5',
        'stroke-linejoin': 'round',
        'pointer-events': 'none',
        'aria-hidden': 'true',
        class: GROUP_STYLES[colors[group.id]].label,
      },
      truncate(group.name, 30),
      group.isShared ? ' (shared)' : '',
    );
  });

  const width = Math.max(layout.width, LAYOUT.groupMinWidth);
  const diagram = svg(
    'svg',
    {
      viewBox: `0 0 ${width} ${Math.max(layout.height, 60)}`,
      role: 'group',
      'aria-label': label,
      class: 'block h-auto w-full',
      style: `min-width: ${Math.round(width * 0.62)}px`,
      // Clicking empty space clears the selection.
      on: onSelect ? { click: () => onSelect(null, null) } : {},
    },
    markers,
    groupElements,
    edgeElements,
    labelElements,
    nodeElements,
  );

  return el('div', { class: 'overflow-x-auto' }, diagram);
}

/** Small colour legend shown under diagrams. */
export function graphLegend(items) {
  const swatch = {
    highlight: 'bg-highlight-fill border-highlight',
    changed: 'bg-group-green-fill border-score-good',
    selected: 'bg-node border-focus',
  };
  return el(
    'ul',
    { class: 'mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted' },
    items.map(([kind, text]) =>
      el('li', { class: 'flex items-center gap-1.5' }, el('span', { class: `inline-block h-3 w-4 rounded border ${swatch[kind]}`, 'aria-hidden': 'true' }), text),
    ),
  );
}
