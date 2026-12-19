import { ARCH, BF } from '../../shared/enums.js';
import { FACADE_DEPTH_BIAS, NO_GROUND_ACCESS, PROFILES } from '../buildings/appearance.js';
import { FOOD_VENUE_FINISH } from '../buildings/food-venues.js';
import { PARTY_WALL_SHIFT, PARTY_WALL_STEPS, PORTO_BALCONY, PORTO_WALL } from '../buildings/porto.js';
import { STREET_POOL_HALF_RADIUS, STREET_POOL_RADIUS } from '../props/street-light-profile.js';
import { NIGHT_RAIN_LAMPS, nightLampUniforms, streetRainLamps } from '../sky/rain-streaks.js';

const WINDOW_LIMIT = 12;
const LIGHT_RANGE = 108;
const windowUniforms = new WeakMap();
const clamp01 = value => Math.max(0, Math.min(1, value));
const smooth = (lo, hi, value) => {
  const t = clamp01((value - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
};
const fract = value => value - Math.floor(value);

function nightWindowUniforms(uniforms) {
  let state = windowUniforms.get(uniforms);
  if (!state) {
    state = {
      nightSurfaceActive: { value: 0 },
      nightWindowCount: { value: 0 },
      nightWindowSources: { value: new Float32Array(WINDOW_LIMIT * 4) },
      nightWindowBases: { value: new Float32Array(WINDOW_LIMIT) },
    };
    if (uniforms) windowUniforms.set(uniforms, state);
  }
  return state;
}

// Match the facade's per-bay light seed on the CPU. Only the light centre
// and power are needed here. Muntins, shutters and interior detail stay in
// the facade shader.
function windowHash(x, y) {
  const f = Math.fround;
  const a = fract(f(f(x) * 0.1031)), b = fract(f(f(y) * 0.1031));
  const d = f(f(f(a * f(b + 33.33)) + f(b * f(a + 33.33))) + f(a * f(a + 33.33)));
  return fract(f(f(f(a + d) + f(b + d)) * f(a + d)));
}

function shopPower(seed, arch, food, hour) {
  const late = arch === ARCH.HOTEL || fract(8 * seed) < 0.03125;
  const [start, end] = food ? [23, 25] : late ? [21.65, 23.45] : [19, 20.25];
  if (food && hour < 8.5) hour += 24;
  const close = start + (end - start) * fract(5 * seed);
  const open = smooth(8.5, 9, hour) * (1 - smooth(close - 0.12, close + 0.12, hour));
  const display = fract(17 * seed) < 0.22 ? 0.2 : 0;
  return (open + (1 - open) * display) * (food ? 0.46 : 0.60);
}

function nearbyWindows(mesh, tile, eyeE, eyeS, hour, add) {
  const { positions, normals, uvs, attrs = {} } = mesh;
  const { aArch, aSeedGrade, aFlags, aAppearance, aWallW, aFloorH, aGroundFloorH, aBayW, aRoofline } = attrs;
  if (!aAppearance || !aSeedGrade || !aRoofline) return;
  // The detailed wall batch consists of four vertices per emitted wall span,
  // including split spans. UVs retain the original wall's metric bay grid.
  for (let i = 0; i + 3 < positions.length / 3; i += 4) {
    const vertex = i * 3, uv = i * 2, appearance = i * 4;
    const e = tile.originX + positions[vertex], s = -tile.originY + positions[vertex + 2];
    const dx = positions[vertex + 3] - positions[vertex], dz = positions[vertex + 5] - positions[vertex + 2];
    if (Math.abs(e + dx * 0.5 - eyeE) > LIGHT_RANGE + Math.abs(dx) * 0.5 ||
        Math.abs(s + dz * 0.5 - eyeS) > LIGHT_RANGE + Math.abs(dz) * 0.5 ||
        (eyeE - e) * normals[vertex] + (eyeS - s) * normals[vertex + 2] <= 0) continue;
    const arch = aArch.array[i], wall = aAppearance.array[appearance + 3];
    const porto = (wall & PORTO_WALL.house) !== 0;
    const width = aWallW.array[i], ground = aGroundFloorH.array[i], floor = aFloorH.array[i];
    const start = uvs[uv], end = uvs[uv + 2];
    if (arch === ARCH.ROOF_ONLY || arch === ARCH.RUIN || arch === ARCH.FORTIFICATION ||
        (wall & FACADE_DEPTH_BIAS) || (porto && !(wall & PORTO_WALL.frontage)) ||
        width < 1.15 || end <= start || floor <= 0 || ground <= 0) continue;
    const seed = aSeedGrade.array[vertex] / 65536;
    const profile = PROFILES[aAppearance.array[appearance]];
    const coverage = (profile?.groundFloors?.find(([type]) => type === 'shopfront')?.[1] ?? 0) / 100;
    const flags = aFlags.array[i];
    const alentejo = profile?.decoration?.includes('alentejo-town');
    const arcade = (porto || alentejo) && (wall & PORTO_WALL.arcade) !== 0;
    const commercial = !(flags & NO_GROUND_ACCESS) &&
      ((flags & BF.HAS_SHOPS) || arcade || arch === ARCH.RETAIL_BOX || arch === ARCH.MARKET_HALL);
    const count = porto
      ? width < 4.1 ? 1 : width < 6.35 ? 2 : width < 8.9 ? 3 : Math.max(3, Math.round(width / 2.48))
      : Math.max(1, Math.round(width / Math.max(1, aBayW.array[i])));
    const bay = width / count;
    const entrance = Math.min(count - 1, Math.floor(count * (0.34 + seed * 0.32)));
    const roof = (aRoofline.array[i] - 16384) * 0.02;
    const base = positions[vertex + 1] - uvs[uv + 1];
    const bottom = Math.max(uvs[uv + 1], (wall >> PARTY_WALL_SHIFT) * roof / PARTY_WALL_STEPS);
    const food = arch !== ARCH.HOTEL && Boolean(aAppearance.array[appearance + 1] & FOOD_VENUE_FINISH);
    for (let col = Math.max(0, Math.floor(start / bay)); col < Math.min(count, Math.ceil(end / bay)); col++) {
      const rand = row => windowHash(col + seed * 31 + width, row + seed * 71);
      const offset = profile?.bays?.rhythm === 'irregular' ? (windowHash(col, seed * 39) - 0.5) * 0.15 : 0;
      for (let row = 0; row <= 2; row++) {
        const variation = rand(row);
        const shift = alentejo ? arcade && row === 0 ? 0 : 1.48 * offset + (variation - 0.5) * 0.15 : offset;
        const u = (col + 0.5 - shift) * bay;
        if (u < start || u >= end) continue;
        const t = (u - start) / (end - start);
        const top = Math.min(roof, uvs[uv + 7] * (1 - t) + uvs[uv + 5] * t);
        const grade = ((aSeedGrade.array[vertex + 1] - 32768) * (1 - u / width) +
          (aSeedGrade.array[vertex + 2] - 32768) * (u / width)) * 0.01;
        const headroom = Math.min(ground, roof) - grade - 0.155;
        let centre, power;
        if (row === 0) {
          if (!commercial || headroom <= 1.45 ||
              !(arcade && headroom > 2.07 || col === entrance || variation < 0.40 + 0.53 * coverage)) continue;
          centre = grade + 0.035 + Math.min(headroom, arcade && headroom > 2.07 ? 3.38 : 2.40 + coverage * 0.70) * 0.5;
          power = -shopPower(variation, arch, food, hour);
        } else {
          if (variation < 0.69) continue;
          const shortSash = row > 1 && seed >= 0.45 && ground + (row - 1) * floor >= roof - floor * 1.18;
          const portoCentre = shortSash ? (0.23 + 0.77) * 0.5 : (PORTO_BALCONY.sill + 0.84 + 0.06 * seed) * 0.5;
          const storeyCentre = porto ? portoCentre : alentejo ? 0.44 + 0.19 * variation : 0.55;
          centre = ground + floor * (row - 1 + storeyCentre);
          power = 0.28 + 0.20 * variation;
        }
        if (power && centre > Math.max(bottom, grade) && centre < top) {
          add(e + dx * t, base + centre, s + dz * t, base + grade, power);
        }
      }
    }
  }
}

/** Symmetric and off-axis perspective cameras use the same homogeneous clip test. */
export function projectNightSource(matrix, x, y, z) {
  const w = matrix[3] * x + matrix[7] * y + matrix[11] * z + matrix[15];
  if (w <= 0) return null;
  const cx = matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12];
  const cy = matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13];
  const cz = matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14];
  return Math.abs(cx) <= w && Math.abs(cy) <= w && Math.abs(cz) <= w
    ? [cx / w, cy / w, cz / w] : null;
}

