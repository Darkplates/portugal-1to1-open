import { beam, box, lathe, point, prism, shade } from './geometry.js';
import { clamp, frame } from './site.js';

const WOOD = 0x462e23;
const CANVAS = 0xffedc2;

export function windmill(solid, sails, source, shape, palette, config, level, seed) {
  const building = Boolean(shape);
  const { x, y } = shape ?? source;
  const ground = building ? source.groundZ : source.z;
  const base = building ? Math.min(source.baseZ, ground) - 0.39 : ground - 0.20;
  const angle = Number.isFinite(source.dir) && source.dir >= 0
    ? source.dir * Math.PI / 180 : seed / 0x100000000 * Math.PI * 2;
  const f = frame(x, y, -Math.cos(angle), Math.sin(angle));
  const radius = building ? clamp(Math.max(...shape.vertices.map(([a, b]) => Math.hypot(a - x, b - y))) * 1.025 + 0.055,
    1.1, 8) : 2.26;
  const tip = building ? ground + source.height + Math.max(0.32, radius * 0.17) : ground + 6.32;
  const rise = building ? Math.max(clamp(source.roofHeight || 0, 0, source.height * 0.48), radius * 0.64) : 1.94;
  const eave = Math.max(ground + 1.3, tip - rise);
  const sides = level === 1 ? 8 : config.round;
  // Circumscribe the footprint at the cylinder's apothem to avoid intersecting façades.
  const shell = radius / Math.cos(Math.PI / sides);
  const top = building ? shell : shell * 0.82;
  // A mapped building still has its original vertical walls inside the shell.
  const skirt = building ? shell * 1.105 : shell;
  const thatch = palette.north || palette.schist;
  lathe(solid, f, [[0, base], [skirt, base], [skirt, ground + 0.29], [top, eave]],
    sides, thatch ? palette.stone : 0xfffdf3);
  const band = palette.azores ? 0x982e23 : palette.barra;
  // Follow the batter of the whitewashed drum instead of a floating hoop.
  const at = h => (skirt + (top - skirt) * (h - .29) / (eave - ground - .29)) * 1.012;
  lathe(solid, f, [[at(.29), ground + .29], [at(.64), ground + .64]], sides, band);
  const peak = Math.max(tip + .48, eave + top * .89);
  lathe(solid, f, [[0, eave], [top * 1.09, eave], [top * 1.09, eave + .16], [0, peak]],
    sides, thatch ? 0x95764a : palette.azores ? 0xb23223 : palette.oeste ? 0x49332b : 0x8e3724);
  if (level === 0) {
    const doorFace = skirt + 0.08;
    lathe(solid, f, [[top * 1.085, eave - .21], [top * 1.085, eave]], sides, WOOD);
    if (eave - ground > 3.2) {
      const centre = ground + (eave - ground) * .64;
      const front = at(centre - ground - .34) + .04;
      box(solid, f, -.32, .32, centre - .36, centre + .36, front - .34, front, band);
      box(solid, f, -.21, .21, centre - .25, centre + .25, front - .04, front + .025, 0x281e1b);
    }
    box(solid, f, -0.53, 0.53, ground, Math.min(eave - 0.12, ground + 1.67), doorFace - 0.26, doorFace,
      palette.barra);
    box(solid, f, -0.34, 0.34, ground, Math.min(eave - 0.26, ground + 1.51), doorFace - 0.02, doorFace + 0.015,
      0x392c22);
  }
  const h = Math.max(ground + 1.5, eave - radius * .11);
  const v = Math.max(shell + .65, skirt + .30, top * 1.09 + .24);
  const span = Math.min(h - ground - 0.28, radius * 1.95, 10);
  const phase = ((seed >>> 18) / 16384) * Math.PI * 2;
  const moving = level === 0 && config.motion;
  const batch = moving ? sails : solid;
  if (moving) batch.rotor = [...point(f, 0, h, v), phase, f.nx, -f.ny];
  const rotation = moving ? 0 : phase;
  box(solid, f, -0.15, 0.15, h - 0.15, h + 0.15, top - 0.26, v + 0.14, WOOD);
  for (let arm = 0; arm < 4; arm++) {
    const a = rotation + Math.PI * arm / 2;
    const dx = Math.cos(a), dy = Math.sin(a);
    const hub = [0, h], head = [span * dx, h + span * dy];
    const root = [span * 0.12 * dx, h + span * 0.12 * dy];
    const corner = [span * (dx * 0.74 - dy * 0.57), h + span * (dy * 0.74 + dx * 0.57)];
    beam(batch, f, ...hub, ...head, .17, v - .082, v + .085, WOOD);
    // Two wind-catching sides and a shallow crease through the middle of the sail.
    const p = point(f, ...root, v), q = point(f, ...head, v), r = point(f, ...corner, v);
    const wrinkle = point(f, (root[0] + head[0] + corner[0]) / 3, (root[1] + head[1] + corner[1]) / 3,
      v + span * 0.052);
    const edges = config.rigging && level === 0 ? [[p, q, wrinkle], [q, r, wrinkle], [r, p, wrinkle]] : [[p, q, r]];
    for (let j = 0; j < edges.length; j++) {
      const cloth = shade(CANVAS, j === 1 ? .74 : j === 2 ? .86 : 1);
      batch.face(cloth, edges[j]);
      batch.face(cloth, [...edges[j]].reverse());
    }
    if (level === 0 && config.rigging) {
      beam(batch, f, ...head, ...corner, .10, v - .05, v + .055, WOOD);
      beam(batch, f, ...corner, ...root, .065, v - .045, v + .04, WOOD);
      if (palette.oeste || palette.alentejo) {
        // Suspend the whistle outside the canvas along the outer stay.
        const u = head[0] * 0.45 + corner[0] * 0.55 + dx * 0.14 - dy * 0.085;
        const z = head[1] * 0.45 + corner[1] * 0.55 + dy * 0.14 + dx * 0.085;
        beam(batch, f, ...head, u, z, 0.032, v + 0.04, v + 0.075, WOOD);
        beam(batch, f, u, z, ...corner, 0.032, v + 0.04, v + 0.075, WOOD);
        // A visible clay body and narrow neck on the travadoiro.
        lathe(batch, f, [[0, z - .20], [.14, z - .16], [.175, z + .03], [.06, z + .16],
          [.09, z + .22], [.052, z + .22], [.052, z + .13]], 5, 0xb54b24, u, v + .06);
      }
    }
  }
  batch.rotor = null;
}

