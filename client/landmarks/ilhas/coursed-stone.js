import { mulberry32 } from '../../../shared/hash.js';
import {
  acquireLandmarkTexture, linearToSrgb, mipmappedLandmarkTexture, srgbToLinear, stoneMipmaps,
} from '../stone-texture.js';

// The palette slots are already used by the surveyed walls and their
// dressings. Whitewashed buildings and painted cordons keep their colour.
export const coursedSites = {
  'fortaleza-de-sao-tiago': { basalt: 'cantaria', ochre: 'limewash' },
  'palacio-de-sao-lourenco': { basalt: 'basalt', white: 'limewash' },
  'aquario-da-madeira': { basalt: 'basalt', white: 'cantariaLight' },
  'fortaleza-do-pico': { basalt: 'basalt' },
  'forte-de-nossa-senhora-do-amparo': { white: 'limewash' },
  'fortaleza-do-monte-brasil': { basalt: 'basalt', white: 'limewash', ruin: 'cantaria' },
  'forte-de-sao-bras': { basalt: 'basalt', white: 'cantariaLight' },
  'forte-de-sao-bras-santa-maria': { basalt: 'basalt' },
  'forte-de-santa-cruz-horta': { basalt: 'basalt' },
  'portas-da-cidade': { basalt: 'cantaria' },
  'se-do-funchal': { basalt: 'cantaria' },
};

const SIZE = 256;
const profiles = {
  basalt: { width: 4.7, height: 2.58, blocks: 6, rows: 6, seed: 346221,
    stone: 100, lime: 169, spread: 31, bed: .024, roughness: .10, tint: 0xf3eeee },
  cantaria: { width: 4.24, height: 2.04, blocks: 4, rows: 6, seed: 346301,
    stone: 106, lime: 158, spread: 15, bed: .017, roughness: .027, tint: 0xf2eeec },
  cantariaLight: { width: 4.67, height: 2.4, blocks: 5, rows: 6, seed: 346311,
    stone: 217, lime: 231, spread: 14, bed: .017, roughness: .030 },
  limewash: { width: 3.94, height: 2.34, blocks: 6, rows: 6, seed: 346401,
    stone: 235, lime: 247, spread: 15, bed: .022, roughness: .123 },
};

const cache = new Map();
const wrap = (n, span) => (n % span + span) % span;

function bond(profile) {
  const rand = mulberry32(profile.seed);
  return Array.from({ length: profile.rows }, (_, row) => {
    const shift = row % 2 * .5;
    return Array.from({ length: profile.blocks }, (_, j) => ({
      u: wrap(j + shift + (rand() - .5) * .28, profile.blocks) * SIZE / profile.blocks,
      tone: profile.stone + (rand() - .5) * profile.spread,
      hue: (rand() - .5) * 7,
    })).sort((a, b) => a.u - b.u);
  });
}

function paint(profile) {
  const rows = bond(profile);
  const height = SIZE / profile.rows;
  const grain = stoneMipmaps('granite', SIZE)[0].data;
  const linear = new Float32Array(SIZE * SIZE * 3);
  for (let x = 0; x < SIZE; x++) {
    // Smooth periodic variation makes rubble beds irregular without
    // changing their mean height or the horizontal bond direction.
    const warp = profile.roughness * height * (
      .67 * Math.sin((x + .5) * Math.PI * 8 / SIZE) +
      .33 * Math.sin((x + .5) * Math.PI * 14 / SIZE));
    for (let y = 0; y < SIZE; y++) {
      const row = wrap(y + .5 + warp, SIZE);
      const blocks = rows[Math.floor(row / height)];
      const offset = row % height;
      const bed = Math.min(offset, height - offset) * profile.height / SIZE;
      const after = blocks.findIndex(block => block.u > x + .5);
      const next = after < 0 ? 0 : after;
      const block = blocks[(next + blocks.length - 1) % blocks.length];
      const end = blocks[next].u;
      const head = Math.min(wrap(x + .5 - block.u, SIZE), wrap(end - x - .5, SIZE)) * profile.width / SIZE;
      const distance = Math.min(bed, head);
      const joint = 1 - Math.min(1, distance / profile.bed);
      const arris = Math.max(0, 1 - distance / (profile.bed * 2.1)) * (1 - joint) * 8;
      const i = y * SIZE + x;
      const stone = block.tone + (grain[4 * i] - 202) * .44 - arris;
      const lime = profile.lime + (grain[4 * i] - 202) * .18;
      for (let c = 0; c < 3; c++) {
        const color = (stone + block.hue * (1 - c)) * (1 - joint) + lime * joint;
        linear[3 * i + c] = srgbToLinear(color);
      }
    }
  }
  return linear;
}

