import { mulberry32 } from '../../shared/hash.js';
import { CROWN_ATLAS_VARIANTS, crownAtlasUV } from './crown-leaf-atlas.js';
import { leafyCrownsEnabled } from './crown-clumps.js';
import { MONTADO_MODELS } from './montado.js';

const FADE_START = 32 ** 2;
const FADE_END = 60 ** 2;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
export const MAX_CROWN_CARDS = 320;
export const CROWN_CARD_MARGIN = 0.78;

const LEAF_MODELS = new Set(['broadleaf', 'plane', 'jacaranda', 'oak', 'holm-oak', 'cork-oak', 'chestnut']);
// Street species that gain leaf cards only in their High and Ultra geometry.
export const UPPER_TIER_LEAF_MODELS = Object.freeze(['celtis', 'linden', 'laurel', 'poplar']);
const OAK_CARDS = { limit: 116, density: 4.7, core: 0.59, width: 1.24 };
const NEEDLE_CARDS = { limit: 72, density: 7.5, core: 0.0, width: 1.14, atlas: 0 };
export const WOODLAND_CARDS = Object.freeze({
  'maritime-pine': NEEDLE_CARDS,
  conifer: { ...NEEDLE_CARDS, limit: 64, core: 0.33 },
  'stone-pine': { ...NEEDLE_CARDS, limit: 96, core: 0.48, width: 1.43 },
  eucalyptus: { limit: 72, density: 6.0, core: 0.08, width: 1.33, atlas: 2 },
  [MONTADO_MODELS[0]]: OAK_CARDS,
  [MONTADO_MODELS[1]]: OAK_CARDS,
  [MONTADO_MODELS[2]]: { ...OAK_CARDS, limit: 104, core: 0.53 },
});
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

function addCard(mesh, centre, normal, width, rotation, variant, light, color, seasonAnchor, woodland, aspect = 1) {
  const start = mesh.paint.length;
  const vertices = Array.from({ length: 4 }, () => ({ position: centre, normal, light }));
  const corners = [0, 1, 2, 0, 2, 3];
  mesh.smoothTriangle(vertices[0], vertices[1], vertices[2], color, 1);
  mesh.smoothTriangle(vertices[0], vertices[2], vertices[3], color, 1);
  const c = Math.cos(rotation) * width * 0.5, s = Math.sin(rotation) * width * 0.5;
  for (const [i, corner] of corners.entries()) {
    const [x, y] = CORNERS[corner];
    mesh.crownLeafData[start + i] = [c * aspect * x - s * y, s * aspect * x + c * y, 0, 2];
    mesh.crownNormalDeltas[start + i] = [...crownAtlasUV(variant, 0.5 + 0.5 * x, 0.5 + 0.5 * y, woodland), 0, 0];
    if (seasonAnchor) mesh.seasonParts[start + i] = seasonAnchor;
  }
}

export function markCrownFoliage(model, far, mesh, detail = 0) {
  const profile = WOODLAND_CARDS[model];
  const upper = detail > 0 && UPPER_TIER_LEAF_MODELS.includes(model) && leafyCrownsEnabled();
  if (far || !(profile || LEAF_MODELS.has(model) || upper) || !mesh.leafLobes?.length) return false;
  mesh.crownLeafData ??= [];
  const core = 1 - (profile?.core ?? 0.48);
  const woodland = profile?.atlas !== undefined;
  const clusters = mesh.leafClusters ?? mesh.leafLobes;
  const counts = clusters.map(({ lobe: [, , , rx, ry, rz] }) =>
    Math.min(110, Math.ceil((profile?.density ?? 10.2) * (rx * ry + rx * rz + ry * rz))));
  const total = counts.reduce((sum, count) => sum + count, 0);
  const budget = Math.min(1, (profile?.limit ?? MAX_CROWN_CARDS) / total);
  for (const { start, end, lobe: [x, y, z] } of mesh.leafLobes) {
    for (let i = start; i < end; i++) {
      mesh.crownLeafData[i] = [core * (x - mesh.positions[3 * i]), core * (y - mesh.positions[3 * i + 1]),
        core * (z - mesh.positions[3 * i + 2]), -1];
    }
  }
  for (const [index, lobe] of clusters.entries()) {
    const [x, y, z, rx, ry, rz] = lobe.lobe;
    const seasonAnchor = mesh.seasonParts[lobe.start];
    const random = mulberry32(0x31982 + 593 * index + lobe.color);
    const count = Math.floor(budget * counts[index]);
    const phase = random() * 2 * Math.PI;
    const stemTurn = random() * Math.PI;
    for (let i = 0; i < count; i++) {
      const vertical = 1 - 2 * (i + 0.22 + 0.56 * random()) / count;
      const azimuth = phase + i * GOLDEN_ANGLE + (random() - 0.5) * 0.34;
      const horizontal = Math.sqrt(1 - vertical * vertical);
      const east = horizontal * Math.cos(azimuth), north = horizontal * Math.sin(azimuth);
      const inside = random() < 0.27;
      const reach = (inside ? 0.51 + 0.29 * random() : 0.81 + 0.24 * random()) +
        0.065 * Math.sin(azimuth * 3 + stemTurn) * horizontal + 0.04 * Math.sin(5 * vertical + phase);
      const centre = [x + reach * rx * east, y + reach * ry * vertical, z + reach * rz * north];
      const normal = [east / rx + 0.42 * (random() - 0.5), vertical / ry + 0.28 * (random() - 0.5),
        north / rz + 0.42 * (random() - 0.5)];
      const norm = Math.hypot(...normal);
      const width = (inside ? 0.48 + 0.34 * random() : 0.63 + 0.37 * random()) * (profile?.width ?? 1);
      const light = (inside ? 0.58 : 0.79) + 0.19 * (vertical + 1) / 2 + 0.10 * random();
      const turn = random();
      const variant = woodland ? profile.atlas + Math.floor(2 * random()) : Math.floor(CROWN_ATLAS_VARIANTS * random());
      const hanging = woodland && profile.atlas === 2;
      addCard(mesh, centre, normal.map(component => component / norm), width,
        hanging ? (turn - 0.5) * 1.4 : 2 * Math.PI * turn,
        variant, light, lobe.color, seasonAnchor, woodland, hanging ? 0.73 : model === 'jacaranda' ? 0.70 : 1);
    }
  }
  return true;
}