/** Reuse the visible L0 sources across the lamp cones and the paving materials. */
export function createNightSurfaceLights(uniforms, THREE) {
  const lamps = nightLampUniforms(uniforms), windows = nightWindowUniforms(uniforms);
  const tiles = new Map(), lampCandidates = [], windowCandidates = [], occluders = [], hits = [];
  const raycaster = THREE && new THREE.Raycaster();
  const direction = THREE && new THREE.Vector3();
  const previousView = new Float64Array(16);
  let revision = 0, selectedRevision = -1;
  let lastZone, lastHour, lastE, lastS, lastH, lastOriginE, lastOriginN, lastLayers;
  let sightE, sightS, sightH, sightRevision = -1;
  let sight = new WeakMap();

  function hasClearSight(source, x, y, z, eye, layers) {
    if (!raycaster) return true;
    if (sight.has(source)) return sight.get(source);
    direction.set(x, y, z).sub(eye);
    raycaster.far = direction.length() - 0.06;
    raycaster.set(eye, direction.normalize());
    raycaster.layers.mask = layers;
    const clear = occluders.every(object => {
      hits.length = 0;
      raycaster.intersectObject(object, false, hits);
      return hits.length === 0;
    });
    sight.set(source, clear);
    return clear;
  }

  return {
    add(key, tile, node) {
      if (tile?.level !== 0) return;
      const objects = node && new Map(node.children.filter(object => object.isInstancedMesh)
        .map(object => [object.instanceMatrix.array, object]));
      const facades = node?.children.find(object => object.userData.meshKey === 'bld.facade');
      const heads = streetRainLamps(tile.instances, tile.originX, tile.originY, objects);
      tiles.set(key, { tile, node, heads, facades, apertures: [] });
      revision++;
    },
    remove(key) {
      if (tiles.delete(key)) revision++;
    },
    update({ zone, e, s, h, originE, originN, hour, active, viewProjection, eye, layers = 1 }) {
      if (!active) {
        lamps.nightLampCount.value = windows.nightWindowCount.value = windows.nightSurfaceActive.value = 0;
        selectedRevision = sightRevision = -1;
        return;
      }
      windows.nightSurfaceActive.value = 1;
      const changed = selectedRevision !== revision || zone !== lastZone || hour !== lastHour ||
        originE !== lastOriginE || originN !== lastOriginN || layers !== lastLayers ||
        e !== lastE || s !== lastS || h !== lastH || viewProjection.some((v, i) => v !== previousView[i]);
      if (!changed) return;
      if (sightRevision !== revision || zone !== lastZone || layers !== lastLayers ||
          Math.hypot(e - sightE, s - sightS, h - sightH) >= 0.4) {
        sight = new WeakMap();
        sightRevision = revision;
        sightE = e; sightS = s; sightH = h;
      }
      lampCandidates.length = windowCandidates.length = occluders.length = 0;
      const consider = (source, candidates) => {
        const distance = (source.e - e) ** 2 + (source.h - h) ** 2 + (source.s - s) ** 2;
        if (distance > LIGHT_RANGE ** 2 || Math.abs(source.h - h) >= 38) return;
        if (!projectNightSource(viewProjection, source.e - originE, source.h, source.s + originN)) return;
        if (source.object && (!source.object.visible || !source.object.material.visible ||
            !(source.object.layers.mask & layers))) return;
        source.score = distance / Math.abs(source.power ?? 1);
        candidates.push(source);
      };
      for (const entry of tiles.values()) {
        const { tile, node, heads, facades } = entry;
        if (node?.visible === false || tile.zone !== zone ||
            e < tile.originX - LIGHT_RANGE || e > tile.originX + tile.size + LIGHT_RANGE ||
            s < -tile.originY - tile.size - LIGHT_RANGE || s > -tile.originY + LIGHT_RANGE) continue;
        if (raycaster && node) node.traverseVisible(object => {
          if (!object.isMesh) return;
          const key = object.userData.meshKey ?? '';
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          if (materials.some(material => material?.visible && !material.transparent) &&
              !key.startsWith('prop.lamp-')) occluders.push(object);
        });
        for (const lamp of heads) consider(lamp, lampCandidates);
        if (node && !facades) continue;
        if (entry.hour !== hour || Math.hypot(e - entry.eyeE, s - entry.eyeS) >= 0.75) {
          entry.apertures.length = 0;
          const add = (e, h, s, base, power) => entry.apertures.push({ e, h, s, base, power, object: facades });
          for (const mesh of tile.meshes ?? []) {
            if (mesh.key === 'bld.facade') nearbyWindows(mesh, tile, e, s, hour, add);
          }
          entry.hour = hour; entry.eyeE = e; entry.eyeS = s;
        }
        for (const aperture of entry.apertures) consider(aperture, windowCandidates);
      }
      const upload = (candidates, buffer, limit, setExtra) => {
        candidates.sort((a, b) => a.score - b.score);
        let count = 0;
        for (const source of candidates) {
          const x = source.e - originE, z = source.s + originN;
          if (!hasClearSight(source, x, source.h, z, eye, layers)) continue;
          buffer.set([x, source.h, z, source.power ?? 1], count * 4);
          setExtra(source, count);
          if (++count === limit) break;
        }
        return count;
      };
      const heads = lamps.nightLampHeads.value, beams = lamps.nightLampBeams.value;
      lamps.nightLampCount.value = upload(lampCandidates, heads, NIGHT_RAIN_LAMPS, (lamp, i) => {
        beams.set([lamp.tiltX, lamp.tiltZ, lamp.drop], i * 3);
      });
      windows.nightWindowCount.value = upload(windowCandidates, windows.nightWindowSources.value, WINDOW_LIMIT,
        (aperture, i) => { windows.nightWindowBases.value[i] = aperture.base; });
      selectedRevision = revision;
      lastZone = zone; lastHour = hour; lastLayers = layers;
      lastE = e; lastS = s; lastH = h; lastOriginE = originE; lastOriginN = originN;
      previousView.set(viewProjection);
    },
    dispose() {
      tiles.clear();
      sight = new WeakMap();
      lampCandidates.length = windowCandidates.length = occluders.length = hits.length = 0;
      lamps.nightLampCount.value = windows.nightWindowCount.value = windows.nightSurfaceActive.value = 0;
    },
  };
}

