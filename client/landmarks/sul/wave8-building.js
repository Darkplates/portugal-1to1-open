import { drawFoundation, wallFoundation } from './wall-foundations.js';
import { finial } from '../geometry.js';
import { arched, rectangle, shellFaces } from './w345-faces.js';
import { insideRing } from '../ilhas/mesh.js';
import { cross, merlonWall, outline } from './structures.js';
import { archedDoor, axes, baseOf, box, faceProfile, position, roof, shell, window } from './wave4-geometry.js';

const contains = ({ rings: [outer, ...holes] }, [x, , z]) =>
  insideRing(x, z, outer) && !holes.some(ring => insideRing(x, z, ring));

// Local +Z points towards the surveyed approach. Pick an actual wall edge
// and its outward normal so portals and trim meet the irregular OSM plan.
export function facade(part) {
  const ring = part.rings[0];
  const area = ring.reduce((sum, [x, z], i) => {
    const [u, v] = ring[(i + 1) % ring.length];
    return sum + x * v - z * u;
  }, 0);
  const sign = Math.sign(area);
  let score = -Infinity, face;
  for (let i = 0; i < ring.length; i++) {
    const [x, z] = ring[i], [u, v] = ring[(i + 1) % ring.length];
    const width = Math.hypot(u - x, v - z);
    if (width < 2) continue;
    const nx = sign * (v - z) / width, nz = sign * (x - u) / width;
    if (nz < 0.28) continue;
    const depth = (z + v) / 2;
    const rank = width * nz ** 3 + depth * 0.48;
    if (rank <= score) continue;
    score = rank;
    face = { x: (x + u) / 2, z: depth, yaw: Math.atan2(nx, nz), w: width };
  }
  return face ?? axes(part);
}

function towerPosition(part, f, side, width, marker) {
  if (marker) {
    const [x, z] = marker.center;
    return [x, 0, z];
  }
  const u = side * Math.min(f.w * 0.33, (f.w - width) / 2);
  for (const [across, setback] of [[u, 0.62], [u * 0.5, 0.75], [0, 0.9]]) {
    const place = position(f, across, -width * setback, 0);
    if (contains(part, place)) return place;
  }
  return [part.box[0], 0, part.box[1]];
}

