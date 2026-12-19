import { AREA } from '../../shared/enums.js';
import { lakesForTile } from './lake-mesh.js';
import { WATER_PROFILE } from './water-optics.js';

// Downstream vertices from the v7 ROAD.RIVER lines, simplified in PT-TM06.
// The width is an optical transition envelope. The streamed masks still own water coverage.
export const RIVER_REACHES = [
  { name: 'Ribeira', profile: WATER_PROFILE.DOURO, area: -3688750, way: 253600456, tidal: true, width: 215,
    line: [[-38912, 163487], [-39424, 163640], [-39936, 163535], [-40448, 163433], [-40960, 163652], [-41472, 163959]] },
  { name: 'Regua', profile: WATER_PROFILE.DOURO, area: -3688774, way: 322885512, width: 185,
    line: [[29884, 164864], [29109, 165376], [28672, 165688], [28160, 165835], [27648, 165580]] },
  { name: 'Coimbra', profile: WATER_PROFILE.MONDEGO, area: -19605559, way: 23252421, width: 170,
    line: [[-24771, 58368], [-25088, 59330], [-25114, 59392], [-25481, 59904], [-25600, 60029], [-26103, 60769]] },
  { name: 'Santarem', profile: WATER_PROFILE.TAGUS, area: -19797460, way: 23512564, width: 220,
    line: [[-45056, -47470], [-45730, -47616], [-46080, -47697], [-46561, -48128], [-46592, -48192], [-46670, -48640]] },
];

export const RIVER_SEGMENTS = Math.max(...RIVER_REACHES.map(reach => reach.line.length - 1));

export function sampleRiverLine(line, east, north) {
  let nearest = null;
  for (let i = 1; i < line.length; i++) {
    const [e, n] = line[i - 1], [endE, endN] = line[i];
    const de = endE - e, dn = endN - n, length = Math.hypot(de, dn);
    if (length === 0) continue;
    const t = Math.max(0, Math.min(1, ((east - e) * de + (north - n) * dn) / length ** 2));
    const distance = Math.hypot(east - e - t * de, north - n - t * dn);
    if (!nearest || distance < nearest.distance) nearest = { distance, east: de / length, north: dn / length };
  }
  return nearest;
}

export function riverReachForView(zone, east, north) {
  if (zone !== 0 || !Number.isFinite(east + north)) return null;
  let nearest = null, range = Infinity;
  for (const reach of RIVER_REACHES) {
    const { distance } = sampleRiverLine(reach.line, east, north);
    if (distance < reach.width + 370 && distance < range) {
      range = distance;
      nearest = reach;
    }
  }
  return nearest;
}

export function riverPlanes(tile) {
  if (tile.zone !== 0) return undefined;
  let planes;
  for (const lake of lakesForTile(tile)) {
    const reach = RIVER_REACHES.find(candidate => !candidate.tidal && lake.ids.includes(candidate.area));
    if (reach) (planes ??= {})[reach.name] = lake.height;
  }
  if (tile.level !== 0) return planes;
  for (const area of tile.areas ?? []) {
    if (area.cls !== AREA.WATER || !Number.isFinite(area.z)) continue;
    const reach = RIVER_REACHES.find(candidate => !candidate.tidal && candidate.area === area.id);
    if (reach) (planes ??= {})[reach.name] ??= area.z;
  }
  return planes;
}