const PAVING = /* glsl */ `
uniform vec3 uGroundWetSky;
uniform float uGroundReflectionNight;
uniform int nightLampCount, nightWindowCount, nightSurfaceActive;
uniform vec4 nightLampHeads[${NIGHT_RAIN_LAMPS}], nightWindowSources[${WINDOW_LIMIT}];
uniform vec3 nightLampBeams[${NIGHT_RAIN_LAMPS}];
uniform float nightWindowBases[${WINDOW_LIMIT}];
float groundReflectionShape(vec3 fromEye, float sourceDrop, vec3 viewPoint, vec3 viewUp,
                            mat3 viewRotation, float eyeHeight, float water, float width) {
  float sourceHeight = fromEye.y + eyeHeight;
  if (sourceHeight < 0.12) return 0.0;
  vec3 viewSource = viewRotation * fromEye;
  float sourceDepth = -viewSource.z, depth = -viewPoint.z;
  if (sourceDepth <= 0.1 || depth <= 0.1) return 0.0;
  // Compare projected columns. A world-space width grows into a wedge in
  // perspective, and the uncorrected mirror drifts sideways as pitch changes.
  float across = abs(viewPoint.x / depth - viewSource.x / sourceDepth) / width;
  if (across >= 1.0) return 0.0;
  vec3 viewBase = viewSource - viewUp * sourceDrop;
  if (viewBase.z >= -0.1) return 0.0;
  // The virtual image below the horizontal mirror plane. The wet film spreads it
  // up to the foot of the source and limits the reach into the foreground.
  float mirrorT = eyeHeight / (eyeHeight + sourceHeight);
  vec3 mirror = (viewSource - viewUp * (2.0 * sourceHeight)) * mirrorT;
  if (mirror.z >= -0.01) return 0.0;
  float belowBase = viewBase.y / -viewBase.z - viewPoint.y / depth;
  float mirrorBelowBase = viewBase.y / -viewBase.z - mirror.y / -mirror.z;
  float reach = min(max(mirrorBelowBase * 1.22, 0.018), 0.064 + 0.095 * water);
  float along = smoothstep(-0.003, 0.009, belowBase) * (1.0 - smoothstep(reach * 0.38, reach, belowBase));
  return along * (1.0 - smoothstep(0.12, 1.0, across)) *
    (1.0 - smoothstep(55.0, ${LIGHT_RANGE.toFixed(1)}, length(fromEye.xz)));
}
float groundPuddleWeight(float wetness, float upward, float basin) {
  return smoothstep(0.992, 0.9997, upward) * smoothstep(0.57, 0.74, basin) *
    smoothstep(0.56, 0.72, wetness * 0.62 + basin * 0.40);
}
#ifdef GROUND_WET_LAMPS
float groundLampGlint(vec2 offset, vec3 eye, vec3 up, float sharpness) {
  float radius2 = dot(offset, offset);
  vec3 direction = normalize(vec3(offset.x, 3.8, -offset.y));
  float halfDot = clamp(dot(up, normalize(direction + eye)), 0.0, 1.0);
  float falloff = exp2(-radius2 / ${(STREET_POOL_HALF_RADIUS ** 2).toFixed(1)}) *
    (1.0 - smoothstep(${(STREET_POOL_HALF_RADIUS ** 2).toFixed(1)}, ${(STREET_POOL_RADIUS ** 2).toFixed(1)}, radius2));
  return pow(halfDot, sharpness) * falloff;
}
#endif
`;

