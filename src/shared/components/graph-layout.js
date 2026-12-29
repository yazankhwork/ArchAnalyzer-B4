/**
 * Positions for the architecture diagram (pure function, no DOM).
 *
 * A deliberately simple, predictable layout, not an automatic graph layout
 * engine:
 * - Ordinary logical components are placed left to right, `columns` per row;
 *   shared logical components go on a row of their own underneath.
 * - Inside a logical component, members are placed in rows:
 *     1. members that use another member of the same group,
 *     2. members that are used by another member of the same group,
 *     3. members with no relationship inside the group.
 *   For the Online Store this reproduces the approved wireframes
 *   (Login/Register above UserService, CartValidator below).
 * - Components listed in `placeLast` (for example a component moved by the
 *   simulation) get their own row at the bottom of their group.
 * - A short bottom row (unconnected or "last" components) is pushed to the
 *   outer side of its group, so arrows towards a shared group in the middle
 *   do not run behind it.
 */
export const LAYOUT = Object.freeze({
  nodeWidth: 136,
  nodeHeight: 34,
  nodeGapX: 22,
  rowGapY: 34,
  groupPadX: 16,
  groupPadTop: 38,
  groupPadBottom: 18,
  groupMinWidth: 220,
  emptyGroupHeight: 96,
  groupGapX: 44,
  groupGapY: 56,
  margin: 8,
});

function memberRows(architecture, groupId, maxPerRow, placeLast) {
  const all = architecture.components.filter((c) => c.groupId === groupId);
  const last = all.filter((c) => placeLast.has(c.id)).map((c) => c.id);
  const members = all.filter((c) => !placeLast.has(c.id));
  const memberIds = new Set(members.map((c) => c.id));
  const internal = architecture.dependencies.filter((d) => memberIds.has(d.sourceId) && memberIds.has(d.targetId));
  const usesMember = new Set(internal.map((d) => d.sourceId));
  const usedByMember = new Set(internal.map((d) => d.targetId));

  const ranks = [[], [], []];
  for (const member of members) {
    if (usedByMember.has(member.id)) ranks[1].push(member.id);
    else if (usesMember.has(member.id)) ranks[0].push(member.id);
    else ranks[2].push(member.id);
  }

  // Each row: { ids, side } where side rows may be aligned to the outer edge.
  const rows = [];
  ranks.forEach((rank, index) => {
    for (let i = 0; i < rank.length; i += maxPerRow) rows.push({ ids: rank.slice(i, i + maxPerRow), side: index === 2 });
  });
  for (let i = 0; i < last.length; i += maxPerRow) rows.push({ ids: last.slice(i, i + maxPerRow), side: true });
  return rows;
}

/**
 * @param {object} architecture
 * @param {{columns?: number, maxPerRow?: number}} [options]
 * @returns {{width: number, height: number,
 *            groups: Record<string, {x: number, y: number, width: number, height: number}>,
 *            nodes: Record<string, {x: number, y: number, width: number, height: number}>}}
 */
export function computeGraphLayout(architecture, { columns = 2, maxPerRow = 3, placeLast = [] } = {}) {
  const L = LAYOUT;
  const lastSet = new Set(placeLast);
  const sized = architecture.groups.map((group) => {
    const rows = memberRows(architecture, group.id, maxPerRow, lastSet);
    const widest = Math.max(1, ...rows.map((row) => row.ids.length));
    const width = Math.max(L.groupMinWidth, widest * L.nodeWidth + (widest - 1) * L.nodeGapX + 2 * L.groupPadX);
    const height = rows.length
      ? L.groupPadTop + rows.length * L.nodeHeight + (rows.length - 1) * L.rowGapY + L.groupPadBottom
      : L.emptyGroupHeight;
    return { group, rows, width, height };
  });

  // Rows of groups: ordinary groups first (columns per row), then shared ones.
  const groupRows = [];
  const ordinary = sized.filter((s) => !s.group.isShared);
  const shared = sized.filter((s) => s.group.isShared);
  for (let i = 0; i < ordinary.length; i += columns) groupRows.push(ordinary.slice(i, i + columns));
  for (let i = 0; i < shared.length; i += columns) groupRows.push(shared.slice(i, i + columns));

  const rowWidth = (row) => row.reduce((sum, s) => sum + s.width, 0) + (row.length - 1) * L.groupGapX;
  const contentWidth = Math.max(0, ...groupRows.map(rowWidth));

  const groups = {};
  const nodes = {};
  let y = L.margin;
  for (const row of groupRows) {
    const rowHeight = Math.max(...row.map((s) => s.height));
    let x = L.margin + (contentWidth - rowWidth(row)) / 2;
    row.forEach((s, groupIndex) => {
      groups[s.group.id] = { x, y, width: s.width, height: rowHeight };
      // Outer side: left for the first group of a row, right for the last.
      const outer = row.length < 2 ? 'center' : groupIndex === 0 ? 'left' : groupIndex === row.length - 1 ? 'right' : 'center';
      const fullWidth = Math.max(...s.rows.map((r) => r.ids.length));
      s.rows.forEach(({ ids: memberIds, side }, rowIndex) => {
        const used = memberIds.length * L.nodeWidth + (memberIds.length - 1) * L.nodeGapX;
        let nodeX = x + (s.width - used) / 2;
        if (side && memberIds.length < fullWidth && outer === 'left') nodeX = x + L.groupPadX;
        if (side && memberIds.length < fullWidth && outer === 'right') nodeX = x + s.width - L.groupPadX - used;
        const nodeY = y + L.groupPadTop + rowIndex * (L.nodeHeight + L.rowGapY);
        for (const id of memberIds) {
          nodes[id] = { x: nodeX, y: nodeY, width: L.nodeWidth, height: L.nodeHeight };
          nodeX += L.nodeWidth + L.nodeGapX;
        }
      });
      x += s.width + L.groupGapX;
    });
    y += rowHeight + L.groupGapY;
  }

  const height = groupRows.length ? y - L.groupGapY + L.margin : 0;
  return { width: contentWidth + 2 * L.margin, height, groups, nodes };
}

/**
 * Start and end points of an arrow between two boxes: the line between their
 * centres, cut where it leaves each box. `offset` shifts the line sideways so
 * that two opposite arrows between the same boxes do not overlap.
 */
export function edgePoints(from, to, offset = 0) {
  const fx = from.x + from.width / 2;
  const fy = from.y + from.height / 2;
  const tx = to.x + to.width / 2;
  const ty = to.y + to.height / 2;
  const dx = tx - fx;
  const dy = ty - fy;
  const length = Math.hypot(dx, dy) || 1;
  const ox = (-dy / length) * offset;
  const oy = (dx / length) * offset;

  const cut = (box) => {
    const tX = dx === 0 ? Infinity : box.width / 2 / Math.abs(dx);
    const tY = dy === 0 ? Infinity : box.height / 2 / Math.abs(dy);
    return Math.min(tX, tY);
  };
  const ts = cut(from);
  const te = cut(to);
  return {
    x1: fx + dx * ts + ox,
    y1: fy + dy * ts + oy,
    x2: tx - dx * te + ox,
    y2: ty - dy * te + oy,
  };
}
