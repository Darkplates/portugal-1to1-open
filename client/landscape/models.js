import { CROWN_MODELS, MODEL, ROW, UPLAND_TOR_MODELS, UPLAND_TOR_NEAR_MODELS } from './build.js';
import { COVER } from './biomes.js';
import { detailTor, jointWeight, UPLAND_FORM } from './tor-detail.js';
import { mulberry32 } from '../../shared/hash.js';
import { markCrownFoliage, padCrownFoliageBounds, WOODLAND_CARDS } from '../props/crown-foliage.js';
import { createCrownLeafTexture } from '../props/crown-leaf-atlas.js';
import { crownClumpUniform, withCrownClumps } from '../props/crown-clumps.js';
import { createCrownMaterial } from '../props/crown-material.js';
import { Mesh as PropMesh } from '../props/mesh.js';
import { addCrowns } from '../props/crowns.js';
import { createWoodlandCrownMaterial } from '../props/models.js';
import { MONTADO_MODELS } from '../props/montado.js';
import { MONTADO_TREES, TREES } from '../props/trees.js';
import { crownSeasonPatch } from '../props/seasonal-crown.js';
import { TREE_LEAF_OUT } from '../props/tree-season.js';

// Model-space width and height calibrate Props meshes to the existing
// scatter transforms. Blue gum deliberately keeps a narrower crown.
export const WOODLAND_MODELS = Object.freeze({
  olive: { name: 'olive', width: 5, height: 4.3, species: 'olive', cards: 'eucalyptus' },
  hedge: { name: 'olive', width: 5.7, height: 2.7, species: 'olive', cards: 'eucalyptus' },
  laurel: { name: 'laurel', width: 10, height: 13, species: 'laurel', cards: 'broadleaf' },
  pine: { name: 'maritime-pine', width: 5.6, height: 13, species: 'pine' },
  eucalyptus: { name: 'eucalyptus', width: 6.3, height: 14.8, species: 'eucalyptus' },
  mixed: { name: 'oak', width: 10.5, height: 10.3, species: 'mixed' },
  cork: { name: MONTADO_MODELS[0], width: 9.2, height: 7.6, species: 'cork' },
  stripped: { name: MONTADO_MODELS[1], width: 9.2, height: 7.6, species: 'cork' },
  holm: { name: MONTADO_MODELS[2], width: 7.1, height: 6.7, species: 'holm' },
});
const montadoWoodland = ['holm', 'cork', 'stripped'];

export function woodlandModel(model, variant) {
  if (model === MODEL.ORCHARD && variant === COVER.OLIVE) return 'olive';
  if (model === MODEL.OLIVE_HEDGE && variant === COVER.OLIVE_HEDGE) return 'hedge';
  if (model === MODEL.TALL_TREE && variant === COVER.LAUREL) return 'laurel';
  if (model === MODEL.PINE) return 'pine';
  if (model === MODEL.EUCALYPTUS) return 'eucalyptus';
  if (model === MODEL.TALL_TREE && (variant === COVER.FOREST || variant === COVER.HUMID_FOREST)) return 'mixed';
  if (model === MODEL.MONTADO_OAK) return montadoWoodland[variant];
  return undefined;
}

// Branch endpoints double as lobe centres. Keep the centre of the vase open
// and the cuts of the intensive row close enough to knit neighbouring trees.
function evergreen(mesh, key) {
  const laurel = key === 'laurel', hedge = key === 'hedge';
  const bark = laurel ? 0x544e39 : 0x78766d;
  const lobes = laurel ? [
    [-2.4, 7.1, 0.6, 2.7, 4.2, 3.1], [1.9, 8.3, 1.8, 3.1, 4.6, 2.8],
    [1.4, 9.5, -2.2, 2.8, 4.3, 2.6], [-1.6, 10.3, -1.7, 2.5, 4.6, 2.9],
    [-0.4, 11.2, 0.9, 2.3, 3.6, 2.2],
  ] : hedge ? [-1.9, 0, 1.9].map((x, i) => [x, 1.7 + 0.1 * i, 0, 1.19, 1.92, 1.98]) : [
    [-1.37, 2.78, 0.38, 1.05, 1.77, 1.16], [1.29, 3.04, 0.69, 1.13, 1.88, 1.04],
    [0.71, 2.53, -1.25, 1.19, 1.64, 0.94], [-0.83, 3.39, -0.99, 1.05, 1.75, 0.98],
    [-0.22, 2.48, 1.52, 0.95, 1.46, 0.86],
  ];
  const fork = laurel ? [-0.48, 4.2, 0.26] : [-0.19, 1.19, 0.07];
  if (!hedge) {
    const knee = laurel ? [0.25, 1.8, -0.07] : [0.18, 0.56, -0.12];
    mesh.beam([0, -0.18, 0], knee, 0.54, 0.35, 8, laurel ? 0x58613b : bark, true, 1);
    mesh.beam(knee, fork, 0.38, 0.25, 7, bark, true, 1);
    mesh.beam([-0.34, -0.1, 0.14], fork, 0.23, 0.16, 5, laurel ? 0x464e30 : 0x625e55, false, 1);
  }
  for (const [x, y, z] of lobes) {
    const bend = [x * 0.72, y * 0.64, z * 0.59];
    if (hedge) mesh.beam([x, -0.1, 0], [x, y, 0], 0.1, 0.05, 5, bark, false, 1);
    else {
      mesh.beam(fork, bend, laurel ? 0.21 : 0.15, 0.1, 5, bark, true, 1);
      mesh.beam(bend, [x, y, z], 0.11, 0.035, 4, bark, false, 1);
    }
  }
  // Root the fronds against the bole rather than projecting a second
  // ground point on steep slopes. Reverse faces keep the arch two-sided.
  if (laurel) for (let i = 0; i < 10; i++) {
    const a = i * 2.39996, c = Math.cos(a), s = Math.sin(a);
    const root = [0.35 * c, 0.21, 0.35 * s];
    const y = 0.86 + 0.15 * (i % 3);
    const left = [c - 0.16 * s, y, s + 0.16 * c], right = [c + 0.16 * s, y, s - 0.16 * c];
    const tip = [1.65 * c, y - 0.32, 1.65 * s];
    for (const end of [root, tip]) {
      mesh.tri(end, left, right, 0x527236);
      mesh.tri(end, right, left, 0x405829);
    }
  }
  mesh.indexSmoothVertices = true;
  mesh.leafLobes = [];
  addCrowns(mesh, lobes, laurel ? [0x294831, 0x365b38, 0x285438, 0x406538, 0x496e43] :
    [0x82947c, 0x97a58c, 0x687d63, 0x8c9c7d, 0x75876d], false, false, false, false, false, true, mesh.leafLobes);
}

