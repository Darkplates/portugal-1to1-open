export const IMPOSTOR_WIDTH = 32;
export const IMPOSTOR_HEIGHT = 64;
export const IMPOSTOR_VIEWS = 4;
export const IMPOSTOR_ASPECT = IMPOSTOR_WIDTH / IMPOSTOR_HEIGHT;
export const IMPOSTOR_HEIGHT_SCALE = 1.12;

const encode = value => Math.round(255 * Math.min(1, value <= 0.0031308
  ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055));
const edge = (ax, ay, bx, by, x, y) => (bx - ax) * (y - ay) - (by - ay) * (x - ax);

export function impostorView(x, z) {
  return (Math.round(Math.atan2(x, -z) / (Math.PI * 0.5)) + IMPOSTOR_VIEWS) % IMPOSTOR_VIEWS;
}

// Compact the bind mesh into a seated silhouette for static figures. The
// skinned representation uses the existing leg solve instead.
export function seatImpostor(mesh, scale) {
  const { bones, skinIndex, skinWeight } = mesh;
  const positions = mesh.positions.slice();
  const names = bones.map(bone => bone.name);
  for (let i = 0; i < positions.length; i += 3) {
    const y = positions[i + 1], z = positions[i + 2], vertex = i / 3;
    let bent = 0, shifted = 0;
    for (let slot = 0; slot < 2; slot++) {
      const name = names[skinIndex[4 * vertex + slot]];
      const weight = skinWeight[4 * vertex + slot];
      if (name.startsWith('thigh')) bent += weight;
      if (name.startsWith('shin') || name.startsWith('foot')) shifted += weight;
    }
    positions[i + 1] = (1 - bent - shifted) * (y - 0.435 * scale)
      + bent * (0.482 * scale + z * 0.33) + shifted * y;
    positions[i + 2] += bent * (y - 0.91 * scale) - shifted * 0.34 * scale;
  }
  return { ...mesh, positions };
}

export function bakeImpostor(mesh, height) {
  const width = IMPOSTOR_WIDTH, rows = IMPOSTOR_HEIGHT, atlasWidth = width * IMPOSTOR_VIEWS;
  const pixels = new Uint8Array(atlasWidth * rows * 4);
  const depth = new Float32Array(width * rows);
  const projected = new Float32Array(mesh.positions.length);
  const pixelScale = (rows - 4) / (height * IMPOSTOR_HEIGHT_SCALE);
  const verticalOffset = (rows - height * IMPOSTOR_HEIGHT_SCALE * pixelScale) * 0.5;
  const { positions, indices, colors } = mesh;
  for (let view = 0; view < IMPOSTOR_VIEWS; view++) {
    const theta = view * Math.PI * 0.5;
    const sin = Math.sin(theta), cos = Math.cos(theta);
    depth.fill(-Infinity);
    for (let i = 0; i < projected.length; i += 3) {
      const x = positions[i], z = positions[i + 2];
      projected[i] = width * 0.5 - (x * cos + z * sin) * pixelScale;
      projected[i + 1] = verticalOffset + positions[i + 1] * pixelScale;
      projected[i + 2] = x * sin - z * cos;
    }
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
      const ax = projected[a], ay = projected[a + 1], bx = projected[b], by = projected[b + 1];
      const cx = projected[c], cy = projected[c + 1];
      const area = edge(ax, ay, bx, by, cx, cy);
      if (Math.abs(area) < 1e-5) continue;
      const minX = Math.max(1, Math.floor(Math.min(ax, bx, cx))), maxX = Math.min(width - 2, Math.ceil(Math.max(ax, bx, cx)));
      const minY = Math.max(1, Math.floor(Math.min(ay, by, cy))), maxY = Math.min(rows - 2, Math.ceil(Math.max(ay, by, cy)));
      const yz = projected[b + 2] - projected[a + 2], zz = projected[c + 2] - projected[a + 2];
      const nx = (by - ay) * zz - (cy - ay) * yz, ny = yz * (cx - ax) - zz * (bx - ax);
      const shade = 0.74 + 0.26 * Math.max(0, (0.25 * nx + 0.66 * ny + 0.71 * Math.abs(area)) /
        Math.hypot(nx, ny, area));
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const wa = edge(bx, by, cx, cy, x + 0.5, y + 0.5) / area;
          const wb = edge(cx, cy, ax, ay, x + 0.5, y + 0.5) / area;
          const wc = 1 - wa - wb;
          if (wa < -1e-6 || wb < -1e-6 || wc < -1e-6) continue;
          const z = wa * projected[a + 2] + wb * projected[b + 2] + wc * projected[c + 2];
          const sample = y * width + x;
          if (z <= depth[sample]) continue;
          depth[sample] = z;
          const pixel = (y * atlasWidth + view * width + x) * 4;
          for (let channel = 0; channel < 3; channel++) {
            pixels[pixel + channel] = encode(shade *
              (wa * colors[a + channel] + wb * colors[b + channel] + wc * colors[c + channel]));
          }
          pixels[pixel + 3] = 255;
        }
      }
    }
  }
  return { width: atlasWidth, height: rows, pixels };
}