export function church(g, { main, tower }, {
  height, eave, rise = 2.4, wall = 'white', trim = 'lioz', towerStyle = 'pyramid',
  towers = [1], arch = 'round', crest = 'scrolled', sideWindows = 0, portalWidth = 2.15,
  bellStage, carvedFront, emberR7 = 0, emberR8 = 0, emberR10 = 0, emberR55 = 0, emberR57 = 0, emberR60 = 0,
}) {
  const f = facade(main);
  if(carvedFront) carvedFront(g,main,eave,f);
  else shell(g, wall, main, eave);
  roof(g, 'tile', main, eave, rise);
  const width = Math.min(f.w * 0.94, 15);
  const crestY = towers.length ? Math.min(eave + rise + 0.45, height * 0.82) : height - 0.8;
  const edge = crest === 'scrolled'
    ? [[-0.5, 0], [-0.48, 0.36], [-0.36, 0.43], [-0.26, 0.75], [-0.12, 0.82], [0, 1]]
    : [[-0.5, 0], [-0.49, 0.13], [0, 1]];
  const profile = [...edge, ...edge.slice(0, -1).reverse().map(([x, y]) => [-x, y])]
    .map(([x, y]) => [x * width, eave - 0.35 + y * (crestY - eave + 0.35)]);
  const trimProfile = profile.map(([x, y]) => [x, y + 0.19]);
  faceProfile(g, trim, f, trimProfile, 0.12, 0.47);
  faceProfile(g, wall, f, profile, 0.29, 0.36);
  box(g, trim, f, 0, eave - 0.5, 0.17, width + 0.28, 0.28, 0.63);
  for (const side of [-1, 1]) {
    box(g, trim, f, side * width * 0.48, -0.07, 0.11, 0.48, eave, 0.43);
    if (g.detail >= 2) {
      const [x, , z] = position(f, side * width * 0.48, 0.15, 0);
      finial(g, trim, x, eave + 0.1, z, 0.78, 0.23);
    }
  }
  const doorW = Math.min(portalWidth, width * 0.31);
  if (!carvedFront && arch === 'square') window(g, trim, 'dark', f, 0, 0.2, 0.16, doorW, 2.65);
  else if (!carvedFront) archedDoor(g, trim, 'dark', f, 0, 0.12, 0.15, doorW, 2.15,
    arch === 'pointed' ? 1.15 : 0.62, arch === 'pointed');
  if(!carvedFront) window(g, trim, 'dark', f, 0, Math.min(4.65, eave * 0.64), 0.14, 1.35, 1.76);
  for (let i = 0; i < sideWindows; i++) {
    const u = width * (i < sideWindows / 2 ? -0.31 : 0.31);
    const y = eave * (i % 2 ? 0.68 : 0.40);
    window(g, trim, 'dark', f, u, y, 0.11, 0.94, 1.64);
  }
  const [crossX, , crossZ] = position(f, 0, 0.28);
  cross(g, trim, crossX, crestY, crossZ, 0.8);

  if (emberR7) {
    // Ember R7: dressed long side faces that were blank shell —
    // plinth and eave courses, pilasters, ground lights (detail>=1)
    // and upper windows (detail>=2), plus capped roof chimneys.
    const ring = main.rings[0];
    const sign = Math.sign(ring.reduce((area, [x, z], i) => {
      const [u, v] = ring[(i + 1) % ring.length];
      return area + x * v - z * u;
    }, 0)) || 1;
    const edges = ring.map(([x, z], i) => {
      const [u, v] = ring[(i + 1) % ring.length];
      return { x, z, u, v, len: Math.hypot(u - x, v - z) };
    }).filter(e => e.len > 8);
    const longest = Math.max(...edges.map(e => e.len));
    for (const e of edges) {
      if (e.len < Math.max(9, longest * .55)) continue;
      const side = { x: (e.x + e.u) / 2, z: (e.z + e.v) / 2,
        yaw: Math.atan2(sign * (e.v - e.z), sign * (e.x - e.u)) };
      if (Math.hypot(f.x - side.x, f.z - side.z) < 2.5) continue;
      box(g, trim, side, 0, .3, -.03, e.len - .5, .55, .3);
      box(g, trim, side, 0, eave - 1.2, -.03, e.len - .5, .3, .34);
      for (const u of [-2.2, 2.2]) box(g, trim, side, u, .85, -.02, .5, eave - 2.05, .3);
      if (g.detail >= 1) window(g, trim, 'dark', side, 0, 1.1, -.02, 1.15, 1.9);
      if (g.detail >= 2) window(g, trim, 'dark', side, 0, eave - 4.9, -.02, 1.3, 2.3);
    }
    for (const u of [-3.2, 3.2]) {
      box(g, trim, f, u, eave - 2, -13, 1.05, 4.6, 1.05);
      box(g, trim, f, u, eave + 2.6, -13, 1.45, .35, 1.45);
    }
  }

  if (emberR55) {
    // Ember S0 R55: a second pilaster pair on the dressed long
    // side faces at the thirds, capitals over all four pilasters
    // (detail>=2), on the same long edges as Ember R7.
    const ring = main.rings[0];
    const sign = Math.sign(ring.reduce((area, [x, z], i) => {
      const [u, v] = ring[(i + 1) % ring.length];
      return area + x * v - z * u;
    }, 0)) || 1;
    const edges = ring.map(([x, z], i) => {
      const [u, v] = ring[(i + 1) % ring.length];
      return { x, z, u, v, len: Math.hypot(u - x, v - z) };
    }).filter(e => e.len > 8);
    const longest = Math.max(...edges.map(e => e.len));
    for (const e of edges) {
      if (e.len < Math.max(9, longest * .55)) continue;
      const side = { x: (e.x + e.u) / 2, z: (e.z + e.v) / 2,
        yaw: Math.atan2(sign * (e.v - e.z), sign * (e.x - e.u)) };
      if (Math.hypot(f.x - side.x, f.z - side.z) < 2.5) continue;
      for (const u of [-e.len * .18, e.len * .18])
        box(g, trim, side, u, .85, -.1, .5, eave - 2.05, .3);
      if (g.detail >= 2) for (const u of [-2.2, 2.2, -e.len * .18, e.len * .18])
        box(g, trim, side, u, eave - 1.44, -.12, .56, .24, .28);
    }
  }

  if (emberR60 === 2 && g.detail >= 2) {
    // Ember S0 R60 (Santa Maria de Beja, near tier at high detail
    // only): segmented lioz string panels on the dressed long side
    // faces between the Ember R7/R55 pilasters, below the upper
    // centre light level and clear of both pilaster pairs.
    const ring = main.rings[0];
    const sign = Math.sign(ring.reduce((area, [x, z], i) => {
      const [u, v] = ring[(i + 1) % ring.length];
      return area + x * v - z * u;
    }, 0)) || 1;
    const edges = ring.map(([x, z], i) => {
      const [u, v] = ring[(i + 1) % ring.length];
      return { x, z, u, v, len: Math.hypot(u - x, v - z) };
    }).filter(e => e.len > 8);
    const longest = Math.max(...edges.map(e => e.len));
    for (const e of edges) {
      if (e.len < Math.max(9, longest * .55)) continue;
      const side = { x: (e.x + e.u) / 2, z: (e.z + e.v) / 2,
        yaw: Math.atan2(sign * (e.v - e.z), sign * (e.x - e.u)) };
      if (Math.hypot(f.x - side.x, f.z - side.z) < 2.5) continue;
      for (const u of [-e.len * .34, e.len * .34])
        box(g, trim, side, u, 3.62, -.1, e.len * .24, .24, .3);
    }
  }

  if (emberR8) {
    // Ember R8: dressed rear and end faces that were blank shell —
    // plinth and eave courses, pilasters at the thirds, paired
    // ground windows and an upper centre light (detail>=2), plus
    // capped chimneys breaking the rear roof slope.
    const ring = main.rings[0];
    const sign = Math.sign(ring.reduce((area, [x, z], i) => {
      const [u, v] = ring[(i + 1) % ring.length];
      return area + x * v - z * u;
    }, 0)) || 1;
    const edges = ring.map(([x, z], i) => {
      const [u, v] = ring[(i + 1) % ring.length];
      return { x, z, u, v, len: Math.hypot(u - x, v - z) };
    }).filter(e => e.len > 12);
    const longest = Math.max(...edges.map(e => e.len));
    for (const e of edges) {
      if (e.len < Math.max(13, longest * .32)) continue;
      const side = { x: (e.x + e.u) / 2, z: (e.z + e.v) / 2,
        yaw: Math.atan2(sign * (e.v - e.z), sign * (e.x - e.u)) };
      if (Math.hypot(f.x - side.x, f.z - side.z) < 2.5) continue;
      box(g, trim, side, 0, .3, -.03, e.len - .6, .55, .3);
      box(g, trim, side, 0, eave - 1.15, -.03, e.len - .6, .3, .34);
      for (const u of [-e.len * .3, 0, e.len * .3]) {
        box(g, trim, side, u, 1.0, -.02, .5, eave - 2.3, .3);
      }
      if (emberR57) {
        // Ember S0 R57: segmented string panels between the
        // pilasters at the window-head level, recessed behind
        // them, and (detail>=2) capitals over the pilasters
        // below the eave course.
        for (const u of [-e.len * .25, e.len * .25]) {
          box(g, trim, side, u, 4.0, -.05, e.len * .36, .22, .26);
          box(g, trim, side, u, 3.25, -.05, e.len * .36, .22, .26);
        }
        if (g.detail >= 2) for (const u of [-e.len * .3, 0, e.len * .3])
          box(g, trim, side, u, eave - 1.55, -.06, .62, .26, .28);
      }
      if (g.detail >= 2) {
        for (const u of [-e.len * .18, e.len * .18]) {
          window(g, trim, 'dark', side, u, 1.15, -.02, 1.15, 1.9);
        }
        window(g, trim, 'dark', side, 0, eave - 4.9, -.02, 1.3, 2.3);
      }
    }
    for (const u of [-3.4, 3.4]) {
      box(g, trim, f, u, eave - 1.6, -11.5, 1.05, 4.4, 1.05);
      box(g, trim, f, u, eave + 2.8, -11.5, 1.45, .35, 1.45);
    }
  }

  if (emberR10) {
    // Ember R10: dressed side and rear faces that were blank shell —
    // plinth courses, pilasters, and (at detail>=2) ground lights,
    // a rear upper light and capped roof chimneys below the ridge.
    // Gated to the near tier by the parish wrapper.
    const ring = main.rings[0];
    const sign = Math.sign(ring.reduce((area, [x, z], i) => {
      const [u, v] = ring[(i + 1) % ring.length];
      return area + x * v - z * u;
    }, 0)) || 1;
    const edges = ring.map(([x, z], i) => {
      const [u, v] = ring[(i + 1) % ring.length];
      return { x, z, u, v, len: Math.hypot(u - x, v - z) };
    }).filter(e => e.len > 7.5);
    const longest = Math.max(...edges.map(e => e.len));
    for (const e of edges) {
      const side = { x: (e.x + e.u) / 2, z: (e.z + e.v) / 2,
        yaw: Math.atan2(sign * (e.v - e.z), sign * (e.x - e.u)) };
      if (Math.hypot(f.x - side.x, f.z - side.z) < 2.5) continue;
      const rear = e.len > longest * .8;
      box(g, trim, side, 0, .3, -.08, e.len - .5, .55, .26);
      if (rear) box(g, trim, side, 0, eave - 1.15, -.08, e.len - .6, .3, .28);
      for (const u of rear ? [-e.len * .3, e.len * .3] : [-e.len * .32, e.len * .32]) {
        box(g, trim, side, u, 1.0, -.07, .5, eave - 2.3, .26);
      }
      if (g.detail >= 2) {
        if (rear) {
          for (const u of [-e.len * .18, e.len * .18]) {
            window(g, trim, 'dark', side, u, 1.15, -.02, 1.15, 1.9);
          }
          window(g, trim, 'dark', side, 0, eave - 4.9, -.02, 1.3, 2.3);
        } else window(g, trim, 'dark', side, 0, 1.15, -.02, 1.15, 1.9);
      }
    }
    if (g.detail >= 2) for (const u of [-3.4, 3.4]) {
      box(g, trim, f, u, eave - 1, -4, 1.05, 3, 1.05);
      box(g, trim, f, u, eave + 2, -4, 1.45, .35, 1.45);
    }
  }

  for (const side of towers) {
    const size = tower ? 4.1 : Math.max(2.5, Math.min(5.7, width * 0.36));
    const [x, , z] = towerPosition(main, f, side, size, tower);
    const frame = { x, z, yaw: f.yaw };
    const capHeight = towerStyle === 'flat' ? 0.7 : towerStyle === 'dome' ? size * 0.47 : size * 0.59;
    const cornice = height - capHeight;
    box(g, wall, frame, 0, -0.13, 0, size, cornice + 0.13 - (bellStage ? 3.28 : 0), size);
    for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      box(g, trim, frame, u * (size * 0.5 - 0.18), 0, v * (size * 0.5 - 0.18), 0.42, cornice, 0.42);
    }
    if (bellStage) bellStage(g, frame, size, cornice);
    else for (let side = 0; side < 4; side++) {
      archedDoor(g, trim, 'dark', { ...frame, yaw: frame.yaw + side * Math.PI / 2 },
        0, cornice - 3.28, size / 2, size * 0.41, 1.83, 0.58);
    }
    box(g, trim, frame, 0, cornice - 0.44, 0, size + 0.42, 0.44, size + 0.42);
    if (emberR7) {
      // Ember R7: corbels under the tower cornice and a mid string course.
      for (let face = 0; face < 4; face++) {
        const ff = { ...frame, yaw: frame.yaw + face * Math.PI / 2 };
        for (const offset of [-.28, .28]) {
          box(g, trim, ff, offset * size, cornice - .95, size / 2, .34, .4, .3);
        }
      }
      box(g, trim, frame, 0, cornice * .55, 0, size + .24, .3, size + .24);
    }
    if (emberR55 && g.detail >= 2) {
      // Ember S0 R55: a centre dentil between the Ember R7 corbels
      // on each tower face, under the cornice.
      for (let face = 0; face < 4; face++) {
        const ff = { ...frame, yaw: frame.yaw + face * Math.PI / 2 };
        box(g, trim, ff, 0, cornice - .95, size / 2, .3, .4, .3);
      }
    }
    if (emberR8) {
      // Ember R8: corbels under the tower cornice, clear of the
      // bell openings, and a mid-tower string course.
      for (let face = 0; face < 4; face++) {
        const ff = { ...frame, yaw: frame.yaw + face * Math.PI / 2 };
        for (const offset of [-.3, .3]) {
          box(g, trim, ff, offset * size, cornice - .95, size / 2, .34, .4, .3);
        }
      }
      box(g, trim, frame, 0, cornice * .55, 0, size + .24, .3, size + .24);
    }
    if (emberR57 && g.detail >= 2) {
      // Ember S0 R57: a centre dentil between the Ember R8
      // corbels on each tower face, under the cornice.
      for (let face = 0; face < 4; face++) {
        const ff = { ...frame, yaw: frame.yaw + face * Math.PI / 2 };
        box(g, trim, ff, 0, cornice - .95, size / 2, .3, .4, .3);
      }
    }
    if (emberR60 === 1) {
      // Ember S0 R60 (São Mamede, near tier at every preset):
      // interleaved lioz dentils between the Ember R8 corbels and
      // the centre dentil on every tower face, under the cornice,
      // in the same plane as the existing corbels.
      for (let face = 0; face < 4; face++) {
        const ff = { ...frame, yaw: frame.yaw + face * Math.PI / 2 };
        for (const offset of [-.15, .15]) {
          box(g, trim, ff, offset * size, cornice - .95, size / 2, .42, .48, .3);
        }
      }
    }
    if (emberR60 === 2 && g.detail >= 2) {
      // Ember S0 R60 (Santa Maria de Beja, near tier at high
      // detail only): interleaved dentils on the street tower
      // face between the centre dentil and the Ember R7 corbels.
      const ff = { ...frame, yaw: frame.yaw };
      for (const offset of [-.14, .14]) {
        box(g, trim, ff, offset * size, cornice - .95, size / 2, .34, .44, .3);
      }
    }
    if (emberR10) {
      // Ember R10: corbels under the tower cornice and a mid-tower
      // string course below the bell stage.
      for (let face = 0; face < 4; face++) {
        const ff = { ...frame, yaw: frame.yaw + face * Math.PI / 2 };
        for (const offset of [-.3, .3]) {
          box(g, trim, ff, offset * size, cornice - .95, size / 2 - .04, .34, .4, .22);
        }
      }
      box(g, trim, frame, 0, cornice * .55, 0, size + .1, .3, size + .1);
    }
    if (towerStyle === 'flat') {
      for (const offset of [-0.36, 0, 0.36]) {
        for (const v of [-1, 1]) {
          box(g, trim, frame, offset * size, cornice, v * size * 0.42, size * 0.21, capHeight, size * 0.19);
        }
      }
    } else if (towerStyle === 'dome') {
      g.lathe(trim, x, cornice, z, [[0, 0], [size * 0.48, 0], [size * 0.41, capHeight * 0.45],
        [size * 0.22, capHeight * 0.73], [size * 0.09, capHeight * 0.88], [0, capHeight]],
      g.detail < 2 ? 8 : 16);
    } else {
      g.cylinder('tile', x, cornice, z, size * 0.76, capHeight, 4, 0, f.yaw + Math.PI / 4);
    }
  }
}