export function pillory(batch, x, y, h, palette, config, seed) {
  const f = frame(x, y, 1, 0);
  const stone = palette.stone;
  const sun = shade(stone, 1.19), shadow = shade(stone, .68);
  for (let i = 0; i < 3; i++) {
    const w = 0.74 - 0.16 * i;
    const z = h - 0.10 + i * 0.21;
    box(batch, f, -w, w, z, z + .21, -w, w, [shadow, stone, sun][i]);
  }
  const base = h + 0.53;
  const height = 1.9 + (seed % 7) * 0.14;
  const top = base + height;
  lathe(batch, f, [[.37, base], [.37, base + .14], [.25, base + .24]], config.arch, shadow);
  lathe(batch, f, [[.25, base + .24], [.19, base + .36], [.155, top - .24]], config.arch, sun);
  lathe(batch, f, [[.155, top - .24], [.30, top - .13], [.30, top]], config.arch, shadow);
  // Projecting ironwork below the capital, with a clear gap above the shaft moulding.
  box(batch, f, -.56, .56, top - .35, top - .26, -.05, .05, 0x322c29);
  box(batch, f, -.05, .05, top - .35, top - .26, -.56, .56, 0x322c29);
  if (palette.south) {
    box(batch, f, -.32, .32, top, top + .24, -.32, .32, sun);
    lathe(batch, f, [[.18, top + .24], [.15, top + .53], [0, top + .73]], 6, stone);
    for (const u of [-0.19, 0.19]) {
      for (const v of [-0.19, 0.19]) {
        lathe(batch, f, [[.092, top + .24], [0, top + .57]], 4, stone, u, v);
      }
    }
  } else {
    lathe(batch, f, [[.30, top], [.37, top + .13], [.27, top + .23], [.10, top + .58],
      [.14, top + .67], [0, top + .83]], config.arch, sun);
  }
}
