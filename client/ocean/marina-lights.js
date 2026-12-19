import { streetRainLamps } from '../sky/rain-streaks.js';
import { createMarinaSight } from './marina-sight.js';
import { smooth } from './regions.js';
import { tidalWaterAt, WATER_PROFILE } from './water-optics.js';

export const MAX_MARINA_LIGHTS = 24;
export const MARINA_LAMP_START = 0.52;
const MARINA_LAMP_FULL = 0.97;
const RANGE = 1200;
const COLUMN_FULL = 45;
const COLUMN_END = 92;
const REFERENCE_HALF_HEIGHT = 360;
const COLUMN_GAIN = 0.12;
const COLUMN_CALM_RATIO = 4.5;
const COLUMN_WIND_RATIO = 11;
export const ESTUARY_LIGHT_FULL = 20;
export const ESTUARY_LIGHT_END = 32;

const onTagus = (zone, e, s) => {
  const { profile, weight } = tidalWaterAt(zone, e, -s);
  return profile === WATER_PROFILE.TAGUS && weight > 0.06;
};

export function estuaryLightView(zone, e, s, height, night) {
  return zone === 0 && night > MARINA_LAMP_START && height > 0.06 && height < ESTUARY_LIGHT_END && onTagus(zone, e, s);
}

function projectFromEye(x, y, z, basis) {
  const depth = -(x * basis[8] + y * basis[9] + z * basis[10]);
  return { depth, x: (x * basis[0] + y * basis[1] + z * basis[2]) / depth,
    y: (x * basis[4] + y * basis[5] + z * basis[6]) / depth };
}

function onScreen(point, projection) {
  return point.depth > 0.1 && Math.abs(point.x * projection[0] - (projection[8] ?? 0)) <= 1 &&
    Math.abs(point.y * projection[5] - (projection[9] ?? 0)) <= 1;
}

/** Project the angular footprint at the mirror point. Width is a half-angle in view slope. */
export function marinaLightColumn(lamp, footprint, east, south, height, tide, camera, windSpeed) {
  const basis = camera.matrixWorld.elements, projection = camera.projectionMatrix.elements;
  const lens = projectFromEye(lamp.e - east, lamp.h - height, lamp.s - south, basis);
  const mirror = projectFromEye(footprint.e - east, tide - height, footprint.s - south, basis);
  const focal = projection[5] * REFERENCE_HALF_HEIGHT;
  if (!onScreen(lens, projection) || mirror.depth <= 0.1 || !(focal > 0)) return;
  // The lens radius is about 4.5% of the mounted height. Allow for unresolved
  // light and small facets while keeping the full support under four pixels at 720p.
  const width = Math.min(1.7, 0.65 + (lamp.drop ?? 3.5) * 0.045 * focal / lens.depth) / focal;
  const halfHeight = width * (COLUMN_CALM_RATIO +
    (COLUMN_WIND_RATIO - COLUMN_CALM_RATIO) * smooth(2, 15, windSpeed));
  if (Math.abs(mirror.x * projection[0] - (projection[8] ?? 0)) > 1 + width * projection[0] ||
      Math.abs(mirror.y * projection[5] - (projection[9] ?? 0)) > 1 + halfHeight * projection[5]) return;
  return { lens, mirror, width, halfHeight, peak: COLUMN_GAIN * footprint.strength };
}

/** Project a real lamp through a horizontal mirror and bound its ripple lobe. */
export function marinaLightFootprint(lamp, east, south, height, tide) {
  const lampHeight = lamp.h - tide, eyeHeight = height - tide;
  const dx = lamp.e - east, dz = lamp.s - south;
  const range = Math.hypot(dx, dz);
  if (!(lampHeight > 0.3 && lampHeight < 18 && eyeHeight > 0.06 && range > 2 && range < RANGE)) return;
  const span = eyeHeight + lampHeight;
  const along = eyeHeight / span;
  const incidence = span / Math.hypot(range, span);
  const width = Math.min(1.7, 0.32 + range * 0.002);
  // Perspective foreshortens the radial axis. The lobe spans more metres
  // down that axis as the viewing angle falls, up to a finite wave footprint.
  const length = Math.min(48, width * 4.5 / Math.max(0.10, incidence));
  const strength = (1 - smooth(760, RANGE, range)) * (1 - smooth(12, 18, lampHeight));
  return { e: east + dx * along, s: south + dz * along, x: dx / range, z: dz / range,
    width, length, strength, range };
}