export function civic(g, part, {
  height, rise = 2.8, wall = 'white', trim = 'lioz', rows = 2, bays = 5,
  style = 'classical', allSides = false,
}, tier = 0) {
  const eave = height - rise;
  roof(g, 'tile', part, eave, rise);
  const f = facade(part), spacing = f.w * 0.88 / bays;
  const wreath = style === 'classical' || style === 'baroque';
  const floors = eave * 0.86 / rows;
  theatreWalls(g,part,eave,height,f,spacing,floors,trim,wall,tier,style==='deco');
  if (style!=='deco' || tier<2) {
    box(g, trim, f, 0, eave - 0.51, 0.09, f.w, 0.4, 0.57);
    box(g, trim, f, 0, 0.05, 0.06, f.w, 0.34, 0.45);
  }
  if (wreath) box(g, trim, f, 0, floors - .1, .10, f.w, .24, .42);
  if (style === 'deco' && tier<2) {
    for (const u of [-0.47, -0.26, 0.26, 0.47]) {
      box(g, trim, f, u * f.w, 0.25, 0.23, f.w * 0.024, eave - 0.07, 0.56);
    }
    box(g, trim, f, 0, eave - 0.2, 0.25, f.w * 0.49, rise + 0.2, 0.51);
  }
  if (allSides) {
    const ring = part.rings[0];
    const winding = Math.sign(ring.reduce((sum, [x, z], i) => {
      const [u, v] = ring[(i + 1) % ring.length];
      return sum + x * v - z * u;
    }, 0));
    for (let i = 0; i < ring.length; i++) {
      const [x, z] = ring[i], [u, v] = ring[(i + 1) % ring.length];
      const w = Math.hypot(u - x, v - z);
      if (w < 7) continue;
      const yaw = Math.atan2(winding * (v - z), winding * (x - u));
      const side = { x: (x + u) / 2, z: (z + v) / 2, yaw };
      if (Math.hypot(f.x - side.x, f.z - side.z) < 0.2) continue;
      const bays = Math.floor(w / (g.detail < 2 ? 6.4 : 4.6));
      for (let level = 0; level < rows; level++) {
        for (let bay = 0; bay < bays; bay++) {
          window(g, trim, 'dark', side, w * ((bay + 0.5) / bays - 0.5), 1.1 + level * floors,
            0.1, 1.3, Math.min(2.1, floors * 0.56));
        }
      }
    }
  }
}