// Both meshes stay opaque. Grow the incoming silhouette from the stem axis
// before retracting the other one, keeping a full-width tree through the swap.
export function patchWoodlandHandoff(material, near, overlap) {
  const compile = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => `${key}:woodland-${near ? 'near' : 'legacy'}`;
  if (!near) material.defaultAttributeValues = { ...material.defaultAttributeValues, aWoodlandEnd: [0, 0] };
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    shader.uniforms.uWoodlandOverlap = overlap;
    shader.uniforms.uWoodlandProgress = overlap.progress;
    shader.vertexShader = 'attribute vec2 aWoodlandEnd; uniform float uWoodlandOverlap, uWoodlandProgress;\n' +
      shader.vertexShader.replace('#include <project_vertex>', /* glsl */ `
        #ifdef USE_INSTANCING
          if (aWoodlandEnd.y > 0.0) {
            float cutoff = mix(aWoodlandEnd.x, aWoodlandEnd.y, uWoodlandProgress);
            float distanceToStem = length((modelViewMatrix * instanceMatrix[3]).xyz);
            float width = min(uWoodlandOverlap, 0.5 * cutoff);
            float band = (cutoff - distanceToStem) / width;
            float span = smoothstep(0.0, 0.5, ${near ? 'band' : '1.0 - band'});
            transformed.xz *= span;
            ${near ? '' : 'if (aLandscapePart == 1.0) transformed.y = mix(0.80, transformed.y, span);'}
            if (span == 0.0) transformed = vec3(0.0);
          }
        #endif
        #include <project_vertex>
      `);
    if (near) shader.fragmentShader = '#define WOODLAND_OPAQUE_LOD\n' + shader.fragmentShader;
    else shader.vertexShader = shader.vertexShader.replace('lsInstance = aLandscapeInstance;', /* glsl */ `
      lsInstance = aLandscapeInstance;
      // Negative forest weight selects exposed, uneven shoulders. Restore
      // neutral maquis weight before the seasonal and clump calculations.
      if (lsInstance.w < 0.0 && (lsInstance.x == M_TALL_TREE ||
          lsInstance.x == M_CANOPY || lsInstance.x == M_CANOPY_DETAIL)) {
        lsInstance.w = 0.0;
        if (aLandscapePart == 1.0) {
          float phase = lsInstance.z * 6.283185;
          float broken = sin(dot(position.xz, vec2(16.0, 9.0)) + phase) *
            cos(dot(position.xz, vec2(-7.0, 14.0)) - phase);
          transformed.y += 0.093 * broken * smoothstep(0.38, 0.78, position.y);
          transformed.xz *= 1.0 + 0.106 * broken;
          #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
            vColor.rgb *= 0.88 + 0.34 * broken;
          #endif
        }
      }
      if ((lsInstance.x == M_ORCHARD && lsInstance.y == C_OLIVE) || lsInstance.x == M_OLIVE_HEDGE) {
        #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
          vColor.rgb = aLandscapePart == 1.0 ?
            mix(vec3(0.115, 0.156, 0.092), vec3(0.29, 0.33, 0.20),
              clamp(position.y + 0.36 * lsInstance.z - 0.38, 0.0, 1.0)) : vec3(0.16, 0.15, 0.13);
        #endif
        if (lsInstance.x == M_ORCHARD) {
          transformed.x += 0.042 * sin(position.y * 11.0) * (1.0 - smoothstep(0.3, 0.6, position.y));
          transformed.y *= 0.89;
          transformed.xz *= 1.15;
        }
      }
    `);
  };
  return material;
}

export function createWoodlandModels(ctx, overlap) {
  const { THREE, uniforms } = ctx;
  const models = new Map(), materials = new Map(), atlases = new Map();
  return {
    get(key) {
      if (models.has(key)) return models.get(key);
      const { name, width, height, species, cards } = WOODLAND_MODELS[key];
      const needleAtlas = WOODLAND_CARDS[cards ?? name]?.atlas !== undefined;
      const leafOut = TREE_LEAF_OUT[name];
      const style = name === 'laurel' ? 'laurel' : leafOut ? 'deciduous' : needleAtlas ? 'woodland' : 'evergreen';
      if (!materials.has(style)) {
        if (!atlases.has(needleAtlas)) atlases.set(needleAtlas, createCrownLeafTexture(THREE, needleAtlas));
        const atlas = atlases.get(needleAtlas);
        const material = leafOut ? createCrownMaterial(THREE, crownSeasonPatch(ctx), uniforms?.uTime, atlas) :
          createWoodlandCrownMaterial(THREE, uniforms?.uTime, atlas);
        if (style === 'laurel') material.roughness = 0.46;
        withCrownClumps(material, crownClumpUniform(ctx.settings));
        patchWoodlandHandoff(material, true, overlap);
        ctx.services?.sky?.patchMaterial?.(material);
        materials.set(style, material);
      }
      const mesh = new PropMesh(), montado = MONTADO_MODELS.indexOf(name);
      if (cards) evergreen(mesh, key);
      else if (montado >= 0) MONTADO_TREES[montado](mesh);
      else TREES[name](mesh, false, true);
      markCrownFoliage(cards ?? name, false, mesh);
      if (name === 'olive') {
        // Turn the narrow atlas sprays outwards instead of hanging them
        // like blue gum. The core stays open between the fork tips.
        mesh.crownLeafData.forEach((corner, i) => {
          if (corner[3] !== 2) return;
          const sign = mesh.positions[i * 3] < 0 ? -1 : 1;
          const [x, y] = corner;
          corner[0] = 0.46 * x + sign * 0.63 * y;
          corner[1] = 0.46 * y - sign * 0.63 * x;
        });
      }
      const geometry = mesh.toGeometry(THREE, 'aCrownLight', leafOut);
      padCrownFoliageBounds(geometry, cards ?? name);
      const tris = (geometry.index?.count ?? geometry.index?.length ?? geometry.getAttribute('position').array.length / 3) / 3;
      const model = { geometry, material: materials.get(style), tris, width, height, species, style };
      models.set(key, model);
      return model;
    },
    dispose() {
      for (const { geometry } of models.values()) geometry.dispose();
      for (const material of materials.values()) material.dispose();
      for (const texture of atlases.values()) texture?.dispose();
      models.clear();
      materials.clear();
      atlases.clear();
    },
  };
}

function faceNormal(a, b, c) {
  const [x, y, z] = b.map((value, i) => value - a[i]);
  const [u, v, w] = c.map((value, i) => value - a[i]);
  const normal = [y * w - z * v, z * u - x * w, x * v - y * u];
  const length = Math.hypot(...normal) || 1;
  return normal.map(value => value / length);
}

// Part 0 is permanent structure, 1 foliage, 2 flowers and 3 the lower oak bark.
class Geometry {
  positions = [];
  colors = [];
  parts = [];
  lobes = [];

  constructor(smooth) {
    this.normals = smooth ? [] : null;
  }

  triangle(a, b, c, color, part = 0) {
    const rgb = [color >> 16, color >> 8 & 255, color & 255].map(channel => {
      const s = channel / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    this.positions.push(...a, ...b, ...c);
    this.colors.push(...rgb, ...rgb, ...rgb);
    this.parts.push(part, part, part);
    if (this.normals) {
      const normal = faceNormal(a, b, c);
      this.normals.push(...normal, ...normal, ...normal);
    }
  }

  crownTriangle(a, b, c) {
    for (const { position, normal, light } of [a, b, c]) {
      this.positions.push(...position);
      this.normals.push(...normal);
      this.colors.push(light, light, light);
      this.parts.push(1);
    }
  }

  quad(a, b, c, d, color, part) {
    this.triangle(a, b, c, color, part);
    this.triangle(a, c, d, color, part);
  }

  // Horizontal polygonal sections describe trunks, irregular foliage and masonry.
  lathe(x, z, levels, sides, color, part = 0, twist = 0) {
    const rings = levels.map(([y, w, d, drift = 0], layer) => Array.from({ length: sides }, (_, i) => {
      const angle = i * Math.PI * 2 / sides + (layer % 2) * twist;
      return [x + Math.cos(angle) * w + drift, y, z + Math.sin(angle) * d];
    }));
    for (let i = 0; i < rings.length - 1; i++) {
      for (let j = 0; j < sides; j++) {
        const k = (j + 1) % sides;
        const a = rings[i][j], b = rings[i + 1][j], c = rings[i + 1][k], d = rings[i][k];
        if (levels[i][1] > 0) this.triangle(a, b, d, color, part);
        if (levels[i + 1][1] > 0) this.triangle(b, c, d, color, part);
      }
    }
  }

  box(x, y, z, w, h, d, color, part = 0) {
    const a = [x - w / 2, y, z - d / 2], b = [x + w / 2, y, z - d / 2];
    const c = [b[0], y, z + d / 2], e = [a[0], y, c[2]];
    const top = ([px, py, pz]) => [px, py + h, pz];
    this.quad(a, top(a), top(b), b, color, part);
    this.quad(b, top(b), top(c), c, color, part);
    this.quad(c, top(c), top(e), e, color, part);
    this.quad(e, top(e), top(a), a, color, part);
    this.quad(top(a), top(e), top(c), top(b), color, part);
  }

  leaf(x, y, z, w, h, d, spread, color, part = 1) {
    this.lathe(x, z, [[y, 0, 0], [y + h * 0.35, w, d], [y + h * 0.74, w * 0.70, d * 0.72, spread],
      [y + h, 0, 0, spread]], 5, color, part, 0.29);
  }
}

const STONE = 0xa59c8e, WOOD = 0x796045, LEAF = 0x5d783e, LIME = 0xd5cdb9;

const clamp01 = x => Math.max(0, Math.min(1, x));

function crowns(g, lobes, sides = 12, latitudes = [-0.68, 0, 0.68]) {
  g.lobes.push(...lobes);
  for (const [index, lobe] of lobes.entries()) {
    const [x, y, z, rx, ry, rz] = lobe;
    function vertex(nx, ny, nz, bulge = 1) {
      const position = [x + rx * nx * bulge, y + ry * ny, z + rz * nz * bulge];
      const dx = nx / rx, dy = ny / ry, dz = nz / rz;
      const length = Math.hypot(dx, dy, dz);
      const normal = [dx / length, dy / length, dz / length];
      let exposure = 1;
      for (const neighbour of lobes) {
        if (neighbour === lobe) continue;
        const [cx, cy, cz, wx, wy, wz] = neighbour;
        const distance = Math.hypot((position[0] - cx) / wx, (position[1] - cy) / wy, (position[2] - cz) / wz);
        exposure = Math.min(exposure, 0.62 + 0.38 * clamp01((distance - 0.83) / 0.63));
      }
      const height = clamp01((position[1] - 0.28) / 0.72);
      return { position, normal, light: (0.50 + 0.50 * height) * exposure };
    }

    // Alternating ring bearings break up long vertical edges and expose both
    // shoulders in the silhouette, even on the cheap distant crown.
    const rings = latitudes.map((latitude, layer) => Array.from({ length: sides }, (_, i) => {
      const angle = 2 * Math.PI * (i + (layer % 2) * 0.5) / sides + index * 0.41;
      const bulge = 1 + 0.08 * Math.cos(3 * angle + index) + 0.035 * Math.sin(5 * angle + index);
      const radius = Math.sqrt(1 - latitude * latitude);
      return vertex(Math.cos(angle) * radius, latitude, Math.sin(angle) * radius, bulge);
    }));
    const bottom = vertex(0, -1, 0), top = vertex(0, 1, 0);
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      g.crownTriangle(bottom, rings[0][i], rings[0][j]);
      for (let layer = 0; layer < rings.length - 1; layer++) {
        const upper = (i + layer % 2) % sides;
        const a = rings[layer][i], d = rings[layer][j];
        const b = rings[layer + 1][upper], c = rings[layer + 1][(upper + 1) % sides];
        g.crownTriangle(a, b, d);
        g.crownTriangle(b, c, d);
      }
      g.crownTriangle(top, rings.at(-1)[j], rings.at(-1)[i]);
    }
  }
}

function wall(g) {
  const cut = (y, d) => [[-0.5, y, -d], [0.5, y, -d], [0.5, y, d], [-0.5, y, d]];
  const base = cut(-0.15, 0.53), top = cut(0.90, 0.45), cap = cut(1, 0.36);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    g.quad(base[i], top[i], top[j], base[j], STONE);
    g.quad(top[i], cap[i], cap[j], top[j], 0xb9a997);
  }
  g.quad(cap[0], cap[3], cap[2], cap[1], 0xbeb39f);
}