export function createMarinaLights(atlas, THREE, world) {
  const lamps = new Map(), basins = new Map();
  const visibility = createMarinaSight(atlas, THREE, world);
  const count = { value: 0 };
  const lobes = new Float32Array(MAX_MARINA_LIGHTS * 4);
  const axes = new Float32Array(MAX_MARINA_LIGHTS * 4);
  const shortlist = [];
  const previousBasis = new Float64Array(12);
  let candidates = [];
  let sight = new WeakMap(), sightBasis;
  let anchor, previous;

  function remove(key) {
    previous = undefined;
    if (lamps.delete(key)) {
      candidates.length = shortlist.length = 0;
      anchor = undefined;
    }
    if (basins.delete(key)) anchor = undefined;
    if (visibility.remove(key)) sightBasis = undefined;
  }

  function set(key, payload, group) {
    remove(key);
    const { level, zone, originX, originY, size, instances, plugins } = payload;
    if (!(Number.isFinite(originX + originY + size) && size > 0)) return;
    const centre = { zone, e: originX + size / 2, s: -originY - size / 2, radius: size / Math.SQRT2 };
    if (visibility.add(key, payload, group)) sightBasis = undefined;
    if (plugins?.ocean?.sheltered) {
      basins.set(key, centre);
      anchor = undefined;
    }
    if (level !== 0 || !instances?.length) return;
    const objects = new Map(group?.children?.filter(object => object.isInstancedMesh)
      .map(object => [object.instanceMatrix.array, object]));
    const heads = [];
    for (const batch of instances) {
      const object = objects.get(batch.matrices);
      for (const lamp of streetRainLamps([batch], originX, originY)) {
        if (lamp.h > -2 && lamp.h < 21) heads.push({ ...lamp, object, group });
      }
    }
    if (heads.length) {
      lamps.set(key, { ...centre, heads });
      anchor = undefined;
    }
  }

  function shelteredAt(e, s) {
    const water = atlas.sample(e, -s, false);
    return water.wet && water.shelter > 0;
  }

  function visible(lamp, layers) {
    const { object, group } = lamp;
    return object?.visible && group.visible && object.material?.visible &&
      object.geometry.getAttribute('aLampGlass') && (object.layers.mask & layers);
  }

  function update(zone, originE, originN, camera, tide, night, windSpeed = 10.5, quality = 'high') {
    const { position: eye, matrixWorld, projectionMatrix } = camera;
    const e = originE + eye.x, s = -originN + eye.z, eyeHeight = eye.y - tide;
    const estuary = estuaryLightView(zone, e, s, eyeHeight, night);
    if (!(night > MARINA_LAMP_START && eyeHeight > 0.06 && eyeHeight < 420 && (basins.size || estuary) && lamps.size)) {
      count.value = 0;
      previous = undefined;
      return;
    }
    const m = matrixWorld.elements, p = projectionMatrix.elements;
    const layers = camera.layers?.mask ?? 1;
    const columns = eyeHeight < COLUMN_END, projectedColumns = eyeHeight <= COLUMN_FULL;
    if (previous?.zone === zone && previous.e === e && previous.s === s && previous.h === eye.y &&
        previous.originE === originE && previous.originN === originN && Math.abs(previous.tide - tide) < 0.005 &&
        previous.layers === layers && previous.quality === quality && previous.columns === columns &&
        previous.projectedColumns === projectedColumns && previous.estuary === estuary &&
        previous.p0 === p[0] && previous.p5 === p[5] && previous.p8 === p[8] && previous.p9 === p[9] &&
        previousBasis.every((value, i) => value === m[i])) return;
    previous = { zone, e, s, h: eye.y, originE, originN, tide, layers, quality, columns, projectedColumns, estuary,
      p0: p[0], p5: p[5], p8: p[8], p9: p[9] };
    for (let i = 0; i < previousBasis.length; i++) previousBasis[i] = m[i];
    if (!anchor || zone !== anchor.zone || anchor.estuary !== estuary || Math.hypot(e - anchor.e, s - anchor.s) > 4) {
      anchor = { zone, e, s, estuary };
      const near = tile => tile.zone === zone && Math.hypot(e - tile.e, s - tile.s) < RANGE + tile.radius + 4;
      candidates = (estuary || [...basins.values()].some(near)) ? [...lamps.values()].filter(near).flatMap(tile => tile.heads) : [];
    }
    if (!sightBasis || sightBasis.zone !== zone || sightBasis.layers !== layers ||
        Math.hypot(e - sightBasis.e, s - sightBasis.s, eye.y - sightBasis.h) >= 0.4) {
      sightBasis = { zone, e, s, h: eye.y, layers };
      sight = new WeakMap();
    }
    shortlist.length = 0;
    for (const lamp of candidates) {
      if (columns && !visible(lamp, layers)) continue;
      const footprint = marinaLightFootprint(lamp, e, s, eye.y, tide);
      if (!footprint) continue;
      if (columns) {
        const column = marinaLightColumn(lamp, footprint, e, s, eye.y, tide, camera, windSpeed);
        if (!column) continue;
        const water = atlas.sample(footprint.e, -footprint.s, false);
        if (!water.wet) continue;
        const exposed = estuary && !water.shelter && onTagus(zone, footprint.e, footprint.s);
        if (water.shelter || exposed) shortlist.push({ ...footprint, lamp, column, exposed });
        continue;
      }
      const dx = footprint.e - e, dy = tide - eye.y, dz = footprint.s - s;
      const depth = -(dx * m[8] + dy * m[9] + dz * m[10]);
      const clipX = (dx * m[0] + dy * m[1] + dz * m[2]) * p[0] - depth * (p[8] ?? 0);
      const clipY = (dx * m[4] + dy * m[5] + dz * m[6]) * p[5] - depth * (p[9] ?? 0);
      if (depth < 0.1 || Math.abs(clipX) > depth + 48 || Math.abs(clipY) > depth + 48) continue;
      const inset = footprint.length * 0.55;
      const de = footprint.x * inset, ds = footprint.z * inset;
      if (!shelteredAt(footprint.e, footprint.s) && !shelteredAt(footprint.e - de, footprint.s - ds) &&
          !shelteredAt(footprint.e + de, footprint.s + ds)) continue;
      shortlist.push(footprint);
    }
    shortlist.sort((a, b) => a.range - b.range || a.e - b.e || a.s - b.s);
    count.value = 0;
    for (const f of shortlist) {
      if (f.column) {
        let view = sight.get(f.lamp);
        if (!view || Math.abs(view.tide - tide) > 0.02) {
          const { e: le, h: lh, s: ls } = f.lamp;
          const clear = visibility.clear(zone, e, eye.y, s, le, lh, ls, originE, originN, layers) &&
            visibility.clear(zone, e, eye.y, s, f.e, tide, f.s, originE, originN, layers) &&
            visibility.clear(zone, le, lh, ls, f.e, tide, f.s, originE, originN, layers);
          view = { clear, tide };
          sight.set(f.lamp, view);
        }
        if (!view.clear) continue;
      }
      const k = count.value * 4;
      // The W254 coordinates are still needed in the blend band. At lower
      // heights, a negative half-width marks the preprojected centre and phase.
      // Negative strength reserves that column for exposed Tagus water.
      lobes[k] = projectedColumns ? f.column.mirror.x : f.e - originE;
      lobes[k + 1] = projectedColumns ? f.column.mirror.y : f.s + originN;
      lobes[k + 2] = f.exposed ? -f.strength : f.strength;
      lobes[k + 3] = f.width;
      axes[k] = projectedColumns ? (f.e * 0.31 + f.s * 0.23) % (2 * Math.PI) : f.x;
      axes[k + 1] = f.z;
      axes[k + 2] = 1 / f.length;
      axes[k + 3] = f.column ? f.column.width * (projectedColumns ? -1 : 1) : 0;
      if (++count.value === MAX_MARINA_LIGHTS) break;
    }
  }

  return {
    uniforms: { oMarinaLightCount: count, oMarinaLightLobes: { value: lobes }, oMarinaLightAxes: { value: axes } },
    set, remove, update,
    clear() {
      lamps.clear();
      basins.clear();
      visibility.reset();
      anchor = previous = sightBasis = undefined;
      candidates = [];
      sight = new WeakMap();
      shortlist.length = count.value = 0;
    },
  };
}

