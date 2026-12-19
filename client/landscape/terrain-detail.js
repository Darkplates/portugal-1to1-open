import { mulberry32 } from '../../shared/hash.js';
import { COVER_DETAIL } from './cover-filter.js';

export const TERRAIN_DETAIL_SIDE = 256;
export const TERRAIN_DETAIL_PERIODS = Object.freeze([4.75, 7.31]);

// Pack four height fields in one linear RGBA image. The shapes wrap at the image
// boundary, so filtering across a repeat works at every mip level.
export function terrainDetailPixels() {
  const side = TERRAIN_DETAIL_SIDE;
  const fields = new Float32Array(side * side * 4);
  const random = mulberry32(0x9e22bb);
  function stamp(channel, x, y, length, width, angle, height, shape) {
    const c = Math.cos(angle), s = Math.sin(angle);
    const radius = Math.max(length, width) * 1.3;
    for (let j = Math.floor(y - radius); j <= y + radius; j++) {
      for (let i = Math.floor(x - radius); i <= x + radius; i++) {
        const dx = i + 0.5 - x, dy = j + 0.5 - y;
        const u = (dx * c + dy * s) / length;
        const v = (dy * c - dx * s) / width;
        let weight;
        if (shape === 'stone') {
          const edge = Math.max(Math.abs(u), Math.abs(v) * 0.87 + Math.abs(u) * 0.36);
          weight = 1 - edge * edge;
        } else {
          const across = shape === 'blade' ? (v - 0.35 * u * u) / (1 - 0.36 * Math.min(1, u)) : v;
          weight = 1 - u * u - across * across;
        }
        if (weight <= 0) continue;
        const index = ((j & (side - 1)) * side + (i & (side - 1))) * 4 + channel;
        fields[index] = Math.max(fields[index], height * weight * (shape === 'stone' ? 1 : weight));
      }
    }
  }

  for (let clump = 0; clump < 700; clump++) {
    const x = random() * side, y = random() * side;
    const heading = random() * Math.PI * 2;
    for (let blade = 0; blade < 5; blade++) {
      const angle = heading + (random() - 0.5) * 2.4;
      stamp(0, x + Math.cos(angle) * blade * 1.1, y + Math.sin(angle) * blade * 1.1,
        2.3 + random() * 5, 0.8 + random() * 1.3, angle, 0.46 + random() * 0.54, 'blade');
    }
  }
  for (let pebble = 0; pebble < 3400; pebble++) {
    const size = 1 + 4.7 * random() ** 3;
    stamp(1, random() * side, random() * side, size, size * (0.53 + random() * 0.47),
      random() * Math.PI, 0.33 + random() * 0.67, 'crumb');
  }
  for (let crystal = 0; crystal < 1900; crystal++) {
    const size = 1.1 + 4.4 * random() ** 2;
    stamp(2, random() * side, random() * side, size, size * (0.37 + random() * 0.59),
      random() * Math.PI, 0.36 + random() * 0.64, 'stone');
  }
  // The alpha height field is used only by the closed-canopy finish.
  // Low duff patches carry overlapping broad leaves and thin needles.
  for (let patch = 0; patch < 235; patch++) {
    const x = random() * side, y = random() * side;
    const direction = random() * Math.PI;
    const radius = 4 + 8 * random();
    stamp(3, x, y, radius, radius * 0.65, direction, 0.16 + 0.23 * random(), 'crumb');
    for (let piece = 0; piece < 10; piece++) {
      const bearing = 2 * Math.PI * random();
      const reach = radius * Math.sqrt(random());
      const needle = piece < 6;
      stamp(3, x + Math.cos(bearing) * reach, y + Math.sin(bearing) * reach,
        needle ? 2.4 + 4.4 * random() : 1.8 + 3.2 * random(),
        needle ? 0.66 + 0.54 * random() : 1.05 + 1.25 * random(),
        direction + (random() - 0.5) * 2.7, 0.48 + 0.52 * random(), 'blade');
    }
  }

  const means = [0, 0, 0, 0];
  for (let i = 0; i < fields.length; i++) {
    fields[i] = Math.sqrt(fields[i]);
    means[i % 4] += fields[i] / (side * side);
  }
  const litterContrast = 0.49 / Math.max(means[3], 1 - means[3]);
  return Uint8Array.from(fields, (height, i) => {
    const channel = i % 4;
    const contrast = channel === 3 ? litterContrast : 0.48;
    return Math.round(255 * (0.5 + contrast * (height - means[channel])));
  });
}

