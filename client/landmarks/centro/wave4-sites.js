import { withRanges } from './w344-faces.js';
import { figure, hipRoof } from '../geometry.js';
import { bindLandmarkPaving, clipPavingSurface, setPavingGeometry } from '../paving-surface.js';
import { linearToSrgb, srgbToLinear } from '../stone-texture.js';
import { hash32 } from '../../../shared/hash.js';
import { at, footprint, gable, pathLength, patternedFacade, polylinePosition, ringPath } from './geometry.js';
import { openGate, pilaster, pitched, plazaHeight, railing, SEGMENTS } from './wave4-geometry.js';
import { wall } from './fortifications.js';

const TAU = Math.PI * 2;

function gualdim(g, p) {
  const f = at(g, p);
  f.box('stone', 0, 0, 0, 3.8, 0.20, 3.89);
  f.box('trim', 0, 0.20, 0, 3.28, 0.24, 3.31);
  const corners = [[-1.095, 1.015], [-1.095, -1.015], [1.095, -1.015], [1.095, 1.015]];
  for (let i = 0; i < corners.length; i++) {
    const [x, z] = corners[i], [u, v] = corners[(i + 1) % corners.length];
    const repeat = Math.hypot(u - x, v - z) / .70, height = 2.35 / .70;
    g.quad('stone', f.pos([x, .44, z]), f.pos([x, 2.79, z]), f.pos([u, 2.79, v]), f.pos([u, .44, v]),
      [[0, 0], [0, height], [repeat, height], [repeat, 0]]);
  }
  f.box('trim', 0, 2.79, 0, 2.55, 0.28, 2.4);
  figure(f, 'detail', 0, 3.07, 0, p.h - 3.07, 1);
  f.box('detail', -0.49, 3.71, 0.12, 0.12, 1.65, 0.13);
}

function wheel(g, p) {
  const f = at(g, p), r = 2.72, center = 3.58;
  const count = [22, 26, 32, 38][g.quality];
  for (const z of [-0.76, 0, 0.76]) {
    const ring = Array.from({ length: count + 1 }, (_, i) => {
      const a = i * TAU / count;
      return [r * Math.sin(a), center + r * Math.cos(a), z];
    });
    f.chain('detail', ring, 0.18, 0.18);
    for (let i = 0; i < count; i += 2) f.beam('detail', [0, center, z], ring[i], 0.13, 0.15);
    if (z === 0) for (let i = 0; i < count; i++) {
      const [x, y] = ring[i];
      f.beam('detail', [x, y, -0.81], [x, y, 0.81], 0.21, 0.19);
      // Each paddle carries a pair of clay pots. Their mouths follow
      // the tangent of the wheel, with the belly tied to the blade.
      const angle=i*TAU/count, dx=Math.cos(angle), dy=-Math.sin(angle);
      const near=at(g.ranges[0],p), mid=at(g.ranges[1],p);
      f.box('detail',x-.09*Math.sin(angle),y-.09*Math.cos(angle),0,.22,.24,1.54);
      for(const side of [-1,1]){
        const point=t=>[x+t*dx,y+t*dy,side*.4];
        f.beam('roof',point(-.19),point(.14),.15,.15,true);
        mid.beam('roof',point(.12),point(.22),.11,.11,true);
        near.beam('roof',point(.21),point(.26),.135,.135,true);
        near.beam('detail',point(.25),point(.27),.084,.084,true);
      }
    }
  }
  f.beam('detail', [0, center, -2.05], [0, center, 2.05], 0.36, 0.36, true);
  for (const side of [-1, 1]) {
    f.box('stone', 0, -0.19, side * 1.52, 1.32, 3.35, 1.15);
    f.box('trim', 0, 3.16, side * 1.52, 1.54, 0.34, 1.38);
    f.beam('detail',[0,center,side*.68],[0,center,side*.97],.41,.41,true);
    const mid=at(g.ranges[1],p);
    mid.box('trim',0,.08,side*1.52,1.52,.41,1.32);
    for(const s of [-1,1])
      mid.beam('detail',[0,center,side*.76],[s*1.86,center+1.86,side*.76],.16,.16);
  }
  // Brace the collecting trough to the left of the rim.
  f.box('detail',-3.23,.04,0,.24,6.45,.42);
  f.beam('detail',[-3.23,4.87,0],[-2.08,6.43,0],.17,.24);
  f.box('detail', -1.35, 6.42, 0, 4.7, 0.29, 0.5);
  for(const s of [-1,1]) f.box('detail',-1.35,6.66,s*.21,4.7,.18,.1);
  f.box('detail', 0.95, 6.68, 0, 0.14, 0.32, 0.58);
}