const PAVING_FINISH = /* glsl */ `
  vec3 wetGroundNormal = inverseTransformDirection(normal, viewMatrix);
  float wetGroundBasin = 0.69 * groundFilteredNoise(vGroundMetres * 0.39, 2048.0) +
    0.31 * groundFilteredNoise(vGroundMetres * 0.93, 2048.0);
  float wetGroundFilm = smoothstep(0.0, 0.60, groundWetness) * (0.72 + 0.28 * wetGroundBasin);
  wetGroundFilm *= smoothstep(0.72, 0.97, wetGroundNormal.y);
  // Regional drying is conditional on the live weather input. Dry streets
  // keep their original roughness even in the wetter north-west.
  float southDust = 1.0-smoothstep(-275000.0,-239000.0,vGroundMetres.y);
  float atlantic = smoothstep(165000.0,198000.0,vGroundMetres.y)
    * (1.0-smoothstep(-6000.0,29000.0,vGroundMetres.x));
  wetGroundFilm = min(1.0,wetGroundFilm*(1.0+0.16*atlantic-0.28*southDust));
  diffuseColor.rgb *= 1.0-groundWetness*(0.12*atlantic+0.20*southDust);
  wetGroundPuddle = groundPuddleWeight(groundWetness, wetGroundNormal.y, wetGroundBasin);
  wetGroundGloss = max(wetGroundFilm * 0.70, wetGroundPuddle);
  roughnessFactor = mix(roughnessFactor, 0.16, wetGroundFilm);
  roughnessFactor = mix(roughnessFactor, 0.07, wetGroundPuddle);
`;