function dryStoneWall(g) {
  const random = mulberry32(251);
  const signed = () => 2 * random() - 1;
  const palette = [0x9b9186, 0xa59c8e, 0xb2a79a, 0xc3b9ab];
  const courses = [
    { cuts: [-0.5, -0.26, 0.01, 0.28, 0.5], base: -0.15, top: 0.35, depth: 0.52 },
    { cuts: [-0.5, -0.34, -0.09, 0.19, 0.39, 0.5], base: 0.23, top: 0.67, depth: 0.46 },
    { cuts: [-0.5, -0.23, 0.04, 0.32, 0.5], base: 0.54, top: 0.96, depth: 0.39 },
  ];
  let stone = 5;
  for (const { cuts, base, top, depth } of courses) {
    const joints = cuts.map((cut, i) => cut + (i && i < cuts.length - 1 ? signed() * 0.025 : 0));
    for (let i = 1; i < joints.length; i++) {
      // Local x is multiplied by up to eight metres. Leave narrow open
      // joints within the segment and meet the adjoining segment at its end.
      const gap = 0.001 + random() * 0.002;
      const west = joints[i - 1] + (i === 1 ? 0 : gap);
      const east = joints[i] - (i === joints.length - 1 ? 0 : gap);
      const depthShift = signed() * 0.045, crest = top + signed() * (base > 0.5 ? 0.075 : 0.026);
      const corners = (y, halfDepth, inset, roughness) => [
        [west + inset, y + signed() * roughness, depthShift - halfDepth + signed() * 0.06],
        [east - inset, y + signed() * roughness, depthShift - halfDepth + signed() * 0.06],
        [east - inset, y + signed() * roughness, depthShift + halfDepth + signed() * 0.06],
        [west + inset, y + signed() * roughness, depthShift + halfDepth + signed() * 0.06],
      ];
      const foot = corners(base, depth, 0, 0.017);
      const head = corners(crest, depth * 0.80, 0.001 + random() * 0.003, base > 0.5 ? 0.065 : 0.025);
      const color = palette[Math.floor(random() * palette.length)];
      for (let side = 0; side < 4; side++) {
        const next = (side + 1) % 4;
        g.quad(foot[side], head[side], head[next], foot[next], color, stone);
      }
      g.quad(head[0], head[3], head[2], head[1], color, stone++);
    }
  }
}

export function streetWallModel(quality) {
  const g = new Geometry();
  dryStoneWall(g);
  const stones = quality === 'ultra' ? 7 : 5;
  for (let i = 0; i < stones; i++) {
    const x = -.5 + i / stones, end = -.5 + (i + 1) / stones;
    const west = x + (i ? .004 : 0), east = end - (i < stones - 1 ? .004 : 0);
    const y = 1.075 + .027 * Math.sin(i * 2.4);
    const a = [west, y, -.34], b = [east, y - .014, -.34];
    const c = [east, y - .013, .34], d = [west, y + .009, .34];
    g.quad(a, d, c, b, i % 2 ? 0xbab1a0 : 0xcac0ad, i + 21);
    g.quad([west, .899, -.40], a, b, [east, .902, -.40], 0x9c9081, i + 21);
    g.quad([east, .902, .40], c, d, [west, .899, .40], 0xa59584, i + 21);
  }
  return { positions: Float32Array.from(g.positions), colors: Float32Array.from(g.colors),
    parts: Float32Array.from(g.parts), tris: g.parts.length / 3 };
}

function teaHedge(g) {
  const profile = [[0, -0.43], [0.48, -0.51], [0.81, -0.40], [0.97, -0.20],
    [1, 0], [0.97, 0.20], [0.81, 0.40], [0.48, 0.51], [0, 0.43]];
  const section = x => profile.map(([y, z], i) => {
    const before = profile[Math.max(0, i - 1)], after = profile[Math.min(i + 1, profile.length - 1)];
    const up = after[1] - before[1], across = before[0] - after[0];
    const length = Math.hypot(up, across);
    return { position: [x, y, z], normal: [0, up / length, across / length], light: 0.44 + 0.56 * y };
  });
  const west = section(-0.5), east = section(0.5);
  for (let i = 0; i < profile.length - 1; i++) {
    g.crownTriangle(west[i], west[i + 1], east[i + 1]);
    g.crownTriangle(west[i], east[i + 1], east[i]);
  }
  // The ends close at access tracks and parcel edges.
  for (let i = 1; i < profile.length - 1; i++) {
    g.triangle(west[0].position, west[i + 1].position, west[i].position, 0xa2b19a, 1);
    g.triangle(east[0].position, east[i].position, east[i + 1].position, 0xa2b19a, 1);
  }
}

function terrace(g, poio = false) {
  const back = poio ? 1 : 0.92, toe = poio ? -0.14 : -0.07;
  const a = [-0.5, 1, 0], b = [0.5, 1, 0], c = [0.5, back, 1], d = [-0.5, back, 1];
  const left = [-0.5, toe, 0], right = [0.5, toe, 0];
  if (!poio) {
    g.quad(left, a, b, right, STONE);
    g.quad(a, d, c, b, 0x8c784e, 1);
  }
  if (poio) {
    // The batter and projecting coping replace the front face and the
    // first strip of tread. The three returns close against the same rim.
    const lipL = [-0.5, 1.07, -0.024], lipR = [0.5, 1.07, -0.024];
    const joinL = [-0.5, 1, 0.075], joinR = [0.5, 1, 0.075];
    g.quad(left, lipL, lipR, right, STONE);
    g.quad(lipL, joinL, joinR, lipR, 0xc3b9a2);
    g.quad(joinL, d, c, joinR, 0x9c884d, 1);
    // At a road, a parcel edge or a turn, the ground can expose the tread ends.
    // Take all three returns beneath the original slope.
    const farLeft = [-0.5, toe, 1], farRight = [0.5, toe, 1];
    g.quad(left, farLeft, d, joinL, STONE);
    g.triangle(left, joinL, lipL, STONE);
    g.quad(farLeft, farRight, c, d, STONE);
    g.quad(farRight, right, joinR, c, STONE);
    g.triangle(right, lipR, joinR, STONE);
  }
}