export const marinaLightsGLSL = /* glsl */ `
uniform float oMarinaLightCount;
uniform vec4 oMarinaLightLobes[${MAX_MARINA_LIGHTS}], oMarinaLightAxes[${MAX_MARINA_LIGHTS}];

vec3 marinaLampGlitter(vec2 point, vec3 ray, vec2 dx, vec2 dy, float fresnel, bool sheltered,
    float marina, float estuary) {
  float radiance = 0.0;
  float columns = 0.0;
  float exposedColumns = 0.0;
  float columnWeight = 1.0 - smoothstep(${COLUMN_FULL}.0, ${COLUMN_END}.0, cameraPosition.y - oTide);
  vec2 slope = vec2(0.0);
  float heightRatio = 1.0;
  float spread = 0.0;
  if (columnWeight > 0.0) {
    vec3 viewRay = mat3(viewMatrix) * ray;
    slope = viewRay.xy / max(0.0001, -viewRay.z);
    spread = smoothstep(2.0, 15.0, uWindSpeed);
    heightRatio = mix(${COLUMN_CALM_RATIO}, ${COLUMN_WIND_RATIO}.0, spread);
  }
  for (int i = 0; i < ${MAX_MARINA_LIGHTS}; i++) {
    if (float(i) >= oMarinaLightCount) break;
    vec4 lobe = oMarinaLightLobes[i], axis = oMarinaLightAxes[i];
    if (lobe.z < 0.0) {
      if (estuary <= 0.0) continue;
      vec2 offset = (slope - lobe.xy) / abs(axis.w);
      float vertical = offset.y / (heightRatio + 5.0);
      if (abs(offset.x) < 1.65 && abs(vertical) < 1.0) {
        float phase = axis.x - oTime * 2.8;
        float crest = sin(vertical * 29.0 + phase) + 0.55 * sin(vertical * 51.0 - phase * 0.62);
        float lateral = offset.x - 0.43 * sin(vertical * 24.0 - phase);
        float width = 1.0 - smoothstep(0.10, 1.22, abs(lateral));
        float endFade = 1.0 - smoothstep(0.06, 1.0, abs(vertical));
        exposedColumns -= lobe.z * width * endFade * smoothstep(0.1, 0.91, crest);
      }
      continue;
    }
    if (columnWeight > 0.0 && sheltered && axis.w != 0.0) {
      vec2 centre = lobe.xy;
      float phase = axis.x;
      if (axis.w > 0.0) {
        vec3 mirror = (viewMatrix * vec4(lobe.x, oTide, lobe.y, 1.0)).xyz;
        centre = mirror.xy / -mirror.z;
        phase = dot(lobe.xy + oOrigin, vec2(0.31, 0.23));
      }
      vec2 offset = (slope - centre) / abs(axis.w);
      float vertical = offset.y / heightRatio;
      if (abs(offset.x) < 1.0 && abs(vertical) < 1.0) {
        float crossFade = 1.0 - smoothstep(0.12, 1.0, abs(offset.x));
        float endFade = 1.0 - smoothstep(0.10, 1.0, abs(vertical));
        // Independently phased ripple crests break up the vertical support.
        // The modulation stays inside the same column on every frame.
        float crest = sin(vertical * 14.0 + phase - oTime * 2.1) +
          0.42 * sin(vertical * 25.0 - phase + oTime * 1.3);
        float spark = 0.04 + 0.96 * smoothstep(-0.28 + 0.32 * spread, 0.73, crest);
        columns += lobe.z * crossFade * endFade * spark;
      }
    }
    if (columnWeight >= 1.0 || axis.w < 0.0) continue;
    vec2 delta = point - lobe.xy;
    float along = dot(delta, axis.xy) * axis.z;
    if (abs(along) >= 1.0) continue;
    vec2 across = vec2(-axis.y, axis.x);
    float lateral = dot(delta, across);
    float pixel = max(abs(dot(dx, across)), abs(dot(dy, across)));
    float width = max(lobe.w, pixel * 0.75);
    if (abs(lateral) >= 2.3 * width) continue;
    float ripple = sin(dot(point + oOrigin, vec2(0.15, 0.19)) + oTime * 1.6);
    float streak = lateral / width - 0.25 * ripple * (1.0 - smoothstep(0.6, 3.0, pixel));
    float lobeWeight = exp(-2.2 * streak * streak) * (1.0 - smoothstep(0.0, 1.0, abs(along)));
    radiance += lobe.z * lobeWeight * (lobe.w / width) * (0.84 + 0.16 * ripple);
  }
  float night = smoothstep(${MARINA_LAMP_START}, ${MARINA_LAMP_FULL}, uNight);
  float peak = mix(min(1.35, radiance), ${COLUMN_GAIN} * min(1.0, columns), columnWeight);
  vec3 tint = vec3(1.0, 0.58, 0.25);
  vec3 reflected = marina * (tint * peak * night * (0.12 + 0.85 * fresnel));
  if (estuary > 0.0) reflected += tint * (0.14 * min(1.0, exposedColumns) * estuary * night) *
    (0.12 + 0.85 * fresnel);
  return reflected;
}
`;

