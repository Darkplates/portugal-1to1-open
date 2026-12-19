import { triangulatePolygon } from '../../buildings/polygon.js';
import { TILE_SIZE } from '../../../shared/enums.js';
import { hash32 } from '../../../shared/hash.js';
import { PAVING_MOTIF } from '../../ground/paving.js';
import { PAVING_LIGHTS_CHANGED } from '../../render/night-lighting.js';
import { patchLandmarkFloodlight } from '../materials.js';
import { clipPavingSurface, setPavingGeometry } from '../paving-surface.js';
import { linearToSrgb, mipmappedLandmarkTexture, srgbToLinear } from '../stone-texture.js';

const SQRT3 = Math.sqrt(3);
const fract = x => x - Math.floor(x);
const light = [212, 204, 184], basalt = [72, 68, 61], tan = [154, 142, 120];

function elvasStone(u, v) {
  const x = u * 3, z = v * SQRT3;
  let dx, dz, distance = Infinity;
  const column = Math.round(x / 1.5);
  for (let q = column - 1; q <= column + 1; q++) {
    const r = Math.round(z / SQRT3 - q * .5);
    const ox = x - q * 1.5, oz = z - (r + q * .5) * SQRT3;
    const d = ox * ox + oz * oz;
    if (d < distance) { dx = ox; dz = oz; distance = d; }
  }
  const sector = Math.floor(fract(Math.atan2(dz, dx) / (2 * Math.PI) + 1 / 6) * 3) % 3;
  return [light, tan, basalt][sector];
}

function lagosStone(u, v) {
  const x = (u - .5) * 48, z = (v - .5) * 48, r = Math.hypot(x, z);
  const theta = Math.atan2(z, x);
  const wave = r + .71 * Math.sin(3 * theta + r * .24) * Math.min(1, r / 3);
  return r > 2.2 && r < 15.9 && fract(wave / 2.66) < .29 ? basalt : light;
}

export function civicPavingMipmaps(id) {
  const lagos = id === 'praca-gil-eanes';
  const stone = lagos ? lagosStone : elvasStone;
  let size = lagos ? 256 : 128;
  let pixels = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const tone = stone((i + .5) / size, (j + .5) / size);
    const noise = (hash32(Math.floor(i / 2), Math.floor(j / 2)) % 15) - 7;
    const k = 4 * (j * size + i);
    for (let c = 0; c < 3; c++) pixels[k + c] = tone[c] + noise;
    pixels[k + 3] = 255;
  }
  const levels = [];
  while (true) {
    levels.push({ data: pixels, width: size, height: size });
    if (size === 1) return levels;
    const half = size / 2, next = new Uint8Array(half * half * 4);
    for (let j = 0; j < half; j++) for (let i = 0; i < half; i++) {
      const from = (j * size + i) * 8, to = (j * half + i) * 4;
      for (let c = 0; c < 3; c++) {
        const sum = srgbToLinear(pixels[from + c]) + srgbToLinear(pixels[from + c + 4]) +
          srgbToLinear(pixels[from + c + size * 4]) + srgbToLinear(pixels[from + c + size * 4 + 4]);
        next[to + c] = linearToSrgb(sum / 4);
      }
      next[to + 3] = 255;
    }
    pixels = next;
    size = half;
  }
}

export function usesNativeCivicPaving(id, style) {
  const native = PAVING_MOTIF.ELVAS;
  // Current Ground tiles already draw Elvas's own motif. Leave those faces
  // alone and let older clients use the landmark texture on their plain setts.
  return id === 'praca-da-republica-elvas' && Number.isFinite(native) && Boolean(style?.includes(native));
}

