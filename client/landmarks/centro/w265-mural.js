import { hash32 } from '../../../shared/hash.js';
import { linearToSrgb, srgbToLinear } from '../stone-texture.js';
import { at } from './geometry.js';

const WIDTH = 1024, HEIGHT = 128;
const CREAM = [226, 218, 191], INK = [46, 67, 93], BLUE = [84, 121, 143];
const GREEN = [115, 133, 109], OCHRE = [167, 130, 77], WINE = [147, 88, 70];
let mipmaps;

/** Original small polychrome scenes on a continuous UV strip. */
export function rossioMuralMipmaps() {
  if (mipmaps) return mipmaps;
  const pixels = new Uint8Array(WIDTH * HEIGHT * 4);
  const pixel = (x, y, color) => {
    if (x < 0 || x >= WIDTH || y < 0 || y >= HEIGHT) return;
    const index = (y * WIDTH + x) * 4;
    pixels[index] = color[0];
    pixels[index + 1] = color[1];
    pixels[index + 2] = color[2];
    pixels[index + 3] = 255;
  };
  function rect(x0, y0, x1, y1, color) {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) pixel(x, y, color);
  }
  function polygon(points, color) {
    const min = Math.max(0, Math.floor(Math.min(...points.map(p => p[1]))));
    const max = Math.min(HEIGHT, Math.ceil(Math.max(...points.map(p => p[1]))));
    for (let y = min; y < max; y++) {
      const crossings = [];
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const [ax, ay] = points[j], [bx, by] = points[i];
        if ((ay > y + .5) !== (by > y + .5)) crossings.push(ax + (bx - ax) * (y + .5 - ay) / (by - ay));
      }
      crossings.sort((a, b) => a - b);
      for (let i = 0; i + 1 < crossings.length; i += 2) {
        for (let x = Math.ceil(crossings[i]); x < crossings[i + 1]; x++) pixel(x, y, color);
      }
    }
  }
  function disc(x, y, rx, ry, color) {
    polygon(Array.from({ length: 14 }, (_, i) => [x + rx * Math.cos(i * Math.PI / 7),
      y + ry * Math.sin(i * Math.PI / 7)]), color);
  }
  function person(x, y, coat, right, skirt, hood = false) {
    const at = (points, color) => polygon(points.map(([u, v]) => [x + right * u, y + v]), color);
    at([[-7, 25], [-3, 32], [7, 31], [11, 12], [15, 2], [-14, 2]], INK);
    at([[-5, 28], [5, 29], [8, 15], [12, 4], [-11, 4], [-7, 15]], coat);
    at([[-11, 3], [11, 3], [skirt ? 16 : 9, -17], [-12, -17]], skirt ? BLUE : INK);
    at([[-11, -16], [-5, -16], [-7, -27], [-17, -27]], INK);
    at([[2, -16], [9, -16], [13, -27], [5, -27]], INK);
    at([[3, 28], [8, 29], [13, 19], [20, 16], [18, 13], [9, 15]], coat);
    disc(x + right * 2, y + 36, 5, 7, OCHRE);
    if (hood) at([[-12, 24], [-8, 39], [0, 49], [10, 44], [11, 33], [5, 37],
      [3, 43], [-3, 37], [5, 27], [11, 19], [-9, 20]], coat);
    else {
      disc(x + right * 2, y + 41, 10, 2.8, INK);
      disc(x + right * 2, y + 43, 6, 3.2, INK);
    }
  }
  function animal(x, y, scale, coat = OCHRE) {
    const shape = (points, color) => polygon(points.map(([u, v]) => [x + u * scale, y + v * scale]), color);
    shape([[-25, 4], [-17, 15], [8, 16], [18, 11], [25, 14], [34, 8], [31, 1],
      [18, 2], [12, -3], [-17, -3]], INK);
    shape([[-21, 5], [-16, 13], [7, 13], [17, 9], [10, 0], [-16, -1]], coat);
    shape([[-18, 0], [-12, 0], [-14, -15], [-19, -15]], INK);
    shape([[6, 0], [12, 0], [14, -14], [9, -14]], INK);
    shape([[24, 12], [26, 19], [31, 19], [28, 12]], INK);
  }
  rect(0, 0, WIDTH, HEIGHT, CREAM);
  for (let panel = 0; panel < 4; panel++) {
    const x = panel * 256, end = x + 256;
    rect(x + 4, 9, end - 4, 119, BLUE);
    rect(x + 8, 13, end - 8, 115, CREAM);
    polygon([[x + 9, 47], [x + 44, 75], [x + 87, 67], [x + 139, 90],
      [x + 184, 69], [x + 247, 86], [x + 247, 14], [x + 9, 14]], [174, 178, 153]);
    polygon([[x + 9, 31], [x + 91, 48], [x + 169, 40], [x + 247, 57],
      [x + 247, 14], [x + 9, 14]], [187, 165, 119]);
    for (let i = 0; i < 10; i++) {
      const at = x + 18 + i * 24;
      const y = 41 + hash32(panel, i) % 46;
      if (i % 3 === panel % 3) {
        rect(at - 1, y - 18, at + 2, y, OCHRE);
        disc(at, y, 7, 12, GREEN);
        disc(at - 5, y - 3, 5, 7, GREEN);
      } else {
        polygon([[at - 6, y], [at + 4, y + 6], [at + 12, y], [at + 12, y - 9],
          [at - 6, y - 9]], [205, 194, 162]);
        polygon([[at - 8, y], [at + 4, y + 7], [at + 13, y]], WINE);
      }
    }
    if (panel === 0) {
      // Caramulo cloaks above the village path.
      person(x + 78, 47, WINE, 1, true, true);
      person(x + 119, 49, BLUE, -1, true, true);
      person(x + 186, 43, GREEN, -1, false);
      disc(x + 170, 52, 9, 5, OCHRE);
    } else if (panel === 1) {
      // A herder and a flock spread across the slope.
      rect(x + 66, 22, x + 68, 87, INK);
      person(x + 52, 49, GREEN, 1, false);
      for (const [e, n, scale] of [[101, 56, .55], [148, 51, .49], [190, 41, .61], [136, 28, .63]]) {
        animal(x + e, n, scale, CREAM);
      }
    } else if (panel === 2) {
      // An ox cart bringing provisions into town.
      animal(x + 188, 39, 1.18);
      rect(x + 94, 44, x + 167, 47, INK);
      polygon([[x + 59, 63], [x + 126, 63], [x + 116, 41], [x + 64, 41]], WINE);
      for (const e of [69, 88, 106]) disc(x + e, 68, 9, 12, OCHRE);
      disc(x + 91, 40, 17, 17, INK);
      disc(x + 91, 40, 13, 13, OCHRE);
      rect(x + 89, 24, x + 93, 56, INK);
      rect(x + 76, 38, x + 107, 42, INK);
      person(x + 47, 42, BLUE, 1, false);
    } else {
      // A market stall framed by two figures and baskets.
      for (const e of [70, 177]) rect(x + e, 27, x + e + 2, 78, INK);
      polygon([[x + 54, 72], [x + 78, 89], [x + 172, 89], [x + 194, 72]], WINE);
      rect(x + 66, 55, x + 181, 59, INK);
      for (const e of [87, 116, 143, 166]) disc(x + e, 61, 8, 4, OCHRE);
      person(x + 56, 43, BLUE, 1, true);
      person(x + 182, 44, GREEN, -1, false);
      disc(x + 153, 27, 16, 5, WINE);
    }
    for (let i = 0; i < 22; i++) {
      const at = x + 12 + i * 11;
      disc(at, 6, 3, 1.4, INK);
      disc(at + 3, 122, 3, 1.4, INK);
    }
  }
  const tone = Float32Array.from({ length: WIDTH * HEIGHT / 16 }, (_, i) =>
    .95 + (hash32(i % (WIDTH / 4), Math.floor(i / (WIDTH / 4))) & 255) / 2550);
  for (let y = 0; y < HEIGHT; y++) for (let x = 0; x < WIDTH; x++) {
    const i = (y * WIDTH + x) * 4;
    const fade = tone[(y >> 2) * (WIDTH >> 2) + (x >> 2)];
    const joint = x % 4 === 0 || y % 6 === 0 ? .08 : 0;
    for (let c = 0; c < 3; c++) pixels[i + c] = Math.min(255, pixels[i + c] * fade * (1 - joint) + 157 * joint);
  }

  const decode = Float32Array.from({ length: 256 }, (_, i) => srgbToLinear(i));
  const encode = Uint8Array.from({ length: 4097 }, (_, i) => Math.round(linearToSrgb(i / 4096)));
  const linear = Float32Array.from(pixels, value => decode[value]);
  const levels = [{ data: pixels, width: WIDTH, height: HEIGHT }];
  for (let width = WIDTH, height = HEIGHT, source = linear; width > 1 || height > 1;) {
    const w = Math.max(1, width / 2), h = Math.max(1, height / 2);
    const next = new Float32Array(w * h * 4), rgba = new Uint8Array(next.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const a = (2 * y * width + 2 * x) * 4;
      const dx = width > 1 ? 4 : 0, dy = height > 1 ? width * 4 : 0;
      const b = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) {
        next[b + c] = (source[a + c] + source[a + dx + c] + source[a + dy + c] + source[a + dx + dy + c]) / 4;
        rgba[b + c] = encode[Math.round(next[b + c] * 4096)];
      }
      rgba[b + 3] = 255;
    }
    levels.push({ data: rgba, width: w, height: h });
    width = w;
    height = h;
    source = next;
  }
  mipmaps = levels;
  return levels;
}

