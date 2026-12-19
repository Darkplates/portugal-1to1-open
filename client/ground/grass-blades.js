// Instanced grass blades over mapped lawns near the eye (High and Ultra).
//
// A small worker (grass-worker.js) rasterises the grass of the L0 tiles
// around the eye into run-length spans (grass-field.js). This runtime cuts
// the ground around the eye into 16 m chunks and gives each chunk one
// instanced mesh: one instance per square metre of grass, each
// instance a patch of blades. Blade shape, wind, distance thinning and the
// fade at the edge of the reach are computed in the vertex shader, so a chunk
// is built once when it comes into reach and nothing is uploaded per frame.
//
// `createGrassBlades(ctx, { sampleKind, sampleHeight })` is the reusable part:
// any caller that can answer "which grass code is at (e, n)" and "how high is
// the ground there" can grow blades. `installGrassBlades(ctx)` wires it to the
// field worker and to the scene.
import { GRASS_CELL } from './grass-field.js';
import { GRASS_TONE_GLSL, GRASS_TONE_PERIOD } from './grass-tone.js';

export const GRASS_CHUNK = 16;
// Blades per square metre at full density, reach in metres, distance at which
// thinning starts, and the smallest share of blades kept at the far edge.
export const GRASS_TIERS = Object.freeze({
  high: Object.freeze({ radius: 40, blades: 176, near: 5.5, floor: 0.12, builds: 6 }),
  ultra: Object.freeze({ radius: 64, blades: 256, near: 8, floor: 0.12, builds: 10 }),
});
const TILE = 512;
const TUFTS = 9;
const SEGMENTS = [0, 0.38, 0.72];
const VERTICES_PER_BLADE = SEGMENTS.length * 2 + 1;
const INDICES_PER_BLADE = (SEGMENTS.length - 1) * 6 + 3;

export function grassTier(quality) {
  if (globalThis.PORTUGAL_GRASS_BLADES === 0) return undefined;
  return GRASS_TIERS[quality];
}

/** Share of blades kept at a distance (1 inside `near`). */
export function grassShare(distance, tier) {
  return Math.max(tier.floor, Math.min(1, (tier.near / Math.max(distance, 1e-3)) ** 1.25));
}

