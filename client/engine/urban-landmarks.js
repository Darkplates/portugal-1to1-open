import { project } from '../../shared/geo.js';
import { urbanCentresForTile, urbanInfillOrigin } from '../buildings/urban-infill.js';
import { LANDMARKS, getLandmarkParts } from '../landmarks/centro/index.js';

// Centro publishes surveyed horizontal contours in model coordinates.
const surveyed = LANDMARKS.filter(entry => entry.mode === 'replace').map(entry => ({
  ...entry, anchor: project(0, entry.lon, entry.lat),
}));

export function urbanLandmarkFootprints(tile, requests, landmarkIds) {
  const known = new Set(landmarkIds);
  const { size, originX, originY } = tile;
  const footprints = [];
  for (const { id, anchor: [e, n], radius, rotationDeg } of surveyed) {
    if (!known.has(id) || !requests.some(({ x, y }) =>
      e >= x * size - radius && e <= (x + 1) * size + radius &&
      n >= y * size - radius && n <= (y + 1) * size + radius)) continue;
    const angle = (rotationDeg ?? 0) * Math.PI / 180;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const local = points => points.flatMap(([x, z]) => [
      e + x * cos - z * sin - originX, n - x * sin - z * cos - originY,
    ]);
    for (const part of getLandmarkParts(id) ?? []) {
      const rings = part.rings ?? (part.type === 'b' ? part.points : undefined);
      if (part.role === 'reference' || !rings?.[0]?.length) continue;
      const [ring, ...holes] = rings.map(local);
      footprints.push({ ring, holes });
    }
  }
  return footprints;
}

export function canShareUrbanLandmarks(tile, neighbours, requests, landmarkIds) {
  const owners = [tile, ...neighbours].filter(urbanCentresForTile);
  const centres = new Set(owners.flatMap(urbanCentresForTile));
  const origins = [...centres].map(urbanInfillOrigin);
  const absolute = urbanLandmarkFootprints({ ...tile, originX: 0, originY: 0 }, requests, landmarkIds);
  // Match the exact two additions in the per-owner planner. The survey is
  // double precision and rebasing across a tile edge can round differently.
  return absolute.every(({ ring, holes }) => [ring, ...holes].every(boundary => boundary.every((p, i) => {
    const axis = i % 2, base = axis ? tile.originY : tile.originX;
    return owners.every(owner => {
      const local = axis ? owner.originY : owner.originX;
      return origins.every(origin => (p - base) + (base - origin[axis]) === (p - local) + (local - origin[axis]));
    });
  })));
}
