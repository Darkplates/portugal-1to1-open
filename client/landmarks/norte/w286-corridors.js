import { project } from '../../../shared/geo.js';
import { RF } from '../../../shared/enums.js';
import { W286_PLANS } from './w286-plans.js';
import { aroucaDeckPoint, AROUCA_DECK_WIDTH } from './w286-structures.js';

const bridge = W286_PLANS['ponte-516-arouca'];
const rail = W286_PLANS['elevador-do-bom-jesus'];
const bridgeIds = new Set(bridge.lineIds), railIds = new Set(rail.lineIds);
const roadKeys = new Set(['gnd.dirt', 'gnd.kerb', 'gnd.rail', 'gnd.asphalt', 'gnd.sett', 'gnd.calcada']);
const railKeys = new Set(['gnd.dirt', 'gnd.kerb', 'gnd.rail']);
const [anchorE, anchorN] = project(0, bridge.lon, bridge.lat);
const angle = bridge.rotationDeg * Math.PI / 180;
const c = Math.cos(angle), s = Math.sin(angle);
const size = bridge.ends[1][0] - bridge.ends[0][0];

export function isCorridorSurface(key) {
  return roadKeys.has(key);
}

function bridgeFraction(tile, x, n) {
  const e = tile.originX + x - anchorE, north = tile.originY + n - anchorN;
  return Math.max(0, Math.min(1, (e * c - north * s - bridge.ends[0][0]) / size));
}

export function surveyedCorridors(tile) {
  if (tile.zone !== 0 || !tile.roads?.length) return;
  let corridors, decks;
  for (const { id, pts, z, width, flags } of tile.roads) {
    const suspended = bridgeIds.has(id);
    if ((!suspended && !railIds.has(id)) || !z || pts?.length !== 2 * z.length || z.length < 2) continue;
    if (flags & RF.TUNNEL) continue;
    (corridors ??= []).push({ suspended, pts, z, half: suspended ? width / 2 + .20 : width / 2 + .57 });
    if (suspended) {
      (decks ??= []).push({ pts, width: AROUCA_DECK_WIDTH, drive: false,
        z: Float32Array.from(z, (_, i) =>
          bridge.groundM + aroucaDeckPoint(bridge, bridgeFraction(tile, pts[2 * i], pts[2 * i + 1]))[1]) });
    }
  }
  if (corridors) return { corridors, decks };
}

/** Match surveyed road fragments before removing triangles from the live index. */
export function createCorridorMask(corridors) {
  const buckets = new Map(), step = 8;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let hasBridge = false, hasRail = false;
  for (const { suspended, pts, z, half } of corridors) {
    if (suspended) hasBridge = true;
    else hasRail = true;
    // Ground's railway formation shares gnd.kerb with unrelated pavements.
    // Include the upper station's 4.47 m extremity in the broad phase only.
    // Ground adds .48 m to the half gauge and 1.39 m for the outer
    // drain. The survey already includes .57 m. Allow .03 m for bends.
    const formation = half + .48 + 1.39 - .57 + .03;
    const reach = suspended ? half : Math.max(formation, 4.5);
    const half2 = half ** 2;
    for (let j = 1; j < z.length; j++) {
      const x = pts[2 * j - 2], y = pts[2 * j - 1], bx = pts[2 * j], by = pts[2 * j + 1];
      const dx = bx - x, dy = by - y, length2 = dx * dx + dy * dy;
      if (length2 < 1e-8) continue;
      const left = Math.min(x, bx) - reach, right = Math.max(x, bx) + reach;
      const south = Math.min(y, by) - reach, north = Math.max(y, by) + reach;
      minX = Math.min(minX, left);
      maxX = Math.max(maxX, right);
      minY = Math.min(minY, south);
      maxY = Math.max(maxY, north);
      const segment = { suspended, x, y, dx, dy, invLength2: 1 / length2, left, right, south, north, half2, formation2: formation ** 2,
        grade: z[j - 1], rise: z[j] - z[j - 1] };
      for (let col = Math.floor(left / step), last = Math.floor(right / step); col <= last; col++) {
        if (!buckets.has(col)) buckets.set(col, []);
        buckets.get(col).push(segment);
      }
    }
  }
  const first = Math.floor(minX / step), last = Math.floor(maxX / step);
  const columns = buckets.size && Array.from({ length: last - first + 1 }, (_, i) => buckets.get(first + i));
  return (meshKey, positions, indices, bounds, styles) => {
    const railMesh = hasRail && railKeys.has(meshKey);
    const bridgeMesh = hasBridge && meshKey !== 'gnd.rail', supports = meshKey === 'gnd.kerb';
    if (!columns || !railMesh && !bridgeMesh) return indices;
    if (bounds && (bounds.max.x < minX || bounds.min.x > maxX || -bounds.min.z < minY || -bounds.max.z > maxY)) return indices;
    let covered;
    for (let i = 0; i < positions.length; i += 3) {
      const px = positions[i], py = -positions[i + 2];
      if (py < minY || py > maxY || px < minX || px > maxX) continue;
      const candidates = columns[Math.floor(px / step) - first];
      if (!candidates) continue;
      const height = positions[i + 1];
      // client/ground/railway.js uses 26-28 for shoulders/drainage and
      // 29-33 for platforms. Crossings and ordinary kerbs keep the old width.
      const style = railMesh && supports && styles ? styles[i / 3] : 0;
      const shoulder = style >= 26 && style <= 28, platform = style >= 29 && style <= 33;
      for (const segment of candidates) {
        const { suspended, x, y, dx, dy, invLength2, left, right, south, north, half2, grade, rise } = segment;
        if (!(suspended ? bridgeMesh : railMesh) || px < left || px > right || py < south || py > north) continue;
        const ax = px - x, ay = py - y, t = Math.max(0, Math.min(1, (ax * dx + ay * dy) * invLength2));
        const limit2 = suspended ? half2 : shoulder ? segment.formation2 : platform ? Math.max(half2,4.5 ** 2) : half2;
        if ((ax - t * dx) ** 2 + (ay - t * dy) ** 2 > limit2) continue;
        const deck = grade + t * rise;
        if (height > deck + 1.1 || (height < deck - .8 && !(suspended && supports))) continue;
        (covered ??= new Uint8Array(positions.length / 3))[i / 3] = 1;
        break;
      }
    }
    if (!covered) return indices;
    // Copy whole retained runs, avoiding boxed indices and per-triangle
    // writes to the replacement buffer on a mostly unclaimed road mesh.
    const runs = [];
    let start = 0, retained = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i], b = indices[i + 1], c = indices[i + 2];
      if (!(covered[a] && covered[b] && covered[c])) continue;
      if (start < i) {
        runs.push(start, i);
        retained += i - start;
      }
      start = i + 3;
    }
    if (!start) return indices;
    const kept = new indices.constructor(retained + indices.length - start);
    let to = 0;
    for (let i = 0; i < runs.length; i += 2) {
      const from = runs[i], end = runs[i + 1];
      kept.set(indices.subarray(from, end), to);
      to += end - from;
    }
    if (start < indices.length) kept.set(indices.subarray(start), to);
    return kept;
  };
}
