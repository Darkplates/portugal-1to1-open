import { ZONE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { contains, ringBounds } from '../ground/water-footprint.js';

// Approximate the STCP operating area across Porto, Matosinhos, Maia, Valongo,
// Gondomar and northern Vila Nova de Gaia. The shape is for traffic appearance.
const outline = Float64Array.from([
  [-8.71, 41.15], [-8.73, 41.26], [-8.67, 41.31], [-8.53, 41.30],
  [-8.45, 41.26], [-8.43, 41.16], [-8.48, 41.09], [-8.56, 41.07],
  [-8.66, 41.05], [-8.71, 41.06],
].flatMap(([lon, lat]) => project(ZONE.MAINLAND, lon, lat)));
const service = { ...ringBounds([outline]), rings: [outline] };

export function isStcpArea(zone, e, n) {
  return zone === ZONE.MAINLAND && contains(service, e, n);
}