export function coursedStoneMipmaps(kind) {
  if (cache.has(kind)) return cache.get(kind);
  let linear = paint(profiles[kind]);
  const levels = [];
  for (let size = SIZE; size >= 1; size /= 2) {
    const data = new Uint8Array(size * size * 4);
    for (let i = 0; i < size * size; i++) {
      for (let c = 0; c < 3; c++) data[4 * i + c] = Math.round(linearToSrgb(linear[3 * i + c]));
      data[4 * i + 3] = 255;
    }
    levels.push({ data, width: size, height: size });
    if (size === 1) break;
    const reduced = new Float32Array(size * size * 3 / 4);
    for (let y = 0; y < size; y += 2) for (let x = 0; x < size; x += 2) {
      const source = (y * size + x) * 3;
      const target = (y * size / 4 + x / 2) * 3;
      for (let c = 0; c < 3; c++) {
        const a = source + c, stride = size * 3;
        reduced[target + c] = (linear[a] + linear[a + 3] + linear[a + stride] + linear[a + stride + 3]) / 4;
      }
    }
    linear = reduced;
  }
  cache.set(kind, levels);
  return levels;
}

// Masonry and horizontal slabs may share a material and are merged
// by ModelBuilder. Supply the undressed value on those other members
// of the same batch so it still uses one draw.
export function alignCoursedStoneAttributes(group, THREE) {
  const withCorners = new Set(group.children.filter(mesh => mesh.geometry?.attributes.islandStoneCorner)
    .map(mesh => mesh.material));
  if (!withCorners.size) return;
  for (const mesh of group.children) {
    if (!withCorners.has(mesh.material) || !mesh.isMesh || mesh.isInstancedMesh) continue;
    const { geometry } = mesh;
    if (!geometry.attributes.islandStoneCorner) {
      const corners = new Float32Array(2 * geometry.attributes.position.count).fill(100);
      geometry.setAttribute('islandStoneCorner', new THREE.Float32BufferAttribute(corners, 2));
    }
  }
}