function poioWindbreak(g) {
  g.quad([-0.5, 0.08, 0], [-0.5, 0.88, 0], [-0.04, 0.97, 0.4], [-0.04, 0.08, 0.4], 0x766449, 1);
  g.quad([-0.04, 0.08, 0.4], [-0.04, 0.97, 0.4], [0.5, 0.91, -0.25], [0.5, 0.08, -0.25], 0x746044, 1);
  g.box(-0.43, -0.09, 0, 0.026, 1.07, 1, WOOD);
  g.box(0.42, -0.09, -0.1, 0.021, 1.05, 0.86, WOOD);
}

function vine(g, high) {
  if (high) {
    // A ramada carries the vine on two rails across granite T supports.
    // Leave the central opening visible after leaf fall. Same 90 triangles.
    for (const sign of [-1, 1]) {
      g.box(sign * 0.452, -0.095, 0, 0.032, 0.974, 0.155, 0xb5b0a1);
      g.box(sign * 0.452, 0.864, 0, 0.038, 0.046, 1.04, WOOD);
      g.box(0, 0.902, sign * 0.36, 0.99, 0.039, 0.080, 0x64503a);
    }
    for (const [x, z, h] of [[-0.34, -0.10, 1.08], [0, 0.12, 1.14], [0.34, -0.09, 1.05]]) {
      g.lathe(x, z, [[0.74, 0, 0], [0.92, 0.26, 0.65], [h, 0, 0, 0.04]], 5,
        z > 0 ? 0x698235 : LEAF, 1);
    }
    return;
  }
  const y = 0.73;
  for (const x of [-0.46, 0.45]) g.box(x, 0, 0, 0.019, 1, 0.14, WOOD);
  g.box(0, y, 0, 0.96, 0.035, 0.17, WOOD);
  for (const [i, x] of [-0.34, 0, 0.33].entries()) {
    g.leaf(x, y - 0.22, i % 2 ? 0.15 : -0.13, 0.22, 0.43, 0.36, 0.06, LEAF);
  }
}

function crop(g) {
  for (let i = 0; i < 6; i++) {
    const x = (i - 2.5) * 0.15, z = (i % 3 - 1) * 0.27;
    const tip = [x + 0.05, 0.66 + (i % 3) * 0.16, z + 0.045];
    g.triangle([x - 0.06, 0, z], tip, [x + 0.06, 0, z + 0.04], 0x7f9849, 1);
    g.triangle([x, 0.01, z - 0.12], [x, 0.03, z + 0.12], tip, 0x97a551, 1);
    g.triangle([x, 0.32, z], [x + (i % 2 ? 0.11 : -0.11), 0.66, z + 0.13], [x - 0.018, 0.56, z], 0x66833c, 1);
  }
}

// Specify the close crop in metres. The row planner stretches the original
// unit model differently along and across the row.
function cropTriangle(g, kind) {
  const [, , , width, height, depth] = ROW[kind];
  const normalized = ([x, y, z]) => [x / width, y / height, z / depth];
  return (a, b, c, color, part) => g.triangle(normalized(a), normalized(b), normalized(c), color, part);
}

function stalk(triangle, root, tip, angle, width, color) {
  for (const axis of [angle, angle + Math.PI / 2]) {
    const dx = Math.cos(axis) * width / 2, dz = Math.sin(axis) * width / 2;
    triangle([root[0] - dx, 0, root[2] - dz], [root[0] + dx, 0, root[2] + dz], tip, color, 0);
  }
}

function wheat(g) {
  const triangle = cropTriangle(g, COVER.WHEAT);
  const random = mulberry32(4927);
  const stalkColors = [0x819d45, 0x8caa4d, 0x789641];
  const earColors = [0xa1ad5f, 0xacb568, 0x95a255];
  for (let row = 0; row < 6; row++) for (let column = 0; column < 7; column++) {
    const x = (column - 3 + (random() - 0.5) * 0.86) * 0.72;
    const z = (row - 2.5 + (random() - 0.5) * 0.86) * 0.31;
    const height = 0.75 + 0.17 * random(), angle = random() * Math.PI;
    const lean = 0.022 + 0.036 * random();
    const dx = Math.cos(angle), dz = Math.sin(angle);
    const point = (fraction, sideways = 0) => [x + dx * lean * fraction - dz * sideways,
      height * fraction, z + dz * lean * fraction + dx * sideways];
    const shade = Math.floor(random() * stalkColors.length);
    stalk(triangle, point(0), point(0.90), angle, 0.018, stalkColors[shade]);
    const base = point(0.83), tip = point(1), middle = point(0.90);
    const left = [middle[0] - 0.022 * dx, middle[1], middle[2] - 0.022 * dz];
    const right = [middle[0] + 0.022 * dx, middle[1], middle[2] + 0.022 * dz];
    triangle(base, right, left, earColors[shade], 2);
    triangle(left, right, tip, earColors[shade], 2);
    triangle(point(0.42), point(0.49), point(0.69, 0.095), stalkColors[shade], 1);
  }
}

function wheatBed(g) {
  const next = mulberry32(292);
  for (const x of [-0.63, -0.21, 0.21, 0.63]) for (const z of [-0.46, 0.46]) {
    const cx = x + (next() - 0.5) * 0.11, cz = z + (next() - 0.5) * 0.11;
    const angle = 0.47 + next() * 0.55;
    for (let cross = 0; cross < 2; cross++) {
      const yaw = angle + cross * Math.PI / 2;
      const dx = Math.cos(yaw) * 0.36, dz = Math.sin(yaw) * 0.48;
      const height = 0.82 + next() * 0.15;
      const lean = (next() - 0.5) * 0.09;
      const a = [cx - dx, 0, cz - dz], b = [cx + dx, 0, cz + dz];
      const c = [cx + dx - lean * dz, height, cz + dz + lean * dx];
      const d = [cx - dx - lean * dz, height, cz - dz + lean * dx];
      const colorStart = g.colors.length;
      g.quad(a, b, c, d, 0xffffff, next());
      // The card reads its UV from vertex colour. Other scatter still uses RGB.
      g.colors.splice(colorStart, 18, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 0, 1, 1, 1, 1, 0, 1, 1);
    }
  }
}

function strawBale(g) {
  const sides = 10, radius = 0.61, halfWidth = 0.58;
  const ring = x => Array.from({ length: sides }, (_, i) => {
    const angle = 2 * Math.PI * i / sides - Math.PI / 2;
    return [x, radius + radius * Math.sin(angle), radius * Math.cos(angle)];
  });
  const left = ring(-halfWidth), right = ring(halfWidth);
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    g.quad(left[i], right[i], right[j], left[j], 0xc3a369);
    g.triangle([-halfWidth, radius, 0], left[i], left[j], 0xceb178, 1);
    g.triangle([halfWidth, radius, 0], right[j], right[i], 0xceb178, 1);
  }
}