export const estuaryLightGLSL = /* glsl */ `
// Across the estuary the emitters are smaller than the fixture LOD. Use the
// existing mirror capture of the visible shore, stretching its luminous pixels
// vertically as rough facets reflect the same source at different ranges.
#if O_PLANAR > 0
vec3 estuaryShoreGlitter(vec2 p, vec3 ray, vec2 detail, float fresnel, float distance, float weight) {
  if (oPlanar <= 0.0 || distance < 45.0 || distance > 5200.0) return vec3(0.0);
  vec4 point = oReflectionMatrix * vec4(p.x, oTide, p.y, 1.0);
  vec4 tangent = oReflectionMatrix * vec4(ray.x, 0.0, ray.z, 0.0);
  if (point.w <= 0.0 || tangent.w <= 0.0) return vec3(0.0);
  vec2 mirror = point.xy / point.w * 0.5 + 0.5;
  float horizon = tangent.y / tangent.w * 0.5 + 0.5;
  vec2 uv = vec2(mirror.x, mix(horizon, mirror.y, 0.36));
  float ripple = sin(dot(p + oOrigin, vec2(0.43, -0.29)) - oTime * 2.7 + detail.y * 22.0);
  float facets = smoothstep(-0.25, 0.81, ripple + 0.47 * cos(dot(p + oOrigin, vec2(0.92, 0.67)) + oTime * 1.9));
  uv.x += clamp(detail.x, -0.12, 0.12) * 0.006;
  uv.y += ripple * 0.0014;
  vec2 edge = min(uv, 1.0 - uv);
  if (min(edge.x, edge.y) <= 0.0) return vec3(0.0);
  vec3 reflected = textureLod(oReflection, uv, 0.0).rgb;
  float warm = max(0.0, reflected.r - max(0.11, 1.3 * reflected.b));
  float envelope = smoothstep(45.0, 110.0, distance) * (1.0 - smoothstep(3850.0, 5200.0, distance));
  return min(reflected, vec3(1.0)) * (0.44 * weight * fresnel * facets * envelope * smoothstep(0.0, 0.15, warm));
}
#endif
`;