export function court(g, part, stone, wallHeight, thickness, top, crenels = false, finishSpan) {
  const path = part.rings[0].map(([x, z, y]) => [x, z, Math.min(top - wallHeight, y)]);
  // The wall face follows the terrain at the toe and the surveyed crown at the top.
  for (let i = 0; i < path.length; i++) {
    const [x, z, y] = path[i], [u, v, h] = path[(i + 1) % path.length];
    const span = Math.hypot(u - x, v - z);
    if (span < 0.05) continue;
    const base = Math.min(y, h) - 0.28;
    if (finishSpan?.(path[i], path[(i+1)%path.length], base, top, thickness)) continue;
    const a = [x, base, z], b = [u, base, v];
    const profile = wallFoundation(g.landmarkId, a, b);
    if (profile) {
      drawFoundation(g, stone, a, b, profile, top, thickness, 'court wall', thickness * .25);
      continue;
    }
    g.traceFoundation?.({ role: 'court wall', a, b });
    g.box(stone, (x + u) / 2, base, (z + v) / 2, span + thickness * 0.25,
      top - base, thickness, Math.atan2(z - v, u - x));
  }
  if (crenels) {
    merlonWall(g, stone, path.map(([x, z]) => [x, z, 0]), {
      base: top - 0.31, height: 0.30, thickness: thickness * 0.72, closed: true, seat: 'wall top',
    });
  }
}