function lookout(g, p) {
  const f = at(g, p);
  f.cylinder('stone', 0, -0.18, 0, 0.27, 1.15, 10, 0.78);
  f.beam('detail', [0, 0.97, -0.23], [0, 1.15, 0.37], 0.14, 0.14, true);
}

function terrace(g, p) {
  wall(g, p.path, p.h, { width: 0.56, crenellated: false });
  // Follow the measured slope at each joint, including the short returns.
  for (let i = 1; i < p.path.length; i++) {
    const a = p.path[i-1], b = p.path[i];
    const length = Math.hypot(b[0]-a[0], b[2]-a[2]);
    if (length < 0.01) continue;
    const point = (t, rise) => a.map((v,k) => v+(b[k]-v)*t+(k===1 ? rise : 0));
    const count = g.quality ? Math.ceil(length/1.26) : 1;
    for (let j = 0; j < count; j++) {
      const gap = Math.min(0.012/length, 0.1/count);
      g.beam('trim', point(j/count+gap,p.h), point((j+1)/count-gap,p.h), 0.22, 0.73);
    }
    if (g.quality >= 2) {
      g.beam('stone', point(0,0.12), point(1,0.12), 0.23, 0.65);
      g.beam('trim', point(0,p.h-0.18), point(1,p.h-0.18), 0.09, 0.61);
    }
  }
}

function contains([x, z], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i], [c, d] = ring[j];
    if ((b > z) !== (d > z) && x < (c - a) * (z - b) / (d - b) + a) inside = !inside;
  }
  return inside;
}

// Two alternating stones per repeat. In the plaza frame the diagonal
// of each checker is 2.45 m, parallel to the sides of the square.
const tomarPavingUV = (x, z) => [(x + z) / 4.9, (z - x) / 4.9];
const TOMAR_PAVING_SIZE = 256;

export function tomarPavingMipmaps() {
  const size = TOMAR_PAVING_SIZE, stones = 48;
  const colours = [[213, 203, 186], [101, 96, 89]].map(rgb => rgb.map(srgbToLinear));
  const encode = new Uint8ClampedArray(4097).map((_, i) => linearToSrgb(i / 4096));
  let pixels = new Float32Array(size * size * 3);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + 0.5) * stones / size, v = (y + 0.5) * stones / size;
    const col = Math.floor(u), row = Math.floor(v);
    const ink = (x < size / 2) === (y < size / 2) ? 0 : 1;
    const tone = 0.88 + 0.24 * (hash32(col, row) / 0x100000000);
    const joint = Math.min(u - col, v - row, col + 1 - u, row + 1 - v);
    const shade = tone * (0.72 + 0.28 * Math.min(joint / 0.11, 1));
    for (let c = 0; c < 3; c++) pixels[(y * size + x) * 3 + c] = colours[ink][c] * shade;
  }
  const levels = [];
  for (let n = size; n >= 1; n /= 2) {
    const rgba = new Uint8ClampedArray(n * n * 4);
    for (let i = 0; i < n * n; i++) {
      for (let c = 0; c < 3; c++) rgba[i * 4 + c] = encode[Math.round(pixels[i * 3 + c] * 4096)];
      rgba[i * 4 + 3] = 255;
    }
    levels.push({ data: new Uint8Array(rgba.buffer), width: n, height: n });
    if (n === 1) break;
    const next = new Float32Array(pixels.length / 4), half = n / 2;
    for (let y = 0; y < half; y++) for (let x = 0; x < half; x++) {
      const top = (2 * y * n + 2 * x) * 3;
      for (let c = 0; c < 3; c++) {
        const i = top + c;
        next[(y * half + x) * 3 + c] =
          (pixels[i] + pixels[i + 3] + pixels[i + n * 3] + pixels[i + n * 3 + 3]) / 4;
      }
    }
    pixels = next;
  }
  return levels;
}

function tomarSquare(g, p) {
  const { THREE } = g;
  const geometry = new THREE.BufferGeometry();
  const mesh = g.mesh('paving', geometry);
  mesh.name = 'Tomar paving';
  if (mesh.material.userData.streamedPaving) {
    // Keep an empty mesh until mounting gives it tile-local paving faces.
    setPavingGeometry(THREE, geometry, [], tomarPavingUV);
  } else {
    // The standalone gallery has no streamed paving mesh.
    const { x0, z0, step, nx, nz, heights } = p.surface;
    const positions = heights.flatMap((height, i) => [x0 + (i % nx) * step, height, z0 + Math.floor(i / nx) * step]);
    const indices = [];
    for (let y = 0; y + 1 < nz; y++) for (let x = 0; x + 1 < nx; x++) {
      const i = y * nx + x;
      indices.push(i, i + nx, i + 1, i + 1, i + nx, i + nx + 1);
    }
    setPavingGeometry(THREE, geometry,
      clipPavingSurface(p.rings, [{ positions, indices, local: (x, y, z) => [x, y, z] }]), tomarPavingUV);
  }
  bindLandmarkPaving(THREE, g.group, mesh, p.rings, tomarPavingUV);
}

