import { arcade, at, footprint, pathLength, polylinePosition } from './geometry.js';
import { railing } from './wave4-geometry.js';

const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

function deck(g, path, width, material, thickness) {
  for (let i = 1; i < path.length; i++) g.beam(material, path[i - 1], path[i], thickness, width);
}

function withOffsets(path, width) {
  return [-1, 1].map(side => path.map(([x, y, z], i) => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(i + 1, path.length - 1)];
    const length = Math.hypot(a[0] - b[0], a[2] - b[2]) || 1;
    return [x + side * (b[2] - a[2]) / length * width, y, z + side * (a[0] - b[0]) / length * width];
  }));
}

function forumBridge(g, p, ribbon = false) {
  const path = p.deckPath.map(([x, y, z]) => [x, y + 0.11, z]);
  const distance = pathLength(path);
  const width = ribbon ? 2.8 : 2.45;
  // The railing and outer stringers complement the baked crossing surface.
  for (const edge of withOffsets(path, width / 2)) {
    deck(g, edge, 0.19, 'stone', 0.26);
    railing(g, edge, p.h, g.quality > 1 ? 1.18 : 1.72);
    if (!ribbon) continue;
    for (let j = 0.37; j < distance - 0.28; j += g.quality > 0 ? 0.47 : 0.92) {
      const [x, y, z] = polylinePosition(edge, j);
      const angle = j * 7.1;
      const h = 0.22 + 0.14 * Math.abs(Math.sin(angle));
      g.box(Math.sin(angle) < 0 ? 'roof' : 'trim', x, y + p.h * 0.55, z, 0.083, h, 0.032, angle);
    }
  }
  const a = path[0], b = path.at(-1);
  for (const [q, r] of [[a, b], [b, a]]) {
    const yaw = Math.atan2(q[2] - r[2], r[0] - q[0]);
    g.box('stone', q[0], q[1] - 1.2, q[2], 0.82, 1.19, width, yaw);
  }
}

function moliceiroPier(g, p) {
  const f = at(g, p);
  const y = p.waterM + .27;
  footprint(g, { ...p, y: y - 0.15 }, 'stone', 0.22, 'trim');
  for (const x of [-p.w * 0.43, p.w * 0.43]) {
    f.cylinder('detail', x, -.15 - p.y, p.d * 0.46, 0.10, y + .99, 8);
    f.cylinder('trim', x, y - p.y + 0.82, p.d * 0.46, 0.115, 0.09, 8);
  }
  f.beam('trim', [0, 0, -p.d * 0.51], [0, y - p.y, p.d * 0.16], 0.11, 0.95);
}

function grade(p, start, end) {
  const a = p.path[0], b = p.path.at(-1);
  let distance = 0;
  const length = pathLength(p.path);
  return p.path.map(([x, y, z], i) => {
    const before = p.path[Math.max(i - 1, 0)];
    distance += Math.hypot(x - before[0], z - before[2]);
    const t = distance / length;
    return [x, Math.max(y + 0.22, (start ?? a[1] + 0.22) * (1 - t) + (end ?? b[1] + 0.22) * t), z];
  });
}

function causeway(g, p) {
  const path = grade(p, p.h, p.h);
  const length = pathLength(path);
  const count = Math.ceil(length / 1.35);
  for (let i = 0; i < count; i++) {
    const a = polylinePosition(path, i * length / count), b = polylinePosition(path, (i + 1) * length / count);
    const [x, y, z] = lerp(a, b, 0.5);
    g.box('stone', x, -0.5, z, length / count + 0.12, y + 0.50, 1.43, Math.atan2(a[2] - b[2], b[0] - a[0]));
  }
}

function islandArches(g, p) {
  const path = grade(p, p.h, p.h);
  const length = pathLength(path), count = Math.max(1, Math.round(length / 5.2));
  for (let i = 0; i < count; i++) {
    const a = polylinePosition(path, length * i / count), b = polylinePosition(path, length * (i + 1) / count);
    const top = (a[1] + b[1]) / 2;
    const spring = Math.max(0.5, top - 2.1);
    arcade(g, a, b, top, spring, 1.65);
    const yaw = Math.atan2(a[2] - b[2], b[0] - a[0]);
    for (const endpoint of [a, b]) {
      g.box('stone', endpoint[0], Math.max(-0.49, spring - 3.6), endpoint[2], 0.64,
        spring - Math.max(-0.49, spring - 3.6) + 0.09, 1.65, yaw);
    }
  }
  deck(g, path, 1.68, 'trim', 0.33);
}

function stairs(g, p) {
  const path = p.h > 0 ? grade(p, p.h, Math.max(1.4, p.h - 1.27)) : grade(p);
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    const distance = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (distance < 0.04) continue;
    const delta = Math.abs(b[1] - a[1]);
    const count = Math.max(1, Math.ceil(Math.max(delta / 0.21, distance / 0.69)));
    const yaw = Math.atan2(a[2] - b[2], b[0] - a[0]);
    for (let j = 0; j < count; j++) {
      const [x, y, z] = lerp(a, b, (j + 0.5) / count);
      g.box('stone', x, y - 0.46, z, distance / count + 0.08, 0.46, 1.38, yaw);
    }
  }
}

export const WAVE4_WATER = {
  'forum-bridge': forumBridge, 'ribbon-bridge': (g, p) => forumBridge(g, p, true),
  'moliceiro-pier': moliceiroPier, 'berlenga-causeway': causeway, 'berlenga-arch': islandArches, 'island-steps': stairs,
};