function hash(i, salt) {
  let h = Math.imul(i ^ salt, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

/**
 * One square-metre patch of `count` blades. Blade i sits on an R2 sequence, so
 * every prefix of the patch is spread evenly; a far chunk draws a prefix.
 */
export function grassPatchArrays(count) {
  const g = 1.32471795724474602596, a1 = 1 / g, a2 = 1 / (g * g);
  const position = new Float32Array(count * VERTICES_PER_BLADE * 3);
  const blade = new Float32Array(count * VERTICES_PER_BLADE * 4);
  const shape = new Float32Array(count * VERTICES_PER_BLADE * 4);
  const index = new Uint32Array(count * INDICES_PER_BLADE);
  let v = 0, k = 0;
  for (let i = 0; i < count; i++) {
    // Most blades grow in tufts around TUFTS centres; the rest fill the gaps.
    const tuft = i % TUFTS, loose = hash(i, 0x93) < 0.28;
    const centre = loose ? i + 1 : tuft + 1;
    let x = (0.5 + a1 * centre) % 1, z = (0.5 + a2 * centre) % 1;
    if (!loose) {
      const r = 0.11 * Math.sqrt(hash(i, 0x21)), a = hash(i, 0x67) * Math.PI * 2;
      x = (x + r * Math.cos(a) + 1) % 1;
      z = (z + r * Math.sin(a) + 1) % 1;
    }
    const values = [x, z, (i + 0.5) / count, hash(i, 0x51)];
    const form = [hash(i, 0x7a) * Math.PI * 2, hash(i, 0x13), hash(i, 0x2c), hash(i, 0x44)];
    const first = v;
    const put = (t, side) => {
      position.set([t, side, 0], v * 3);
      blade.set(values, v * 4);
      shape.set(form, v * 4);
      v++;
    };
    for (const t of SEGMENTS) { put(t, -1); put(t, 1); }
    put(1, 0);
    for (let s = 0; s + 1 < SEGMENTS.length; s++) {
      const a = first + s * 2;
      index.set([a, a + 1, a + 2, a + 2, a + 1, a + 3], k);
      k += 6;
    }
    const last = first + (SEGMENTS.length - 1) * 2;
    index.set([last, last + 1, last + 2], k);
    k += 3;
  }
  return { position, blade, shape, index, indicesPerBlade: INDICES_PER_BLADE };
}

// Share of the shading normal that points straight up; the rest is the blade's own face, turned to the eye. A blade
// lit by its own face goes cold and dark whenever a low sun stands behind or beside it, while the turf under it is
// still lit: at 19:30 the sward read as blue-green tufts on yellow ground. Form comes from the root-to-tip tone.
export const GRASS_SKYWARD = 0.92;

export const GRASS_VERTEX = /* glsl */`
attribute vec4 gbBlade;
attribute vec4 gbShape;
attribute vec4 gbPatch;
attribute vec2 gbSlope;
uniform float gbTime, gbWindSpeed;
uniform vec2 gbWind, gbPhase;
${GRASS_TONE_GLSL}
uniform vec4 gbReach;
varying vec3 gbColour;
varying float gbTip;
vec3 gbPosition;
vec3 gbNormal;

float gbHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float gbNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(gbHash(i), gbHash(i + vec2(1.0, 0.0)), f.x),
    mix(gbHash(i + vec2(0.0, 1.0)), gbHash(i + 1.0), f.x), f.y);
}

// Linear albedo of the painted park lawn, verge grass and pitch styles.
const vec3 GB_LAWN = vec3(0.198, 0.296, 0.087);
const vec3 GB_ROUGH = vec3(0.223, 0.291, 0.105);
const vec3 GB_PITCH = vec3(0.093, 0.191, 0.058);
void gbBuild() {
  // Each patch is the same set of blades, so mirror, transpose and shift it
  // per square metre: identical patches would line up in visible rows.
  vec3 corner = (modelMatrix * vec4(gbPatch.xyz, 1.0)).xyz;
  vec2 cell = floor(vec2(corner.x, -corner.z) + gbPhase + 0.5);
  float pick = gbHash(cell * 0.7071 + 0.37);
  vec2 local = gbBlade.xy;
  if (pick < 0.5) local = local.yx;
  if (fract(pick * 7.0) < 0.5) local.x = 1.0 - local.x;
  if (fract(pick * 13.0) < 0.5) local.y = 1.0 - local.y;
  local = fract(local + vec2(gbHash(cell + 11.3), gbHash(cell - 5.9)));
  int sub = int(local.x >= 0.5) + 2 * int(local.y >= 0.5);
  int packed = int(gbPatch.w + 0.5);
  int code = (packed >> (4 * sub)) & 15;
  float kind = float(code);
  // Patches that are partly path or bed are border patches: thinner, shorter.
  float edge = float(int((packed & 15) > 0) + int((packed & 240) > 0) +
    int((packed & 3840) > 0) + int((packed & 61440) > 0) - 1) / 3.0;
  vec3 root = vec3(gbPatch.x + local.x, gbPatch.y + dot(gbSlope, local) - 0.01, gbPatch.z + local.y);
  vec3 world = (modelMatrix * vec4(root, 1.0)).xyz;
  // Zone metres (east, north), wrapped by the caller to keep float precision.
  vec2 ground = vec2(world.x, -world.z) + gbPhase;
  vec3 toEye = cameraPosition - world;
  float dist = length(toEye);
  float share = max(gbReach.z, min(1.0, pow(gbReach.y / max(dist, 0.001), 1.25)));
  share *= mix(0.8, 1.0, edge);
  float fade = 1.0 - smoothstep(gbReach.x * 0.6, gbReach.x, dist);
  float seed = gbBlade.w;
  float patchTone = gbNoise(ground * 0.11 + 7.3);
  float patchDry = gbNoise(ground * 0.043 + vec2(3.1, 9.7));
  float t = position.x;
  if (code == 0 || gbBlade.z >= share || fade <= 0.0) {
    gbPosition = root;
    gbNormal = vec3(0.0, 1.0, 0.0);
    gbColour = vec3(0.0);
    gbTip = 0.0;
    return;
  }
  // Mown lawn, rough verge grass, sports turf.
  float height, width, curve;
  vec3 low, mid, high;
  bool stalk = false;
  if (kind > 2.5) {
    height = 0.07 + 0.04 * gbShape.z;
    width = 0.014;
    curve = 0.35;
    mid = GB_PITCH;
  } else if (kind > 1.5) {
    stalk = seed > 0.86;
    height = stalk ? 0.42 + 0.25 * gbShape.z : 0.18 + 0.2 * gbShape.z * gbShape.z + 0.1 * patchTone;
    width = stalk ? 0.008 : 0.016;
    curve = stalk ? 0.12 : 0.55;
    mid = stalk ? vec3(0.27, 0.24, 0.11) : GB_ROUGH;
  } else {
    height = 0.12 + 0.08 * gbShape.z + 0.04 * patchTone;
    width = 0.024;
    curve = 0.45;
    mid = GB_LAWN;
    // Same vigour and wear as the painted lawn under the blades.
    vec2 lawnField = gtField(mod(ground, ${GRASS_TONE_PERIOD}.0));
    mid = gtTone(mid, lawnField);
    height *= 1.0 - 0.4 * lawnField.y;
  }
  // Blades share the painted ground's pigment at mid height so the sward and
  // the surface under it read as one colour from any distance.
  low = mid * vec3(0.46, 0.54, 0.4);
  high = mid * vec3(1.3, 1.24, 1.05) + vec3(0.012, 0.016, 0.0);
  height *= mix(0.7, 1.0, edge) * (0.25 + 0.75 * fade);
  // Fewer, wider blades farther away keep the cover and stay above a pixel.
  width *= (0.8 + 0.4 * gbShape.w) * max(1.0, dist / 5.0) * inversesqrt(max(share, 0.05));
  float yaw = gbShape.x + pick * 6.2832;
  vec3 across = vec3(cos(yaw), 0.0, sin(yaw));
  vec2 view = normalize(toEye.xz + vec2(1e-4, 0.0));
  vec3 facing = vec3(-view.y, 0.0, view.x);
  // Turn blades part of the way towards the eye so few are seen edge-on.
  across = normalize(mix(across, facing * (dot(across, facing) < 0.0 ? -1.0 : 1.0), 0.45));
  vec3 forward = vec3(-across.z, 0.0, across.x);
  float gust = 0.5 + 0.5 * sin(dot(ground, gbWind) * 0.21 - gbTime * (1.1 + 0.06 * gbWindSpeed));
  float flutter = sin(gbTime * 3.1 + seed * 6.2832 + dot(ground, vec2(0.8, 0.6)));
  float sway = (0.08 + 0.022 * min(gbWindSpeed, 16.0)) * (0.35 + 0.65 * gust) + 0.04 * flutter;
  vec2 bend = forward.xz * curve * (0.6 + 0.8 * gbShape.y) + gbWind * sway * (stalk ? 0.6 : 1.0);
  float t2 = t * t;
  float rise = height * t * (1.0 - 0.22 * dot(bend, bend) * t);
  float halfWidth = 0.5 * width * pow(max(1.0 - t, 0.0), 0.65) * (stalk && t > 0.7 ? 2.2 : 1.0);
  gbPosition = root + vec3(bend.x * t2 * height, rise, bend.y * t2 * height) + across * position.y * halfWidth;
  vec3 tangent = normalize(vec3(bend.x * 2.0 * t * height, height, bend.y * 2.0 * t * height));
  vec3 face = normalize(cross(across, tangent));
  if (dot(face, toEye) < 0.0) face = -face;
  // Almost upward normals light the sward like the ground under it.
  gbNormal = normalize(mix(face, vec3(0.0, 1.0, 0.0), ${GRASS_SKYWARD.toFixed(2)}));
  float tone = (0.86 + 0.28 * gbShape.y) * (0.9 + 0.2 * patchTone);
  vec3 colour = mix(low, mid, smoothstep(0.0, 0.42, t));
  colour = mix(colour, high, smoothstep(0.42, 1.0, t)) * tone;
  // Large dry, yellowing patches on unwatered grass; less on lawns.
  float dry = smoothstep(0.62, 0.86, patchDry) * (kind > 1.5 && kind < 2.5 ? 0.55 : 0.22);
  colour = mix(colour, vec3(0.30, 0.25, 0.10) * (0.6 + 0.4 * t), dry * smoothstep(0.1, 0.7, t));
  if (kind > 2.5) {
    float stripe = step(0.5, fract(dot(ground, vec2(0.6, 0.8)) / 9.0));
    colour *= 0.9 + 0.2 * stripe;
  }
  gbColour = colour;
  gbTip = t;
}
`;

export const GRASS_FRAGMENT = /* glsl */`
uniform vec3 gbSunDir;
varying vec3 gbColour;
varying float gbTip;
`;

export function createGrassMaterial(ctx) {
  const { THREE, uniforms: shared } = ctx;
  const uniforms = {
    gbTime: shared?.uTime ?? { value: 0 },
    gbWindSpeed: shared?.uWindSpeed ?? { value: 2 },
    gbWind: { value: new THREE.Vector2(0.8, 0.6) },
    gbPhase: { value: new THREE.Vector2() },
    gbReach: { value: new THREE.Vector4(40, 9, 0.12, 48) },
    gbSunDir: shared?.uSunDir ?? { value: new THREE.Vector3(0, 1, 0) },
  };
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, side: THREE.DoubleSide });
  material.name = 'gnd.grassBlades';
  (material.userData ??= {}).lookGloss = false;
  material.grassUniforms = uniforms;
  ctx.services?.sky?.patchMaterial?.(material);
  const previous = material.onBeforeCompile;
  material.onBeforeCompile = function (shader, renderer) {
    previous?.call(this, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = GRASS_VERTEX + shader.vertexShader
      .replace('#include <beginnormal_vertex>', 'gbBuild();\nvec3 objectNormal = gbNormal;\n#ifdef USE_TANGENT\nvec3 objectTangent = vec3(1.0, 0.0, 0.0);\n#endif')
      .replace('#include <begin_vertex>', 'vec3 transformed = gbPosition;');
    shader.fragmentShader = GRASS_FRAGMENT + shader.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= gbColour;')
      // Both faces use the normal chosen in the vertex shader.
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);\nnonPerturbedNormal = normal;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        {
          // Sun through the blades when looking towards it; the direct term
          // already carries the cascade shadow.
          vec3 gbSun = normalize((viewMatrix * vec4(gbSunDir, 0.0)).xyz);
          float gbBack = pow(clamp(dot(normalize(-vViewPosition), gbSun), 0.0, 1.0), 3.0);
          float gbLit = max(dot(normal, gbSun), 0.2);
          reflectedLight.directDiffuse += reflectedLight.directDiffuse / gbLit * gbBack * (0.35 + 0.9 * gbTip);
        }`);
  };
  material.customProgramCacheKey = () => 'gnd.grassBlades.1';
  return material;
}

/** Decoded spans of one tile: per row, the [first, end, code] runs. */
export function grassSpanIndex(spans, side = Math.round(TILE / GRASS_CELL)) {
  const rows = new Uint32Array(side + 1);
  for (let i = 0; i < spans.length; i += 4) rows[spans[i] + 1]++;
  for (let j = 0; j < side; j++) rows[j + 1] += rows[j];
  return { spans, rows, side };
}

export function grassCodeAt(index, x, y) {
  const { spans, rows, side } = index;
  const j = Math.floor(y / GRASS_CELL), i = Math.floor(x / GRASS_CELL);
  if (j < 0 || j >= side || i < 0 || i >= side) return 0;
  for (let k = rows[j]; k < rows[j + 1]; k++) {
    const o = k * 4;
    if (i < spans[o + 1]) return 0;
    if (i < spans[o + 2]) return spans[o + 3];
  }
  return 0;
}

/**
 * Instance data for one chunk: [x, y, z, packedCodes] and [dh/dx, dh/dz] per
 * square metre that holds grass. `sampleKind(e, n)` returns a grass code,
 * `sampleHeight(e, n)` the ground height, both in zone metres.
 */
export function buildGrassChunk(e0, n0, sampleKind, sampleHeight, size = GRASS_CHUNK) {
  const heights = new Float32Array((size + 1) * (size + 1));
  let sampled = false;
  const patches = [], slopes = [];
  let minY = Infinity, maxY = -Infinity, missing = 0;
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      let packed = 0;
      for (let sub = 0; sub < 4; sub++) {
        const sx = sub & 1, sz = sub >> 1;
        // Local +z is south: the second row of sub-cells is the southern half.
        const code = sampleKind(e0 + i + 0.25 + 0.5 * sx, n0 + j + 0.75 - 0.5 * sz);
        packed |= (code & 15) << (4 * sub);
      }
      if (!packed) continue;
      if (!sampled) {
        for (let b = 0; b <= size; b++) for (let a = 0; a <= size; a++) {
          heights[b * (size + 1) + a] = sampleHeight(e0 + a, n0 + b) ?? NaN;
        }
        sampled = true;
      }
      const nw = heights[(j + 1) * (size + 1) + i], ne = heights[(j + 1) * (size + 1) + i + 1];
      const sw = heights[j * (size + 1) + i];
      if (![nw, ne, sw].every(Number.isFinite)) {
        missing++;
        continue;
      }
      patches.push(i, nw, -(j + 1), packed);
      slopes.push(ne - nw, sw - nw);
      minY = Math.min(minY, nw, ne, sw);
      maxY = Math.max(maxY, nw, ne, sw);
    }
  }
  if (!patches.length && !missing) return undefined;
  // `missing` counts grass cells whose ground was not loaded yet: the caller builds the chunk again later.
  return { patches: Float32Array.from(patches), slopes: Float32Array.from(slopes), minY, maxY, missing };
}

const LOOK_CHECK_FRAMES = 30;
// Chunks built before their ground streamed in are built again this often.
const INCOMPLETE_RETRY_FRAMES = 20;

function drawnLook(ctx) {
  return (ctx.services?.render?.getLook?.()?.outline ?? 0) > 0.001;
}

export function createGrassBlades(ctx, { sampleKind, sampleHeight, revision = () => 0, source = () => undefined }) {
  const { THREE } = ctx;
  const chunks = new Map();
  const patchGeometries = new Map();
  let group, material, registered = false, lastRevision = -1, lastZone, lookCheck = 0, drawOrder = 0;
  const stats = { chunks: 0, patches: 0, builds: 0, updates: 0 };

  function patchGeometry(count) {
    if (patchGeometries.has(count)) return patchGeometries.get(count);
    const arrays = grassPatchArrays(count);
    const base = {
      position: new THREE.BufferAttribute(arrays.position, 3),
      gbBlade: new THREE.BufferAttribute(arrays.blade, 4),
      gbShape: new THREE.BufferAttribute(arrays.shape, 4),
      index: new THREE.BufferAttribute(arrays.index, 1),
      count,
    };
    patchGeometries.set(count, base);
    return base;
  }

  function release(chunk) {
    chunk.mesh?.removeFromParent();
    chunk.mesh?.geometry.dispose();
  }

  function clear() {
    for (const chunk of chunks.values()) release(chunk);
    chunks.clear();
  }

  function makeMesh(data, tier) {
    const base = patchGeometry(tier.blades);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', base.position);
    geometry.setAttribute('gbBlade', base.gbBlade);
    geometry.setAttribute('gbShape', base.gbShape);
    geometry.setIndex(base.index);
    geometry.setAttribute('gbPatch', new THREE.InstancedBufferAttribute(data.patches, 4));
    geometry.setAttribute('gbSlope', new THREE.InstancedBufferAttribute(data.slopes, 2));
    geometry.instanceCount = data.patches.length / 4;
    const half = GRASS_CHUNK / 2;
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(half, (data.minY + data.maxY) / 2, -half),
      Math.hypot(half, half, (data.maxY - data.minY) / 2 + 0.6));
    geometry.boundingBox = new THREE.Box3(new THREE.Vector3(0, data.minY - 0.1, -GRASS_CHUNK),
      new THREE.Vector3(GRASS_CHUNK, data.maxY + 0.7, 0));
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'gnd.grassBlades';
    mesh.userData.meshKey = 'gnd.grassBlades';
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    return mesh;
  }

  function update(camera, quality, zone) {
    stats.updates++;
    const tier = grassTier(quality);
    const origin = ctx.origin;
    if (!tier || !origin) {
      if (chunks.size) clear();
      if (group) group.visible = false;
      return;
    }
    if (!group) {
      group = new THREE.Group();
      group.name = 'gnd.grassBlades';
      ctx.scene.add(group);
      material = createGrassMaterial(ctx);
    }
    group.visible = true;
    // A drawn look inks every step in depth: kept out of the depth buffer, the
    // blades read as painted turf there rather than as a mass of outlined strokes.
    // They are then drawn after the ground, which no longer hides behind them.
    if (lookCheck++ % LOOK_CHECK_FRAMES === 0) {
      material.depthWrite = !drawnLook(ctx);
      drawOrder = material.depthWrite ? 0 : 1;
    }
    const current = revision();
    if (zone !== lastZone || current !== lastRevision) {
      // Tiles came or went: drop chunks whose source changed.
      for (const [key, chunk] of chunks) {
        if (zone !== lastZone || chunk.source !== source(chunk.e, chunk.n)) {
          release(chunk);
          chunks.delete(key);
        }
      }
      lastRevision = current;
      lastZone = zone;
    }
    const e = camera.position.x + origin.e, n = origin.n - camera.position.z;
    const reach = tier.radius + GRASS_CHUNK * 0.75;
    const c0 = Math.floor((e - reach) / GRASS_CHUNK), c1 = Math.floor((e + reach) / GRASS_CHUNK);
    const r0 = Math.floor((n - reach) / GRASS_CHUNK), r1 = Math.floor((n + reach) / GRASS_CHUNK);
    const eyeHeight = Math.max(0, camera.position.y - 2 - (sampleHeight(e, n) ?? camera.position.y));
    const wanted = [];
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const ce = c * GRASS_CHUNK, cn = r * GRASS_CHUNK;
      const dx = Math.max(ce - e, 0, e - ce - GRASS_CHUNK), dy = Math.max(cn - n, 0, n - cn - GRASS_CHUNK);
      const distance = Math.hypot(dx, dy, eyeHeight);
      if (distance < tier.radius) wanted.push({ key: `${c}:${r}`, ce, cn, distance });
    }
    const keep = new Set(wanted.map(item => item.key));
    const retry = stats.updates % INCOMPLETE_RETRY_FRAMES === 0;
    for (const [key, chunk] of chunks) {
      if (!keep.has(key) || chunk.blades !== tier.blades || (retry && chunk.incomplete)) {
        release(chunk);
        chunks.delete(key);
      }
    }
    wanted.sort((a, b) => a.distance - b.distance);
    let builds = 0;
    for (const item of wanted) {
      let chunk = chunks.get(item.key);
      if (!chunk) {
        if (builds >= tier.builds) continue;
        builds++;
        stats.builds++;
        const data = buildGrassChunk(item.ce, item.cn, sampleKind, sampleHeight);
        chunk = { e: item.ce, n: item.cn, blades: tier.blades, source: source(item.ce, item.cn),
          mesh: data?.patches.length ? makeMesh(data, tier) : undefined, patches: data ? data.patches.length / 4 : 0,
          incomplete: data?.missing > 0 };
        if (chunk.mesh) group.add(chunk.mesh);
        chunks.set(item.key, chunk);
      }
      if (!chunk.mesh) continue;
      chunk.mesh.renderOrder = drawOrder;
      chunk.mesh.position.set(chunk.e - origin.e, 0, origin.n - chunk.n);
      const share = grassShare(item.distance, tier);
      chunk.mesh.geometry.setDrawRange(0, Math.ceil(tier.blades * share) * INDICES_PER_BLADE);
    }
    if (!registered && group.children.length) {
      registered = true;
      ctx.services?.render?.prepareTile?.(group);
    }
    group.updateMatrixWorld(true);
    const u = material.grassUniforms;
    u.gbReach.value.set(tier.radius, tier.near, tier.floor, tier.blades);
    u.gbPhase.value.set(origin.e % 4096, origin.n % 4096);
    const wind = ctx.uniforms?.uWindDir?.value;
    if (wind && Number.isFinite(wind.x) && Number.isFinite(wind.y)) {
      // The shared wind vector is a heading; blades only need its unit direction.
      const length = Math.hypot(wind.x, wind.y) || 1;
      u.gbWind.value.set(wind.x / length, wind.y / length);
    }
    stats.chunks = 0;
    stats.patches = 0;
    for (const chunk of chunks.values()) {
      if (!chunk.mesh) continue;
      stats.chunks++;
      stats.patches += chunk.patches;
    }
  }

  return {
    update,
    stats: () => ({ ...stats, incomplete: [...chunks.values()].filter(chunk => chunk.incomplete).length }),
    dispose() {
      clear();
      group?.removeFromParent();
      material?.dispose();
    },
  };
}

const installed = new WeakMap();

/** Tile fields in the scene, keyed by "tx:ty". */
const FIELD_RETRY_MS = 2000;

function spawnFieldWorker() {
  if (typeof Worker !== 'function') return null;
  return new Worker(new URL('./grass-worker.js', import.meta.url), { type: 'module', name: 'Portugal grass field' });
}

/**
 * Span rasters of the L0 tiles around the eye, requested from a worker as the
 * eye moves. `source(e, n)` changes when a tile's field arrives, which makes
 * the blade runtime rebuild the chunks it built before.
 */
export function createFieldIndex({ spawn = spawnFieldWorker, reach = 80, keep = 1, now = () => performance.now() } = {}) {
  const fields = new Map();
  const pending = new Map();
  let worker, serial = 0, revision = 0, zone, failure, eye, error;
  function receive({ data }) {
    const key = pending.get(data?.id);
    pending.delete(data?.id);
    const entry = key && fields.get(key);
    if (!entry) return;
    // A failed fetch is asked again a little later; a tile without grass is not.
    if (data.error) {
      entry.retry = now() + FIELD_RETRY_MS;
      error = data.error;
    }
    entry.index = data.spans ? grassSpanIndex(data.spans) : null;
    entry.done = true;
    revision++;
  }
  function request(tx, ty) {
    const key = `${tx}:${ty}`;
    const known = fields.get(key);
    if (known && !(known.retry < now())) return;
    if (worker === undefined) {
      worker = spawn();
      worker?.addEventListener('message', receive);
      worker?.addEventListener('error', event => {
        failure = event.message || 'grass field worker failed';
        worker.terminate?.();
        worker = null;
      });
    }
    if (!worker) return;
    const id = ++serial;
    fields.set(key, { tx, ty, index: null, done: false });
    pending.set(id, key);
    worker.postMessage({ id, zone, x: tx, y: ty });
  }
  return {
    // Ask for the tiles within `reach` of the eye; forget those well outside.
    update(e, n, eyeZone) {
      eye = `${Math.floor(e / TILE)}:${Math.floor(n / TILE)}`;
      if (eyeZone !== zone) {
        fields.clear();
        pending.clear();
        zone = eyeZone;
        revision++;
      }
      const x0 = Math.floor((e - reach) / TILE), x1 = Math.floor((e + reach) / TILE);
      const y0 = Math.floor((n - reach) / TILE), y1 = Math.floor((n + reach) / TILE);
      for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) request(tx, ty);
      for (const [key, entry] of fields) {
        if (entry.tx < x0 - keep || entry.tx > x1 + keep || entry.ty < y0 - keep || entry.ty > y1 + keep) {
          fields.delete(key);
          revision++;
        }
      }
    },
    source(e, n) {
      return fields.get(`${Math.floor(e / TILE)}:${Math.floor(n / TILE)}`)?.index ?? null;
    },
    sampleKind(e, n) {
      const tx = Math.floor(e / TILE), ty = Math.floor(n / TILE);
      const index = fields.get(`${tx}:${ty}`)?.index;
      return index ? grassCodeAt(index, e - tx * TILE, n - ty * TILE) : 0;
    },
    revision: () => revision,
    stats: () => ({ tiles: fields.size, pending: pending.size, worker: worker === undefined ? 'idle' : worker ? 'on' : 'none', failure,
      // Whether the field under the eye has arrived (capture tools wait for it).
      eye, eyeReady: fields.get(eye)?.done === true, eyeField: Boolean(fields.get(eye)?.index), error }),
    dispose() {
      worker?.terminate();
      worker = null;
    },
  };
}

/** Grows blades on the mapped lawns around the eye in `ctx.scene`. Idempotent per scene. */
export function installGrassBlades(ctx) {
  const { scene } = ctx;
  if (!scene || installed.has(scene) || !ctx.THREE?.InstancedBufferGeometry) return installed.get(scene);
  const fields = createFieldIndex({ reach: GRASS_TIERS.ultra.radius + GRASS_CHUNK });
  const blades = createGrassBlades(ctx, {
    sampleKind: fields.sampleKind,
    sampleHeight: (e, n) => ctx.world?.ground?.(e, n)?.h,
    revision: fields.revision,
    source: fields.source,
  });
  const previous = scene.onBeforeRender;
  scene.onBeforeRender = function (renderer, renderScene, camera, target) {
    previous?.call(this, renderer, renderScene, camera, target);
    const view = ctx.services?.render?.photo?.camera ?? ctx.camera;
    if (camera !== view && camera !== ctx.camera) return;
    const quality = ctx.settings?.quality, zone = ctx.world?.zone ?? ctx.player?.zone;
    if (grassTier(quality) && ctx.origin) {
      fields.update(camera.position.x + ctx.origin.e, ctx.origin.n - camera.position.z, zone);
    }
    blades.update(camera, quality, zone);
  };
  const runtime = { blades, fields };
  installed.set(scene, runtime);
  ctx.services && (ctx.services.grassBlades = { stats: () => ({ ...blades.stats(), fields: fields.stats() }), kindAt: fields.sampleKind });
  return runtime;
}