function bindCivicPaving(THREE, root, mesh, id, rings, mapUV) {
  const size = TILE_SIZE[0];
  root.addEventListener?.('added', () => {
    const anchor = root.parent, key = anchor?.userData.tileKey;
    if (anchor?.userData.tileLevel !== 0 || !key) return;
    const [zone, level, ax, ay] = key.split('/').map(Number);
    const offset = root.position, c = Math.cos(root.rotation.y), s = Math.sin(root.rotation.y);
    const footprint = rings[0].map(([x, z]) => [offset.x + x * c + z * s, -offset.z + x * s - z * c]);
    const east = footprint.map(point => point[0]), north = footprint.map(point => point[1]);
    const minE = Math.min(...east), maxE = Math.max(...east), minN = Math.min(...north), maxN = Math.max(...north);
    const neighbours = new Map();
    for (let y = Math.floor(minN / size); y <= Math.floor(maxN / size); y++) {
      for (let x = Math.floor(minE / size); x <= Math.floor(maxE / size); x++) {
        neighbours.set(`${zone}/${level}/${ax + x}/${ay + y}`, [x * size, -y * size]);
      }
    }
    let scene;
    function rebuild() {
      const inputs = [];
      let native = false;
      for (const tile of [anchor, ...(scene?.children ?? []).filter(child => child !== anchor)]) {
        const delta = neighbours.get(tile.userData.tileKey);
        if (!delta) continue;
        const [dx, dz] = delta;
        for (const child of tile.children) {
          if (child.userData.meshKey !== 'gnd.calcada') continue;
          const { attributes, index } = child.geometry;
          // Both road ribbons and regional plaza borders can carry aPavingEdges.
          // The surveyed ring clips the faces independently of that shading attribute.
          native ||= usesNativeCivicPaving(id, attributes.aGroundStyle?.array);
          inputs.push({ positions: attributes.position.array, pavingPool: attributes.aPavingPool, indices: index?.array,
            sourceBounds: [minE - dx, -maxN - dz, maxE - dx, -minN - dz],
            local(x, y, z) {
              const px = x + dx - offset.x, pz = z + dz - offset.z;
              return [px * c - pz * s, y - offset.y, px * s + pz * c];
            },
          });
        }
      }
      const weights = [], positions = native ? [] : clipPavingSurface(rings, inputs, .015, weights);
      setPavingGeometry(THREE, mesh.geometry, positions, mapUV, weights);
      mesh.visible = positions.length > 0;
    }
    function changed({ child }) {
      if (neighbours.has(child.userData.tileKey)) rebuild();
    }
    function show() {
      scene = anchor.parent;
      scene.addEventListener('childadded', changed);
      scene.addEventListener('childremoved', changed);
      scene.addEventListener(PAVING_LIGHTS_CHANGED, changed);
      rebuild();
    }
    function hide() {
      scene?.removeEventListener('childadded', changed);
      scene?.removeEventListener('childremoved', changed);
      scene?.removeEventListener(PAVING_LIGHTS_CHANGED, changed);
      scene = undefined;
    }
    function unbind() {
      anchor.removeEventListener('added', show);
      anchor.removeEventListener('removed', hide);
      root.removeEventListener('removed', unbind);
      hide();
    }
    anchor.addEventListener('added', show);
    anchor.addEventListener('removed', hide);
    root.addEventListener('removed', unbind);
    mesh.castShadow = false;
    if (anchor.parent) show();
    else rebuild();
  });
}

export function addCivicPaving(ctx, root, id, part, center = [0, 0]) {
  const { THREE } = ctx;
  const lagos = id === 'praca-gil-eanes';
  const rings = part.rings.map(ring => ring.map(([x, z]) => [x, z]));
  const uv = lagos ? (x, z) => [(x - center[0]) / 48 + .5, (z - center[1]) / 48 + .5]
    : (x, z) => [x / 8.7, z / (2.9 * SQRT3)];
  const materialName = 'landmarks-sul.' + id + '-paving';
  const map = THREE.DataTexture || THREE.CanvasTexture
    ? mipmappedLandmarkTexture(THREE, materialName, civicPavingMipmaps(id)) : null;
  if (lagos && map) map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
  const material = new THREE.MeshStandardMaterial({ name: materialName,
    map, color: map ? 0xffffff : 0xb5ab96, roughness: .97, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  material.userData = { streetSurface: true, streamedPaving: Number.isFinite(ctx.e) };
  patchLandmarkFloodlight(material, ctx.uniforms?.uNight ?? { value: 0 });
  ctx.services?.sky?.patchMaterial?.(material);
  const geometry = new THREE.BufferGeometry();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'Calçada';
  const positions = [];
  if (!material.userData.streamedPaving) {
    const fit = triangulatePolygon(rings[0], rings.slice(1));
    const heights = new Map(part.rings.flat().map(([x, z, y]) => [`${x},${z}`, y]));
    if (fit) for (let i = 0; i < fit.indices.length; i += 3) {
      const triangle = fit.indices.slice(i, i + 3).map(index => fit.points[index]);
      const [a, b, c] = triangle;
      if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0) triangle.reverse();
      for (const [x, z] of triangle) positions.push(x, (heights.get(`${x},${z}`) ?? 0) + .015, z);
    }
  }
  setPavingGeometry(THREE, geometry, positions, uv);
  root.add(mesh);
  // The root is mounted directly on the tile, including when it is a THREE.LOD.
  // One overlay follows the same streamed paving facets and light weights in all tiers.
  bindCivicPaving(THREE, root, mesh, id, rings, uv);
}
