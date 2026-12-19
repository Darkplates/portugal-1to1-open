import { mulberry32 } from '../../shared/hash.js';

const TILES = 4;
const SIDE = 64;
const BORDER = 4;
export const CROWN_ATLAS_SIDE = TILES * SIDE;
export const CROWN_ATLAS_VARIANTS = TILES ** 2;
export const WOODLAND_ATLAS_SIDE = 2 * SIDE;

const clamp = value => Math.max(0, Math.min(1, value));
const byte = value => Math.round(255 * clamp(value));

export function crownAtlasUV(variant, x, y, woodland = false) {
  const tiles = woodland ? 2 : TILES;
  const size = tiles * SIDE;
  const span = SIDE - 2 * BORDER;
  return [
    ((variant % tiles) * SIDE + BORDER + span * x) / size,
    (Math.floor(variant / tiles) * SIDE + BORDER + span * y) / size,
  ];
}

function leafSprays(random) {
  const leaves = [];
  const count = 4 + Math.floor(random() * 2);
  const bearing = 2 * Math.PI * random();
  for (let stem = 0; stem < count; stem++) {
    const direction = bearing + (stem + (random() - 0.5) * 0.50) * 2 * Math.PI / count;
    const reach = 0.55 + 0.23 * random();
    const dx = Math.cos(direction), dy = Math.sin(direction);
    for (let i = 0; i < 5; i++) {
      const side = i % 2 ? 1 : -1;
      const along = reach * (0.18 + i * 0.15 + 0.09 * random());
      const angle = direction + side * (0.43 + 0.89 * random());
      const axisX = Math.cos(angle), axisY = Math.sin(angle);
      const length = 0.17 + 0.12 * random();
      const offset = (0.07 + 0.1 * random()) * side;
      leaves.push({
        x: along * dx - dy * offset + axisX * length * 0.41,
        y: along * dy + dx * offset + axisY * length * 0.41,
        axisX, axisY, length, width: length * (0.39 + 0.30 * random()),
        shade: 0.44 + 0.45 * random(), seed: 80 * random(),
      });
    }
  }
  return leaves;
}

function woodlandSprays(random, needles) {
  const leaves = [];
  for (let stem = 0; stem < 4; stem++) {
    const side = stem % 2 === 0 ? -1 : 1;
    const angle = needles ? (stem + 0.6 * random()) * Math.PI / 2 : -Math.PI / 2 + side * (0.32 + 0.58 * random());
    const x = Math.cos(angle), y = Math.sin(angle);
    const count = needles ? 11 : 6;
    for (let i = 0; i < count; i++) {
      const bearing = angle + (random() - 0.5) * (needles ? 1.65 : 0.82);
      const axisX = Math.cos(bearing), axisY = Math.sin(bearing);
      const length = needles ? 0.20 + 0.21 * random() : 0.15 + 0.12 * random();
      const along = i / count * 0.53;
      const offset = (random() - 0.5) * (needles ? 0.33 : 0.38);
      leaves.push({ x: x * along - y * offset + axisX * length * 0.65,
        y: y * along + x * offset + axisY * length * 0.65 + (needles ? 0 : 0.35),
        axisX, axisY, length, width: needles ? 0.022 + 0.029 * random() : length * (0.22 + 0.14 * random()),
        shade: 0.42 + 0.52 * random(), seed: 80 * random() });
    }
  }
  return leaves;
}

// Each stamp is painted from overlapping, tapered leaves. RGB carries relief,
// and the alpha comes from a noise-modulated distance to each leaf edge.
export function buildCrownLeafAtlas(woodland = false) {
  const tiles = woodland ? 2 : TILES;
  const size = tiles * SIDE;
  const rgba = new Uint8Array(size ** 2 * 4);
  for (let variant = 0; variant < tiles ** 2; variant++) {
    const random = mulberry32(0x319027 + 131 * variant);
    const leaves = woodland ? woodlandSprays(random, variant < 2) : leafSprays(random);
    for (let y = BORDER; y < SIDE - BORDER; y++) for (let x = BORDER; x < SIDE - BORDER; x++) {
      const u = 2 * (x + 0.5 - BORDER) / (SIDE - 2 * BORDER) - 1;
      const v = 2 * (y + 0.5 - BORDER) / (SIDE - 2 * BORDER) - 1;
      let a = 0, shade = 0.6, nx = 0.5, ny = 0.5;
      for (const leaf of leaves) {
        const dx = u - leaf.x, dy = v - leaf.y;
        const s = (dx * leaf.axisX + dy * leaf.axisY) / leaf.length;
        const t = (dy * leaf.axisX - dx * leaf.axisY) / leaf.width;
        if (Math.abs(s) > 1.10 || Math.abs(t) > 1.18) continue;
        const grain = Math.sin(28 * u + 67 * v + leaf.seed) * Math.sin(71 * u - 31 * v - leaf.seed);
        const edge = 1 - s * s - t * t * (1.0 + 1.06 * Math.abs(s)) + grain * 0.082;
        const coverage = clamp(0.5 + 2.45 * edge);
        if (coverage <= 0) continue;
        const blend = coverage / Math.max(1e-5, coverage + a * (1 - coverage));
        const vein = Math.max(0, 1 - 9 * Math.abs(t)) * (1 - 0.4 * Math.abs(s));
        shade += (leaf.shade + 0.17 * vein - 0.24 * Math.abs(t) + grain * 0.04 - shade) * blend;
        nx += (0.5 - t * leaf.axisY * 0.43 + s * leaf.axisX * 0.18 - nx) * blend;
        ny += (0.5 + t * leaf.axisX * 0.43 + s * leaf.axisY * 0.18 - ny) * blend;
        a = coverage + a * (1 - coverage);
      }
      const i = 4 * ((Math.floor(variant / tiles) * SIDE + y) * size + (variant % tiles) * SIDE + x);
      rgba.set([byte(shade), byte(nx), byte(ny), byte(a)], i);
    }
  }
  return rgba;
}

export function createCrownLeafTexture(THREE, woodland = false) {
  if (!THREE.DataTexture) return null;
  const size = woodland ? WOODLAND_ATLAS_SIDE : CROWN_ATLAS_SIDE;
  const texture = new THREE.DataTexture(buildCrownLeafAtlas(woodland), size, size, THREE.RGBAFormat);
  texture.name = woodland ? 'prop.woodland-clusters' : 'prop.leaf-clusters';
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