function maize(g) {
  const triangle = cropTriangle(g, COVER.CORN);
  const random = mulberry32(6101);
  for (let i = 0; i < 9; i++) {
    const x = (i - 4 + random() * 0.38) * 0.37, z = (random() - 0.5) * 0.14;
    const height = 1.57 + 0.37 * random(), heading = random() * Math.PI;
    stalk(triangle, [x, 0, z], [x, height, z], heading, 0.05, 0x7d9644);
    for (let leaf = 0; leaf < 5; leaf++) {
      const angle = heading + leaf * 2.39996;
      const dx = Math.cos(angle), dz = Math.sin(angle);
      const y = height * (0.25 + 0.12 * leaf), length = 0.46 - 0.036 * leaf;
      const root = [x, y, z], mid = [x + length * 0.43 * dx, y + 0.17, z + length * 0.43 * dz];
      const left = [mid[0] - 0.048 * dz, mid[1], mid[2] + 0.048 * dx];
      const right = [mid[0] + 0.048 * dz, mid[1], mid[2] - 0.048 * dx];
      const tip = [x + length * dx, y + 0.03, z + length * dz];
      triangle(root, mid, left, 0x779c42, 1);
      triangle(root, right, mid, 0x65923a, 1);
      triangle(left, mid, tip, 0x779c42, 1);
      triangle(mid, right, tip, 0x65923a, 1);
    }
    for (const axis of [heading, heading + Math.PI / 2]) {
      const dx = Math.cos(axis) * 0.037, dz = Math.sin(axis) * 0.037;
      triangle([x - dx, height - 0.06, z - dz], [x + dx, height - 0.06, z + dz],
        [x, height + 0.08, z], 0xb9a464, 2);
    }
  }
}

const orchardLobes = [
  [-0.20, 0, 0.03, 0.29, 0.46, 0.42, 0.03, LEAF],
  [0.20, 0.05, 0.09, 0.27, 0.44, 0.32, -0.055, 0x708849],
  [0.04, 0.12, -0.14, 0.31, 0.43, 0.34, -0.068, 0x667f44],
];

function tree(g, shape) {
  const pine = shape === MODEL.PINE, tall = shape === MODEL.TALL_TREE;
  const montado = shape === MODEL.MONTADO_OAK;
  const oak = shape === MODEL.OAK || montado;
  const trunk = pine || tall ? 0.60 : 0.62;
  if (oak) {
    g.lathe(0, 0, [[0, 0.085, 0.078], [0.30, 0.061, 0.059]], montado ? 8 : 6, 0x705543, 3);
    g.lathe(0, 0, [[0.30, 0.061, 0.059], [0.46, 0.053, 0.047, 0.028], [trunk, 0, 0, -0.035]], 6, WOOD);
  } else {
    g.lathe(0, 0, [[0, 0.075, 0.075], [trunk * 0.65, 0.057, 0.05, 0.028], [trunk, 0, 0, -0.035]], 5, WOOD);
  }
  for (const [x, z] of [[-0.23, -0.03], [0.22, 0.13], [0.06, -0.23]]) {
    g.lathe(0, z * 0.2, [[trunk * 0.47, 0.034, 0.032], [trunk + 0.06, 0, 0, x * 0.84]], 3, WOOD);
  }
  if (pine) {
    crowns(g, [[-0.09, 0.61, 0.03, 0.44, 0.23, 0.43], [0.08, 0.79, -0.08, 0.37, 0.23, 0.37]], 12, [-0.5, 0.5]);
  } else if (tall) {
    crowns(g, [[-0.18, 0.71, 0.10, 0.35, 0.27, 0.41], [0.17, 0.79, -0.13, 0.36, 0.26, 0.40]]);
  } else if (montado) {
    crowns(g, [[-0.18, 0.68, 0.10, 0.34, 0.29, 0.39], [0.19, 0.74, -0.07, 0.34, 0.27, 0.36]],
      7, [-0.46, 0.51]);
  } else {
    const y = oak ? 0.43 : 0.34;
    for (const [x, dy, z, w, h, d, spread, color] of orchardLobes) {
      g.leaf(x, y + dy, z, w, h, d, spread, color);
    }
  }
}

function chestnutOrchard(g) {
  g.lathe(0, 0, [[0, 0.075, 0.074], [0.42, 0.059, 0.051, 0.027], [0.71, 0, 0, -0.05]], 5, WOOD);
  for (const [x, z] of [[-0.23, -0.03], [0.22, 0.13], [0.06, -0.23]]) {
    g.lathe(0, z * 0.2, [[0.35, 0.038, 0.032], [0.66, 0, 0, x]], 3, WOOD);
  }
  crowns(g, [[-0.19, 0.66, 0.08, 0.33, 0.31, 0.38], [0.20, 0.72, -0.08, 0.36, 0.30, 0.39]],
    7, [-0.49, 0.48]);
}

function vineOnTree(g) {
  g.lathe(0, 0, [[0, 0.10, 0.09], [0.66, 0.047, 0.04, 0.025], [0.96, 0, 0, -0.055]], 5, WOOD);
  g.leaf(0.13, 0.48, 0.07, 0.35, 0.51, 0.39, -0.09, 0x769553);
  g.leaf(-0.15, 0.52, -0.04, 0.32, 0.54, 0.33, 0.03, LEAF);
  g.leaf(-0.05, 0.19, 0.16, 0.29, 0.58, 0.27, 0.09, 0x52753e, 4);
}

function eucalyptus(g) {
  g.lathe(0, 0, [[0, 0.075, 0.069], [0.13, 0.064, 0.054]], 5, 0x76695c);
  g.lathe(0, 0, [[0.13, 0.064, 0.054], [0.58, 0.036, 0.037, 0.045],
    [0.91, 0, 0, -0.055]], 5, 0xc3bdb0, 3);
  crowns(g, [[0.18, 0.67, 0.16, 0.29, 0.19, 0.29], [-0.20, 0.77, -0.16, 0.30, 0.19, 0.28],
    [0.04, 0.88, 0.04, 0.27, 0.17, 0.27]], 12, [-0.5, 0.5]);
}

function cryptomeria(g) {
  g.lathe(0, 0, [[0, 0.068, 0.068], [0.42, 0, 0, 0.03]], 5, 0x775649);
  crowns(g, [[-0.035, 0.47, 0.05, 0.47, 0.29, 0.42], [0.045, 0.72, -0.05, 0.30, 0.31, 0.30]]);
}

function canopy(g, detailed, maquis = false) {
  const lobe = [[0, 0.64, 0, 0.59, 0.36, 0.57]];
  if (maquis) {
    if (detailed) crowns(g, lobe, 16, [-0.81, -0.31, 0.31, 0.81]);
    else crowns(g, lobe, 7, [-0.37, 0.37]);
    return;
  }
  // Concentrate the rings on the exposed upper skin. That gives the analytic
  // crowns interior vertices to lift, even in the 28-triangle envelope.
  if (detailed) crowns(g, lobe, 16, [-0.65, 0.02, 0.52, 0.86]);
  else crowns(g, lobe, 7, [-0.37, 0.55]);
}

function laurelDome(g) {
  g.lathe(0, 0, [[-0.03, 0.05, 0.06], [0.29, 0.055, 0.05, -0.071],
    [0.59, 0, 0, -0.21]], 4, 0x594b39);
  g.lathe(-0.02, 0.08, [[0.27, 0.035, 0.044], [0.65, 0, 0, 0.23]], 3, 0x655343);
  crowns(g, [[-0.19, 0.69, 0.12, 0.32, 0.34, 0.37],
    [0.21, 0.73, -0.11, 0.35, 0.33, 0.39]], 8, [-0.49, 0.51]);
}

function til(g) {
  g.lathe(0, 0, [[-0.02, 0.048, 0.053], [0.24, 0.039, 0.042, -0.04],
    [0.44, 0.032, 0.030, -0.12], [0.71, 0, 0, -0.29]], 5, 0x594b39);
  g.lathe(-0.04, 0.05, [[0.24, 0.025, 0.027], [0.49, 0.022, 0.024, 0.13],
    [0.72, 0, 0, 0.37]], 3, 0x655343);
  crowns(g, [[-0.23, 0.72, 0.07, 0.33, 0.30, 0.36], [0.24, 0.63, 0.15, 0.31, 0.27, 0.30],
    [0.03, 0.76, -0.21, 0.34, 0.31, 0.35]]);
}

function treeFern(g) {
  g.lathe(0, 0, [[0, 0.062, 0.060], [0.62, 0.035, 0.038], [0.75, 0, 0]], 5, 0x695945);
  for (let i = 0; i < 9; i++) {
    const angle = i * 2.399963, c = Math.cos(angle), s = Math.sin(angle);
    const root = [0, 0.69, 0], middle = [c * 0.25, 0.92 + (i % 3) * 0.035, s * 0.25];
    const end = [c * 0.56, 0.78 - (i % 3) * 0.04, s * 0.56];
    for (const sign of [-1, 1]) {
      const leaflet = [middle[0] - sign * s * 0.11, middle[1] - 0.07, middle[2] + sign * c * 0.11];
      g.triangle(root, middle, leaflet, 0x668a41, 1);
      g.triangle(middle, end, leaflet, 0x527640, 1);
    }
  }
}