export function applyCoursedStone(THREE, material, kind) {
  material.userData ??= {};
  material.userData.islandCoursedStone = kind;
  const name = 'landmarks-ilhas.coursed.' + kind;
  const lease = acquireLandmarkTexture(THREE, name, SIZE, 8,
    () => mipmappedLandmarkTexture(THREE, name, coursedStoneMipmaps(kind), 8));
  if (!lease) return;
  const profile = profiles[kind];
  material.map?.dispose();
  material.map = lease.texture;
  if (profile.tint) material.color = new THREE.Color(profile.tint);
  const dispose = material.dispose.bind(material);
  material.dispose = () => {
    lease.release();
    dispose();
  };

  material.defaultAttributeValues = { ...material.defaultAttributeValues, islandStoneCorner: [100, 100] };
  const compile = material.onBeforeCompile;
  const programKey = material.customProgramCacheKey?.() ?? '';
  material.customProgramCacheKey = () => programKey + '|ilhas-coursed-stone-v1';
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    shader.uniforms.uIlhasStoneRepeat = { value: { x: profile.width, y: profile.height } };
    // Use the transformed position from the floodlight adapter. Its
    // instance footing offset belongs to the lighting calculation only.
    shader.vertexShader = `attribute vec2 islandStoneCorner;
      varying vec2 vIlhasStoneCorner;
      varying vec3 vIlhasStonePosition;
      flat varying vec3 vIlhasStoneProjection;
      ` + shader.vertexShader.replace('#include <clipping_planes_vertex>', `
      vIlhasStoneCorner = islandStoneCorner;
      vIlhasStonePosition = (modelMatrix * landmarkPosition).xyz
        - vec3(uLandmarkOrigin.x, uLandmarkBase, uLandmarkOrigin.y);
      vec3 stoneNormal = (vec4(transformedNormal, 0.0) * viewMatrix).xyz;
      vec2 stoneTangent = vec2(stoneNormal.z, -stoneNormal.x);
      float stoneSpan = length(stoneTangent);
      bool stoneWall = stoneSpan > abs(stoneNormal.y) * 0.4 && stoneSpan > 0.0;
      vIlhasStoneProjection = stoneWall ? vec3(stoneTangent / stoneSpan, 1.0)
        : vec3(1.0, 0.0, 0.0);
      #include <clipping_planes_vertex>`);
    shader.fragmentShader = `varying vec2 vIlhasStoneCorner;
      varying vec3 vIlhasStonePosition;
      flat varying vec3 vIlhasStoneProjection;
      uniform vec2 uIlhasStoneRepeat;
      ` + shader.fragmentShader.replace('#include <map_fragment>', `
      #ifdef USE_MAP
        vec3 stoneDx = dFdx(vIlhasStonePosition);
        vec3 stoneDy = dFdy(vIlhasStonePosition);
        vec3 stoneU = vec3(vIlhasStoneProjection.x, 0.0, vIlhasStoneProjection.y);
        vec3 stoneV = vec3(0.0, vIlhasStoneProjection.z, vIlhasStoneProjection.z - 1.0);
        mat2x3 stoneProjection = mat2x3(stoneU, stoneV);
        // Flat orientation and derivatives of position keep filtering
        // inside the same face when a pixel quad crosses an outer corner.
        vec2 stoneUV = (vIlhasStonePosition * stoneProjection) / uIlhasStoneRepeat;
        vec2 stoneDu = (stoneDx * stoneProjection) / uIlhasStoneRepeat;
        vec2 stoneDv = (stoneDy * stoneProjection) / uIlhasStoneRepeat;
        vec4 stone = textureGrad(map, stoneUV, stoneDu, stoneDv);
        // Distance to both arrises is interpolated independently, so the
        // mask follows the surveyed ends even across a single large face.
        float edgeStation = min(vIlhasStoneCorner.x, vIlhasStoneCorner.y);
        float dressingHeight = (vIlhasStonePosition.y + 0.17) / 0.44;
        float alternation = mod(floor(dressingHeight), 2.0);
        float dressingWidth = mix(0.37, 0.67, alternation);
        float aa = clamp(fwidth(edgeStation), 0.007, 0.12);
        float quoin = (1.0 - smoothstep(dressingWidth - aa, dressingWidth + aa, edgeStation))
          * vIlhasStoneProjection.z;
        float bedDistance = abs(fract(dressingHeight + 0.5) - 0.5) * 0.44;
        float mortar = 1.0 - smoothstep(0.008, 0.026 + 0.5 * fwidth(vIlhasStonePosition.y), bedDistance);
        vec3 dressed = mix(vec3(0.143, 0.135, 0.136) + alternation * 0.018,
          vec3(0.336, 0.319, 0.3), mortar);
        diffuseColor.rgb = mix(diffuseColor.rgb * stone.rgb, dressed, quoin);
        diffuseColor.a *= stone.a;
      #endif`);
  };
}
