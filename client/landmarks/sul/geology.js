export { cromlech } from './w345-r20.js';
import { series } from '../geometry.js';
import { at, frame } from './structures.js';
import { axes } from './wave4-geometry.js';
import { coastalSurface, quad, rockStack, seaArch } from './coastal-rock.js';
import { erodedStack } from './eroded-stack.js';
import { benagilRadius } from './benagil-site.js';

const TAU = 2 * Math.PI;


export const coastalPalette = ['coastalStone', 'coastalScrub'];

export function pontaDaPiedade(g, { main, west, east, needle }) {
  const arch = axes(main), second = axes(west);
  seaArch(g, 'OSM arch ' + main.osm[1], arch, {
    width: arch.w, depth: arch.d * 1.12, height: 20.5, opening: 13,
    spring: 5.4, rise: 6.3, phase: 0.52, smooth: true, bedded: true, scrubCount: 0,
  });
  seaArch(g, 'OSM arch ' + west.osm[1], second, {
    width: second.w, depth: second.d * 0.86, height: 17.5, opening: 9.4,
    spring: 4.2, rise: 5.5, phase: 2.9, smooth: true, bedded: true, scrubCount: 0,
  });
  // Outer spur of coastline 1075199868, south of the tidal hollow
  // 157865058. The bridge profile is inferred, unlike the two islets.
  seaArch(g, 'Piedade outer spur', { x: -156, z: 107, yaw: 0.49 }, {
    width: 31, depth: 13, height: 19.8, opening: 13.4, spring: 5.2,
    rise: 6.8, phase: 4.1, smooth: true, bedded: true, scrubCount: 0, irregularity: 1.45,
  });
  erodedStack(g, {
    center: [-132, 115], width: 17, depth: 13, yaw: -42,
    osm: ['l', 1075199868],
    rings: [[[-145,108], [-130,124], [-127,124], [-125,122], [-125,115], [-126,111], [-121,103]]],
  }, 15.6, 0, 'Piedade tidal pinnacle');
  erodedStack(g, east, 22, 2);
  erodedStack(g, needle, 11.4, 2);
}

export function marinha(g, { main, outerRock, westArch, eastArch, outerArch }) {
  rockStack(g, main, 23.3, { taper: 0.82, cover: 5 });
  rockStack(g, outerRock, 8.2, { taper: 0.75, cover: 0 });
  for (const [part, yaw, width, depth, height, opening, phase] of [
    [westArch, -0.63, 24, 10.5, 18.7, 10.3, 1.1],
    [eastArch, 0.43, 20, 9.4, 16.8, 8.9, 2.3],
    [outerArch, -0.2, 15, 8.2, 14.4, 6.4, 4.1],
  ]) {
    const [x, z] = part.center;
    seaArch(g, 'OSM arch ' + part.osm[1], { x, z, yaw }, {
      width, depth, height, opening, spring: 3.2, rise: opening * 0.44, phase,
    });
  }
}

export function camilo(g, { main, north, tunnel }) {
  rockStack(g, main, 12, { cover: 1 });
  rockStack(g, north, 10.4, { taper: 0.92, cover: 2 });
  const f = axes(tunnel);
  seaArch(g, 'OSM passage ' + tunnel.osm[1], { ...f, yaw: f.yaw + Math.PI / 2 }, {
    width: 10.3, depth: f.w, height: 10.9, opening: 2.9, spring: 2.5, rise: 1.1,
    base: -1.65, phase: 5.02, scrubCount: 6,
  });
}

export function albandeira(g, { opening }) {
  const { x, z } = at(opening);
  seaArch(g, 'OSM arch ' + opening.osm[1], { x: x - 0.75, z, yaw: 0.28 }, {
    width: 31, depth: 10.5, height: 18.4, opening: 15.6,
    spring: 4.1, rise: 6.8, phase: 2.71, scrubCount: 1,
  });
}