function saltMound(g) {
  g.lathe(0, 0, [[-0.03, 0.5, 0.5], [0.12, 0.47, 0.47], [1, 0, 0]], 10, 0xfffdf7, 0, 0.05);
}

function oliveHedge(g) {
  for (const x of [-0.37, 0, 0.37]) {
    g.lathe(x, 0, [[0, 0.018, 0.038], [0.52, 0, 0]], 4, WOOD);
    g.leaf(x, 0.24, 0, 0.23, 0.76, 0.48, 0.04, 0x829468);
  }
}

function banana(g) {
  g.lathe(0, 0, [[0, 0.075, 0.075], [0.58, 0.046, 0.052], [0.78, 0, 0]], 5, 0x788549);
  for (let i = 0; i < 7; i++) {
    const t = i * Math.PI * 2 / 7, c = Math.cos(t), s = Math.sin(t);
    const h = 0.84 + 0.14 * Math.sin(i);
    const root = [0, h - 0.24, 0], end = [0.49 * c, h - 0.19, 0.49 * s];
    const bend = [0.25 * c, h, 0.25 * s];
    for (const sign of [-1, 1]) {
      const edge = [bend[0] - sign * 0.13 * s, h - 0.06, bend[2] + sign * 0.13 * c];
      if (sign > 0) g.quad(root, edge, end, bend, 0x6a9c46, 1);
      else g.quad(root, bend, end, edge, 0x58903d, 1);
    }
  }
}

function scrub(g) {
  g.leaf(-0.16, 0, 0.13, 0.33, 0.86, 0.39, 0.03, LEAF);
  g.leaf(0.20, 0, -0.06, 0.31, 0.78, 0.39, -0.02, 0x69823e);
  for (const [x, y, z] of [[-0.23, 0.62, -0.08], [-0.11, 0.66, 0.23], [0.13, 0.64, -0.18], [0.26, 0.56, 0.12]]) {
    g.lathe(x, z, [[y, 0, 0], [y + 0.08, 0.14, 0.15], [y + 0.23, 0, 0]], 4, 0xa6a27a, 2);
  }
}

function grass(g) {
  for (let i = 0; i < 10; i++) {
    const angle = i * 2.399963, c = Math.cos(angle), s = Math.sin(angle), r = 0.05 + i * 0.009;
    const h = 1.0 - i * 0.027;
    g.triangle([r * c - 0.055 * s, 0, r * s + 0.055 * c], [c * (0.27 + r), h, s * (0.27 + r)],
      [r * c + 0.055 * s, 0, r * s - 0.055 * c], i % 2 ? 0x969650 : 0xa4a366, 1);
  }
}

function granary(g) {
  for (const x of [-0.34, 0.34]) for (const z of [-0.29, 0.29]) {
    g.box(x, -0.035, z, 0.083, 0.283, 0.20, 0x9f9b91);
    g.lathe(x, z, [[0.227, 0.057, 0.132], [0.271, 0.090, 0.215], [0.304, 0, 0]],
      6, 0xb3ada1, 0, 0.06);
  }
  g.box(0, 0.30, 0, 0.88, 0.10, 0.82, STONE);
  g.box(0, 0.71, 0, 0.90, 0.07, 0.82, STONE);
  for (let i = 0; i < 8; i++) for (const z of [-0.38, 0.38]) {
    const x = (i - 3.5) * 0.101, side = Math.sign(z);
    const a = x - 0.036 * side, b = x + 0.036 * side;
    const pigment = i % 3 ? STONE : 0x9b998f;
    g.quad([a, 0.4, z], [b, 0.4, z], [b, 0.72, z], [a, 0.72, z], pigment);
    g.quad([b, 0.4, z], [b, 0.4, 0.31 * side], [b, 0.72, 0.31 * side], [b, 0.72, z], pigment);
  }
  for (const x of [-0.43, 0.43]) {
    const side = Math.sign(x), door = x + 0.007 * side;
    g.quad([x, 0.4, 0.38 * side], [x, 0.4, -0.38 * side],
      [x, 0.72, -0.38 * side], [x, 0.72, 0.38 * side], 0x8c8275);
    g.quad([door, 0.403, 0.20 * side], [door, 0.403, -0.20 * side],
      [door, 0.705, -0.20 * side], [door, 0.705, 0.20 * side], WOOD);
  }
  const a = [-0.50, 0.76, -0.49], b = [0.50, 0.76, -0.49], c = [-0.50, 0.91, 0], d = [0.50, 0.91, 0];
  g.quad(a, c, d, b, 0xa49d90);
  g.quad(c, [-0.50, 0.76, 0.49], [0.50, 0.76, 0.49], d, 0xa49d90);
  g.triangle(a, [-0.50, 0.76, 0.49], c, STONE);
  g.triangle(b, d, [0.50, 0.76, 0.49], STONE);
  g.box(0.453, 0.885, 0, 0.027, 0.135, 0.047, 0xc3bcb0);
  g.box(0.453, 0.963, 0, 0.027, 0.026, 0.164, 0xc3bcb0);
  g.lathe(-0.45, 0, [[0.887, 0.033, 0.073], [0.935, 0.021, 0.049], [0.962, 0, 0]], 5, STONE);
}

function eira(g) {
  // The slabs close the retaining skirt directly. Keep the joints in the
  // stone pigment instead of suspending individual quads above a backing.
  const rim = [[-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 0, 0.5], [-0.5, 0, 0.5]];
  const lip = rim.map(([x, , z]) => [x, 0.105, z]);
  const top = rim.map(([x, , z]) => [x * 1.07, 0.13, z * 1.07]);
  const base = rim.map(([x, , z]) => [x * 1.09, -0.74, z * 1.09]);
  for (let i = 0; i < rim.length; i++) {
    const j = (i + 1) % rim.length;
    g.quad(base[i], top[i], top[j], base[j], 0x726958, 2);
    g.quad(top[i], lip[i], lip[j], top[j], 0xaaa18e, 2);
    g.quad(lip[i], rim[i], rim[j], lip[j], 0x675e51, 2);
  }
  const granite = [0xa7a398, 0xb2a99c, 0x979488, 0xbab5a8, 0xa7a092];
  for (let row = 0; row < 7; row++) {
    // Break the transverse joints between successive courses.
    const stagger = row % 2 * 0.064;
    for (let i = 0; i < 7; i++) {
      const a = i === 0 ? -0.5 : -0.5 + i / 7 - stagger;
      const b = i === 6 ? 0.5 : -0.5 + (i + 1) / 7 - stagger;
      const c = row / 7 - 0.5, d = (row + 1) / 7 - 0.5;
      g.quad([a, 0, c], [a, 0, d], [b, 0, d], [b, 0, c], granite[(i * 13 + row * 7) % granite.length], 1);
    }
  }
}

function cypress(g) {
  g.lathe(0, 0, [[-0.02, 0.095, 0.095], [0.25, 0.064, 0.064]], 6, WOOD);
  g.lathe(0, 0, [[0.13, 0.18, 0.17], [0.27, 0.42, 0.37], [0.51, 0.49, 0.45],
    [0.74, 0.36, 0.35, 0.03], [0.92, 0.19, 0.18, 0.05], [1, 0, 0, 0.07]], 9, 0x3c5637, 1, 0.19);
}

function boardwalk(g) {
  g.box(0, -0.103, 0, 1, 0.076, 0.96, 0x75634d);
  for (const z of [-0.37, 0.37]) g.box(0, -0.79, z, 0.05, 0.76, 0.075, 0x7d6851);
  const boards = [0xb39b7c, 0x9f8b70, 0xbda78d, 0x988369, 0xc0ad95, 0xa49177, 0xad9476, 0xb8a084];
  for (let i = 0; i < boards.length; i++) {
    const a = i / boards.length - 0.5, b = (i + 1) / boards.length - 0.5;
    g.quad([a, 0, -0.5], [a, 0, 0.5], [b - 0.007, 0, 0.5], [b - 0.007, 0, -0.5], boards[i]);
  }
}

