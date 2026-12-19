import { SpatialBins, clamp, indexRingRows, smooth } from './spatial.js';

const BLEND = 24;
export const WET_MARGIN = 48;
const END_MARGIN = 8;
const waterKey = (zone, id) => `${zone}/${id}`;

export function indexWaterShapes(waters = []) {
  const index = new Map(waters.map(({ zone, id, rings }) => [waterKey(zone, id), indexRingRows(rings)]));
  return (zone, id, x, y) => index.get(waterKey(zone, id))?.(x, y);
}

export function indexSegment(index, zone, segment, margin) {
  const { x, y, ux, uy, span } = segment;
  const endX = x + ux * span, endY = y + uy * span;
  index.add(zone, segment, Math.min(x, endX) - margin, Math.min(y, endY) - margin,
    Math.max(x, endX) + margin, Math.max(y, endY) + margin);
}

export function* segments(points, closed = false, maxSpan = 64) {
  for (let i = 1; i < points.length + Number(closed); i++) {
    const [x, y] = points[i - 1];
    const [endX, endY] = points[i % points.length];
    const dx = endX - x, dy = endY - y;
    const length = Math.hypot(dx, dy);
    if (!Number.isFinite(length) || length < 0.01) continue;
    const count = Math.ceil(length / maxSpan);
    const ux = dx / length, uy = dy / length, span = length / count;
    for (let k = 0; k < count; k++) yield { x: x + k * span * ux, y: y + k * span * uy, ux, uy, span };
  }
}

export function indexWaterfront(profiles) {
  const index = new SpatialBins();
  for (const piece of profiles) {
    const { zone, x, y, ux, uy, span, width, level, height, wetWidth, edgeHeight } = piece;
    if (!Number.isInteger(zone) || zone < 0 || zone > 4 ||
        ![x, y, ux, uy, span, width, level, height].every(Number.isFinite) ||
        Math.abs(Math.hypot(ux, uy) - 1) > 1e-6 || span <= 0 || span > 16 || width <= 0 || width > 64 ||
        wetWidth !== undefined && (!Number.isFinite(wetWidth) || wetWidth <= 0 || wetWidth > WET_MARGIN) ||
        edgeHeight !== undefined && (!Number.isFinite(edgeHeight) || edgeHeight < level || edgeHeight > height)) {
      throw new Error(`Invalid terrain waterfront profile in zone ${zone} at (${x}, ${y}), span ${span}, width ${width}`);
    }
    indexSegment(index, piece.zone, piece, Math.max(width + BLEND, wetWidth ?? WET_MARGIN) + END_MARGIN);
  }
  return index;
}

/** Find the mapped edge and a one-sided target, with no interpolation across the edge. */
export function waterfrontTarget(pieces, x, y, mappedWater) {
  let waterId, inside;
  let bestDistance = Infinity;
  let target;
  for (const piece of pieces) {
    const dx = x - piece.x, dy = y - piece.y;
    const along = dx * piece.ux + dy * piece.uy;
    let cross = dy * piece.ux - dx * piece.uy;
    const wetWidth = piece.wetWidth ?? WET_MARGIN;
    if (cross <= -wetWidth || cross >= piece.width + BLEND) continue;
    // Keep higher ground belonging to another shore outside a short segment's end.
    const end = Math.abs(along - clamp(along, 0, piece.span));
    if (end >= END_MARGIN) continue;
    const distance = cross * cross + end * end;
    if (distance >= bestDistance) continue;
    if (mappedWater && piece.waterId !== undefined) {
      if (waterId !== piece.waterId) {
        waterId = piece.waterId;
        inside = mappedWater(piece.zone, waterId, x, y);
      }
      if (inside === false && cross < 0) continue;
      if (inside === true && cross >= 0) {
        // A tangent beyond a corner can point at the water on its nominal
        // land side. It may only fill the small endpoint gap.
        if (end === 0 || distance >= END_MARGIN ** 2) continue;
        cross = -Math.sqrt(distance);
      }
    }
    const weight = smooth(1 - end / END_MARGIN) * (cross < 0
      ? smooth((wetWidth + cross) / Math.min(24, wetWidth / 2))
      : smooth(1 - (cross - piece.width) / BLEND));
    const height = cross < 0 ? piece.level : piece.edgeHeight === undefined ? piece.height :
      piece.edgeHeight + (piece.height - piece.edgeHeight) * clamp(cross / piece.width, 0, 1);
    bestDistance = distance;
    target = { height, weight, wetSide: cross < 0, capWet: piece.wetWidth !== undefined };
  }
  return target;
}

export function applyWaterfront(target, height) {
  if (!target || !Number.isFinite(height)) return height;
  return height + (target.height - height) * target.weight;
}

/** Match a clipped water fragment to levels measured on its own mapped shore. */
export function waterfrontWaterLevel(index, zone, waterId, ring) {
  if (!Number.isSafeInteger(waterId)) return undefined;
  const sections = new Set();
  for (const [x, y] of ring) {
    for (const piece of index.near(zone, x, y)) {
      if (piece.waterId !== waterId) continue;
      const dx = x - piece.x, dy = y - piece.y;
      const along = clamp(dx * piece.ux + dy * piece.uy, 0, piece.span);
      if (Math.hypot(dx - along * piece.ux, dy - along * piece.uy) <= 24) sections.add(piece);
    }
  }
  const levels = [...sections].map(piece => piece.level).sort((a, b) => a - b);
  return levels[Math.floor((levels.length - 1) / 2)];
}
