// An eye-height camera sees pavement in the first few metres. Keep 20 m in
// the detailed part of the near map, with room for its transition to map 2.
const STREET_SPLIT = 22;
const STREET_FADE = 20;
const STREET_EYE_LIMIT = 4;

export function streetShadowSlices(slices, halfDiagonal) {
  const [first, second] = slices;
  if (!second || first.end <= STREET_SPLIT || first.start >= STREET_FADE ||
      first.resolution < 2048) return slices;
  const fade = STREET_FADE;
  // The old sphere is usually much wider than it needs to be at its near
  // end. Only move the transition if that existing map covers the new overlap
  // after centre snapping. This also handles narrow and cropped views.
  const overlap = Math.hypot(fade - second.offset, fade * halfDiagonal);
  const snapMargin = second.texel * Math.SQRT1_2;
  if (overlap + snapMargin + 1 > second.radius) return slices;
  return [{ ...first, end: STREET_SPLIT, fade }, { ...second, start: STREET_SPLIT }, ...slices.slice(2)];
}

// Each projected axis is a light-plane unit vector in view coordinates.
// The extrema over the frustum occur among the corners of its two end planes.
function projectedSpan(axis, start, end, halfWidth, halfHeight) {
  const side = Math.abs(axis.x) * halfWidth + Math.abs(axis.y) * halfHeight;
  const a = -axis.z - side, b = -axis.z + side;
  return [Math.min(a * start, a * end), Math.max(b * start, b * end)];
}

export function fitStreetShadow(slice, halfWidth, halfHeight, right, up) {
  const [left, rightEdge] = projectedSpan(right, slice.start, slice.end, halfWidth, halfHeight);
  const [bottom, top] = projectedSpan(up, slice.start, slice.end, halfWidth, halfHeight);
  const width = Math.max(rightEdge - left, top - bottom);
  // Up to 1.5 texels for the tent footprint and 0.5 for snapping on each side.
  // Quantize the span in metres so small rotations need fewer scale changes.
  const span = Math.ceil(width / (1 - 4 / slice.resolution));
  return {
    radius: span / 2,
    texel: span / slice.resolution,
    rightOffset: (rightEdge + left) / 2,
    upOffset: (top + bottom) / 2,
  };
}

export function isStreetShadowHeight(height, ground) {
  return Number.isFinite(ground) && height >= ground && height <= ground + STREET_EYE_LIMIT;
}
