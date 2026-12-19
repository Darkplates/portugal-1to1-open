import { mulberry32 } from '../../shared/hash.js';

const wood = 0x745139, dark = 0x333333, metal = 0x9b9c94, paper = 0xe7ded0;
const faces = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [3, 7, 6, 2], [0, 4, 7, 3], [1, 2, 6, 5]];
const linear = v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;

export function buildSceneProps(role, seats = []) {
  const positions = [], colors = [], indices = [];
  function face(points, rgb) {
    const vertex = positions.length / 3;
    const color = [16, 8, 0].map(shift => linear(((rgb >> shift) & 255) / 255));
    for (const point of points) {
      positions.push(...point);
      colors.push(...color);
    }
    for (let i = 2; i < points.length; i++) indices.push(vertex, vertex + i - 1, vertex + i);
  }
  function box(x, y, z, w, h, d, color, yaw = 0) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const points = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
      [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]].map(([i, j, k]) =>
      [x + i * w * 0.5 * c + k * d * 0.5 * s, y + j * h * 0.5, z - i * w * 0.5 * s + k * d * 0.5 * c]);
    for (const order of faces) face(order.map(index => points[index]), color);
  }
  function cylinder(x, y, z, rx, h, rz, color, count = 10, wheel = false) {
    const row = sign => Array.from({ length: count }, (_, i) => {
      const a = i * 2 * Math.PI / count, u = Math.cos(a) * rx, v = Math.sin(a) * rz;
      return wheel ? [x + sign * h / 2, y + v, z + u] : [x + u, y + sign * h / 2, z + v];
    });
    const a = row(-1), b = row(1);
    for (let i = 0; i < count; i++) {
      const next = (i + 1) % count;
      face([a[i], b[i], b[next], a[next]], color);
    }
    face(a, color);
    face(b.reverse(), color);
  }
  function chair({ x, z, yaw, back = false }) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    box(x, 0.42, z, 0.41, 0.055, 0.39, wood, yaw);
    for (const a of [-0.16, 0.16]) for (const b of [-0.15, 0.15]) {
      box(x + a * c + b * s, 0.20, z - a * s + b * c, 0.037, 0.40, 0.037, dark);
    }
    if (back) {
      box(x + s * 0.17, 0.67, z + c * 0.17, 0.39, 0.18, 0.045, wood, yaw);
      box(x + s * 0.17, 0.53, z + c * 0.17, 0.35, 0.22, 0.035, dark, yaw);
    }
  }

  if (role === 'cup') {
    cylinder(-.251, .938, -.058, .027, .059, .027, paper, 8);
    cylinder(-.251, .969, -.058, .024, .003, .024, 0x68401f, 8);
  }

  if (role === 'chestnuts') {
    const z = -0.75;
    box(0.05, 0.58, z, 1.12, 0.63, 0.54, 0x405e4d);
    box(0.05, 0.91, z, 1.2, 0.08, 0.62, metal);
    for (const sign of [-1, 1]) {
      cylinder(sign * 0.56 + 0.05, 0.23, z, 0.225, 0.103, 0.225, dark, 12, true);
      cylinder(sign * 0.62 + 0.05, 0.23, z, 0.079, 0.026, 0.079, metal, 8, true);
    }
    cylinder(0.26, 1.02, z - 0.02, 0.25, 0.17, 0.23, dark);
    cylinder(0.34, 1.24, z - 0.08, 0.057, 0.32, 0.057, metal);
    for (let i = 0; i < 7; i++) {
      cylinder(0.14 + (i % 3) * 0.064, 1.112, z + 0.03 + Math.floor(i / 3) * 0.049, 0.024, 0.021, 0.022, wood, 5);
    }
    box(-0.33, 0.98, z - 0.05, 0.17, 0.08, 0.29, paper, 0.2);
  }
  if (role === 'newspaper') {
    box(0, 0.55, -0.65, 0.92, 0.98, 0.45, 0x485746);
    box(0, 1.07, -0.65, 1.01, 0.09, 0.53, wood);
    for (let i = 0; i < 4; i++) {
      box((i - 1.5) * 0.216, 1.13, -0.68, 0.19, 0.032, 0.31, paper, i * 0.025);
      box((i - 1.5) * 0.216, 1.149, -0.742, 0.152, 0.005, 0.039, i % 2 ? 0x346369 : 0x9c4842);
    }
  }
  if (role === 'varina') {
    cylinder(0, 0.76, -0.66, 0.35, 0.20, 0.26, 0x8e6e44);
    cylinder(0, 0.87, -0.66, 0.35, 0.034, 0.26, 0xa68754);
    box(0, 0.31, -0.66, 0.48, 0.62, 0.36, wood);
    for (let i = 0; i < 6; i++) {
      const x = (i - 2.5) * 0.083;
      cylinder(x, 0.90, -0.65, 0.025, 0.02, 0.105, i % 2 ? 0xbfc6bf : 0x75939d, 6);
      box(x, 0.898, -0.545, 0.038, 0.013, 0.039, 0x70858d, Math.PI / 4);
    }
  }
  if (role === 'cards' || role === 'cafe') {
    const cards = role === 'cards';
    const color = cards ? 0x35654c : 0xe8e0cd;
    cylinder(0, 0.72, 0, cards ? 0.45 : 0.35, 0.035, cards ? 0.45 : 0.35, color, 12);
    cylinder(0, 0.36, 0, 0.040, 0.70, 0.040, dark, 6);
    cylinder(0, 0.04, 0, 0.22, 0.057, 0.22, dark, 8);
    if (cards) {
      for (let i = 0; i < 10; i++) {
        const x = Math.sin(i * 2) * 0.16, z = Math.cos(i * 2) * 0.16;
        box(x, 0.741 + i * 0.0015, z, 0.054, 0.005, 0.081, i % 3 === 0 ? 0x9a4443 : paper, i * 0.4);
      }
    } else {
      for (const x of [-0.15, 0.15]) {
        cylinder(x, 0.744, 0.03, 0.053, 0.015, 0.053, paper, 8);
        cylinder(x, 0.773, 0.03, 0.031, 0.054, 0.031, paper, 8);
        cylinder(x, 0.802, 0.03, 0.026, 0.003, 0.026, 0x39211b, 8);
      }
      cylinder(0, 1.33, 0, 0.023, 1.28, 0.023, wood, 8);
      for (let i = 0; i < 8; i++) {
        const rim = a => [Math.cos(a) * 0.93, 1.93, Math.sin(a) * 0.93];
        const points = [[0, 2.14, 0], rim((i + 1) * Math.PI / 4), rim(i * Math.PI / 4)];
        face(points, i % 2 ? 0xd8c6a9 : 0xa45041);
        face(points.reverse(), i % 2 ? 0xc3b093 : 0x884237);
      }
    }
  }
  if (role === 'nets') {
    box(0.42, 0.15, -0.56, 0.50, 0.30, 0.41, 0x4b726d);
    for (let i = 0; i < 6; i++) {
      const offset = (i - 2.5) * 0.078;
      box(offset, 0.08, -0.68, 0.009, 0.018, 0.56, 0x697b55, 0.16);
      box(0.02, 0.092, offset - 0.68, 0.54, 0.013, 0.014, 0x869068, 0.16);
      cylinder(offset, 0.105, -0.95 - offset * 0.15, 0.031, 0.035, 0.022, 0xb38a5b, 6);
    }
    for (let i = 0; i < 5; i++) {
      box((i - 2) * 0.076, 0.61, -0.32, 0.013, 0.016, 0.25, 0x6d7652, 0.14);
      box(0, 0.617, -0.22 - i * 0.04, 0.37, 0.011, 0.013, 0x88936c);
    }
  }
  if (role === 'shoeshine') {
    box(0, 0.20, -0.61, 0.31, 0.39, 0.28, wood);
    box(0, 0.432, -0.62, 0.14, 0.077, 0.24, dark);
    cylinder(0.20, 0.042, -0.62, 0.057, 0.038, 0.05, metal, 8);
  }
  if (role === 'guitar') {
    box(-0.52, 0.03, -0.51, 0.70, 0.05, 0.25, dark, 0.3);
    box(-0.50, 0.059, -0.51, 0.64, 0.014, 0.205, 0x8c514b, 0.3);
  }
  for (const seat of seats) chair(seat);
  return { positions: Float32Array.from(positions), colors: Float32Array.from(colors), indices: Uint16Array.from(indices) };
}