export function padCrownFoliageBounds(geometry, model) {
  const { boundingBox, boundingSphere } = geometry;
  if (boundingBox && boundingSphere) {
    // Positions store card centres. The view-facing corners can extend
    // by half the longest diagonal plus sway along any axis.
    const margin = CROWN_CARD_MARGIN * (WOODLAND_CARDS[model]?.width ?? 1);
    for (const axis of ['x', 'y', 'z']) {
      boundingBox.min[axis] -= margin;
      boundingBox.max[axis] += margin;
    }
    boundingBox.getBoundingSphere(boundingSphere);
  }
}

const varyings = 'varying vec3 vPropLeafCard; varying float vPropLeafCore;\n';

export const CROWN_LEAF_VERTEX = /* glsl */ `
  attribute vec4 aCrownLeaf;
  uniform float uPropCrownTime;
  ${varyings}

  vec3 propLeafSway(vec3 p, float amount, vec4 root) {
    float phase = uPropCrownTime * 1.65 + dot(root.xz, vec2(0.13, 0.17));
    float flex = amount * smoothstep(0.7, 5.0, p.y);
    float flutter = sin(phase * 2.3 + dot(p, vec3(1.9, 0.9, 1.3)));
    return vec3(0.044 * sin(phase + p.y * 0.33) + 0.016 * flutter,
      0.0, 0.035 * cos(phase + p.x * 0.37) - 0.014 * flutter) * flex;
  }

  vec3 propLeafBillboard(vec3 centre, vec2 corner, vec4 root, bool shadow) {
    vec3 toward = transpose(mat3(modelViewMatrix)) * -(modelViewMatrix * root).xyz;
    #ifdef USE_INSTANCING
      mat3 basis = mat3(instanceMatrix);
      vec3 scale2 = vec3(dot(basis[0], basis[0]), dot(basis[1], basis[1]), dot(basis[2], basis[2]));
      toward = (transpose(basis) * toward) / max(scale2, vec3(1e-8));
    #endif
    vec3 direction = toward - centre;
    vec3 front = dot(direction, direction) > 1e-8 ? normalize(direction) : vec3(0.0, 0.0, 1.0);
    vec3 axis = abs(front.y) < 0.96 ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0);
    vec3 right = normalize(cross(axis, front));
    vec3 up = cross(front, right);
    // Three.js renders the opposite side of front-sided casters in shadow maps.
    return right * (shadow ? -corner.x : corner.x) + up * corner.y;
  }
`;

export const crownLeafDeform = shadow => /* glsl */ `
  vPropLeafCard = vec3(0.0);
  vPropLeafCore = 0.0;
  if (aCrownLeaf.w < -0.5 || aCrownLeaf.w > 1.5) {
    float leaves = 1.0 - smoothstep(${FADE_START}.0, ${FADE_END}.0, propCrownDistance2);
    if (aCrownLeaf.w > 2.5) {
      transformed += aCrownLeaf.xyz * (1.0 - leaves);
    } else if (leaves > 0.0) {
      if (aCrownLeaf.w > 1.5) {
        vPropLeafCard = vec3(aCrownNormalDelta.xy, leaves);
        transformed += propLeafBillboard(transformed, aCrownLeaf.xy, propRoot, ${shadow}) * sqrt(leaves);
      } else {
        vPropLeafCore = leaves;
        transformed += aCrownLeaf.xyz * leaves;
      }
      transformed += propLeafSway(propTreePosition, leaves, propRoot);
    }
  }
`;

export const CROWN_LEAF_FRAGMENT = /* glsl */ `
  ${varyings}
  uniform sampler2D tPropLeafClusters;

  vec4 propLeafSample(vec2 dx, vec2 dy) {
    vec4 leaf = textureGrad(tPropLeafClusters, vPropLeafCard.xy, dx, dy);
    float edge = clamp(0.04 + 9.0 * max(length(dx), length(dy)), 0.04, 0.22);
    float threshold = mix(0.78, 0.40, vPropLeafCard.z);
    #ifdef WOODLAND_OPAQUE_LOD
    if (leaf.a < threshold) discard;
    #else
    float coverage = smoothstep(threshold - edge, threshold + edge, leaf.a);
    float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    if (coverage <= dither) discard;
    #endif
    return leaf;
  }
`;
