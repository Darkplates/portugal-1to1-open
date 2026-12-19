import { mulberry32 } from '../../shared/hash.js';
import { HAIR, OUTFITS, SKIN, WARDROBES, normalizeAppearance } from './appearance.js';

const TAU = 2 * Math.PI;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const lerp = (a, b, t) => a + (b - a) * t;
const tint = (color, amount) => [16, 8, 0].reduce((result, shift) =>
  result | (clamp(Math.round(((color >> shift) & 255) * amount), 0, 255) << shift), 0);

function linear(value) {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function makeRig(shoulders, hips) {
  const bones = [];
  function add(name, parent, x, y, z = 0) {
    const index = bones.length;
    bones.push({ name, parent, position: [x, y, z] });
    return index;
  }
  const pelvis = add('pelvis', -1, 0, 0.91);
  const chest = add('chest', pelvis, 0, 1.16);
  const neck = add('neck', chest, 0, 1.443);
  const head = add('head', neck, 0, 1.522);
  for (const [side, sign] of [['L', 1], ['R', -1]]) {
    const arm = add('arm' + side, chest, sign * shoulders, 1.392);
    const forearm = add('forearm' + side, arm, sign * shoulders, 1.126);
    const hand = add('hand' + side, forearm, sign * shoulders, 0.887);
    add('index' + side, hand, sign * (shoulders - 0.012), 0.814, -0.013);
    const thigh = add('thigh' + side, pelvis, sign * hips, 0.901);
    const shin = add('shin' + side, thigh, sign * hips, 0.488);
    add('foot' + side, shin, sign * hips, 0.075);
  }
  return bones;
}

// Each ring is [height, x radius, z radius, optional x/z center]. Caps and side walls share weights.
class GeometryWriter {
  positions = [];
  colors = [];
  skinIndex = [];
  skinWeight = [];
  indices = [];
  swatches = new Map();

  vertex(x, y, z, color, weight) {
    const index = this.positions.length / 3;
    this.positions.push(x, y, z);
    if (!this.swatches.has(color)) this.swatches.set(color,
      [linear(color >> 16), linear((color >> 8) & 255), linear(color & 255)]);
    this.colors.push(...this.swatches.get(color));
    if (typeof weight === 'number') {
      this.skinIndex.push(weight, 0, 0, 0);
      this.skinWeight.push(1, 0, 0, 0);
    } else {
      const [a, b, second] = weight(y);
      const mix = Math.round(second * 65536) / 65536;
      this.skinIndex.push(a, b, 0, 0);
      this.skinWeight.push(1 - mix, mix, 0, 0);
    }
    return index;
  }

  rings(profile, segments, color, weight, { centerX = 0, centerZ = 0, modulate, caps = true } = {}) {
    const start = this.positions.length / 3;
    for (let row = 0; row < profile.length; row++) {
      const [y, rx, rz, cx = centerX, cz = centerZ] = profile[row];
      for (let i = 0; i < segments; i++) {
        const angle = TAU * i / segments;
        const x = cx + rx * Math.cos(angle), z = cz + rz * Math.sin(angle);
        const delta = modulate?.(row, angle) ?? 0;
        this.vertex(x, y + delta, z, Array.isArray(color) ? color[row] : color, weight);
      }
    }
    for (let row = 1; row < profile.length; row++) {
      const bottom = start + (row - 1) * segments, top = bottom + segments;
      for (let i = 0; i < segments; i++) {
        const j = (i + 1) % segments;
        this.indices.push(bottom + i, top + i, top + j, bottom + i, top + j, bottom + j);
      }
    }
    if (!caps) return;
    for (const row of [0, profile.length - 1]) {
      const [y, , , x = centerX, z = centerZ] = profile[row];
      const center = this.vertex(x, y, z, Array.isArray(color) ? color[row] : color, weight);
      const startRing = start + row * segments;
      for (let i = 0; i < segments; i++) {
        const a = startRing + i, b = startRing + (i + 1) % segments;
        this.indices.push(center, row === 0 ? a : b, row === 0 ? b : a);
      }
    }
  }

  oval(x, y, z, rx, ry, rz, color, bone, segments = 10, rows = 4) {
    const profile = Array.from({ length: rows + 1 }, (_, row) => {
      const angle = lerp(-1.543, 1.543, row / rows);
      const r = Math.cos(angle);
      return [y + ry * Math.sin(angle), rx * r, rz * r];
    });
    this.rings(profile, segments, color, bone, { centerX: x, centerZ: z });
  }

  panel(points, color, bone) {
    const corners = points.map(([x, y, z]) => this.vertex(x, y, z, color, bone));
    for (let i = 2; i < corners.length; i++) this.indices.push(corners[0], corners[i - 1], corners[i]);
  }

  finish(scale, bones) {
    for (const bone of bones) bone.position = bone.position.map(value => value * scale);
    return {
      bones, positions: Float32Array.from(this.positions, value => value * scale),
      colors: Float32Array.from(this.colors), indices: Uint16Array.from(this.indices),
      skinIndex: Uint16Array.from(this.skinIndex), skinWeight: Float32Array.from(this.skinWeight),
    };
  }
}

function blend(lower, upper, pivot, width) {
  return y => [lower, upper, clamp(0.5 + (y - pivot) / width, 0, 1)];
}

function bodyAndClothes(w, b, a, style, near, skin, shape, palette) {
  const { shoulders, hips, mass, waist, chestWidth } = shape;
  const { top, bottom, trim } = palette;
  const sleeve = style.upper === 'jacket' || style.extra === 'apron' ? 'long' : 'short';
  const shorts = style.lower === 'shorts', skirt = style.lower === 'skirt';
  const boot = ['apron', 'vest', 'workwear', 'rain-shell'].includes(style.extra);
  const shirtWidth = chestWidth + (style.upper === 'jacket' ? 0.013 : 0);
  const torso = blend(b.pelvis, b.chest, 1.13, 0.25);
  const torsoProfile = [
    [0.908, hips * 1.72, 0.087 * mass], [0.98, hips * 1.84, 0.104 * mass],
    [1.124, waist, 0.095 * mass], [1.268, shirtWidth, shape.chestDepth, 0, -0.009],
    [1.388, shoulders * 0.99, 0.092 * mass], [1.427, 0.129, 0.073], [1.445, 0.066, 0.052],
  ];
  const torsoN = near ? 18 : 10;
  w.rings(torsoProfile, torsoN, top, torso);
  // Fold the cloth back under the hem. Keep the same profile at impostor resolution.
  if (near) {
    w.rings([[0.979, hips * 1.83, 0.104 * mass], [0.984, hips * 1.89, 0.110 * mass],
      [1.001, hips * 1.87, 0.109 * mass]], torsoN,
    [tint(top, 0.64), tint(top, 0.89), top], torso, { caps: false });
  }
  w.rings([[1.421, 0.052, 0.047], [1.462, 0.052, 0.048], [1.534, 0.048, 0.046, 0, -0.004]],
    near ? 14 : 8, [skin, tint(skin, 0.89), tint(skin, 0.74)], blend(b.chest, b.neck, 1.448, 0.045));
  if (style.extra === 'nazare') {
    const bands = [0x423e4b, 0x9d354a, 0xe7d2a3, 0x394b60, 0xc36a38, 0xe1b957, bottom];
    w.rings([[0.465, hips * 2.43, 0.147 * mass], [0.675, hips * 2.68, 0.176 * mass],
      [0.878, hips * 2.59, 0.163 * mass], [1.035, hips * 1.80, 0.101 * mass]], torsoN,
    tint(bottom, 0.70), torso);
    for (let layer = 0; layer < bands.length; layer++) {
      const hem = 0.462 + layer * 0.034, width = hips * (2.50 + layer * 0.065);
      const depth = mass * (0.154 + layer * 0.006);
      const profile = [[hem, width, depth], [hem + 0.027, width, depth]];
      if (layer === bands.length - 1) profile.push([0.88, hips * 2.67, 0.169 * mass],
        [1.035, hips * 1.82, 0.104 * mass]);
      w.rings(profile, torsoN, bands[layer], torso, {
        caps: false, modulate: (row, angle) => row < 2 ? Math.cos(angle * 6) * 0.006 : 0,
      });
    }
  } else if (skirt) {
    const long = style.extra === 'shawl' || style.extra === 'varina';
    w.rings([[long ? 0.315 : 0.55, hips * 2.19, 0.135 * mass], [long ? 0.39 : 0.61, hips * 2.14, 0.129 * mass],
      [0.86, hips * 1.91, 0.116 * mass], [1.035, hips * 1.82, 0.104 * mass]], torsoN,
    [tint(bottom, 0.78), bottom, bottom, top], torso, {
      modulate: (row, angle) => row < 2 ? Math.cos(angle * 5) * 0.007 : 0,
    });
  } else {
    w.rings([[0.823, hips * 1.73, 0.08 * mass], [0.875, hips * 1.94, 0.103 * mass],
      [0.968, hips * 1.82, 0.107 * mass]], torsoN, bottom, b.pelvis);
    w.rings([[0.962, hips * 1.85, 0.109 * mass], [0.976, hips * 1.82, 0.109 * mass]],
      torsoN, tint(bottom, 0.78), b.pelvis);
  }
  for (const [side, sign] of [['L', 1], ['R', -1]]) {
    const x = sign * shoulders;
    const upperArm = b['arm' + side], elbow = b['forearm' + side], hand = b['hand' + side];
    const armWeights = blend(elbow, upperArm, 1.13, 0.105);
    const armN = near ? 12 : 7;
    const arm = 0.043 * mass;
    if (sleeve === 'short') {
      w.rings([[0.886, arm * 0.59, arm * 0.55], [0.981, arm * 0.79, arm * 0.77],
        [1.089, arm * 0.94, arm * 0.90], [1.145, arm * 0.90, arm * 0.92], [1.261, arm, arm]],
      armN, [tint(skin, 0.86), skin, skin, tint(skin, 0.94), tint(skin, 0.80)], armWeights, { centerX: x });
    }
    const cuff = sleeve === 'long' ? 0.907 : 1.255;
    const cuffR = sleeve === 'long' ? arm * 0.72 : arm * 1.15;
    const sleeveProfile = [[cuff, cuffR, cuffR], [cuff + 0.024, cuffR * 1.03, cuffR * 1.04]];
    if (sleeve === 'long') sleeveProfile.push([1.101, arm * 1.12, arm * 1.03], [1.154, arm * 1.11, arm * 1.04]);
    sleeveProfile.push([1.325, arm * 1.28, arm * 1.30], [1.393, arm * 1.18, arm * 1.22], [1.426, arm * 0.64, arm * 0.71]);
    w.rings(sleeveProfile, armN, sleeveProfile.map((_, i) => tint(top, i === 0 ? 0.78 : i === 1 ? 1.07 : 1)), armWeights, { centerX: x });
    w.rings([[cuff, cuffR * 1.02, cuffR * 1.02], [cuff + 0.012, cuffR * 1.03, cuffR * 1.03]],
      armN, tint(top, 0.8), armWeights, { centerX: x, caps: !near });
    if (near) {
      // The wrist reaches inside the sleeve even at maximum wave deflection.
      const palm = arm * 0.64;
      w.rings([[0.805, palm * 0.74, 0.023, x, -0.003], [0.837, palm, 0.032],
        [0.882, palm * 0.87, 0.024], [0.919, arm * 0.61, arm * 0.56]],
      8, [tint(skin, 0.83), skin, skin, tint(skin, 0.78)], blend(hand, elbow, 0.888, 0.052), { centerX: x });
      w.rings([[0.807, 0.007, 0.008, x - sign * palm, -0.045],
        [0.828, 0.013, 0.014, x - sign * palm, -0.036],
        [0.862, 0.014, 0.016, x - sign * palm * 0.55, -0.014]],
      6, [skin, skin, tint(skin, 0.84)], hand);
      for (const [offset, z, end, radius, bone] of [
        [-0.012, -0.013, 0.761, 0.009, b['index' + side]],
        [0.006, -0.006, 0.755, 0.011, hand], [0, 0.013, 0.766, 0.012, hand],
      ]) {
        const fx = x + sign * offset;
        w.rings([[end, radius * 0.62, radius * 0.60, fx - sign * 0.005, z],
          [end + 0.016, radius, radius], [0.822, radius, radius]],
        6, [skin, skin, tint(skin, 0.81)], bone, { centerX: fx, centerZ: z });
      }
    } else {
      w.oval(x, 0.846, -0.006, arm * 0.72, 0.074, arm * 0.55, skin, hand, 6, 2);
    }

    const lx = sign * hips;
    const upperLeg = b['thigh' + side], knee = b['shin' + side], foot = b['foot' + side];
    const legWeights = blend(knee, upperLeg, 0.49, 0.135);
    const legN = near ? 14 : 8;
    const leg = 0.069 * mass;
    if (shorts || skirt) {
      w.rings([[0.064, leg * 0.53, leg * 0.57], [0.22, leg * 0.67, leg * 0.67, lx, 0.016],
        [0.37, leg * 0.81, leg * 0.78, lx, 0.011], [0.482, leg * 0.74, leg * 0.78],
        [0.59, leg * 0.93, leg * 0.95], [0.74, leg, leg * 1.10], [0.861, leg * 1.03, leg * 1.14]],
      legN, style.extra === 'shawl' ? 0x302a31 : skin, legWeights, { centerX: lx });
    }
    if (!skirt) {
      const fabric = shorts
        ? [[0.56, leg * 1.01, leg * 0.96], [0.596, leg * 1.05, leg], [0.76, leg * 1.1, leg * 1.15], [0.899, leg * 1.14, leg * 1.21]]
        : [[boot ? 0.17 : 0.093, leg * 0.69, leg * 0.76], [0.29, leg * 0.86, leg * 0.89],
          [0.448, leg * 0.83, leg * 0.89], [0.51, leg * 0.88, leg * 0.97],
          [0.69, leg * 1.01, leg * 1.09], [0.837, leg * 1.13, leg * 1.16], [0.9, leg * 1.12, leg * 1.18]];
      w.rings(fabric, legN, bottom, legWeights, { centerX: lx });
    }
    if (near && !skirt) {
      // Welt follows the front quarter of the hip, clear of the thigh pivot.
      const welt = (u, y) => [sign * hips * 1.9 * Math.sin(u), y, -0.111 * mass * Math.cos(u)];
      for (const u of [0.39, 0.65]) {
        const y = 0.951 - (u - 0.39) * 0.096;
        const strip = [welt(u, y), welt(u, y + 0.006), welt(u + 0.26, y - 0.019), welt(u + 0.26, y - 0.025)];
        w.panel(sign > 0 ? strip : strip.reverse(), tint(bottom, 0.60), b.pelvis);
      }
    }
    const shoe = Math.min(0.065, 0.053 * Math.sqrt(mass));
    w.rings([[0.002, shoe * 0.96, 0.126, lx, -0.064], [0.021, shoe * 1.04, 0.134, lx, -0.065],
      [0.030, shoe, 0.131, lx, -0.066], [0.061, shoe * 0.96, 0.119, lx, -0.055],
      [0.096, shoe * 0.78, 0.065, lx, -0.017], [0.11, shoe * 0.65, 0.051, lx, 0.002]],
    legN, [tint(trim, 0.43), tint(trim, 0.56), tint(trim, 1.19), trim, trim, tint(trim, 0.81)], foot);
    if (boot) w.rings([[0.089, shoe * 0.84, 0.060], [0.182, shoe * 0.90, 0.064], [0.215, shoe * 0.91, 0.062]],
      legN, trim, blend(foot, knee, 0.118, 0.086), { centerX: lx });
    if (near && !boot) {
      for (let lace = 0; lace < 3; lace++) {
        const z = -0.107 + lace * 0.018, y = 0.070 + lace * 0.009;
        w.panel([[lx - 0.023, y, z - 0.003], [lx - 0.023, y + 0.003, z + 0.004],
          [lx + 0.023, y + 0.003, z + 0.004], [lx + 0.023, y, z - 0.003]], tint(trim, 1.25), foot);
      }
    }
  }
  if (style.upper === 'shirt' || style.upper === 'jacket') {
    const collar = style.upper === 'jacket' ? tint(top, 0.76) : tint(top, 1.13);
    for (const sign of [-1, 1]) {
      const points = [[0, 1.392, -0.102], [sign * 0.064, 1.456, -0.058], [sign * 0.082, 1.415, -0.079],
        [sign * 0.047, 1.350, -0.112]];
      for (const p of points) p[2] *= mass;
      w.panel(sign > 0 ? points : points.reverse(), collar, b.chest);
      if (near && style.upper === 'jacket' && style.extra !== 'vest') {
        const lapel = [[0, 1.216, -0.133 * mass], [sign * 0.043, 1.388, -0.104 * mass],
          [sign * 0.091, 1.363, -0.098 * mass], [sign * 0.064, 1.317, -0.122 * mass]];
        w.panel(sign > 0 ? lapel : lapel.reverse(), tint(top, 1.2), torso);
      }
    }
    if (near) {
      for (let y = 1.16; y < 1.4; y += 0.052) {
        const z = -lerp(0.098, 0.121, 1 - Math.abs(y - 1.269) / 0.15) * mass - 0.005;
        w.oval(0, y, z, 0.004, 0.004, 0.004, tint(top, 0.67), torso, 6, 2);
      }
    }
  } else {
    w.rings([[1.439, 0.070, 0.056], [1.445, 0.066, 0.054], [1.453, 0.061, 0.051]],
      near ? 14 : 8, tint(top, 0.77), b.chest);
  }
  if (near && (a.outfit === 0 || a.outfit === 4 || a.outfit === 9)) {
    // Narrow, toned knit bands follow the torso profile.
    for (const [y, rx, rz] of [[1.207, lerp(waist, shirtWidth, 0.58), 0.105],
      [1.29, lerp(shirtWidth, shoulders * 0.99, 0.18), 0.109]]) {
      w.rings([[y, rx + 0.004, rz * mass + 0.005], [y + 0.009, rx + 0.004, rz * mass + 0.005]],
        torsoN, tint(top, a.outfit === 4 ? 1.24 : 0.91), torso, { centerZ: -0.007, caps: false });
    }
  }
}

// Conform the eye layers to the cheek instead of stacking spherical eyes in front of it.
function eye(w, x, hy, width, skin, hair, iris, head) {
  function surface(dx, dy, relief) {
    const u = (x + dx) / (0.083 * width);
    return [x + dx, hy(1.610 + dy), -0.080 * Math.sqrt(1 - u * u) - relief];
  }
  function lens(rx, ry, depth, color, dx = 0, dy = 0, count = 12) {
    const center = w.vertex(...surface(dx, dy, depth + 0.001), color, head);
    for (let i = 0; i < count; i++) {
      const t = TAU * i / count;
      w.vertex(...surface(dx + rx * Math.cos(t), dy - ry * Math.sin(t), depth), color, head);
      w.indices.push(center, center + 1 + i, center + 1 + (i + 1) % count);
    }
  }
  lens(0.021, 0.011, 0.001, tint(skin, 0.76));
  lens(0.015, 0.006, 0.003, 0xe9ddd0);
  lens(0.0056, 0.0056, 0.005, iris);
  lens(0.0028, 0.0034, 0.0065, 0x211c22, 0, 0, 8);
  lens(0.0012, 0.0012, 0.008, 0xf7f0e2, 0.0015, 0.002, 5);
  for (let i = -3; i < 3; i++) {
    const lid = (j, h) => surface(0.005 * j, 0.006 * Math.sqrt(1 - j * j / 9) + h, 0.005);
    w.panel([lid(i, 0), lid(i, 0.0017), lid(i + 1, 0.0017), lid(i + 1, 0)], tint(hair, 0.53), head);
  }
  for (let i = -2; i < 2; i++) {
    const brow = (j, h, depth) => surface(j * 0.011, 0.021 - 0.0013 * j * j + h, depth);
    for (const [low, high, d0, d1, color] of [
      [-0.008, -0.002, 0.001, 0.007, tint(skin, 0.87)],
      [-0.002, 0.002, 0.007, 0.007, tint(hair, 0.8)],
      [0.002, 0.010, 0.007, -0.002, skin],
    ]) w.panel([brow(i, low, d0), brow(i, high, d1), brow(i + 1, high, d1), brow(i + 1, low, d0)], color, head);
  }
}

function faceAndHair(w, b, a, near, skin, hair, rng) {
  const age = a.age / 31;
  const [width, jaw, length] = [
    [1, 0.92, 1], [1.09, 1.03, 0.96], [1.04, 1.15, 0.99],
    [0.94, 0.91, 1.10], [1.04, 0.82, 1.00], [1.02, 0.88, 1.04],
  ][a.face];
  const hy = y => 1.622 + (y - 1.622) * length;
  const head = b.head;
  const profile = [[1.494, 0.033, 0.042, 0, -0.017], [1.517, 0.052 * jaw, 0.060, 0, -0.011],
    [1.544, 0.069 * jaw, 0.066], [1.578, 0.078 * width, 0.077], [1.614, 0.083 * width, 0.080],
    [1.648, 0.083 * width, 0.079], [1.688, 0.076 * width, 0.074, 0, 0.004],
    [1.718, 0.052 * width, 0.054, 0, 0.008], [1.735, 0.019 * width, 0.022, 0, 0.008]];
  w.rings(profile.map(([y, ...values]) => [hy(y), ...values]), near ? 24 : 12, skin, head);
  const iris = near && rng() > 0.7 ? 0x5c6e57 : 0x604230;
  for (const sign of [-1, 1]) {
    w.oval(sign * 0.080 * width, hy(1.592), 0.001, 0.014, 0.025, 0.016, skin, head, near ? 10 : 6, 3);
    const x = sign * (0.034 + (rng() - 0.5) * 0.004);
    if (near) {
      eye(w, x, hy, width, skin, hair, iris, head);
      w.oval(sign * (0.080 * width + 0.010), hy(1.592), -0.005, 0.004, 0.014, 0.009,
        tint(skin, 0.76), head, 6, 3);
      if (age > 0.62) w.oval(x + sign * 0.004, hy(1.596), -0.074, 0.017, 0.002, 0.004, tint(skin, 0.83), head, 8, 2);
    } else {
      w.oval(x, hy(1.610), -0.080, 0.012, 0.005, 0.004, 0x463330, head, 6, 2);
    }
    if (!near) w.oval(x + sign * 0.002, hy(1.629), -0.074, 0.023, 0.004, 0.007, tint(hair, 0.82), head, 6, 2);
  }
  const nose = 0.009 + rng() * 0.006;
  if (!near) w.oval(0, hy(1.587), -0.080, nose, 0.029, 0.021, skin, head, 7, 4);
  if (near) {
    w.rings([[hy(1.564), nose, 0.011, 0, -0.079], [hy(1.574), 0.017, 0.018, 0, -0.086],
      [hy(1.582), nose, 0.019, 0, -0.085], [hy(1.617), 0.008, 0.011, 0, -0.076],
      [hy(1.630), 0.012, 0.009, 0, -0.072]], 10,
    [tint(skin, 0.65), tint(skin, 0.93), tint(skin, 1.04), skin, skin], head);
    const lip = (skin & 0xff0000) | (tint(skin, 0.72) & 0xff00) | (tint(skin, 0.86) & 255);
    w.oval(0, hy(1.551), -0.066, 0.025 + rng() * 0.005, 0.007, 0.012, lip, head, 10, 3);
    w.oval(0, hy(1.553), -0.077, 0.022, 0.0016, 0.002, tint(skin, 0.57), head, 10, 2);
  }
  if (!a.hair) return;
  const style = a.hair;
  const hairN = near ? 24 : 12;
  const short = style <= 3 || style === 5 || style === 6;
  const edge = angle => {
    const front = Math.max(0, -Math.sin(angle)), side = Math.abs(Math.cos(angle));
    const temple = clamp((front - 0.46) / 0.39, 0, 1);
    const base = short ? 1.553 + 0.038 * side : style === 4 ? 1.515 : 1.427;
    const fringe = [0, 1.674, 1.658, 1.655, 1.652, 1.680, 1.684, 1.666][style];
    const part = style === 2 ? Math.cos(angle) * 0.022 : 0;
    return hy(lerp(base, fringe + part, temple * temple * (3 - 2 * temple)));
  };
  const capRows = [[1.55, short ? 0.085 : 0.092, 0.089], [1.616, 0.090, 0.087],
    [1.674, 0.087, 0.084], [1.717, 0.068, 0.069], [1.742, 0.040, 0.047], [1.751, 0.009, 0.014]];
  const hairDepth = style === 3 ? 0.010 : 0;
  if (near) {
    // Layer a swept lock, scalloped curls or longer side sections over the fitted cap.
    const count = style === 3 ? 9 : style === 1 ? 3 : 5;
    for (let i = 0; i < count; i++) {
      const angle = -Math.PI / 2 + (i - (count - 1) / 2) * (style === 3 ? 0.45 : 0.58);
      const x = Math.cos(angle), z = Math.sin(angle);
      const y = edge(angle);
      const r = style === 3 ? 0.026 : 0.017;
      const sweep = style === 2 ? 0.025 : -x * 0.007;
      w.rings([[y, r * 0.45, 0.009, x * 0.086 * width, z * 0.088 + 0.009],
        [lerp(y, hy(1.715), 0.48), r, r, x * 0.082 * width + sweep, z * 0.081 + 0.009],
        [hy(1.721), r, 0.012, x * 0.054 * width + sweep, z * 0.059 + 0.009]],
      6, [tint(hair, 0.79), tint(hair, i % 2 ? 1.14 : 1.05), hair], head);
    }
  }
  w.rings(capRows.map(([y, x, z]) => [hy(y), (x + hairDepth) * width, z + hairDepth, 0, 0.009]), hairN,
    [tint(hair, 0.76), hair, hair, tint(hair, 1.12), tint(hair, 1.15), hair], head, {
      caps: false,
      modulate: (row, angle) => {
        const wave = style === 3 ? Math.sin(angle * 7 + row * 2) * 0.005 : 0;
        const edgeY = edge(angle);
        const heights = [edgeY, lerp(edgeY, hy(1.704), 0.40), lerp(edgeY, hy(1.710), 0.78),
          hy(1.717), hy(1.742), hy(1.751)];
        return heights[row] - hy(capRows[row][0]) + wave;
      },
    });
  w.oval(0, hy(1.749), 0.009, 0.013 * width, 0.006, 0.016, hair, head, 8, 2);
  if (style === 5 || style === 6) {
    w.oval(0, hy(style === 5 ? 1.535 : 1.690), style === 5 ? 0.099 : 0.079, 0.042,
      style === 5 ? 0.099 : 0.043, 0.036, hair, head, near ? 14 : 7, near ? 6 : 3);
    if (near && style === 5) w.oval(0, hy(1.601), 0.091, 0.035, 0.014, 0.034, 0x33262b, head, 10, 3);
  }
}

function accessories(w, b, style, near, shape) {
  const { extra } = style;
  const { shoulders, waist, chestWidth, mass } = shape;
  const torso = blend(b.pelvis, b.chest, 1.13, 0.25);
  if (extra === 'vest') {
    const rows = [[1.009, waist + 0.030, 0.115 * mass], [1.079, waist + 0.023, 0.108 * mass],
      [1.142, waist + 0.020, 0.109 * mass], [1.205, chestWidth * 0.95 + 0.023, 0.127 * mass],
      [1.287, chestWidth + 0.016, 0.132 * mass], [1.382, shoulders * 0.91, 0.111 * mass], [1.421, 0.135, 0.084]];
    const yellow = 0xe8ed43, gray = 0xd8ded6;
    w.rings(rows, near ? 18 : 10, yellow, torso, { centerZ: -0.005 });
    for (const i of [1, 3]) {
      const [y, rx, rz] = rows[i];
      w.rings([[y - 0.008, rx + 0.004, rz + 0.004], [y + 0.018, rx + 0.011, rz + 0.012]],
        near ? 18 : 10, gray, torso, { centerZ: -0.005, caps: false });
    }
    if (near) w.panel([[-0.008, 1.031, -0.121 * mass], [-0.008, 1.300, -0.142 * mass],
      [0.008, 1.300, -0.142 * mass], [0.008, 1.031, -0.121 * mass]], 0x909a35, torso);
  }
  if (extra === 'apron') {
    const white = 0xe3e9e4;
    const front = [[-0.155, 0.592, -0.107 * mass], [-0.142, 1.049, -0.127 * mass],
      [-0.092, 1.327, -0.132 * mass], [0.092, 1.327, -0.132 * mass],
      [0.142, 1.049, -0.127 * mass], [0.155, 0.592, -0.107 * mass]];
    w.panel(front, white, torso);
    w.panel(front.slice().reverse(), 0xc3cbc7, torso);
    w.rings([[1.04, waist + 0.006, 0.114 * mass], [1.064, waist + 0.006, 0.113 * mass]],
      near ? 16 : 9, white, torso, { caps: false });
  }
  if (extra === 'tourist') {
    w.rings([[1.045, 0.099, 0.048], [1.077, 0.14, 0.079], [1.278, 0.143, 0.077],
      [1.345, 0.078, 0.048]], near ? 14 : 8, style.trim, torso, { centerZ: 0.135 * mass });
    for (const sign of [-1, 1]) {
      const x = sign * 0.104;
      w.oval(x, 1.242, -0.111 * mass, 0.021, 0.138, 0.019, style.trim, torso, near ? 10 : 6, 3);
    }
  }
  if (extra === 'police') {
    w.rings([[0.953, waist + 0.016, 0.121 * mass], [0.992, waist + 0.018, 0.121 * mass]],
      near ? 16 : 9, 0x24262c, b.pelvis);
  }
  if (extra === 'lifeguard' && near) {
    for (const sign of [-1, 1]) {
      const x = 0.035 * sign;
      const lanyard = [[0, 1.248, -0.132 * mass], [x, 1.448, -0.073], [x + 0.006 * sign, 1.447, -0.073],
        [0.006 * sign, 1.246, -0.132 * mass]];
      w.panel(sign > 0 ? lanyard : lanyard.reverse(), 0xac4035, b.chest);
    }
    w.oval(0, 1.243, -0.138 * mass, 0.009, 0.021, 0.009, 0xdf562a, b.chest, 7, 3);
  }
  const hats = { tourist: 0xb9a579, driver: 0x303d57, apron: 0xe3e9e4, lifeguard: 0xe54c37, police: 0x242933 };
  const hat = hats[extra];
  if (hat === undefined) return;
  const brim = extra === 'tourist' ? 0.128 : 0.095;
  w.rings([[1.697, brim, brim, 0, -0.034], [1.707, brim, brim, 0, -0.034]],
    near ? 18 : 10, tint(hat, 0.78), b.head);
  w.rings([[1.704, 0.094, 0.097], [1.732, 0.092, 0.095], [1.758, 0.075, 0.078],
    [1.773, 0.045, 0.052]], near ? 16 : 10, hat, b.head);
}

function wardrobeDetails(w, b, style, near, { shoulders, waist, chestWidth, mass }) {
  const n = near ? 16 : 10;
  const { extra, top, trim } = style;
  const cloth = blend(b.pelvis, b.chest, 1.13, 0.25);
  if (extra === 'cape' || extra === 'shawl') {
    const long = extra === 'cape';
    const rows = long
      ? [[0.52, shoulders * 1.37, 0.185, 0, 0.06], [1.13, shoulders * 1.24, 0.159, 0, 0.026],
        [1.397, shoulders * 1.16, 0.108], [1.456, 0.072, 0.061]]
      : [[1.015, shoulders * 1.17, 0.127], [1.39, shoulders * 1.15, 0.103], [1.46, 0.084, 0.062]];
    const cut = Math.PI * 0.21;
    for (let i = 0; i < n; i++) {
      const angle = j => -Math.PI / 2 + cut + (TAU - 2 * cut) * j / n;
      const point = ([y, rx, rz, , z = 0], j) => [rx * Math.cos(angle(j)), y, z + rz * Math.sin(angle(j))];
      for (let row = 1; row < rows.length; row++) {
        const panel = [point(rows[row - 1], i), point(rows[row], i),
          point(rows[row], i + 1), point(rows[row - 1], i + 1)];
        const color = tint(top, i % 2 ? 0.83 : 1.04);
        w.panel(panel, color, cloth);
        w.panel(panel.reverse(), color, cloth);
      }
    }
    if (long) {
      const z = -0.13 * mass;
      w.panel([[-0.036, 1.44, -0.067], [-0.043, 1.315, z], [0.043, 1.315, z],
        [0.036, 1.44, -0.067]], 0xe6e1d7, b.chest);
      w.panel([[-0.009, 1.433, -0.073], [-0.013, 1.319, z - 0.003], [0.012, 1.319, z - 0.003],
        [0.009, 1.433, -0.073]], 0x252327, b.chest);
    }
  }
  if (['shawl', 'nazare', 'varina', 'rain-shell'].includes(extra)) {
    const color = extra === 'varina' ? 0x944c45 : extra === 'nazare' ? 0x443545 : top;
    w.rings([[1.508, 0.091, 0.055, 0, 0.048], [1.607, 0.104, 0.064, 0, 0.043],
      [1.688, 0.098, 0.086, 0, 0.020], [1.746, 0.069, 0.071], [1.778, 0.018, 0.025]],
    n, color, b.head, { caps: true });
    if (extra !== 'rain-shell') w.oval(0, 1.519, -0.056, 0.026, 0.021, 0.022, color, b.head, 8, 2);
  }
  if (extra === 'flat-cap' || extra === 'workwear') {
    const flat = extra === 'flat-cap';
    w.rings([[1.685, 0.089, flat ? 0.096 : 0.079, 0, flat ? -0.034 : 0.020],
      [1.70, 0.098, 0.10], [1.739, 0.096, 0.109, 0, -0.012],
      [flat ? 1.766 : 1.803, 0.043, 0.061]], n, flat ? 0x68605b : 0x353c3e, b.head);
  }
  if (extra === 'varina' || extra === 'nazare' || extra === 'shoeshine') {
    const width = extra === 'nazare' ? 0.158 : 0.136;
    const z = -0.176 * mass;
    const apron = [[-width, 0.58, z], [width, 0.58, z], [width * 0.82, 1.05, -0.111 * mass],
      [-width * 0.82, 1.05, -0.111 * mass]];
    w.panel(apron, extra === 'shoeshine' ? 0x39343a : 0xdbcdb0, cloth);
    w.panel(apron.reverse(), extra === 'shoeshine' ? 0x39343a : 0xdbcdb0, cloth);
  }
  if (extra === 'satchel') {
    w.rings([[0.86, 0.088, 0.037], [0.89, 0.10, 0.047], [1.065, 0.10, 0.047], [1.083, 0.092, 0.039]],
      n, trim, cloth, { centerX: -waist, centerZ: -0.079 });
    w.panel([[-waist, 1.027, -0.116 * mass], [shoulders * 0.57, 1.435, -0.075],
      [shoulders * 0.67, 1.435, -0.075], [-waist + 0.024, 1.027, -0.116 * mass]], trim, cloth);
  }
  if (extra === 'windbreaker' || extra === 'rain-shell' || extra === 'workwear') {
    const color = tint(top, extra === 'workwear' ? 1.35 : 0.62);
    w.rings([[1.21, chestWidth * 0.96 + 0.018, 0.123 * mass],
      [1.242, chestWidth + 0.019, 0.13 * mass]], n, color, cloth, { centerZ: -0.006, caps: false });
  }
  if (extra === 'guitar') {
    const z = -0.22 * mass;
    w.rings([[0.90, 0.061, 0.039, -0.081, z], [0.96, 0.145, 0.046, -0.078, z],
      [1.045, 0.091, 0.047, -0.062, z], [1.11, 0.108, 0.048, -0.053, z],
      [1.165, 0.050, 0.042, -0.044, z]], n, 0xc38b4e, b.chest);
    w.oval(-0.051, 1.076, z - 0.048, 0.033, 0.029, 0.003, 0x30201b, b.chest, n, 3);
    const neck = [[-0.045, 1.04, z - 0.050], [0.308, 1.27, z - 0.048],
      [0.327, 1.253, z - 0.048], [-0.029, 1.025, z - 0.050]];
    w.panel(neck, 0x593727, b.chest);
    w.panel(neck.reverse(), 0x593727, b.chest);
  }
}

function handheld(w, b, shoulders, kind) {
  const x = -shoulders + 0.004, y = 0.83, z = -0.037, hand = b.handR;
  if (kind === 'cup') {
    w.rings([[y - 0.03, 0.019, 0.019], [y + 0.025, 0.031, 0.031]], 8, 0xe7d9ba, hand,
      { centerX: x, centerZ: z - 0.013 });
    w.rings([[y + 0.026, 0.027, 0.027], [y + 0.027, 0.027, 0.027]], 8, 0x4b2f26, hand,
      { centerX: x, centerZ: z - 0.013 });
    return;
  }
  const [width, length, color] = kind === 'newspaper' ? [0.068, 0.082, 0xdcd9c8]
    : kind === 'cards' ? [0.036, 0.046, 0xe6d6ad] : [0.026, 0.042, 0x524033];
  const sheet = [[x - width, y - length, z], [x + width, y - length, z],
    [x + width, y + length, z - 0.015], [x - width, y + length, z - 0.015]];
  w.panel(sheet, color, hand);
  w.panel(sheet.reverse(), color, hand);
  w.oval(x, y, z + 0.004, width * 0.83, 0.010, 0.013, tint(color, 0.6), hand, 6, 2);
}

export function buildHumanoid(appearance, lod = 'near') {
  if (lod !== 'near' && lod !== 'mid') throw new RangeError('Unknown humanoid LOD');
  const a = normalizeAppearance(appearance);
  const near = lod === 'near';
  const rng = mulberry32(a.seed);
  const style = WARDROBES[a.wardrobe] ?? OUTFITS[a.outfit];
  const age = a.age / 31;
  const mass = 0.79 + a.build / 31 * 0.42;
  const frame = a.frame / 15;
  const shape = {
    mass, shoulders: (0.179 + 0.045 * frame - 0.007 * age ** 2) * (0.84 + 0.16 * mass),
    hips: (0.087 - 0.011 * frame) * (0.82 + 0.19 * mass),
    waist: (0.125 + 0.018 * frame) * mass,
    chestWidth: (0.165 + 0.032 * frame) * (0.74 + 0.26 * mass),
    chestDepth: (0.125 - 0.015 * frame) * mass,
  };
  const variation = 0.93 + 0.13 * rng();
  const palette = { top: tint(style.top, variation), bottom: tint(style.bottom, 0.95 + 0.10 * rng()), trim: style.trim };
  const hair = a.age > 19 && a.hairColor < 6
    ? tint(HAIR[a.hairColor], 1 + (a.age - 19) * 0.022) : HAIR[a.hairColor];
  const bones = makeRig(shape.shoulders, shape.hips);
  const boneIndex = Object.fromEntries(bones.map(({ name }, index) => [name, index]));
  const writer = new GeometryWriter();
  bodyAndClothes(writer, boneIndex, a, style, near, SKIN[a.skin], shape, palette);
  faceAndHair(writer, boneIndex, a, near, SKIN[a.skin], hair, rng);
  accessories(writer, boneIndex, style, near, shape);
  if (a.wardrobe) wardrobeDetails(writer, boneIndex, style, near, shape);
  if (a.handheld) handheld(writer, boneIndex, shape.shoulders, a.handheld);
  return writer.finish(a.height / 175, bones);
}