function fruitMarket(g, p) {
  const f = at(g, p);
  for (const z of [-6.0, -1.7, 3.4, 7.7]) {
    for (let x = -p.w * 0.31; x < p.w * 0.31; x += 3.4) {
      const corners = [-1.25, 1.25].flatMap(dx => [-0.96, 0.96].map(dz => {
        const [u, , v] = f.pos([x + dx, 0, z + dz]);
        return [u, v];
      }));
      if (!corners.every(point => contains(point, p.rings[0]))) continue;
      const y = plazaHeight(p.surface, x, z) - p.y;
      f.box('detail', x, y + 0.77, z, 2.05, 0.17, 1.14);
      for (const dx of [-0.89, 0.89]) for (const dz of [-0.62, 0.62]) {
        f.box('detail', x + dx, y, z + dz, 0.052, 2.30, 0.052);
      }
      const canopy = Math.round(x / 3.4 + z) % 3 ? 'stone' : 'trim';
      gable(f, canopy, x, y + 2.24, z, 2.52, 1.73, 0.39, false);
      for (const dx of [-0.65, 0, 0.65]) f.box('roof', x + dx, y + 0.93, z - 0.08, 0.48, 0.16, 0.48);
    }
  }
}

function greenhouse(g, p) {
  const f = at(g, p), w = p.w, d = p.d;
  const eave = 5.25;
  footprint(g, p, 'stone', 0.72, 'stone');
  f.box('detail', 0, 0.70, 0, w - 0.1, eave - 0.70, d - 0.12);
  gable(f, 'detail', 0, eave, 0, w, d, 2.12, false);
  const centerWidth = w * 0.24;
  f.box('detail', 0, eave - 0.01, 0, centerWidth, 2.15, d * 0.91);
  gable(f, 'detail', 0, eave + 2.12, 0, centerWidth, d * 0.96, p.h - eave - 2.12, false);
  const bow = g.quality < 2 ? 3.5 : 2.25;
  const spans = Math.ceil(w / bow);
  for (let i = 0; i <= spans; i++) {
    const x = w * (i / spans - 0.5);
    for (const side of [-1, 1]) {
      const z = side * d / 2;
      f.box('trim', x, 0.69, z, 0.15, eave - 0.69, 0.15);
      f.beam('trim', [x, eave, z], [x, eave + 2.12, 0], 0.10, 0.10);
      if (Math.abs(x) < centerWidth / 2) f.beam('trim', [x, eave + 2.12, z * 0.95], [x, p.h, 0], 0.11, 0.11);
    }
  }
  for (const side of [-1, 1]) {
    for (const y of [0.74, 2.7, 4, eave]) f.box('trim', 0, y, side * d / 2, w, 0.09, 0.12);
    f.box('stone', 0, 0.78, side * (d / 2 + 0.1), 2.8, 0.16, 0.72);
    for (const x of [-1.25, 1.25]) pilaster(f, x, 0.72, side * d / 2, 4.65, 0.32);
  }
}

function gardenGate(g, p) {
  const f = at(g, p);
  const width = 4.72;
  openGate(f, width, 0.73, p.h - 0.39, 3.13, 2.95, 1.25);
  for (const side of [-1, 1]) {
    const x = side * 2.05;
    pilaster(f, x, 0, 0.41, p.h - 0.39, 0.40);
    f.cylinder('trim', x, p.h - 0.4, 0, 0.28, 0.4, 8, 0.65);
  }
  for (let i = -7; i <= 7; i++) {
    const x = i * 0.19;
    f.box('roof', x, 0.14, 0, 0.045, 2.66 + 1.1 * (1 - (x / 1.53) ** 2), 0.052);
  }
  f.box('roof', 0, 1.0, 0, 2.74, 0.07, 0.09);
  f.box('roof', 0, 2.65, 0, 2.74, 0.07, 0.09);
}

