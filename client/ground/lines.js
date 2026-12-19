function polylinePoint(x, y, h, distance, workspace) {
  if (!workspace) return { x, y, h, distance, left: 1, right: 1 };
  const index = workspace.pointCount++;
  const point = workspace.points[index] ??= {};
  point.x = x; point.y = y; point.h = h; point.distance = distance;
  point.left = point.right = 1;
  point.dx = point.dy = point.length = point.bevel = point.reversal = undefined;
  return point;
}

// Left and right offsets are independent at a bevel. Adjacent spans share the
// same inner corner, so no triangle crosses the inner wedge of the join.
export function offsetPolyline(pts, z, maxOffset, workspace) {
  if (maxOffset === 0) workspace = undefined;
  const points = [];
  let distance = 0;
  for (let i = 0; i + 1 < (pts?.length ?? 0); i += 2) {
    const x = pts[i];
    const y = pts[i + 1];
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const h = Number.isFinite(z?.[i / 2]) ? z[i / 2] : 0;
    if (!points.length) {
      points.push(polylinePoint(x, y, h, distance, workspace));
      continue;
    }
    const from = points[points.length - 1];
    const dx = x - from.x;
    const dy = y - from.y;
    const length = Math.sqrt(dx * dx + dy * dy);
    if (length < 0.0001) continue;
    from.dx = dx / length;
    from.dy = dy / length;
    from.length = length;
    distance += length;
    points.push(polylinePoint(x, y, h, distance, workspace));
  }
  if (points.length < 2) return { points: [], sections: [], length: 0 };
  for (let i = 1; i < points.length - 1; i++) {
    const before = points[i - 1];
    const after = points[i];
    const dot = before.dx * after.dx + before.dy * after.dy;
    const turn = before.dx * after.dy - before.dy * after.dx;
    const setback = Math.abs(turn / Math.max(1e-12, 1 + dot));
    const limit = 0.45 * Math.min(before.length, after.length);
    after.bevel = 2 / Math.max(1e-12, 1 + dot) > 2.5 ** 2 || maxOffset * setback > limit;
    after.reversal = dot <= -0.999999;
    const inner = after.reversal ? 0 : Math.min(1, limit / Math.max(1e-12, maxOffset * setback));
    const side = turn > 0 ? 'left' : 'right';
    if (inner < 1) {
      // Narrow the incoming and outgoing inside bands as well. A full-width
      // sidewalk joined abruptly to a very short inside miter can fold over.
      before[side] = Math.min(before[side], inner);
      after[side] = Math.min(after[side], inner);
      points[i + 1][side] = Math.min(points[i + 1][side], inner);
    }
  }
  if (maxOffset === 0) {
    // Centreline consumers such as lamp siting only walk the points.
    // Build the bevel sections if a caller actually asks for the offset.
    let sections;
    return { points, get sections() { return sections ??= offsetSections(points); }, length: distance };
  }
  return { points, sections: offsetSections(points, workspace), length: distance };
}

function addSection(sections, workspace, point, lx, ly, rx = lx, ry = ly) {
  if (!workspace) {
    sections.push({
      x: point.x, y: point.y, h: point.h, distance: point.distance,
      lx: lx * point.left, ly: ly * point.left, rx: rx * point.right, ry: ry * point.right,
    });
    return;
  }
  const index = workspace.sectionCount++;
  const section = workspace.sections[index] ??= {};
  section.x = point.x; section.y = point.y; section.h = point.h; section.distance = point.distance;
  section.lx = lx * point.left; section.ly = ly * point.left;
  section.rx = rx * point.right; section.ry = ry * point.right;
  // Lane junctions must only see drape decisions from the current way.
  section.canDrape = section.canDrapeFromPrevious = undefined;
  section.drape = section.paving = section.pavingIndex = section.pavingHalf = undefined;
  sections.push(section);
}

function offsetSections(points, workspace) {
  const sections = [];
  addSection(sections, workspace, points[0], -points[0].dy, points[0].dx);
  for (let i = 1; i < points.length - 1; i++) {
    const before = points[i - 1];
    const after = points[i];
    const dot = before.dx * after.dx + before.dy * after.dy;
    const turn = before.dx * after.dy - before.dy * after.dx;
    const nx = -before.dy;
    const ny = before.dx;
    const ox = -after.dy;
    const oy = after.dx;
    const scale = 1 / Math.max(1e-12, 1 + dot);
    const mx = (nx + ox) * scale;
    const my = (ny + oy) * scale;
    if (!after.bevel) {
      addSection(sections, workspace, after, mx, my);
      continue;
    }
    if (after.reversal) {
      addSection(sections, workspace, after, 0, 0);
    } else if (turn > 0) {
      addSection(sections, workspace, after, mx, my, nx, ny);
      addSection(sections, workspace, after, mx, my, ox, oy);
    } else {
      addSection(sections, workspace, after, nx, ny, mx, my);
      addSection(sections, workspace, after, ox, oy, mx, my);
    }
  }
  const before = points.at(-2);
  addSection(sections, workspace, points.at(-1), -before.dy, before.dx);
  return sections;
}

export function lateralX(section, offset) {
  return section.x + offset * (offset >= 0 ? section.lx : section.rx);
}

export function lateralY(section, offset) {
  return section.y + offset * (offset >= 0 ? section.ly : section.ry);
}

export function pointAlong(path, distance, index) {
  while (index + 2 < path.points.length && path.points[index + 1].distance < distance) index++;
  const a = path.points[index];
  const b = path.points[index + 1];
  const d = distance - a.distance;
  return {
    x: a.x + a.dx * d, y: a.y + a.dy * d, h: a.h + (b.h - a.h) * d / a.length,
    dx: a.dx, dy: a.dy, index,
  };
}