function pavingReflection(stones, darkening) {
  return /* glsl */ `
if (wetGroundGloss > 0.0) {
  vec3 eye = inverseTransformDirection(normalize(vViewPosition), viewMatrix);
  vec3 up = inverseTransformDirection(normal, viewMatrix);
  float facing = clamp(dot(up, eye), 0.0, 1.0);
  float grazing = pow(1.0 - facing, 3.0);
  #ifndef USE_ENVMAP
    outgoingLight += uGroundWetSky * wetGroundGloss * (0.025 + 0.30 * grazing);
  #endif
  if (uGroundReflectionNight > 0.52 && (nightLampCount > 0 || nightWindowCount > 0)) {
    vec3 viewPoint = -vViewPosition;
    vec3 viewUp = viewMatrix[1].xyz;
    float eyeHeight = -dot(viewPoint, viewUp);
    float film = smoothstep(0.08, 0.52, uGroundWetness);
    if (eyeHeight > 0.08 && eyeHeight < 26.0 && film > 0.0 && facing < 0.88) {
      float lamps = 0.0;
      for (int i = 0; i < nightLampCount; i++) {
        vec3 head = nightLampHeads[i].xyz;
        lamps = max(lamps, groundReflectionShape(head - cameraPosition, nightLampBeams[i].z,
          viewPoint, viewUp, mat3(viewMatrix), eyeHeight, film, 0.0075));
      }
      vec3 windows = vec3(0.0);
      for (int i = 0; i < nightWindowCount; i++) {
        vec4 aperture = nightWindowSources[i];
        bool shop = aperture.w < 0.0;
        float streak = abs(aperture.w) * groundReflectionShape(aperture.xyz - cameraPosition,
          aperture.y - nightWindowBases[i], viewPoint, viewUp, mat3(viewMatrix), eyeHeight, film, shop ? 0.017 : 0.012);
        windows = max(windows, streak * (shop ? vec3(1.0, 0.67, 0.38) : vec3(1.0, 0.77, 0.54)));
      }
      // The glass emits up to 3.6 linear red directly. Bound a lamp return
      // to 8% of that, attenuate the aperture estimates, and avoid stacking.
      vec3 mirror = max(0.288 * lamps * vec3(1.0, 0.58, 0.25), 0.28 * windows);
      float breakup = 0.65 + 0.35 * groundFilteredNoise(vGroundMetres * 1.7);
      ${stones ? `breakup *= 0.55 * mix(0.26, 1.0, smoothstep(0.16, 0.52, groundFilteredNoise(vGroundMetres * 11.0)));
      // Use the filtered paving colour to preserve the darker joints in both stone bands.
      float stoneTone = diffuseColor.r / (1.0 - ${darkening.toFixed(2)} * uGroundWetness);
      float joints = mix(smoothstep(0.035, 0.105, stoneTone), smoothstep(0.38, 0.66, stoneTone),
        smoothstep(0.21, 0.49, stoneTone));
      breakup *= mix(0.57, 1.0, joints);` : ''}
      float slope = smoothstep(0.94, 0.995, up.y);
      float night = smoothstep(0.52, 0.97, uGroundReflectionNight);
      outgoingLight += mirror * (film * night * slope * breakup * (0.24 + 0.76 * grazing) *
        (1.0 - smoothstep(12.0, 26.0, eyeHeight)));
    }
  }
  #ifdef GROUND_WET_LAMPS
  if (uStreetPoolNight > 0.52 && nightSurfaceActive == 0) {
    // Keep the baked response when the live wet-night source list is inactive.
    float glint = vPavingPool * (0.10 + 0.53 * grazing);
    if (vStreetPools.x > -3000.0) {
      float sharpness = mix(12.0, 80.0, wetGroundPuddle);
      glint = max(groundLampGlint(vStreetPools.xy - vStreetPosition, eye, up, sharpness),
                  groundLampGlint(vStreetPools.zw - vStreetPosition, eye, up, sharpness));
    }
    float lamp = smoothstep(0.52, 0.97, uStreetPoolNight);
    outgoingLight += vec3(1.0, 0.49, 0.20) * (0.70 * lamp * wetGroundGloss * glint);
  }
  #endif
}
`;
}

