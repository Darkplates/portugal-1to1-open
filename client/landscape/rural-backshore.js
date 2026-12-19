import { LC, AREA, ZONE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { terrainSampler } from '../ground/terrain.js';
import { rasterRings } from '../ground/urban-cover.js';
import { COVER } from './biomes.js';
import { isCoastalDuneTile } from './dunes.js';
import { sampleTidalMarsh } from './marsh.js';

// Conservative chessboard distance in L0 cells. A diagonal exclusion
// therefore protects at least as much ground as an axial one.
function distance(side, seed) {
  const d = new Uint8Array(side * side).fill(64);
  for (let k=0; k<d.length; k++) if (seed(k)) d[k] = 0;
  for (const step of [1,-1]) {
    const row = step * side;
    for (let k=step > 0 ? 0 : d.length-1; k>=0 && k<d.length; k+=step) {
      if (!d[k]) continue;
      const col = k % side;
      let v = d[k];
      if (col !== (step > 0 ? 0 : side-1)) v = Math.min(v, d[k-step]+1);
      const prev = k-row;
      if (prev>=0 && prev<d.length) {
        v = Math.min(v, d[prev]+1);
        if (col) v = Math.min(v, d[prev-1]+1);
        if (col+1<side) v = Math.min(v, d[prev+1]+1);
      }
      d[k] = v;
    }
  }
  return d;
}

// Store only free root cells. The worker's native landcover, tidal survey,
// path mask, beach surface and original instance counts are left intact.
export function backshore(tile, mask, side, blocked, sample, slopeAt, groups, model, stride, dunes, excluded) {
  const cell = tile.size / side;
  const coast = dunes && isCoastalDuneTile(tile);
  const kind = k => mask[k*4+1];
  let sand, water, inland, beach;
  if (coast) {
    sand = distance(side, k => kind(k) === COVER.DUNE);
    water = distance(side, k => kind(k) === COVER.TIDAL_MARSH ||
      mask[k*4] === LC.SEA || mask[k*4] === LC.WATER);
    inland = distance(side, k => kind(k) === COVER.SCRUB || kind(k) === COVER.PINE);
    beach = new Uint8Array(side*side);
    for (const area of tile.areas ?? []) if (area.cls === AREA.BEACH)
      rasterRings(area.rings, beach, side, cell, 1);
    // Wind-pruned outer rows give way to taller sheltered maritime pine.
    // Keep roots, species, grade and the row layout fixed at both LODs.
    for (const g of groups) {
      if (g.model !== model.PINE && g.model !== model.CANOPY) continue;
      const v = g.values;
      for (let i=0; i<v.length; i+=stride) {
        const k = Math.floor(v[i]/cell) + side*Math.floor(-v[i+2]/cell);
        if (kind(k) !== COVER.PINE || sand[k] >= 22 || v[i+1] > 45) continue;
        const edge = (1 - sand[k]/22) * (1 - Math.max(0, v[i+1]-30)/15);
        const roll = v[i+8];
        v[i+5] *= 1 - edge*(.57-.26*roll);
        v[i+4] *= 1 + edge*(.18-.14*roll);
        v[i+6] *= 1 - edge*(.11+.18*roll);
      }
    }
  }
  const sites = [];
  for (let k=0; k<side*side; k++) {
    if (blocked[k]) continue;
    const c = kind(k);
    if (c !== COVER.TIDAL_MARSH && !(coast &&
      (c === COVER.DUNE || (c === COVER.SCRUB || c === COVER.PINE) && sand[k] <= 9))) continue;
    const x = (k%side+.5)*cell, y = (Math.floor(k/side)+.5)*cell;
    const e = tile.originX+x, n = tile.originY+y;
    if (excluded?.(e,n)) continue;
    const seed = hash32(e,n,3578);
    if (c === COVER.TIDAL_MARSH) {
      if (seed%100 >= 17 || tile.zone !== ZONE.MAINLAND) continue;
      // Same projected lagoon bounds as the ground shader.
      if ((e+48000)**2+(n-112000)**2 >= 29000**2 &&
          (e-30000)**2+(n+294000)**2 >= 33000**2) continue;
      const { clearance } = sampleTidalMarsh(mask, side, tile.size, x, y);
      if (clearance < 1.65 || clearance > 9 && seed%100 > 4) continue;
    } else {
      const h = sample(x,y);
      if (h < 2.4 || h > 42 || water[k] < 7 || slopeAt(x,y) > .43) continue;
      if (beach[k] && (inland[k] > 4 || water[k] < 10 || h < 3.2)) continue;
      if (inland[k] > 14 && h < 6) continue;
      const patch = hash32(Math.floor(e/17), Math.floor(n/13))%10;
      if (seed%100 >= (patch < 3 ? 5 : c === COVER.PINE ? 17 : 51)) continue;
    }
    sites.push(k);
  }
  if (!sites.length) return;
  return Uint16Array.from(sites);
}

// Expand short drifts when the tile enters the scene. The scatter planner
// still owns global quality selection, per-model draw limits and thinning.
export function backshoreEntry(data, terrain, model, limit, stride) {
  const { mask, side, size, originX, originY, shoreSites } = data;
  const step = size/side, sample = terrainSampler({ ...data, terrain });
  const grass = [], scrub = [];
  let room = Math.min(1152, limit - data.groups.reduce((n,g) => n + g.values.length/stride, 0));
  // A coprime walk avoids filling only the south end of large dunes.
  const start = hash32(originX,originY) % shoreSites.length;
  let jump = 251;
  if (shoreSites.length % jump === 0) jump = 1;
  for (let j=0; j<shoreSites.length && room>0; j++) {
    const k = shoreSites[(start+j*jump)%shoreSites.length];
    const x = (k%side+.5)*step, y = (Math.floor(k/side)+.5)*step;
    const seed = hash32(originX+x,originY+y,8), c = mask[4*k+1];
    const v = hash32(seed,1)/4294967296, yaw = v*6.283;
    if (c === COVER.TIDAL_MARSH) {
      // Only move the cushion when the bank still clears its footprint.
      const u = x + Math.cos(yaw)*.94, w = y + Math.sin(yaw)*.94;
      const bank = sampleTidalMarsh(mask,side,size,u,w);
      const px = bank.clearance >= 1.65 ? u : x, py = bank.clearance >= 1.65 ? w : y;
      const highMarsh = sampleTidalMarsh(mask,side,size,px,py).highMarsh;
      scrub.push(px,sample(px,py)-.035,-py,yaw,1.8+v*1.25,.31+v*.32,1.55+v*.55,6,.76*highMarsh+.24*v,0);
      room--;
      continue;
    }
    if (c === COVER.DUNE ? seed%8 === 0 : seed%4 !== 0) {
      scrub.push(x,sample(x,y)-.055,-y,yaw,1.45+v*1.35,.45+v*.52,1.3+v,4,v,0);
      room--;
    } else {
      for (let i=0; i<3+seed%3 && room>0; i++,room--) {
        const r = hash32(seed,i+2), a = yaw + i*2.4;
        const u = x+i*.32*Math.cos(a), w = y+i*.27*Math.sin(a);
        const vigour = (r&255)/255;
        grass.push(u,sample(u,w)-.045,-w,.35+(r>>>8&255)*.003,
          1.75+vigour,.66+.65*vigour,1.36+v*.92,5,v,0);
      }
    }
  }
  const groups = data.groups.slice();
  for (const [m, values] of [[model.GRASS,grass],[model.SCRUB,scrub]]) if (values.length)
    groups.push({ model:m, backshore:true, values:new Float32Array(values) });
  return { ...data, groups };
}