export function terrainDetailPhases(east, north) {
  const phase = (value, period) => {
    const units = value / period;
    return units - Math.floor(units);
  };
  return TERRAIN_DETAIL_PERIODS.flatMap(period => [phase(east, period), phase(north, period)]);
}

export function createTerrainDetailTexture(THREE) {
  const side = TERRAIN_DETAIL_SIDE;
  const texture = new THREE.DataTexture(terrainDetailPixels(), side, side, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

export const TERRAIN_DETAIL_BANDS = /* glsl */ `vec3 widePoint = (lsGround * wideScale + vec3(lsDetailPhase.zw, 0.0)) * wideSign + vec3(0.19, 0.57, 0.37);
  vec4 wide = lsDetailTriplanar(widePoint, dx * wideScale * wideSign, dy * wideScale * wideSign, axis);
  vec4 fine = vec4(0.0);
  float fineFade = 1.0 - smoothstep(0.075, 0.22, footprint);
  if (lsQuality > 0.5 && fineFade > 0.0) {
    vec3 finePoint = lsGround * fineScale + vec3(lsDetailPhase.xy, 0.0);
    fine = fineFade * lsDetailTriplanar(finePoint, dx * fineScale, dy * fineScale, axis);
  }`;

// Each projection uses the pixel's own gradients, including its uphill
// span. Branches drop projections with zero weight, including both walls
// on level ground. textureGrad stays defined in those branches.
export const TERRAIN_DETAIL_TRIPLANAR = /* glsl */ `vec4 lsDetailTriplanar(vec3 p, vec3 dx, vec3 dy, vec3 axis) {
  vec4 detail = vec4(0.0);
  if (axis.z > 0.0) detail += axis.z * textureGrad(lsDetailMap, p.xy, dx.xy, dy.xy);
  if (axis.x > 0.0) detail += axis.x * textureGrad(lsDetailMap, p.yz + vec2(0.31, 0.14), dx.yz, dy.yz);
  if (axis.y > 0.0) detail += axis.y * textureGrad(lsDetailMap, p.zx + vec2(0.28, 0.37), dx.zx, dy.zx);
  return detail - 0.5;
}`;

// The alpine pigment distinguishes pavement, grus and vegetation.
// The distance ramp begins at 44% of the tier radius. Keep the low-frequency
// litter colour at grazing angles where the individual needles filter away.
export const TERRAIN_DETAIL_GLSL = /* glsl */ `
uniform float lsDetailEnabled;
uniform sampler2D lsDetailMap;
uniform vec4 lsDetailPhase;

${TERRAIN_DETAIL_TRIPLANAR}

float lsNearTerrain(inout vec3 albedo, vec3 cover, float granite, float distance2, float unpaved) {
  vec3 dx = dFdx(lsGround), dy = dFdy(lsGround);
  float range2 = lsQuality > 2.5 ? 1849.0 : lsQuality > 1.5 ? 1296.0 : lsQuality > .5 ? 784.0 : 289.0;
  float kind = cover.x;
  bool lawn = kind == -${COVER_DETAIL.LAWN}.0, soil = kind == -${COVER_DETAIL.SOIL}.0;
  float near = 1.0 - smoothstep(100.0, 900.0, distance2);
  if (kind < 0.0 && (!(soil || lawn) || near * unpaved <= 0.0)) return 0.0;
  if (distance2 >= range2 || kind == C_NONE || kind == C_SALT || kind == C_RICE ||
      kind == C_TIDAL_MARSH || kind == C_GREENHOUSE) return 0.0;
  float weight = 1.0 - smoothstep(.1936 * range2, range2, distance2);
  float litter = lsClosedCanopy(max(kind, 0.0)) ? 0.78 : 0.0;
  if (litter > 0.0 && kind != C_LAUREL) {
    bool gum = kind == C_EUCALYPTUS;
    vec3 duff = gum ? vec3(.23, .18, .135) : kind == C_PINE ? vec3(.18, .079, .03) : vec3(.118, .08, .04);
    float fern = lsNoise((lsTile.xy + lsGround.xy) * .63);
    albedo = mix(albedo, duff, weight * unpaved * (1.0 - granite) * smoothstep(.0, .24, (gum ? .99 : .82) - fern));
  }
  float footprint = max(length(dx), length(dy));
  if (footprint >= .42) return 0.0;
  weight *= 1.0 - smoothstep(.08, .42, footprint);
  vec3 face = cross(dx, dy);
  vec3 axis = max(face * face / max(dot(face, face), 1e-20) - 0.025, 0.0);
  axis *= axis;
  axis /= max(dot(axis, vec3(1)), 1e-8);

  const float fineScale = 1.0 / ${TERRAIN_DETAIL_PERIODS[0]};
  const float wideScale = 1.0 / ${TERRAIN_DETAIL_PERIODS[1]};
  vec3 wideSign = vec3(-1.0, 1.0, -1.0);
  ${TERRAIN_DETAIL_BANDS}

  bool volcanic = lsTile.w == B_AZORES || lsTile.w == B_MADEIRA;
  bool grass = kind == C_GRASS || kind == C_MONTADO || kind == C_HOLM_OAK || kind == C_MARSH;
  float plant = lawn ? .91 : grass ? .88 : kind == C_SCRUB ? .48 : .0;
  float stone = soil ? 0.31 : cover.y;
  if (granite > 0.0) {
    float vegetation = smoothstep(.035, .11, dot(albedo, vec3(-.55, 1.55, -1)));
    float slab = (1.0 - vegetation) * smoothstep(0.025, 0.13, albedo.b);
    plant = mix(plant, 0.82 * vegetation, granite);
    stone = mix(stone, slab, granite);
  }
  if (kind == C_CURRAL || (volcanic && kind == C_ROCK)) stone = 0.95;
  if (volcanic && grass) stone = max(stone, 0.12);
  vec4 mixCover = vec4(plant, (1.0 - plant) * (1.0 - litter), 0.0, (1.0 - plant) * litter);
  mixCover = mix(mixCover, vec4(0.0, volcanic ? 0.25 : 0.10, volcanic ? 0.75 : 0.90, 0.0), stone);

  vec4 relief = wide * 0.76 + fine * 0.60;
  if (lawn || soil) weight *= near * unpaved;
  float organic = float(lawn || grass || kind == C_SCRUB);
  float aggregate = float(soil || kind == C_QUARRY || kind == C_WHEAT || kind == C_CORN);
  relief.rgb *= 1.0 + near * unpaved * vec3(organic * 1.10, aggregate * 0.85, aggregate * 0.45);
  relief.r -= organic * near * unpaved * 0.19 * wide.g;
  float pigment = dot(relief, mixCover * vec4(1.48, 1.18, 1.56, 1.44));
  float straw = cover.z * mixCover.x * max(relief.x, 0.0);
  albedo *= 1.0 + weight * (pigment + vec3(0.55, 0.31, -0.29) * straw);
  return weight * (kind < 0.0 ? 0.42 : 1.0) * dot(relief, mixCover * vec4(0.046, 0.043, 0.036, 0.045));
}
`;