function createSmoke(THREE, root, seed) {
  const rng = mulberry32(seed);
  const count = 12;
  const positions = new Float32Array(count * 3);
  const opacity = new Float32Array(count);
  const particles = Array.from({ length: count }, (_, i) => [i / count, rng() - 0.5, rng() - 0.5]);
  const geometry = new THREE.BufferGeometry();
  const positionAttribute = new THREE.BufferAttribute(positions, 3);
  const opacityAttribute = new THREE.BufferAttribute(opacity, 1);
  geometry.setAttribute('position', positionAttribute);
  geometry.setAttribute('opacity', opacityAttribute);
  const material = new THREE.ShaderMaterial({
    name: 'Chestnut cart smoke', transparent: true, depthWrite: false,
    vertexShader: `
      attribute float opacity;
      varying float vOpacity;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp((10.0 - 20.0 * opacity) * projectionMatrix[1][1] / max(1.0, -mv.z), 2.0, 28.0);
        vOpacity = opacity;
      }`,
    fragmentShader: `
      varying float vOpacity;
      void main() {
        vec2 uv = gl_PointCoord * 2.0 - 1.0;
        float plume = 1.0 - smoothstep(0.05, 1.0, dot(uv, uv));
        gl_FragColor = vec4(vec3(0.72), vOpacity * plume);
      }`,
  });
  const cloud = new THREE.Points(geometry, material);
  cloud.frustumCulled = false;
  root.add(cloud);
  return {
    bytes: positions.byteLength + opacity.byteLength,
    update(time, windX, windZ) {
      for (let i = 0; i < count; i++) {
        const [phase, dx, dz] = particles[i];
        const t = (time * 0.47 + phase) % 1;
        positions.set([0.34 + t * (dx * 0.45 + windX), 1.407 + 1.55 * t,
          -0.83 + t * (dz * 0.41 + windZ)], 3 * i);
        opacity[i] = 0.22 * (1 - t) * Math.min(1, t * 9);
      }
      positionAttribute.needsUpdate = opacityAttribute.needsUpdate = true;
    },
    dispose() { geometry.dispose(); material.dispose(); },
  };
}

export function createSceneProps(THREE, material, scene, role, seats, seed) {
  const buffers = buildSceneProps(role, seats);
  if (!buffers.indices.length) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(buffers.positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(buffers.colors, 3));
  geometry.setIndex(new THREE.BufferAttribute(buffers.indices, 1));
  geometry.computeVertexNormals();
  const root = new THREE.Group();
  root.name = `Character scene: ${role}`;
  root.add(new THREE.Mesh(geometry, material));
  scene.add(root);
  const smoke = role === 'chestnuts' ? createSmoke(THREE, root, seed) : null;
  return {
    object: root, triangles: buffers.indices.length / 3, draws: smoke ? 2 : 1,
    bufferBytes: 2 * buffers.positions.byteLength + buffers.colors.byteLength + buffers.indices.byteLength + (smoke?.bytes ?? 0),
    update(time, windX, windZ) { smoke?.update(time, windX, windZ); },
    dispose() { root.removeFromParent(); geometry.dispose(); smoke?.dispose(); },
  };
}