export function lowWing(g, part, wall, height, rise) {
  const eave = part.center[2] + height - rise;
  outline(g, wall, part, Math.min(...part.rings[0].map(p => p[2])) - 0.19,
    eave - Math.min(...part.rings[0].map(p => p[2])) + 0.19);
  roof(g, 'tile', part, eave, rise);
}

function theatreWalls(g,part,eave,height,front,spacing,floor,trim,wall,tier,deco) {
  shellFaces(g,part,baseOf(part),eave,wall,(f,i,k)=>{
    if (k) return;
    const [x,,z]=f.point(f.w/2,0);
    if (Math.hypot(x-front.x,z-front.z)>.002) return;
    if (!deco) f.relief(trim,[[f.w*.29,eave-.13],[f.w*.50,height],[f.w*.71,eave-.13]],.31,-.08);
    if (deco && tier===2) {
      f.bar(trim,0,eave-.51,f.w,.4,0,-.17);
      f.bar(trim,0,.05,f.w,.34,0,-.10);
      f.bar(trim,f.w*.255,eave-.2,f.w*.49,height-eave+.2,.01,-.21);
    }
    const n=tier ? 5 : 10;
    for (let j=-2;j<=2;j++) {
      const u=f.w/2+j*spacing;
      const center=Math.abs(j)<2;
      if (center) {
        const half=deco ? 1.075 : Math.min(spacing*.34,1.075);
        const outer=arched(u,.18,half+.15,2.49,.77,n);
        const throat=arched(u,.21,half,2.42,.66,n);
        f.opening([[outer,0],[throat,.15,trim],[throat,deco ? .58 : .84,trim]],'dark');
      } else {
        const sash=rectangle(u-.54,1.25,1.08,2.19);
        f.opening([[sash,0],[sash,.24,trim]],'dark');
      }
      const y=floor*1.24;
      const w=Math.min(spacing*.49,1.47);
      if (deco && center) {
        const shape=arched(u,y,w/2,1.79,.61,n);
        f.opening([[shape,0],[shape,.49,trim]],'dark');
      } else {
        const window=rectangle(u-w/2,y,w,floor*.46);
        f.opening([[rectangle(u-w/2-.11,y-.09,w+.22,floor*.46+.20),0],
          [window,.11,trim],[window,.32,trim]],'dark');
      }
      if (!deco && !tier) {
        const top=y+floor*.46+.35, width=w*.76;
        f.relief(trim,[[u-width,top],[u,top+.43],[u+width,top],
          [u+width*.91,top-.12],[u,top+.26],[u-width*.91,top-.12]],0,-.17);
      }
    }
  });
}