/** Apply one live wetness uniform to a ground finish, after its dry colour. */
export function patchWetSurface(shader, uniforms, darkening, { paving = false, stone = false, streetPools = false } = {}) {
  shader.uniforms.uGroundWetness = uniforms?.uWetness ?? { value: 0 };
  if (paving) Object.assign(shader.uniforms, nightLampUniforms(uniforms), nightWindowUniforms(uniforms), {
    uGroundWetSky: uniforms?.uSkyAmbient ?? { value: [0.20, 0.27, 0.39] },
    uGroundReflectionNight: uniforms?.uNight ?? { value: 0 },
  });
  shader.fragmentShader = `#define GROUND_WEATHER_WETNESS
    ${paving && streetPools ? '#define GROUND_WET_LAMPS' : ''}
    uniform float uGroundWetness;
    ${paving ? PAVING : ''}
    ${shader.fragmentShader}`.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
    ${paving ? 'float wetGroundGloss = 0.0, wetGroundPuddle = 0.0;' : ''}
    if (uGroundWetness > 0.0) {
      float groundWetness = clamp(uGroundWetness, 0.0, 1.0);
      diffuseColor.rgb *= 1.0 - ${darkening.toFixed(2)} * groundWetness;
      ${paving ? PAVING_FINISH : ''}
    }`);
  if (paving) shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',
    `${pavingReflection(stone, darkening)}\n#include <opaque_fragment>`);
}
