import { hash32 } from '../../shared/hash.js';

const fract = x => x - Math.floor(x);
const smooth = x => x * x * (3 - 2 * x);
const mix = (a, b, t) => a + (b - a) * t;
const wrap = (x, period) => (x % period + period) % period;
const byte = x => Math.round(Math.max(0, Math.min(1, x)) * 255);

function lattice(period, seed) {
  return Float32Array.from({ length: period ** 3 }, (_, i) => hash32(seed, i) / 0xffff_ffff);
}

function periodicValue(x, y, z, period, grid) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  const a = smooth(fract(x)), b = smooth(fract(y)), c = smooth(fract(z));
  const lo = wrap(i, period), hi = wrap(i + 1, period);
  const y0 = wrap(j, period) * period, y1 = wrap(j + 1, period) * period;
  const z0 = wrap(k, period) * period ** 2, z1 = wrap(k + 1, period) * period ** 2;
  return mix(
    mix(mix(grid[z0+y0+lo], grid[z0+y0+hi], a), mix(grid[z0+y1+lo], grid[z0+y1+hi], a), b),
    mix(mix(grid[z1+y0+lo], grid[z1+y0+hi], a), mix(grid[z1+y1+lo], grid[z1+y1+hi], a), b), c);
}

function cellGrid(period, seed) {
  return Float32Array.from({ length: period ** 3 * 3 }, (_, i) => 0.14 + 0.72 * (hash32(seed, i) / 0xffff_ffff));
}

function billow(x, y, z, period, cells) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  let closest = 4;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const gx = i+dx, gy = j+dy, gz = k+dz;
        const offset = (wrap(gx,period) + period*(wrap(gy,period) + period*wrap(gz,period))) * 3;
        const u = gx + cells[offset] - x;
        const v = gy + cells[offset+1] - y;
        const w = gz + cells[offset+2] - z;
        closest = Math.min(closest, u*u + v*v + w*w);
      }
    }
  }
  return Math.max(0, 1 - Math.sqrt(closest) * 0.85);
}

export function makeNoiseVolume(size, seed, detail = false) {
  const array = new Uint8Array(size ** 3 * 4);
  const fine = detail ? 9 : 5, coarse = detail ? 5 : 3;
  const f = lattice(fine, seed), g = lattice(coarse, seed + 1);
  const cells = cellGrid(coarse, seed + 2);
  let offset = 0;
  for (let z = 0; z < size; z++) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = (x + 0.5) / size, v = (y + 0.5) / size, w = (z + 0.5) / size;
        const a = periodicValue(u*fine,v*fine,w*fine,fine,f);
        const b = periodicValue(u*coarse,v*coarse,w*coarse,coarse,g);
        const c = billow(u*coarse,v*coarse,w*coarse,coarse,cells);
        array[offset++] = byte(0.52*c + 0.32*b + 0.16*a);
        array[offset++] = byte(0.65*a + 0.35*c);
        array[offset++] = byte(c);
        array[offset++] = 255;
      }
    }
  }
  return array;
}

export function makeWeatherMap(size = 128, seed = 12012) {
  const data = new Uint8Array(size * size * 4);
  const grids = [4, 12, 24].map((period, i) => lattice(period, seed + i));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size, v = (y + 0.5) / size;
      const a = periodicValue(u*4,v*4,0.3,4,grids[0]);
      const b = periodicValue(u*12,v*12,2.1,12,grids[1]);
      const c = periodicValue(u*24,v*24,3.8,24,grids[2]);
      const bands = Math.sin((u*2-v)*Math.PI*2 + (a-0.5)*3) * 0.5 + 0.5;
      data.set([byte(0.65*a+0.35*b), byte(b), byte(0.55*bands+0.45*a), byte(0.65*c+0.35*bands)], (y*size+x)*4);
    }
  }
  return data;
}


// The volumes of the High and Ultra cloud field. Low and Medium keep makeNoiseVolume.
// Shape: R is a smooth field carved by cells, the body of a cumulus; G and B are cells alone, at a
// coarser and a finer scale, which round its top into domes. Detail: three octaves of small cells
// that fray its edge. Every channel tiles.
export function makeCloudVolume(size, seed, detail = false) {
  const array = new Uint8Array(size ** 3 * 4);
  const periods = detail ? [2, 4, 8] : [3, 6, 12, 24];
  const cells = periods.map((period, i) => cellGrid(period, seed + 11*i));
  const smoothPeriods = [3, 6, 12];
  const lattices = detail ? [] : smoothPeriods.map((period, i) => lattice(period, seed + 101 + i));
  let offset = 0;
  for (let z = 0; z < size; z++) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = (x + 0.5) / size, v = (y + 0.5) / size, w = (z + 0.5) / size;
        const c = periods.map((p, i) => billow(u*p,v*p,w*p,p,cells[i]));
        if (detail) {
          array[offset++] = byte(c[0]);
          array[offset++] = byte(c[1]);
          array[offset++] = byte(c[2]);
        } else {
          let field = 0, weight = .5;
          for (let i = 0; i < smoothPeriods.length; i++) {
            const p = smoothPeriods[i];
            field += weight * periodicValue(u*p,v*p,w*p,p,lattices[i]);
            weight *= .5;
          }
          field /= .875;
          const coarse = .625*c[0] + .25*c[1] + .125*c[2];
          const fine = .625*c[1] + .25*c[2] + .125*c[3];
          // Stretch the smooth field across the cells: the body follows the field, the outline the cells.
          array[offset++] = byte(coarse + field*(1-coarse)*1.15 - .12);
          array[offset++] = byte(coarse);
          array[offset++] = byte(fine);
        }
        array[offset++] = 255;
      }
    }
  }
  return array;
}