function stadium(g, p) {
  const f = at(g, p);
  // The mapped outer shell also encloses the running track and pitch.
  footprint(g, p, 'stone', 7.3, 'trim');
  const x = 2.4, z = -11.8; // surveyed playing field centre in the stadium frame
  f.box('roof', x, 0.015, z, 65.99, 0.09, 110.60);
  const levels = [10, 14, 18, 22][g.quality];
  for (const side of [-1, 1]) {
    for (let row = 0; row < levels; row++) {
      const t = row / (levels - 1);
      const hi = 3.0 + t * 10.1;
      f.box('stone', x + side * (47.5 + t * 21), hi - 0.55, z, 21 / levels + 0.13, 0.55, 155 + 26 * t);
      f.box('stone', x, hi * 0.84 - 0.55, z + side * (89 + t * 13.4), 108 + 28 * t, 0.55, 13.4 / levels + 0.13);
    }
    for (let bay = -8; bay <= 8; bay++) {
      const dz = bay * 10.45;
      f.box('trim', x + side * 75, 4.4, z + dz, 2.35, 18.3, 1.95);
      f.beam('trim', [x + side * 75, 21.7, z + dz], [x + side * 53, 26.65, z + dz], 0.55, 0.56);
      if (bay % 2 === 0) f.box('detail', x + side * 69.55, 11.6, z + dz, 0.55, 4.72, 9.2);
    }
    f.beam('trim', [x + side * 54.0, 26.55, z - 91], [x + side * 54.0, 26.55, z + 91], 0.47, 0.56);
    const canopy = [[x + side * 50.2, 27.1, z - 91], [x + side * 50.2, 27.1, z + 91],
      [x + side * 79.5, 23.1, z + 91], [x + side * 79.5, 23.1, z - 91]].map(f.pos);
    g.quad('trim', ...(side > 0 ? canopy : canopy.reverse()));
    g.quad('stone', ...canopy.reverse().map(([u, y, v]) => [u, y - 0.16, v]));
    f.cylinder('trim', x + side * 75, 22.8, z + side * 93, 0.23, 7.2, 8, 0.82);
    f.box('detail', x + side * 75, 29.12, z + side * 93, 2.9, 0.77, 0.58);
  }
}

function athletics(g, p) {
  footprint(g, { ...p, y: p.y + 0.04 }, 'detail', 0.04, 'detail');
  for (const ring of p.rings) g.chain('trim', ringPath({ ...p, y: p.y + 0.095 }, ring), 0.045, 0.065);
}

function factory(g, p) {
  pitched(g, p, p.h * 0.76, p.h * 0.24, p.d > p.w);
  patternedFacade(g, p, p.h * 0.76, p.h > 10 ? 2 : 1, 3.35);
}

function pillory(g, p) {
  const f = at(g, p);
  for (let i = 0; i < 3; i++) f.cylinder('stone', 0, i * 0.19, 0, 0.93 - 0.18 * i, 0.19, 8);
  f.cylinder('trim', 0, 0.57, 0, 0.22, p.h - 1.25, 8, 0.74);
  f.cylinder('trim', 0, p.h - 0.70, 0, 0.37, 0.30, 8, 0.71);
  f.ball('trim', 0, p.h - 0.23, 0, 0.24, 0.23, 0.24);
}

function light(g, p) {
  const f = at(g, p);
  f.box('stone', 0, 0, 0, 7.7, 3.8, 7.7);
  f.box('stone', 0, 3.8, 0, 6.4, 17.45, 6.4);
  for (let y = 6.2; y <= 18; y += 4.3) f.box('detail', 0, y, 3.22, 0.64, 1.01, 0.084);
  f.box('trim', 0, 21.23, 0, 7.55, 0.71, 7.55);
  f.cylinder('trim', 0, 21.9, 0, 3.13, 1.6, 12, 0.81);
  f.cylinder('detail', 0, 23.49, 0, 2.55, 2.70, SEGMENTS[g.quality], 1);
  f.cylinder('roof', 0, 26.18, 0, 2.84, 2.48, SEGMENTS[g.quality], 0.04);
  f.cylinder('trim', 0, 28.66, 0, 0.13, 0.34, 8, 0.7);
  const perimeter = [[-3.57, -3.57], [3.57, -3.57], [3.57, 3.57], [-3.57, 3.57], [-3.57, -3.57]];
  railing(g, perimeter.map(([x, z]) => f.pos([x, 21.95, z])), 1.03, 1.05);
}

export const WAVE4_SITES = {
  'tomar-square': tomarSquare, 'gualdim-pais': gualdim, 'water-wheel': withRanges(wheel), lookout, 'sitio-parapet': terrace,
  'fruit-market': fruitMarket, greenhouse, 'garden-gate': gardenGate, stadium, athletics,
  'stadium-annex': (g, p) => footprint(g, p, 'stone', p.h, 'trim'),
  pillory, 'berlenga-light': light, 'light-quarters': factory,
};
