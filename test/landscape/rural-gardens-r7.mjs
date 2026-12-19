// Historical fixture for the earlier rural captures.
import { AREA, LC, ROAD } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { rasterRings } from '../../client/ground/urban-cover.js';
import { COVER } from '../../client/landscape/biomes.js';

// Density per free 4 m cell. Cristal already has an extensive point inventory.
const gardens = new Map([
  ['Jardim da Estrela', 9], ['Jardim Gulbenkian', 11],
  ['Jardins do Palácio de Cristal', 2], ['Parque de Serralves', 15],
  ['Jardim Botânico da Universidade de Coimbra', 16],
]);
const LAWN = 240, TREE = 241, BORDER = 242;
export function isGarden(mask, i) {
  return mask[i] === LC.PARK && mask[i + 1] === COVER.GRASS && mask[i + 2] >= LAWN;
}

// Use the otherwise idle grass angle channel for the planting prescription.
// The phase byte holds the tangent of a nearby walk for flower drifts.
export function markGardens(tile, mask, side, blocked) {
  const parks = tile.areas?.filter(a => a.cls === AREA.PARK && gardens.has(a.name));
  if (!parks?.length) return false;
  const density = new Uint8Array(side * side), beds = new Uint8Array(side * side);
  const step = tile.size / side;
  // Some nested woods retain the parent LC.PARK in the baked raster.
  const woods = new Uint8Array(density.length);
  for (const a of parks) rasterRings(a.rings, density, side, step, gardens.get(a.name));
  for (const a of tile.areas) {
    if (a.cls === AREA.GARDEN) rasterRings(a.rings, beds, side, step, 1);
    else if (a.cls === AREA.FOREST) rasterRings(a.rings, woods, side, step, 1);
    else if (a.cls !== AREA.PARK && a.cls !== AREA.GRASS) rasterRings(a.rings, density, side, step, 0);
  }
  const tangent = new Uint8Array(side * side);
  // Keep the entire jittered planting footprint off the water, including
  // narrow coves missed by the cell-centre polygon raster.
  for (const a of tile.areas) if (a.cls === AREA.WATER || a.cls === AREA.SWIMMING_POOL)
    for (const ring of a.rings) margin(ring, 0, true);
  for (const { cls, pts, width } of tile.roads ?? [])
    if (cls >= ROAD.PEDESTRIAN && cls <= ROAD.STEPS) margin(pts, (width || 2) / 2, false);
  function margin(pts, edge, shore) {
    const reach = shore ? 3 : edge + 6;
    for (let i = 2; i < pts.length; i += 2) {
      const x = pts[i-2], y = pts[i-1], dx = pts[i]-x, dy = pts[i+1]-y;
      const len2 = dx*dx + dy*dy;
      if (!len2) continue;
      const lo = a => Math.max(0, Math.floor((a-reach)/step));
      const hi = a => Math.min(side-1, Math.floor((a+reach)/step));
      const yaw = Math.round(Math.atan2(dy, dx) * 128 / Math.PI);
      for (let r = lo(Math.min(y,y+dy)); r <= hi(Math.max(y,y+dy)); r++) {
        for (let c = lo(Math.min(x,x+dx)); c <= hi(Math.max(x,x+dx)); c++) {
          const k = r*side+c;
          if (!density[k]) continue;
          const u = (c+.5)*step-x, v = (r+.5)*step-y;
          const t = Math.max(0, Math.min(1, (u*dx+v*dy)/len2));
          const d = Math.hypot(u-t*dx, v-t*dy);
          if (d <= edge+2 || shore && d <= reach) beds[k] = 3;
          else if (d <= reach) { beds[k] ||= 2; tangent[k] = yaw; }
        }
      }
    }
  }
  let active = false;
  for (let k = 0; k < density.length; k++) {
    if (!density[k] || mask[4*k] !== LC.PARK) continue;
    const x = tile.originX + k%side*step, y = tile.originY + Math.floor(k/side)*step;
    const roll = hash32(x, y, 357) % 100;
    const patch = hash32(Math.floor(x/20), Math.floor(y/20));
    let type = LAWN;
    if (!blocked[k] && beds[k] !== 3) {
      if (woods[k]) {
        if (roll < 20) type = TREE;
      } else if (beds[k] && roll < (beds[k] === 1 ? 48 : 24)) type = BORDER + patch%3;
      else if (roll >= 100 - density[k] * (patch%4 === 0 ? .2 : 1.25)) type = TREE;
    }
    mask[4*k+1] = COVER.GRASS;
    mask[4*k+2] = type;
    mask[4*k+3] = tangent[k];
    active = true;
  }
  return active;
}

// Expand once on tile admission. Reuse the normal High/Low scatter selection,
// mesh batches and LODs without sending additional worker instance buffers.
export function gardenEntry(data, terrain, model, limit, stride) {
  const { side, mask, size, originX, originY } = data, step = size / side;
  const sample = terrainSampler({ ...data, terrain });
  const sites = [], batches = new Map();
  let room = Math.min(540, limit - data.groups.reduce((n,g) => n + g.values.length / stride, 0));
  for (let k = 0; k < side*side; k++) {
    if (!isGarden(mask, 4*k) || mask[4*k+2] === LAWN) continue;
    const x = (k%side+.5)*step, y = (Math.floor(k/side)+.5)*step;
    sites.push({ x, y, k, seed: hash32(originX+x, originY+y) });
  }
  for (const { x, y, k, seed } of sites.sort((a,b) => a.seed-b.seed)) {
    if (room <= 0) break;
    const type = mask[4*k+2], v = hash32(seed, 1)/4294967296;
    function put(m, u, w, yaw, width, height, depth, variant) {
      if (!batches.has(m)) batches.set(m, []);
      batches.get(m).push(u, sample(u,w), -w, yaw, width, height, depth, variant, v, 0);
      room--;
    }
    if (type >= BORDER) {
      const yaw = mask[4*k+3]*Math.PI/128;
      put(model.SCRUB, x, y, yaw, 3.2 + .75*v, .85+.35*v, 1.85, 45+type-BORDER);
    } else {
      const form = hash32(seed, 2)%10;
      const m = form < 2 ? model.CYPRESS : form < 4 ? model.PINE : form < 7 ? model.OAK : model.TALL_TREE;
      const width = (m === model.CYPRESS ? 2 : 5) * (.85 + .8*v);
      const height = (m === model.OAK ? 6 : 10) * (.76 + .74*v);
      put(m, x+(seed%101-50)*.024, y+((seed>>>12)%101-50)*.024, 6.28*v,
        width, height, width*.93, 45+form%5);
    }
  }
  const groups = data.groups.slice();
  for (const [model, values] of batches) groups.push({ model, garden: true, values: new Float32Array(values) });
  return { ...data, groups };
}
