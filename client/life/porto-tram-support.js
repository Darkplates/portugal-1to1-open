import { SURFACE_KEY } from '../ground/styles.js';
import { laneSurface } from './lane-surface.js';

const STREET_BEDS = new Set(['gnd.asphalt', ...Object.values(SURFACE_KEY)]);

export function portoTramSurface(payload) {
  // Embedded tram ballast has no pedestrian lane ranges of its own.
  return laneSurface(payload, undefined, mesh => STREET_BEDS.has(mesh.key) ? [0, mesh.indices.length] : undefined);
}

// The rendered rail head is 8 mm above its street bed. LifeModels applies
// a 67 mm carriage offset, so use the pavement datum adjusted by the difference.
const TRAM_MODEL_OFFSET = .059;
const MAX_ADJUSTMENT = 1.4;

export function alignPortoTram(pose, surface) {
  if (!surface) return;
  const { at } = pose, { e, n, h, de, dn } = at;
  const bed = surface(e, n, NaN);
  if (!Number.isFinite(bed) || Math.abs(bed - h) > MAX_ADJUSTMENT) return;
  at.h = bed - TRAM_MODEL_OFFSET;

  const ahead = surface(e + de * 2, n + dn * 2, NaN);
  const behind = surface(e - de * 2, n - dn * 2, NaN);
  if (Number.isFinite(ahead + behind) && Math.abs(ahead - behind) <= 1.4) {
    pose.grade = Math.atan((ahead - behind) / 4);
  }
}