export function rossioMural(g, site, tier) {
  const path = site.wall;
  const stations = [0];
  for (let i = 1; i < path.length; i++) {
    stations.push(stations[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][2] - path[i - 1][2]));
  }
  const length = stations.at(-1), height = 2.85;
  const back = path.map(([x, y, z], i) => {
    const before = path[Math.max(0, i - 1)], after = path[Math.min(i + 1, path.length - 1)];
    const dx = after[0] - before[0], dz = after[2] - before[2], span = Math.hypot(dx, dz);
    return [x + dz / span * .46, y, z - dx / span * .46];
  });
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]];
    const dx = b[0] - a[0], dz = b[2] - a[2], span = stations[i] - stations[i - 1];
    const face = at(g, { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, z: (a[2] + b[2]) / 2,
      yaw: Math.atan2(dz, dx) * 180 / Math.PI });
    const grade = b[1] - a[1];
    const points = (low, high, outward) => [
      [a[0], a[1] + low, a[2]], [b[0], b[1] + low, b[2]],
      [b[0], b[1] + high, b[2]], [a[0], a[1] + high, a[2]],
    ].map(([x, y, z]) => [x - dz / span * outward, y, z + dx / span * outward]);
    const stoneUV = [[0, 0], [span / 3, 0], [span / 3, 1], [0, 1]];
    const [footA, footB, topB, topA] = points(-.35, height, 0);
    const [rearA, rearB] = [back[i - 1], back[i]];
    const rise = ([x, y, z], dy) => [x, y + dy, z];
    g.quad('stone', footA, footB, topB, topA, stoneUV);
    g.quad('stone', rise(rearB, -.35), rise(rearA, -.35), rise(rearA, height), rise(rearB, height), stoneUV);
    if (i === 1) g.quad('stone', rise(rearA, -.35), footA, topA, rise(rearA, height), stoneUV);
    if (i === path.length - 1) g.quad('stone', footB, rise(rearB, -.35), rise(rearB, height), topB, stoneUV);
    g.quad('mural', ...points(.40, height - .21, .023), [
      [stations[i - 1] / length, 0], [stations[i] / length, 0],
      [stations[i] / length, 1], [stations[i - 1] / length, 1],
    ]);
    face.beam('trim', [-span / 2, height - grade / 2, -.15], [span / 2, height + grade / 2, -.15], .19, .62);
    if (tier < 2) {
      face.beam('trim', [-span / 2, .30 - grade / 2, -.06], [span / 2, .30 + grade / 2, -.06], .17, .32);
    }
    if (tier === 0) {
      for (let x = -span / 2 + .25; x < span / 2; x += .42) {
        const y = height + x / span * grade;
        face.box('trim', x, y, -.21, .14, .59, .19);
      }
      face.beam('trim', [-span / 2, height + .6 - grade / 2, -.21],
        [span / 2, height + .6 + grade / 2, -.21], .13, .29);
    }
  }
}