export function benagil(g, { eye, west, east }) {
  const center = at(eye), entrances = [at(west), at(east)];
  const levels = [
    { y: -1.5, rx: 39, rz: 36, inset: -0.5 },
    { y: 5, rx: 38, rz: 37, inset: 2.4 },
    { y: 10, rx: 34, rz: 33, inset: 0.9 },
    { y: 16, rx: 29, rz: 27, inset: 0.3 },
    { y: 21, rx: 22, rz: 20, inset: 0.7 },
    { y: 25.5, rx: 11.4, rz: 8.5, inset: 1.4 },
    { y: 27.8, rx: 8.6, rz: 6.8 },
  ];
  const radial = [36, 48, 72, 96][g.detail];
  const mesh = [];
  const southOffset = row => (1 - row / (levels.length - 1)) * 6.6;
  // Sample the jambs explicitly at every quality. Both arches flare
  // towards the sea, with a solid buttress between them.
  const mouths = entrances.map(({x,z}, i) => ({
    bearing: Math.atan2(z - center.z, x - center.x) + (i ? 0.12 : -0.19),
    half: i ? 0.49 : 0.46, rise: i ? 9.2 : 12.5,
  }));
  const angles = Array.from({length: radial}, (_, i) => TAU * i / radial)
    .filter(a => mouths.every(m => Math.abs(a - m.bearing) > m.half + 1 / radial));
  for (const {bearing, half} of mouths) {
    const steps = 2 * Math.ceil(radial * half / TAU);
    for (let i = 0; i <= steps; i++) angles.push(bearing + half * Math.cos(Math.PI * i / steps));
  }
  const directions = angles.sort((a,b) => a-b).map(a => {
    const x = Math.cos(a), z = Math.sin(a);
    const mouth = mouths.find(m => Math.abs(a - m.bearing) <= m.half + 1e-8);
    const u = mouth ? (a - mouth.bearing) / mouth.half : 0;
    const lintel = mouth ? 3.4 + mouth.rise * Math.sqrt(Math.max(0, 1 - u*u)) : 3.4;
    return { a, x, z, radius: benagilRadius(x, z), lintel };
  });
  function point(a, row, outer) {
    const p = levels[row];
    const { a: angle, x, z, radius } = a;
    const y = row === 1 ? a.lintel : row === 2 ? a.lintel + (18 - a.lintel) * 0.58 :
      row === 3 ? 18 : p.y;
    const joint = 0.5 + 0.5 * Math.cos(angle * 13 + 0.64);
    if (outer && p.inset !== undefined) {
      const r = radius - p.inset * (0.46 + 0.94 * joint);
      const h = row === 5 ? 27 + 0.8 * Math.cos(angle * 3) : y;
      return [center.x + r * x, h, center.z + r * z];
    }
    const r = 1 + 0.049 * Math.cos(3 * angle) + 0.022 * Math.sin(11 * angle);
    const innerX = p.rx * r * x, innerZ = p.rz * r * z + southOffset(row);
    const distance = Math.hypot(innerX, innerZ);
    const limit = Math.min(1, (benagilRadius(innerX / distance, innerZ / distance) - 4.2) / distance);
    return [center.x + innerX * limit, y, center.z + innerZ * limit];
  }
  const openings = directions.map(({a}, i) => {
    const mid = (a + (directions[i+1]?.a ?? TAU)) / 2;
    return mouths.some(m => Math.abs(mid - m.bearing) < m.half);
  });
  for (let i = 0; i < directions.length; i++) {
    const next = (i + 1) % directions.length;
    const a = directions[i], b = directions[next];
    const start = openings[i] ? 1 : 0;
    for (let row = start; row < levels.length - 1; row++) {
      quad(mesh, point(a, row, true), point(a, row + 1, true), point(b, row + 1, true), point(b, row, true));
      quad(mesh, point(b, row, false), point(b, row + 1, false), point(a, row + 1, false), point(a, row, false));
    }
    quad(mesh, point(a, start, false), point(a, start, true), point(b, start, true), point(b, start, false));
    if (openings[i] !== openings[next]) {
      const jamb = [point(b, 0, true), point(b, 1, true), point(b, 1, false), point(b, 0, false)];
      quad(mesh, ...(openings[i] ? jamb.reverse() : jamb));
    }
  }
  coastalSurface(g, 'Benagil chamber and skylight', mesh, true, (x, y, z) => {
    const r = Math.hypot(x, z);
    if (r < 1) return 1;
    const depth = benagilRadius(x/r, z/r) - r;
    const shade = Math.min(1, Math.max(0, (depth - 1.7) / 5));
    return 1 - 0.81 * shade * Math.min(1, Math.max(0, (27.5 - y) / 6));
  });
  g.instance('sand', 'cylinder:32:1', [center.x + 3, 0.58, center.z - 4.5], [25, 1.2, 17.3]);
  for (const a of series(6, Math.PI, 0.59)) {
    const x = 28 * Math.cos(a), z = 25 * Math.sin(a);
    g.ball('sand', x, 0.47, z, 2 + Math.abs(x) * 0.12, 0.66, 2.55);
  }
}
