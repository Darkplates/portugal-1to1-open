import { mulberry32 } from '../../shared/hash.js';

export const HORTA_WIDTH = 3.64;
export const HORTA_DEPTH = 2.74;
export const HORTA_MODELS = Object.freeze({
  north: ['horta-north', 'horta-north-canes'],
  centre: ['horta-centre', 'horta-centre-canes'],
  south: ['horta-south', 'horta-south-canes'],
});

const CANE = 0xa59564;
const SOIL = [0x705038, 0x7d563b, 0x59402d];
const STEM = 0x96a366;
const KALE = [0x486541, 0x576f4e, 0x66805c];
const GREENS = [0x5b782e, 0x718e43, 0x7b9747];
const VINES = [0x3f6029, 0x557c33, 0x789040];

function bed(mesh, z, color) {
  const a = [-1.76, -.22, z - .32], b = [1.76, -.22, z - .32];
  const c = [1.76, -.22, z + .32], d = [-1.76, -.22, z + .32];
  const aw = [-1.61, .13, z - .22], bw = [1.61, .13, z - .22];
  const cw = [1.61, .13, z + .22], dw = [-1.61, .13, z + .22];
  mesh.quad(a, aw, bw, b, color);
  mesh.quad(b, bw, cw, c, color);
  mesh.quad(c, cw, dw, d, color);
  mesh.quad(d, dw, aw, a, color);
  mesh.quad(aw, dw, cw, bw, color);
}

function leaves(mesh, x, y, z, radius, sides, colors, phase) {
  const base = [x, y, z], centre = [x, y + radius * .24, z];
  for (let i = 0; i < sides; i++) {
    const theta = phase + i * Math.PI * 2 / sides;
    const dx = Math.cos(theta), dz = Math.sin(theta);
    const tip = [x + dx * radius, y + radius * .19, z + dz * radius];
    const shoulder = [x + dx * radius * .61, y + radius * .35, z + dz * radius * .61];
    const w = radius * .24;
    const left = [shoulder[0] - dz * w, y + radius * .12, shoulder[2] + dx * w];
    const right = [shoulder[0] + dz * w, shoulder[1], shoulder[2] - dx * w];
    const color = colors[i % colors.length];
    mesh.tri(centre, left, shoulder, color);
    mesh.tri(left, tip, shoulder, color);
    mesh.tri(centre, shoulder, right, colors[(i + 1) % colors.length]);
    mesh.tri(shoulder, tip, right, colors[(i + 1) % colors.length]);
    mesh.tri(base, right, left, color);
  }
}

function caneFrame(mesh, z, region, far, random) {
  for (const x of [-1.47, -.49, .49, 1.47]) {
    const top = [x + .10, 1.72, z], front = [x, -.15, z - .26];
    mesh.beam(front, top, .021, .014, 3, CANE);
    mesh.beam([x - .08, -.15, z + .26], top, .019, .012, 3, CANE);
    if (far) continue;
    const tomato = region !== 'north';
    for (const y of [.50, .92, 1.39]) {
      const side = random() < .5 ? -.12 : .12;
      leaves(mesh, x + side, y, z, .15 + random() * .075, 3, VINES, random() * Math.PI);
      if (tomato && y < 1.2 && random() < .65) {
        mesh.solid(x + side, z + .06, [[y - .09, 0], [y - .053, .035], [y - .02, 0]],
          5, [0xb34b32, 0xd16338]);
      }
    }
  }
  mesh.beam([-1.57, 1.68, z], [1.65, 1.68, z], .022, .017, 3, CANE);
}

/** One mesh per plot, including soil, crops and the enclosure. */
export function hortaMesh(mesh, far, region, framed) {
  const random = mulberry32(0x484f5254 + region.charCodeAt(0));
  const rows = [-.91, 0, .91];
  for (const [row, z] of rows.entries()) {
    bed(mesh, z, SOIL[row]);
    if (row === 2 && framed) {
      caneFrame(mesh, z, region, far, random);
      continue;
    }
    const tall = row === 0;
    const count = far ? 3 : tall ? 6 : 8;
    for (let i = 0; i < count; i++) {
      const x = (i / (count - 1) - .5) * 2.70 + (random() - .5) * .10;
      const radius = tall ? .19 + random() * .079 : .11 + random() * .065;
      const height = tall ? (region === 'north' ? .74 : .53) + random() * .24 : .16 + random() * .04;
      const phase = random() * Math.PI;
      if (tall) mesh.beam([x, .11, z], [x + .036, height + .02, z], .026, .016, 4, STEM);
      if (far) mesh.crown(x, height, z, radius, tall ? .23 : .12, radius * .8, 3, tall ? KALE : GREENS);
      else if (tall || row === 2 || region === 'south') {
        leaves(mesh, x, height, z, radius, tall ? 5 : 4, tall ? KALE : GREENS, phase);
        if (tall) leaves(mesh, x + .036, height + .085, z, radius * .73, 3, KALE, phase + .6);
      } else {
        // Slender onion leaves give the middle row a different outline from the brassicas.
        for (const [dx, dz] of [[-.065, -.024], [.057, -.058], [.033, .075]]) {
          mesh.tri([x - .018, .13, z], [x + .018, .13, z], [x + dx, .36 + random() * .13, z + dz], GREENS[1]);
          mesh.tri([x + .018, .13, z], [x - .018, .13, z], [x + dx, .36, z + dz], GREENS[0]);
        }
      }
    }
  }
  if (!far) {
    for (const x of [-1.76, 0, 1.76]) mesh.cylinder(x, -.19, -1.32, .82, .026, .022, 4, CANE);
    for (const y of [.35, .58]) mesh.beam([-1.76, y, -1.32], [1.76, y, -1.32], .009, .009, 3, 0x827c6b);
  }
}
