import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { decodeTile } from '../../../shared/tilecodec.js';
import { LC, TILE_SIZE } from '../../../shared/enums.js';
import { buildingColliders, inPolygon, sampleTerrain } from '../../../client/engine/collision.js';

const size = TILE_SIZE[0];

export function tileReader(root) {
  if (!statSync(root).isDirectory()) throw Error('Expected a tile directory');
  return (zone, x, y) => {
    try {
      return decodeTile(gunzipSync(readFileSync(join(root, String(zone), '0', String(x), y + '.bin.gz'))));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return null; // Missing L0 means open sea.
    }
  };
}

// Clip against the vertical slab, then intersect contour edges analytically.
// Sampling only along the ray would miss narrow walls and courtyard exits.
function intersects(b, x, y, h, dx, dy, dh, target) {
  const { minX, minY, maxX, maxY } = b.bounds;
  if (Math.max(x, x+dx) < minX || Math.min(x, x+dx) > maxX ||
      Math.max(y, y+dy) < minY || Math.min(y, y+dy) > maxY ||
      Math.max(h, h+dh) < b.baseZ || Math.min(h, h+dh) >= b.topZ) return false;
  const inside = t => inPolygon(b.ring, b.holes, x+t*dx, y+t*dy);
  if (target && h+dh >= b.baseZ && h+dh <= b.topZ && inside(1)) return false;
  const lo = dh ? Math.max(0, ((dh > 0 ? b.baseZ : b.topZ)-h)/dh) : 0;
  const hi = dh ? Math.min(1, ((dh > 0 ? b.topZ : b.baseZ)-h)/dh) : 1;
  if (inside(lo) || inside(hi)) return true;
  for (const ring of [b.ring, ...b.holes]) {
    for (let i=0, j=ring.length-2; i<ring.length; j=i, i+=2) {
      const ex=ring[i]-ring[j], ey=ring[i+1]-ring[j+1];
      const det=dx*ey-dy*ex;
      if (!det) continue;
      const ax=ring[j]-x, ay=ring[j+1]-y;
      const t=(ax*ey-ay*ex)/det, u=(ax*dy-ay*dx)/det;
      if (t>=lo && t<=hi && u>=0 && u<=1) return true;
    }
  }
  return false;
}

export function createWorld(read) {
  const cache = new Map();
  function cell(zone, i, j) {
    const key = [zone,i,j].join('/');
    if (!cache.has(key)) {
      const tile = read(zone,i,j);
      const buildings = tile ? buildingColliders(tile) : [];
      if (buildings.length) {
        const byRing = new Map(tile.buildings.map(b => [b.ring,b]));
        for (const b of buildings) {
          const source = byRing.get(b.ring);
          b.id = source.id;
          b.landmark = source.landmark;
        }
      }
      if (cache.size >= 96) cache.delete(cache.keys().next().value);
      cache.set(key, { terrain: tile?.terrain, cover: tile?.landcover, buildings });
    }
    return cache.get(key);
  }

  function ground(zone, e, n) {
    const i=Math.floor(e/size), j=Math.floor(n/size);
    const { terrain, cover } = cell(zone,i,j);
    if (!terrain) return { h:0, water:true };
    const x=e-i*size, y=n-j*size;
    const cls=cover?.cls[Math.floor(y*cover.n/size)*cover.n+Math.floor(x*cover.n/size)];
    return { h:sampleTerrain(terrain,size,x,y), water:cls===LC.SEA || cls===LC.WATER };
  }

  function blocked(zone, e, n, h, dx, dy, dh, target=false, buildingsOnly=false) {
    // Split long lines into tile-sized spans. Include neighbouring owners
    // because footprints are assigned by centre and never clipped.
    const spans=Math.max(1, Math.ceil(Math.hypot(dx,dy)/size));
    for (let k=0; k<spans; k++) {
      const i=Math.floor((e+dx*(k+.5)/spans)/size);
      const j=Math.floor((n+dy*(k+.5)/spans)/size);
      for (let a=i-1; a<=i+1; a++) for (let b=j-1; b<=j+1; b++) {
        for (const building of cell(zone,a,b).buildings) {
          if (target && ((target.id && building.landmark === target.id) ||
              target.osmIds?.includes(building.id))) continue;
          if (intersects(building,e-a*size,n-b*size,h,dx,dy,dh,target)) return true;
        }
      }
    }
    if (buildingsOnly) return false;
    // Terrain is piecewise linear. Test every grid and diagonal crossing.
    const below = t => ground(zone,e+t*dx,n+t*dy).h >= h+t*dh;
    for (const [start,delta] of [[e,dx],[n,dy],[e+n,dx+dy]]) {
      if (!delta) continue;
      const step=4/Math.abs(delta);
      const next=delta>0 ? Math.floor(start/4)+1 : Math.ceil(start/4)-1;
      for (let t=(next*4-start)/delta; t<1-1e-9; t+=step) if (below(t)) return true;
    }
    return target ? ground(zone,e+dx,n+dy).h > h+dh+1e-6 : below(1);
  }
  return { ground, blocked };
}