function icePlant(g) {
  for (let i = 0; i < 9; i++) {
    const a = i * 2.399963, r = 0.19 + i % 4 * 0.071;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    g.lathe(x, z, [[0, 0.12, 0.13], [0.36, 0.167, 0.153], [i % 3 ? 0.81 : 1, 0.025, 0.023]],
      5, i % 3 ? 0x687a40 : 0x788047, 1, 0.37);
    if (i % 2 === 0) {
      const y = 0.78;
      for (let j = 0; j < 8; j++) {
        const angle = j * Math.PI / 4;
        const c = Math.cos(angle), s = Math.sin(angle);
        g.triangle([x - 0.01 * s, y, z + 0.01 * c], [x + 0.029 * c, y + 0.13, z + 0.029 * s],
          [x + 0.01 * s, y, z - 0.01 * c], i % 4 ? 0xab4681 : 0xcf6796, 2);
      }
      g.quad([x - 0.010, y + 0.023, z - 0.01], [x - 0.010, y + 0.023, z + 0.01],
        [x + 0.010, y + 0.023, z + 0.01], [x + 0.010, y + 0.023, z - 0.01], 0xdabd63, 2);
    }
  }
}

function greenhouse(g) {
  const profile = [[-0.5, 0], [-0.5, 0.57], [-0.36, 0.83], [-0.16, 0.97], [0, 1],
    [0.16, 0.97], [0.36, 0.83], [0.5, 0.57], [0.5, 0]];
  for (let i = 1; i < profile.length; i++) {
    const [z, y] = profile[i - 1], [v, h] = profile[i];
    g.quad([-0.5, y, z], [-0.5, h, v], [0.5, h, v], [0.5, y, z], i % 2 ? 0xd0d5ca : 0xb9c4b8);
    g.triangle([-0.5, 0, 0], [-0.5, h, v], [-0.5, y, z], LIME);
    g.triangle([0.5, 0, 0], [0.5, y, z], [0.5, h, v], LIME);
    // Ribs are filtered into the opaque skin, including the vertical returns.
  }
}

function levada(g) {
  for (const z of [-0.442, 0.442]) g.box(0, -0.14, z, 1, 1.06, 0.115, 0x837d6f);
  g.quad([-0.5, 0.57, -0.41], [-0.5, 0.57, 0.41], [0.5, 0.57, 0.41], [0.5, 0.57, -0.41], 0x46635c, 1);
}

function graniteLoft(g, tor) {
  const outline = tor ? [[0.415, -0.22], [0.415, 0.19], [0.19, 0.41], [-0.24, 0.41],
    [-0.425, 0.15], [-0.425, -0.20], [-0.20, -0.435], [0.245, -0.40]] :
    [[0.448, -0.15], [0.424, 0.214], [0.175, 0.429], [-0.224, 0.401],
    [-0.447, 0.133], [-0.386, -0.264], [-0.125, -0.465], [0.253, -0.405]];
  // Each tor mesh is one convex corestone. Separate placed stones form
  // the joints between courses.
  const profile = tor ? [[0, 0.84], [0.14, 1], [0.72, 1], [0.91, 0.90], [1, 0.72]] :
    [[0, 0.90], [0.39, 1], [0.79, 0.73]];
  const rings = profile.map(([h, scale]) => outline.map(([x, z]) => {
    if (!tor) return [x * scale + 0.04 * h, h + h * (0.12 * x - 0.08 * z), z * scale - 0.034 * h];
    return [x * scale, h, z * scale];
  }));
  const base = [0, 0, 0], crown = tor ? [0, 1, 0] : [0.08, 1, -0.065];
  const faces = [], normals = new Map();
  function face(a, b, c) {
    const [nx, ny, nz] = faceNormal(a, b, c);
    const weight = tor ? jointWeight(nx, ny, nz) : 1;
    for (const point of [a, b, c]) {
      const sum = normals.get(point) ?? [0, 0, 0];
      sum[0] += nx * weight; sum[1] += ny * weight; sum[2] += nz * weight;
      normals.set(point, sum);
    }
    faces.push([a, b, c]);
  }
  for (let i = 0; i < outline.length; i++) {
    const j = (i + 1) % outline.length;
    face(base, rings[0][i], rings[0][j]);
    for (let layer = 1; layer < rings.length; layer++) {
      const a = rings[layer - 1], b = rings[layer];
      face(a[i], b[i], a[j]);
      face(b[i], b[j], a[j]);
    }
    face(rings.at(-1)[i], crown, rings.at(-1)[j]);
  }
  for (const [a, b, c] of faces) {
    const start = g.normals.length;
    g.triangle(a, b, c, 0xbfb5a4);
    for (const [i, point] of [a, b, c].entries()) {
      const sum = normals.get(point);
      const length = Math.hypot(...sum);
      for (let k = 0; k < 3; k++) g.normals[start + 3 * i + k] = sum[k] / length;
    }
  }
}

// Two truncated blocks inside the same clearance circle as the single tor.
// The flat opposing faces leave a real gap. Stacked blocks touch at the
// back of the sheeting joint, with a ledge and recessed underside in front.
function jointedMonsantoTor(g, stacked) {
  const outline = stacked
    ? [[0.36, -0.27], [0.36, 0.15], [0.16, 0.36], [-0.33, 0.36], [-0.33, -0.27]]
    : [[0.39, -0.17], [0.39, 0.16], [0.02, 0.42], [-0.39, 0.16], [-0.39, -0.17]];
  const blocks = stacked ? [
    { x: 0.025, z: 0.02, low: 0, high: 0.64, sx: 1.03, sz: 1, skew: 0.018 },
    { x: -0.055, z: -0.068, low: 0.60, high: 1, sx: 0.78, sz: 0.78, skew: -0.024 },
  ] : [
    { x: -0.224, z: -0.025, low: 0, high: 1, sx: 0.53, sz: 0.95, skew: -0.022 },
    { x: 0.234, z: 0.032, low: 0, high: 0.85, sx: 0.54, sz: 0.91, skew: 0.035 },
  ];
  for (const [block, { x, z, low, high, sx, sz, skew }] of blocks.entries()) {
    const rings = [[0, 0.83], [0.14, 1], [0.81, 1], [1, 0.76]].map(([h, scale]) =>
      outline.map(([u, v]) => {
        const lean = h === 1 ? skew : 0;
        const px = x + u * sx * scale + lean, pz = z + v * sz * scale - lean;
        const limit = Math.max(1, Math.hypot(px, pz) / 0.49);
        return [px / limit, low + (high - low) * h, pz / limit];
      }));
    const base = [x, low, z], top = [x + skew, high, z - skew];
    const color = 0xbfb5a4;
    for (let i = 0; i < outline.length; i++) {
      const j = (i + 1) % outline.length;
      g.triangle(base, rings[0][i], rings[0][j], color, stacked && block ? -0.78 : 0);
      for (let k = 1; k < rings.length; k++) {
        const [a, b] = [rings[k - 1], rings[k]];
        const joint = stacked ? (block && k === 1 ? -0.46 : 0) :
          ((block === 0 && i === 0) || (block === 1 && i === 3) ? -0.48 : 0);
        g.quad(a[i], b[i], b[j], a[j], color, joint);
      }
      g.triangle(rings[3][i], top, rings[3][j], color);
    }
  }
  const welded = new Map();
  for (let i = 0; i < g.positions.length; i += 3) {
    const key = g.positions.slice(i, i + 3).join(',');
    const point = welded.get(key) ?? { normal: [0, 0, 0], indices: [] };
    const weight = jointWeight(g.normals[i], g.normals[i + 1], g.normals[i + 2]);
    for (let k = 0; k < 3; k++) point.normal[k] += weight * g.normals[i + k];
    point.indices.push(i);
    welded.set(key, point);
  }
  for (const { normal, indices } of welded.values()) {
    const length = Math.hypot(...normal);
    for (const i of indices) for (let k = 0; k < 3; k++) g.normals[i + k] = normal[k] / length;
  }
}

// Blocks overlap behind the beveled lips of the joints. The split runs
// across the upper course in one stack and through the middle in the other.
// Each block gives centre x/z, bottom/top, width/depth, and its split face.
const corestones = [
  [[0, -0.25, 0, 0.55, 1, 0.50, 2], [0, 0.255, 0, 0.52, 0.98, 0.49, 6],
    [-0.235, -0.015, 0.51, 0.955, 0.44, 0.82, 0], [0.225, 0.02, 0.51, 1, 0.446, 0.76, 4]],
  [[0, 0, 0, 0.385, 1, 1],
    [-0.213, 0.027, 0.36, 0.735, 0.406, 0.855, 0], [0.224, -0.032, 0.36, 0.695, 0.423, 0.815, 4],
    [0.02, 0.005, 0.671, 1, 0.67, 0.68]],
  [[0, 0, 0, 0.54, 1, 1],
    [-0.18, 0.02, 0.51, 1, 0.465, 0.74, 0], [0.297, -0.02, 0.51, 0.93, 0.48, 0.78, 4]],
  [[0, 0, 0, 1, 1, 1]],
];

const corestoneOutline = [[0.50, -0.32], [0.49, 0.31], [0.32, 0.50], [-0.29, 0.49],
  [-0.50, 0.33], [-0.49, -0.31], [-0.32, -0.50], [0.29, -0.48]];

function corestoneTor(form, near) {
  const g = new Geometry(true), coarse = new Geometry(true);
  const low = form === UPLAND_FORM.WHALEBACK;
  const shoulder = low ? 0.57 : 0.82, shoulderScale = low ? 0.91 : 0.985;
  const crown = [[shoulder, shoulderScale], [1, low ? 0.49 : 0.83]];
  for (const [x, z, bottom, top, width, depth, split] of corestones[form]) {
    const foot = bottom === 0 ? 1 : 0.91;
    const levels = [[0, foot], ...near ? [[0.13, 1]] : [], ...crown];
    function ring(t, scale) {
      return corestoneOutline.map(([u, v]) => [x + u * width * scale, bottom + (top - bottom) * t,
        z + v * depth * scale]);
    }
    const rings = levels.map(([t, scale]) => ring(t, scale));
    const bases = near && [[0, foot], [0.13, foot + (shoulderScale - foot) * 0.13 / shoulder], ...crown]
      .map(([t, scale]) => ring(t, scale));
    const color = 0xbfb5a4, sides = corestoneOutline.length;
    function triangle(a, b, c, darkness = 0) {
      const points = [a, b, c].map(([row, col]) => rings[row][col]);
      g.triangle(...points, color, -darkness);
      if (near) coarse.triangle(...[a, b, c].map(([row, col]) => bases[row][col]), color);
    }
    const last = rings.length - 1;
    for (let i = 1; i < sides - 1; i++) {
      triangle([0, 0], [0, i], [0, i + 1], bottom > 0 ? 0.48 : 0);
      triangle([last, 0], [last, i + 1], [last, i]);
    }
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      for (let layer = 0; layer < last; layer++) {
        const darkness = i === split ? 0.40 : 0;
        triangle([layer, i], [layer + 1, i], [layer, j], darkness);
        triangle([layer + 1, i], [layer + 1, j], [layer, j], darkness);
      }
    }
  }
  return {
    positions: Float32Array.from(g.positions), normals: Float32Array.from(g.normals),
    colors: Float32Array.from(g.colors), parts: Float32Array.from(g.parts), tris: g.parts.length / 3,
    ...(near && { torBase: Float32Array.from(coarse.positions), torNormals: Float32Array.from(coarse.normals) }),
  };
}

export function modelData(quality) {
  const catalogue = Object.values(MODEL).map(model => {
    const maquis = model === MODEL.MAQUIS_CANOPY || model === MODEL.MAQUIS_CANOPY_DETAIL;
    const crown = maquis || CROWN_MODELS.has(model);
    const g = new Geometry(crown || model === MODEL.TOR || model === MODEL.TOR_SPLIT ||
      model === MODEL.TOR_COURSES || model === MODEL.GRANITE_BOULDER ||
      model === MODEL.MONTADO_OAK || model === MODEL.CHESTNUT_NEAR || model === MODEL.TEA_HEDGE);
    switch (model) {
      case MODEL.WALL: wall(g); break;
      case MODEL.WALL_NEAR: dryStoneWall(g); break;
      case MODEL.TEA_HEDGE: teaHedge(g); break;
      case MODEL.TERRACE: terrace(g); break;
      case MODEL.POIO: terrace(g, true); break;
      case MODEL.POIO_WINDBREAK: poioWindbreak(g); break;
      case MODEL.VINE: vine(g, false); break;
      case MODEL.TRELLIS: vine(g, true); break;
      case MODEL.CROP: crop(g); break;
      case MODEL.WHEAT_NEAR: wheat(g); break;
      case MODEL.WHEAT_BED: wheatBed(g); break;
      case MODEL.STRAW_BALE: strawBale(g); break;
      case MODEL.MAIZE_NEAR: maize(g); break;
      case MODEL.ORCHARD:
      case MODEL.OAK:
      case MODEL.MONTADO_OAK:
      case MODEL.PINE:
      case MODEL.TALL_TREE: tree(g, model); break;
      case MODEL.CHESTNUT_NEAR: chestnutOrchard(g); break;
      case MODEL.OLIVE_HEDGE: oliveHedge(g); break;
      case MODEL.BANANA: banana(g); break;
      case MODEL.SCRUB: scrub(g); break;
      case MODEL.GRASS: grass(g); break;
      case MODEL.BOULDER: g.leaf(0, 0, 0, 0.50, 1, 0.48, 0.07, STONE, 0); break;
      case MODEL.GRANARY: granary(g); break;
      case MODEL.EIRA: eira(g); break;
      case MODEL.CYPRESS: cypress(g); break;
      case MODEL.BOARDWALK: boardwalk(g); break;
      case MODEL.ICE_PLANT: icePlant(g); break;
      case MODEL.GREENHOUSE: greenhouse(g); break;
      case MODEL.LEVADA: levada(g); break;
      case MODEL.ENFORCADO: vineOnTree(g); break;
      case MODEL.EUCALYPTUS: eucalyptus(g); break;
      case MODEL.CRYPTOMERIA: cryptomeria(g); break;
      case MODEL.SALT_MOUND: saltMound(g); break;
      case MODEL.CANOPY: canopy(g, false); break;
      case MODEL.TREE_FERN: treeFern(g); break;
      case MODEL.CANOPY_DETAIL: canopy(g, true); break;
      case MODEL.MAQUIS_CANOPY: canopy(g, false, true); break;
      case MODEL.MAQUIS_CANOPY_DETAIL: canopy(g, true, true); break;
      case MODEL.TIL: til(g); break;
      case MODEL.LAUREL_DOME: laurelDome(g); break;
      case MODEL.SINTRA_CANOPY:
        crowns(g, [[-0.16, 0.65, 0.09, 0.41, 0.39, 0.45], [0.19, 0.72, -0.15, 0.36, 0.36, 0.38]],
          9, [-0.61, 0.02, 0.63]);
        break;
      case MODEL.TOR: graniteLoft(g, true); break;
      case MODEL.TOR_SPLIT: jointedMonsantoTor(g, false); break;
      case MODEL.TOR_COURSES: jointedMonsantoTor(g, true); break;
      case MODEL.GRANITE_BOULDER: graniteLoft(g, false); break;
    }
    return {
      positions: new Float32Array(g.positions), colors: new Float32Array(g.colors),
      parts: new Float32Array(g.parts), tris: g.parts.length / 3,
      ...(g.normals && { normals: new Float32Array(g.normals) }),
      ...(crown && { crown: true, lobes: g.lobes }),
    };
  });
  catalogue[MODEL.TOR_NEAR] = detailTor(catalogue[MODEL.TOR], 0.75, true);
  catalogue[MODEL.TOR_SPLIT_NEAR] = detailTor(catalogue[MODEL.TOR_SPLIT], 0.60, true);
  catalogue[MODEL.TOR_COURSES_NEAR] = detailTor(catalogue[MODEL.TOR_COURSES], 0.60, true);
  catalogue[MODEL.GRANITE_BOULDER_NEAR] = detailTor(catalogue[MODEL.GRANITE_BOULDER]);
  for (const [form, model] of UPLAND_TOR_MODELS.entries()) {
    catalogue[model] = corestoneTor(form, false);
    catalogue[UPLAND_TOR_NEAR_MODELS[form]] = corestoneTor(form, true);
  }
  if (quality === 'high' || quality === 'ultra') catalogue[MODEL.WALL_NEAR] = streetWallModel(quality);
  return catalogue;
}
