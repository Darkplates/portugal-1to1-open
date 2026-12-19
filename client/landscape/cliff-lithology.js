import { ZONE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { VOLCANIC_SLOPE, volcanicCliffZone } from './volcanic-cover.js';

export { hasVolcanicTerrainFinish, VOLCANIC_SLOPE, volcanicCliffZone } from './volcanic-cover.js';

export const CLIFF_ROCK = Object.freeze({
  CALCARENITE: 0, LIMESTONE: 1, MARL: 2, GRANITE: 3, SCHIST: 4, BASALT: 5, SANDSTONE: 6,
});
const names = Object.keys(CLIFF_ROCK).map(name => name.toLowerCase());
const colors = [0xedaa5e, 0xdcd6c6, 0xbea987, 0x8c8580, 0x575560, 0x565352, 0xb88565];
const linearColors = colors.map(color => [16, 8, 0].map(shift => {
  const srgb = (color >> shift & 255) / 255;
  return ((srgb + 0.055) / 1.055) ** 2.4;
}));
export const coastalRockPigment = rock => linearColors[rock];

// The cliff batch carries RGB only. Its ordinary colour multipliers are
// below 1. Intertidal triangles use a separate range in the red channel
// to select rock, pools or blocks without an attribute or material split.
export const TIDAL_SURFACE = Object.freeze({ ROCK:1, POOL:2, BLOCK:3 });
export const TIDAL_COLOR_STEP = 4;
export function tidalRockAppearance(rock, e, z, tone, surface, rgb) {
  const cream = .5 + .5 * Math.sin(e*.34 - z*.27 + Math.sin(z*.73));
  let pigment;
  if (rock === CLIFF_ROCK.CALCARENITE || rock === CLIFF_ROCK.MARL) {
    pigment = [.45+.17*cream,.28+.21*cream,.14+.21*cream];
  } else if (rock === CLIFF_ROCK.LIMESTONE && e > -75740 && e < -73600 && z > 292000 && z < 294500) {
    // Belixe and the limestone benches of the bay.
    pigment = [.47+.14*cream,.37+.17*cream,.25+.18*cream];
  } else if (rock === CLIFF_ROCK.SCHIST || (rock === CLIFF_ROCK.LIMESTONE && e < -75650)) {
    // Surface pigment only. Keep the existing cliff lithology at the cape.
    pigment = [.174+.116*cream,.156+.107*cream,.134+.117*cream];
  } else {
    pigment = [.44+.14*cream,.445+.14*cream,.425+.13*cream];
  }
  for (let i=0; i<3; i++) rgb.push(tone*pigment[i]/linearColors[rock][i] + (i===0 ? TIDAL_COLOR_STEP*surface : 0));
}
const sedimentary = new Set([CLIFF_ROCK.CALCARENITE, CLIFF_ROCK.LIMESTONE, CLIFF_ROCK.MARL, CLIFF_ROCK.SANDSTONE]);

const ramp = (start, end, value) => {
  const t = Math.max(0, Math.min(1, (value-start)/(end-start)));
  return t*t*(3-2*t);
};

function vicentinaCape(e,n) {
  // The face turns southeast at the tip. Feather along that break in
  // coastline direction instead of keying the finish to lit facet normals.
  const westOfTurn=n+293630-.46*(e+76635);
  return ramp(76440,76610,-e)*ramp(292550,292890,-n)*ramp(0,125,westOfTurn);
}

/** Limit the folded finish to the Vicentine schist and the west face of the cape. */
export function vicentinaWeight(rock, e, n) {
  if (rock===CLIFF_ROCK.SCHIST) {
    return ramp(48000,50000,-e)*ramp(193000,195000,-n)*(1-ramp(289000,291000,-n));
  }
  if (rock===CLIFF_ROCK.LIMESTONE) {
    return vicentinaCape(e,n);
  }
  return 0;
}

// Scope the new joint field to the two headlands under review. The
// schist finish farther along the Vicentine coast keeps its R18 field.
export function jointedCapeWeight(rock, e, n) {
  if (rock===CLIFF_ROCK.LIMESTONE) return vicentinaCape(e,n);
  if (rock!==CLIFF_ROCK.SCHIST) return 0;
  return 1-ramp(162,299,Math.hypot(.83*(e+59524),n+247795));
}

// Small integral inputs keep the CPU and shader hashes within the exact
// integer range of a highp float.
function stratumHash(index) {
  const x = ((index%251)+251)%251;
  return ((37*x*x+91*x+17)%251)/251;
}

export const JOINTED_BEDDING_SCALES = Object.freeze([3,1.14,.36]);

/** Slab coordinates, joint position and displacement in metres. */
export function jointedCapeField(rock, e, n, h) {
  const cape=rock===CLIFF_ROCK.LIMESTONE;
  const x=e+(cape ? 76640 : 59524);
  const y=n+(cape ? 293340 : 247795);
  const along=cape ? .64*x-.768*y : .20*x-.98*y;
  const across=cape ? .768*x+.64*y : .98*x+.20*y;
  const axis=along+.13*h+1.05*Math.sin(.096*across+.094*h);
  const section=Math.floor(axis/24);
  const phase=axis/24-section;
  const count=3+Math.floor(stratumHash(section+41)*4);
  const bias=stratumHash(section+10)-.5;
  const f=(phase + .58*bias*phase*(1-phase))*count;
  const facet=Math.floor(f), local=f-facet, slab=section*8+facet;
  const offset=(facet%2 ? 1 : -1)*(.26+.72*stratumHash(slab+67));
  return {section,facet,slab,count,local,offset,along,across};
}

/** Absolute metre coordinates of the shared folds and a fault family. */
export function vicentinaFabric(e, n, h) {
  const x=e+70000, y=n+264000;
  // Turn the strike at the cape without rotating around the zone origin.
  const cape=vicentinaCape(e,n), capeX=e+76640, capeY=n+293340;
  const along=.54*x+.842*y+cape*(.25*capeX-1.452*capeY);
  const cross=.842*x-.54*y+cape*(-.232*capeX+1.33*capeY);
  const fold=.079*along+.016*cross, fan=.043*cross-.022*along;
  const fracture=.14*along+.21*cross-.048*h;
  const breaks=.74*along-.67*cross-.13*h+.61*Math.sin(.62*fracture+.074*h);
  const slip=.75*Math.tanh(3*Math.sin(fracture))+.84*Math.tanh(2.4*Math.sin(breaks));
  // A steep limb on the Odeceixe headland links two local fold hinges.
  const hingeDistance=Math.hypot(.78*(e+59524),n+247795);
  const hinge=1-ramp(42,112,hingeDistance);
  const limb=.20*(e+59524)-(n+247795);
  const turn=38*Math.tanh(limb/38);
  const trace=h+.33*along+10*Math.sin(fold+.7*Math.sin(fan)+.024*h)+
    6.8*Math.sin(1.71*fold-.42*fan-.012*h)+slip+hinge*(2.77*turn+2.4*Math.sin(.15*turn));
  // Vary spacing about the local limb's datum. Multiplying the regional
  // phase by a spatially varying frequency would crowd the contacts at
  // the edge of the hinge, where the regional phase is thousands of metres.
  const datum=23+.33*(.54*10476+.842*16205);
  const contact=.308*trace-.207*hinge*(trace-datum);
  const bed=contact+.127*Math.sin(1.72*contact)+
    .066*Math.cos(3.70*contact)+.13*Math.sin(.71*fan+.16*trace);
  return {bed,fracture,breaks,fan};
}
const espichel = project(ZONE.MAINLAND, -9.211, 38.421).map(Math.round);
export const cliffRockName = rock => names[rock];
export const beddedCliffRock = rock => sedimentary.has(rock);
export const VOLCANIC_DETAIL_SCALES = Object.freeze([0.11, 0.84]);

/** The Jurassic headland and adjacent coastal exposures in mainland zone metres. */
export function espichelLimestone(e, n, margin = 0) {
  return Math.abs(e - espichel[0]) < 1700 + margin && Math.abs(n - espichel[1]) < 2600 + margin;
}

function espichelWeight(e, n) {
  const distance = Math.max(Math.abs(e - espichel[0]) / 1700, Math.abs(n - espichel[1]) / 2600);
  const fade = Math.max(0, Math.min(1, (distance - 0.73) / 0.32));
  return 1 - fade * fade * (3 - 2 * fade);
}

// Regional appearance zones referenced in NOTES.md. These approximate the
// Portuguese geological border and massif units, at coast scale.
export function coastalLithology(zone, lon, lat) {
  const { BASALT, CALCARENITE, LIMESTONE, MARL, GRANITE, SCHIST, SANDSTONE } = CLIFF_ROCK;
  if (volcanicCliffZone(zone)) return BASALT;
  if (lat < 37.19) {
    if (lon < -8.86) return lat > 37.08 ? SCHIST : LIMESTONE;
    if (lon < -8.72) return LIMESTONE;
    if (lon < -8.669) return MARL;
    return lon < -8.19 ? CALCARENITE : SANDSTONE;
  }
  if (lat < 37.94) return SCHIST;
  if (lat < 38.40) return SANDSTONE;
  if (lat < 38.55) return LIMESTONE;
  if (lat < 38.73) return SANDSTONE;
  if (lat < 38.83 && lon < -9.43) return GRANITE;
  if (lat < 39.32) return LIMESTONE;
  if (lat < 39.66) return lat > 39.45 && lat < 39.62 ? MARL : LIMESTONE;
  if (lat < 40.28) return lat > 40.16 ? LIMESTONE : SANDSTONE;
  if (lat < 41.03) return SANDSTONE;
  if (lat > 41.66 && lat < 41.77 || lat > 41.85) return SCHIST;
  return GRANITE;
}

export function cliffAppearance(rock, e, y, z, uv, rgb) {
  uv.push(e, z);
  cliffColor(rock, e, y, z, rgb, rgb.length);
}

export function cliffColor(rock, e, y, z, rgb, offset) {
  const tide = Math.max(0, Math.min(1, (y + 0.65) / 3.2));
  let tone;
  if (rock === CLIFF_ROCK.CALCARENITE) {
    const exposure = 0.91 + 0.066 * Math.sin(e * 0.18 + z * 0.14) +
      0.041 * Math.cos(e * 0.49 - z * 0.37 + y * 0.05);
    tone = exposure * (0.53 + 0.47 * tide);
    rgb[offset + 1] = tone * (0.92 + 0.06 * tide);
    rgb[offset + 2] = tone * (0.84 + 0.14 * tide);
  } else {
    const variation = 0.14 * Math.sin(e * 0.24 - z * 0.13 + y * 0.19) +
      0.09 * Math.cos(e * 0.31 + z * 0.28 - y * 0.24);
    const keep = rock === CLIFF_ROCK.LIMESTONE ? 1 - espichelWeight(e, -z) : 1;
    tone = (0.73 + variation * keep) * (0.57 + 0.43 * tide);
    rgb[offset + 1] = tone * (0.92 + 0.08 * tide);
    rgb[offset + 2] = tone * (0.90 + 0.10 * tide);
  }
  rgb[offset] = tone;
}

// Transverse and longitudinal frequency vectors in zone metres. Stratified
// rock has gently dipping, laterally coherent beds. A separate directional
// field yields broken joints, and two oblique fields give mottling and grain.
export function cliffToneLayers(rock) {
  if (rock === CLIFF_ROCK.BASALT) return [
    { u: [0.005, -0.003, 0.007], v: [0.003, 0.052, -0.002], strength: 0.54 },
    { u: [0.009, 0.001, -0.008], v: [-0.004, 0.141, 0.006], strength: 0.32 },
  ];
  const layers = [
    { u: [0.11, -0.047, 0.096], v: [-0.075, 0.125, 0.11], strength: 0.18 },
    { u: [0.47, 0.038, -0.32], v: [0.027, 0.102, 0.017], strength: -0.16, fissure: true },
    { u: [2.7, 0.74, 2.1], v: [-1.5, 2.04, 1.9], strength: 0.14 },
  ];
  if (beddedCliffRock(rock)) {
    const rate = rock === CLIFF_ROCK.MARL ? 1.45 : rock === CLIFF_ROCK.CALCARENITE ? 1.02 : 0.78;
    layers.push({ u: [0.052, 0.029, 0.043], v: [0.024, rate, -0.019], strength: 0.36 });
  }
  return layers;
}

const CLIFF_NOISE = /* glsl */ `
vec4 lsCliffHash(ivec4 x, ivec4 y) {
  uvec4 h = uvec4(x) * 1597334677u ^ uvec4(y) * 3812015801u;
  h = (h ^ (h >> 16u)) * 0x7feb352du;
  h = (h ^ (h >> 15u)) * 0x846ca68bu;
  return vec4((h ^ (h >> 16u)) >> 8u) * (1.0 / 16777216.0);
}
float lsCliffNoise(vec2 p) {
  ivec2 cell = ivec2(floor(p));
  vec2 t = smoothstep(vec2(0.0), vec2(1.0), fract(p));
  vec4 pigment = lsCliffHash(cell.xxxx + ivec4(0, 1, 0, 1), cell.yyyy + ivec4(0, 0, 1, 1));
  return mix(mix(pigment.x, pigment.y, t.x), mix(pigment.z, pigment.w, t.x), t.y);
}
`;
const CLIFF_LAYER = /* glsl */ `
float lsCliffLayer(vec2 p, bool fissure) {
  vec2 width = fwidth(p);
  float contrast = 1.0 - smoothstep(0.36, 1.05, max(width.x, width.y));
  float pigment = lsCliffNoise(p);
  return contrast * (fissure ? smoothstep(0.58, 0.88, pigment) : pigment - 0.5);
}
`;

const vec = values => `vec3(${values.map(v => v.toFixed(3)).join(', ')})`;
const volcanicBeds = cliffToneLayers(CLIFF_ROCK.BASALT).map(({ u, v, strength }, i) => `
  mat2x3 basis${i} = mat2x3(${vec(u)}, ${vec(v)});
  vec2 bed${i} = strata * basis${i}, bedDx${i} = strataDx * basis${i}, bedDy${i} = strataDy * basis${i};
  tone += ${strength} * mix(1.0, ${i === 0 ? 'continuity' : '0.55'}, scarp)
    * lsVolcanicNoise(bed${i} + ${(37.5 * i).toFixed(1)}, bedDx${i}, bedDy${i});`).join('');
const basaltLinear = linearColors[CLIFF_ROCK.BASALT].map(channel => channel.toFixed(6)).join(', ');

const volcanicColor = terrain => /* glsl */ `
float lsVolcanicNoise(vec2 p, vec2 dx, vec2 dy) {
  vec2 width = abs(dx) + abs(dy);
  float contrast = 1.0 - smoothstep(0.36, 1.05, max(width.x, width.y));
  return contrast * (lsCliffNoise(p) - 0.5);
}
${terrain ? `vec4 lsVolcanicGrain(vec3 p, vec3 dx, vec3 dy, vec3 weights, bvec4 activeBands) {
  vec4 grain = vec4(0.0);
  if (!any(activeBands)) return grain;
  vec3 taps = vec3(0.0);
  const vec4 scales = vec4(0.48, 0.58, ${VOLCANIC_DETAIL_SCALES[0]}, ${VOLCANIC_DETAIL_SCALES[1]});
  for (int tap = 1 - int(lsVolcanicEnabled > 0.5); tap < 12; ++tap) {
    int band = tap / 3, axis = tap % 3;
    if (!activeBands[band]) continue;
    float scale = scales[band];
    vec3 q = p * scale, qx = dx * scale, qy = dy * scale;
    vec2 point = axis == 0 ? q.zy + 17.0 : axis == 1 ? q.xz + 41.0 : q.xy + 73.0;
    vec2 gx = axis == 0 ? qx.zy : axis == 1 ? qx.xz : qx.xy;
    vec2 gy = axis == 0 ? qy.zy : axis == 1 ? qy.xz : qy.xy;
    taps[axis] = lsVolcanicNoise(point, gx, gy);
    if (axis == 2) grain[band] = dot(weights, taps);
  }
  return grain;
}` : `float lsVolcanicTriplanar(vec3 p, vec3 dx, vec3 dy, vec3 weights) {
  return dot(weights, vec3(
    lsVolcanicNoise(p.zy + 17.0, dx.zy, dy.zy),
    lsVolcanicNoise(p.xz + 41.0, dx.xz, dy.xz),
    lsVolcanicNoise(p.xy + 73.0, dx.xy, dy.xy)));
}`}
vec3 lsVolcanicAlbedo(vec3 p, vec3 dx, vec3 dy, ${terrain ? 'vec2 grain' : 'vec3 faceNormal'}, float up, float scarp) {
  float tone = 0.82;
  vec3 strata = p, strataDx = dx, strataDy = dy;
  float continuity = 1.0;
  if (scarp > 0.0) {
    // Flow packages thicken and pinch out at different elevations. Keep the
    // vertical coordinate monotonic so adjacent beds never cross.
    float along = (p.x + 0.61 * p.z) * 0.008;
    float thick = p.y * 0.024 + 1.25 * sin(along);
    float thin = p.y * 0.048 - 0.38 * along;
    strata.y += scarp * (22.0 * sin(thick) + 8.0 * sin(thin) + 18.0 * sin(0.62 * along));
    // Chain rule for the shared horizontal coordinate along the flows.
    float slope = .22 * cos(thick) * cos(along) - .02432 * cos(thin) + .08928 * cos(.62 * along);
    vec3 warp = vec3(slope, .528 * cos(thick) + .384 * cos(thin), .61 * slope);
    strataDx.y += scarp * dot(warp, dx);
    strataDy.y += scarp * dot(warp, dy);
    continuity = 0.48 + 0.66 * lsCliffNoise(vec2(along * 2.7, p.y * 0.027) + 63.0);
  }
  ${volcanicBeds}
  vec2 scoriaBed = bed0 + vec2(29.5, 29.5 + 0.48 * lsCliffNoise(p.xz * 0.009 + 18.0));
  float scoria = smoothstep(0.04, 0.26, lsVolcanicNoise(scoriaBed, bedDx0, bedDy0));
  scoria *= mix(1.0, continuity * (0.43 + 0.50 * lsCliffNoise(p.xz * 0.017 + p.y * 0.012)), scarp);
  ${terrain ? `float stain = 0.5 + grain.x;
  float chips = grain.y;` : `vec3 weights = faceNormal * faceNormal;
  float patchScale = ${VOLCANIC_DETAIL_SCALES[0]}, chipScale = ${VOLCANIC_DETAIL_SCALES[1]};
  float stain = 0.5 + lsVolcanicTriplanar(p * patchScale, dx * patchScale, dy * patchScale, weights);
  float chips = lsVolcanicTriplanar(p * chipScale, dx * chipScale, dy * chipScale, weights);`}
  tone += 0.30 * chips - 0.20 * smoothstep(0.10, 0.39, -chips);
  float shelf = smoothstep(0.16, 0.84, up);
  float leaf = shelf * smoothstep(0.46, 0.74, stain + scoria * 0.20) *
    (1.0 - scarp * (1.0 - smoothstep(0.50, 0.64, up)));
  float talus = (1.0 - smoothstep(8.0, 68.0, p.y)) * shelf * smoothstep(0.28, 0.68, stain);
  vec3 stone = mix(vec3(0.77, 0.84, 0.96), vec3(1.94, 0.89, 0.57), scoria);
  stone = mix(stone, (1.0 + 0.56 * chips) * vec3(1.36, 1.13, 0.87), 0.75 * talus);
  float tide = clamp((p.y + 0.65) / 3.2, 0.0, 1.0);
  vec3 base = vec3(${basaltLinear}) * 0.73 * mix(0.57, 1.0, tide)
    * mix(vec3(1.0, 0.92, 0.90), vec3(1.0), tide);
  // A clinker contact below a dense lava core. Reuse the flow and grain
  // fields so that the cut and continuous DEM share their outcrop scale.
  float clinker = scoria * smoothstep(0.26, 0.74, stain);
  float core = smoothstep(0.23, 0.67, stain - 0.45 * scoria);
  // A hard clinker seam inside the warped flow. Derivatives already
  // account for local pinching, including on the continuous island DEM.
  float span = abs(bedDx1.y) + abs(bedDy1.y);
  float flow = fract(bed1.y + .14 * scoria);
  float seam = 1.0 - smoothstep(.032, .086 + span, abs(flow - .5));
  tone *= 1.0 + (.09 - .48 * seam) * (1.0 - smoothstep(.09,.43,span));
  stone *= mix(1.0 - 0.39 * core, 1.09 + 0.17 * scarp, clinker);
  stone *= mix(vec3(1.0), vec3(1.24, 0.82, 0.64), clinker);
  float turf = smoothstep(0.39, 0.80, up) * smoothstep(0.24, 0.68, stain + 0.18 * scoria)
    * smoothstep(4.0, 15.0, p.y);
  vec3 moss = mix(vec3(0.068, 0.137, 0.031), vec3(0.048, 0.096, 0.025), scarp);
  vec3 lava = base * tone * stone * (1.0 - 0.37 * (1.0 - tide));
  return mix(lava, moss * (0.68 + 0.65 * stain), max(0.58 * leaf, 0.92 * turf));
}
${terrain ? `vec3 lsVolcanicSlope(vec3 p, vec3 dx, vec3 dy, float lapilli, float plants) {
  // Exposed lava tops and talus vary by patches and clast size. Sampling in
  // the ground plane keeps any elevation-coherent bedding off the open cone.
  vec2 q = vec2(p.x + 0.43 * p.z, p.z - 0.43 * p.x);
  vec2 qx = vec2(dx.x + 0.43 * dx.z, dx.z - 0.43 * dx.x);
  vec2 qy = vec2(dy.x + 0.43 * dy.z, dy.z - 0.43 * dy.x);
  vec2 flowScale = vec2(0.022, 0.036);
  float lava = lsVolcanicNoise(q * flowScale, qx * flowScale, qy * flowScale);
  float stain = lsVolcanicNoise(p.xz * 0.011 + 91.0, dx.xz * 0.011, dy.xz * 0.011);
  float scoria = smoothstep(0.10, 0.35, stain + 0.43 * lava);
  vec3 rock = mix(vec3(0.067, 0.065, 0.063), vec3(0.134, 0.075, 0.048), scoria);
  rock *= 1.0 + 0.65 * lava + 0.49 * lapilli;
  float high = 1.0 - smoothstep(1250.0, 2210.0, p.y);
  float vegetation = high * (0.13 + 0.65 * plants) * smoothstep(0.06, 0.31, lava - stain * 0.38);
  return mix(rock, vec3(0.081, 0.112, 0.041), vegetation);
}` : ''}
`;

export function volcanicBeddingWeight(up, height, shore) {
  const ramp = (lo, hi, value) => {
    const t = Math.max(0, Math.min(1, (value - lo) / (hi - lo)));
    return t * t * (3 - 2 * t);
  };
  const [start, full] = VOLCANIC_SLOPE.coastalBeds;
  return shore * (1 - ramp(550, 780, height)) *
    (1 - ramp(1 / Math.hypot(1, full), 1 / Math.hypot(1, start), up));
}

const CLIFF_VARYINGS = 'varying vec3 vLsCliff; varying vec3 vLsCliffNormal;';
const upAtGrade = grade => (1 / Math.hypot(1, grade)).toFixed(8);
const gradeRamp = ([start, full], input = 'up') =>
  `(1.0 - smoothstep(${upAtGrade(full)}, ${upAtGrade(start)}, ${input}))`;
const VOLCANIC_TERRAIN = /* glsl */ `
uniform vec2 lsCliffOrigin;
uniform sampler2D lsCliffCover;
uniform vec2 lsCliffCoverSize;
uniform float lsVolcanicMarine;
uniform float lsAzoresSea;
vec4 lsVolcanicCover(vec3 p) {
  // Coarse startup can arrive ahead of its Landscape data. Protect green slopes until then.
  if (lsCliffCoverSize.y < 0.5) return vec4(1.0, 0.0, 0.0, 1.0);
  vec2 shift = vec2(lsCliffNoise(p.xz * 0.072), lsCliffNoise(p.xz * 0.072 + 21.0)) - 0.5;
  vec2 uv = vec2(vLsCliff.x, -vLsCliff.z) / lsCliffCoverSize.x;
  return texture2D(lsCliffCover, uv + shift * (0.65 / lsCliffCoverSize.y));
}
vec2 lsVolcanicWeights(float up, float height, float faceUp, vec4 cover, float scars) {
  float dryCover = 1.0 - cover.b;
  float plants = min(1.0, cover.r / max(dryCover, 0.001));
  float bare = min(1.0, cover.g / max(dryCover, 0.001));
  float shore = 1.0 - cover.a;
  float lakeFringe = shore * (1.0 - max(lsVolcanicMarine, lsAzoresSea)) * (1.0 - bare);
  plants = max(plants, lakeFringe);
  float exposure = mix(${gradeRamp(VOLCANIC_SLOPE.exposed)}, ${gradeRamp(VOLCANIC_SLOPE.vegetated)},
    smoothstep(0.12, 0.90, plants));
  float valid = smoothstep(${VOLCANIC_SLOPE.toe}, ${VOLCANIC_SLOPE.dry}, height)
    * step(0.00001, faceUp);
  // Water does not vote for exposed land. Feather the basalt through mixed
  // shore texels, so steep scrub just above a lake keeps its slope finish.
  float inlandRock = max(bare, exposure) * smoothstep(0.35, 0.93, dryCover) * (1.0 - 0.78 * lakeFringe);
  float marineRock = shore * lsVolcanicMarine * (1.0 - smoothstep(480.0, 710.0, height))
    * ${gradeRamp(VOLCANIC_SLOPE.seaCliff)} * scars;
  // An isolated steep face can have gentle vertex normals on both sides.
  // Finish that face with soil too, while the basalt boundary remains continuous.
  float soil = max(${gradeRamp(VOLCANIC_SLOPE.soil)}, ${gradeRamp(VOLCANIC_SLOPE.faceSoil, 'faceUp')});
  return valid * vec2(max(inlandRock, dryCover * marineRock), dryCover * soil);
}
float lsVolcanicBedding(float up, float height, float shore) {
  return shore * max(lsVolcanicMarine, lsAzoresSea) * (1.0 - smoothstep(550.0, 780.0, height))
    * ${gradeRamp(VOLCANIC_SLOPE.coastalBeds)};
}
float lsMarineScars(vec3 p, vec3 dx, vec3 dy) {
  mat2x3 axes = mat2x3(.021,0.,.01218, 0.,.108,.00756);
  float bands = 0.5 + lsVolcanicNoise(p * axes, dx * axes, dy * axes);
  return 0.18 + 0.82 * smoothstep(0.41, 0.71, bands);
}
vec3 lsVolcanicUnderstory(vec3 p, vec3 dx, vec3 dy, float grain, float plants) {
  float moisture = 0.5 + lsVolcanicNoise(p.xz * 0.089, dx.xz * 0.089, dy.xz * 0.089);
  float fern = 0.5 + grain;
  float growth = smoothstep(0.16, 0.73, 0.53 * moisture + 0.37 * fern + 0.24 * plants);
  vec3 soil = vec3(0.107, 0.074, 0.044) * (0.74 + 0.49 * moisture);
  vec3 foliage = mix(vec3(0.047, 0.095, 0.027), vec3(0.118, 0.210, 0.052), fern);
  return mix(soil, foliage, growth);
}
`;

export function volcanicTerrainUniforms() {
  return { lsVolcanicEnabled: { value: 0 }, lsCliffOrigin: { value: [0, 0] },
    lsVolcanicMarine: { value: 0 }, lsAzoresSea: { value: 0 },
    lsCliffCover: { value: null }, lsCliffCoverSize: { value: [1, 0] } };
}

export function patchVolcanicTerrain(shader, uniforms) {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${CLIFF_VARYINGS}`)
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLsCliff = position; vLsCliffNormal = normal;');
  const weight = shader.uniforms.lsMaskEnabled ? '' : 'float lsCliffWeight = 0.0;';
  shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        ${CLIFF_VARYINGS}
        ${CLIFF_NOISE}
        uniform float lsVolcanicEnabled;
        ${volcanicColor(true)}
        ${VOLCANIC_TERRAIN}`)
      .replace('#include <roughnessmap_fragment>', /* glsl */ `#include <roughnessmap_fragment>
        ${weight}
        float lsCliffWrap = 0.0;
        if (lsVolcanicEnabled > 0.5) {
        vec3 lsCliffDx = dFdx(vLsCliff), lsCliffDy = dFdy(vLsCliff);
        vec3 lsCliffNormal = normalize(vLsCliffNormal);
        vec3 lsCliffFace = cross(lsCliffDx, lsCliffDy);
        lsCliffFace /= max(length(lsCliffFace), 1e-10);
        float lsCliffFaceUp = abs(lsCliffFace.y);
        vec3 lsCliffPosition = vLsCliff + vec3(lsCliffOrigin.x, 0.0, lsCliffOrigin.y);
        vec4 lsCliffCoverWeights = lsVolcanicCover(lsCliffPosition);
        float lsCliffScars = lsVolcanicMarine > 0.5 && lsCliffCoverWeights.a < 1.0
          ? lsMarineScars(lsCliffPosition, lsCliffDx, lsCliffDy) : 0.0;
        // Use the interpolated slope for the boundary and the face for triplanar projection.
        vec2 lsCliffFinish = lsVolcanicWeights(max(0.0, lsCliffNormal.y), vLsCliff.y, lsCliffFaceUp,
          lsCliffCoverWeights, lsCliffScars);
        float lsCliffUp = min(max(0.0, lsCliffNormal.y), lsCliffFaceUp);
        float lsHighScarp = lsVolcanicMarine * smoothstep(0.04, 0.35, 1.0 - lsCliffCoverWeights.a)
          * smoothstep(26.0, 65.0, vLsCliff.y) * (1.0 - smoothstep(680.0, 870.0, vLsCliff.y));
        float lsScarpLand = lsHighScarp * smoothstep(0.35, 0.93, 1.0 - lsCliffCoverWeights.b);
        float lsBareScarp = lsScarpLand * (1.0 - smoothstep(0.50, 0.66, lsCliffUp));
        float lsUpperScarp = smoothstep(230.0, 430.0, vLsCliff.y);
        // Continue the beds through connecting ledges. Flat ground and
        // mapped built cover still retain their surface finish.
        float lsLedgeRock = 0.83 * lsScarpLand * lsUpperScarp * (1.0 - smoothstep(0.58, 0.96, lsCliffUp));
        float lsScarpRock = max(lsBareScarp, lsLedgeRock);
        lsCliffWeight = max(lsCliffFinish.x, lsScarpRock);
        lsCliffWrap = lsBareScarp * lsUpperScarp *
          (1.0 - smoothstep(0.18, 0.64, lsCliffUp));
        bool soil = lsCliffFinish.y > 0.0 && lsCliffWeight < 1.0;
        bool rock = lsCliffWeight > 0.0;
        float beds = rock ? max(lsScarpRock,
          lsVolcanicBedding(lsCliffUp, vLsCliff.y, 1.0 - lsCliffCoverWeights.a)) : 0.0;
        bool lapilli = rock && beds < 1.0, strata = rock && beds > 0.0;
        vec4 grain = lsVolcanicGrain(lsCliffPosition, lsCliffDx, lsCliffDy, lsCliffFace * lsCliffFace,
          bvec4(soil, lapilli, strata, strata));
        if (soil) {
          vec3 understory = lsVolcanicUnderstory(lsCliffPosition, lsCliffDx, lsCliffDy, grain.x, lsCliffCoverWeights.r);
          diffuseColor.rgb = mix(diffuseColor.rgb, understory, lsCliffFinish.y);
          roughnessFactor = mix(roughnessFactor, 0.88, lsCliffFinish.y);
        }
        if (rock) {
          float up = max(0.0, lsCliffNormal.y);
          vec3 lsCliffRock = vec3(0.0);
          if (lapilli) lsCliffRock = lsVolcanicSlope(lsCliffPosition, lsCliffDx, lsCliffDy, grain.y, lsCliffCoverWeights.r);
          if (strata) lsCliffRock = mix(lsCliffRock,
            lsVolcanicAlbedo(lsCliffPosition, lsCliffDx, lsCliffDy, grain.zw,
              mix(up, lsCliffUp, lsHighScarp), lsHighScarp), beds);
          diffuseColor.rgb = mix(diffuseColor.rgb, lsCliffRock, lsCliffWeight);
          roughnessFactor = mix(roughnessFactor, 0.94, lsCliffWeight);
        }
        }`)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        // The rough basalt faces contain sun-facing ledges below DEM
        // resolution. Widen their diffuse response through the upper shoulder.
        if (lsCliffWrap > 0.0) {
          normal = normalize(normal + mat3(viewMatrix) * vec3(0.0, 0.46, 0.14) * lsCliffWrap);
        }`);
}

/** Finish the continuous terrain draw. The caller owns the optional cover texture. */
export function applyVolcanicTerrainFinish(material, tile, cover) {
  const uniforms = material.terrainEffects?.volcanic ?? volcanicTerrainUniforms();
  uniforms.lsVolcanicEnabled.value = 1;
  uniforms.lsVolcanicMarine.value = Number(tile.zone === ZONE.MADEIRA);
  uniforms.lsAzoresSea.value = Number(Boolean(cover?.marine));
  uniforms.lsCliffOrigin.value = [tile.originX, -tile.originY];
  uniforms.lsCliffCover.value = cover?.texture ?? null;
  uniforms.lsCliffCoverSize.value = [tile.size, cover?.side ?? 0];
  if (material.terrainEffects) return;
  const previous = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = function (shader, renderer) {
    previous.call(this, shader, renderer);
    patchVolcanicTerrain(shader, uniforms);
  };
  material.customProgramCacheKey = () => `${key}/landscape-volcanic-terrain`;
  material.needsUpdate = true;
}

const ESPICHEL_COLOR = /* glsl */ `
float lsEspichelWeight(vec3 p) {
  vec2 location = (p.xz - vec2(${espichel[0]}.0, ${-espichel[1]}.0)) / vec2(1700.0, 2600.0);
  return 1.0 - smoothstep(0.73, 1.05, max(abs(location.x), abs(location.y)));
}
float lsEspichelTone(vec3 p, vec3 dx, vec3 dy) {
  vec3 face = cross(dx, dy);
  vec3 weights = face * face / max(dot(face, face), 1e-10);
  vec3 span = abs(dx) + abs(dy);
  vec3 footprint = max(span.yzx, span.zxy);
  vec3 broad = vec3(lsCliffNoise(p.zy * 0.12 + 19.0), lsCliffNoise(p.xz * 0.12 + 43.0), lsCliffNoise(p.xy * 0.12 + 71.0));
  vec3 grain = vec3(lsCliffNoise(p.zy * 1.2 + 57.0), lsCliffNoise(p.xz * 1.2 + 35.0), lsCliffNoise(p.xy * 1.2 + 81.0));
  broad = (broad - 0.5) * (1.0 - smoothstep(0.36, 1.05, footprint * 0.12));
  grain = (grain - 0.5) * (1.0 - smoothstep(0.36, 1.05, footprint * 1.2));
  // Keep the northerly dip on short, interrupted outcrops.
  vec3 dip = vec3(0.032, 0.22, -0.29);
  vec2 bed = vec2(dot(p, vec3(0.056, -0.01, 0.019)), dot(p, dip));
  vec2 warp = vec2(lsCliffNoise(p.xz * 0.037), lsCliffNoise(p.xz * 0.029 + 31.0)) - 0.5;
  float bedWidth = abs(dot(dx, dip)) + abs(dot(dy, dip)) + 0.09 * max(span.x, span.z);
  float bedding = (lsCliffNoise(bed + 13.0 + warp) - 0.5) * (1.0 - smoothstep(0.36, 1.05, bedWidth));
  return 0.82 + dot(weights, broad * 0.39 + grain * 0.12) + 0.15 * bedding;
}
`;

// Rock packages broad enough to survive a 500 m view. Coordinates are
// zone metres, so the folded hinges and solution pipes cross tile edges.
// Alter hue as well as value. The existing filtered grain supplies close detail.
function outcrop(rock) {
  const { CALCARENITE, LIMESTONE, MARL, SCHIST } = CLIFF_ROCK;
  const fold = rock === SCHIST;
  const beds = fold ? `
    float along = .036 * p.x - .069 * p.z;
    float height = p.y + 9.0 * sin(along) + 3.0 * sin(1.81 * along + .3);
    vec2 bedding = vec2(.021 * p.x + .042 * p.z, height * .32);` : `
    float height = p.y + 1.8 * (province - .5);
    vec2 bedding = vec2(.031 * p.x + .027 * p.z, height * ${rock === MARL ? '.20' : '.125'}
      + dot(p.xz, vec2(.013, -.008)));`;
  const pigment = rock === CALCARENITE ? `
    // Ochre infill and pale capstone, interrupted by vertical solution pipes.
    float pipes = smoothstep(.54, .87, fracture + .18 * (province - .5));
    vec3 stone = mix(vec3(.86,.48,.30), vec3(1.13,1.31,1.84), ledge);
    stone *= mix(vec3(1.0), vec3(.57,.41,.29), pipes * (1.0 - .66 * ledge));
    // Cavity occlusion follows the same joint field as the surveyed cut.
    float joint = sin(p.x * .59 - p.z * .41 + .5 * sin(p.y * .14 - p.z * .21));
    float pocket = smoothstep(.19, .93, joint + .35 * block) *
      (1.0 - smoothstep(2.0, 7.5, abs(p.y - 5.2 - 2.7 * province)));
    stone *= 1.0 - .61 * pocket * (1.0 - smoothstep(.0,.44,normal.y));` :
    fold ? `
    vec3 stone = mix(vec3(.52,.61,.77), vec3(1.60,1.46,1.20), ledge);
    stone *= mix(vec3(1.0), vec3(1.24,.89,.67), smoothstep(.57,.80,province));` :
    rock === LIMESTONE ? `
    // Cooler broken white shelves on the Setúbal peninsula, warmer at Sagres.
    float south = smoothstep(245000.0, 285000.0, p.z);
    vec3 stone = mix(vec3(.76,.71,.67), vec3(1.22,1.26,1.31), ledge);
    vec3 dolomite = mix(vec3(.69,.69,.66), vec3(1.03,.82,.59),
      smoothstep(.20,.75,province + .18 * block));
    stone *= mix(vec3(1.05,1.06,1.08), dolomite, south);` : `
    vec3 stone = mix(vec3(.67,.61,.59), vec3(1.17,1.25,1.34), ledge);`;
  return `
  // A shelf lip, shadowed joint and alternating hard and soft beds.
  // Never differentiate fract() itself. A subpixel contact fades towards
  // the mean rock colour rather than flickering at grazing angles.
  float lsBedLight(float height, float block, float fracture) {
    // A monotone depth warp compresses thin sets between massive units.
    // Neighbouring blocks slip across a short fracture zone.
    float slip = smoothstep(.47, .59, fracture);
    float h0 = height + .74 * slip + .35 * block;
    float q = h0 / 2.65 + .31 * sin(h0 * .73 + block) + .28 * sin(h0 * .39);
    float span = max(.009, fwidth(q) * .54);
    float h = fract(q);
    float contact = min(h, 1.0 - h);
    float mortar = lsCliffNoise(vec2(floor(q + .5), 17.0));
    float layer = lsCliffNoise(vec2(floor(q), 43.0));
    float width = .014 + .078 * mortar;
    float joint = 1.0 - smoothstep(width * .36, width + span, contact);
    float lip = 1.0 - smoothstep(.015, .062 + span, abs(h - width - .046));
    // Lose the contact and its colour step together where a bed pinches out.
    float exposure = smoothstep(.12,.64,mortar + .85 * block + .46 * (fracture - .5));
    float contrast = 1.0 - smoothstep(.09,.37,span);
    return 1.0 + contrast * exposure * (.46 * (layer - .5) + .22 * lip - .31 * joint);
  }
  vec3 lsOutcrop(vec3 p, vec3 normal) {
    float province = lsCliffNoise(p.xz * .021);
    float fracture = .5 + lsCliffLayer(vec2(dot(p.xz,vec2(.153,-.118)), p.y * .042 + province), false);
    ${beds}
    // Short oblique joint runs truncate long continuous bands.
    vec2 jointPlane = vec2(dot(p.xz,vec2(.078,.114)) + .061 * p.y,
      dot(p.xz,vec2(.047,-.093)) - .196 * p.y);
    float block = lsCliffLayer(jointPlane, false);
    float rockMass = lsCliffLayer(bedding + vec2(province,.66 * fracture + .36 * block), false);
    float ledge = smoothstep(-.23,.25,rockMass + .21 * (province - .5) + .24 * block);
    ${pigment}
    float datum = ${fold ? 'height' : 'p.y + .012 * p.x - .009 * p.z'};
    // Cross-cutting vertical joints interrupt the ledges on massive walls.
    float split = smoothstep(.71,.91,fracture + .24 * block);
    stone *= 1.0 - .34 * split * (1.0 - ledge * .51);
    float light = lsBedLight(datum + .28 * (fracture - .5), block, fracture);
    stone *= mix(light, 1.0, smoothstep(.48,.82,abs(normal.y)));
    // Dark return beneath an overhang and rubble on the foot slope.
    float sill = smoothstep(.16, .69, normal.y);
    float base = 1.0 - smoothstep(1.2, 4.1 + 2.6 * province, p.y);
    float rubble = sill * smoothstep(.27,.75,fracture) * smoothstep(1.3,3.8,p.y)
      * (1.0 - smoothstep(5.0,14.0,p.y));
    stone *= (1.0 - .36 * base - .32 * smoothstep(.08,.58,-normal.y)) *
      (1.0 + .28 * block - .19 * smoothstep(.26,.46,-block));
    stone = mix(stone, vec3(1.22,1.12,.98), .82 * rubble);
    float growth = smoothstep(6.0,13.0,p.y) * smoothstep(.29,.64,normal.y)
      * smoothstep(.28,.65,province + .28 * (fracture - .5));
    return mix(stone, vec3(.29,.49,.18), .86 * growth);
  }`;
}

// Match vicentinaFabric() so the colour contacts follow the same folds as
// the geometric offsets. Projected width filtering drops the finest seams
// at glancing angles and avoids striped distance aliasing.
function vicentinaFinish(rock) {
  if (rock!==CLIFF_ROCK.SCHIST && rock!==CLIFF_ROCK.LIMESTONE) return '';
  const domain = rock===CLIFF_ROCK.SCHIST ? `
    return smoothstep(48000.,50000.,-p.x)*smoothstep(193000.,195000.,p.z)*
      (1.-smoothstep(289000.,291000.,p.z));` : `
    return lsVicentinaCape(p); `;
  return /* glsl */ `
  float lsVicentinaCape(vec3 p) {
    float westOfTurn = 293630.-p.z-.46*(p.x+76635.);
    return smoothstep(76440.,76610.,-p.x)*smoothstep(292550.,292890.,p.z)*
      smoothstep(0.,125.,westOfTurn);
  }
  float lsVicentinaWeight(vec3 p) {${domain}}
  vec3 lsVicentinaTones(vec3 p, float tide) {
    vec2 local = vec2(p.x+70000.,264000.-p.z);
    vec2 capeLocal = vec2(p.x+76640.,293340.-p.z);
    float cape = lsVicentinaCape(p);
    float along = dot(local,vec2(.54,.842)) + cape*dot(capeLocal,vec2(.25,-1.452));
    float crossfold = dot(local,vec2(.842,-.54)) + cape*dot(capeLocal,vec2(-.232,1.33));
    float fold = .079*along+.016*crossfold;
    float fan = .043*crossfold-.022*along;
    float fracture = .14*along+.21*crossfold-.048*p.y;
    float breaks = .74*along-.67*crossfold-.13*p.y+.61*sin(.62*fracture+.074*p.y);
    float slip = .75*tanh(3.*sin(fracture))+.84*tanh(2.4*sin(breaks));
    vec2 hingeLocal = vec2(p.x+59524.,247795.-p.z);
    float hinge = 1.-smoothstep(42.,112.,length(hingeLocal*vec2(.78,1.)));
    float limb = dot(hingeLocal,vec2(.20,-1.));
    float turn = 38.*tanh(limb/38.);
    float trace = p.y+.33*along+10.*sin(fold+.7*sin(fan)+.024*p.y)+
      6.8*sin(1.71*fold-.42*fan-.012*p.y)+slip+hinge*(2.77*turn+2.4*sin(.15*turn));
    float datum = 23.+.33*(.54*10476.+.842*16205.);
    float contact = .308*trace-.207*hinge*(trace-datum);
    float bed = contact+.127*sin(1.72*contact)+
      .066*cos(3.70*contact)+.13*sin(.71*fan+.16*trace);
    float width = fwidth(bed);
    float compression = max(abs(dFdx(bed))/max(length(dFdx(p)),.01),
      abs(dFdy(bed))/max(length(dFdy(p)),.01));
    float visibleBeds = 1.-smoothstep(.72,1.32,compression);
    float inBed = fract(bed);
    float weather = lsCliffNoise(vec2(along*.078,bed*.129));
    float vein = lsCliffNoise(vec2(along*.23,trace*.54));
    float joint = .037 + .081*lsCliffNoise(vec2(floor(bed)*.17,along*.059));
    float seam = (1.-smoothstep(.018,joint+width*.15,abs(inBed-.044-.065*weather)))*
      (1.-smoothstep(.19,.62,width))*smoothstep(.45,.74,weather+.15*vein)*visibleBeds;
    float flank = smoothstep(.15,.43,inBed)*(1.-smoothstep(.63,.98,inBed))*visibleBeds;
    float stepLight = mix(weather,lsCliffNoise(vec2(floor(bed)*.131,fan*.46)),visibleBeds);
    float stain = lsCliffNoise(vec2(along*.049 + inBed*.13,trace*.114));
    float splits = max(smoothstep(.73,.96,cos(fracture+.22*vein)),
      .89*smoothstep(.77,.98,cos(breaks+.34*vein)))*smoothstep(.19,.68,stain+.24*flank);
    vec3 slate = mix(vec3(.103,.090,.079),vec3(.236,.214,.187),stepLight);
    vec3 rust = vec3(.225,.106,.043);
    vec3 olive = vec3(.105,.115,.065);
    slate = mix(slate,rust,.55*smoothstep(.56,.88,stain + .15*vein));
    slate = mix(slate,olive,.49*smoothstep(.46,.79,vein-.45*stain + .27));
    float wet = 1.-smoothstep(tide+.35,tide+4.0+.95*stain,p.y);
    float cutLight = (1.-.22*seam-.32*splits) * (.88+.23*flank+.24*weather);
    return slate*cutLight*(1.-.61*wet);
  }`;
}

// Joint phases match jointedCapeField(). Bed tones use three scales and
// independent changes of thickness, with filtered transitions in place
// of dark tracings on each contact.
function jointedCapeFinish(rock) {
  if (rock!==CLIFF_ROCK.SCHIST && rock!==CLIFF_ROCK.LIMESTONE) return '';
  const cape=rock===CLIFF_ROCK.LIMESTONE;
  const along=cape ? 'vec2(.64,-.768)' : 'vec2(.20,-.98)';
  const across=cape ? 'vec2(.768,.64)' : 'vec2(.98,.20)';
  const scope=cape ? 'lsVicentinaCape(p)' : '1.-smoothstep(162.,299.,length(vec2(.83*(p.x+59524.),247795.-p.z)))';
  const position=cape ? 'vec2(p.x+76640.,293340.-p.z)' : 'vec2(p.x+59524.,247795.-p.z)';
  return /* glsl */ `
  float lsJointedCapeWeight(vec3 p) { return ${scope}; }
  float lsStratumHash(float index) {
    float x=mod(index,251.);
    return mod(37.*x*x+91.*x+17.,251.)/251.;
  }
  float lsSlabTone(float q, float scale, float seed) {
    float cell=floor(q/scale);
    float local=q-cell*scale;
    float id=cell+seed;
    float filterWidth=min(.42*scale,max(.037,fwidth(q)));
    float left=lsStratumHash(id*2.);
    float right=scale>.4 && lsStratumHash(id+43.)>.33 ? lsStratumHash(id*2.+1.) : left;
    float split=mix(.20,scale-.20,lsStratumHash(id+27.));
    float bed=mix(left,right,smoothstep(split-filterWidth,split+filterWidth,local));
    float start=smoothstep(0.,filterWidth*1.35,local);
    float end=smoothstep(scale-filterWidth*1.35,scale,local);
    float previous=id-1.;
    bool divided=scale>.4 && lsStratumHash(previous+43.)>.33;
    float previousRight=lsStratumHash(previous*2.+(divided ? 1. : 0.));
    bed=mix(.5*(previousRight+left),bed,start);
    bed=mix(bed,.5*(right+lsStratumHash((id+1.)*2.)),end);
    return mix(bed,.5,smoothstep(.35,.88,fwidth(q)/scale));
  }
  vec3 lsJointedCapeTones(vec3 p, float tide) {
    vec2 local=${position};
    float along=dot(local,${along}), across=dot(local,${across});
    float axis=along+.13*p.y+1.05*sin(.096*across+.094*p.y);
    float section=floor(axis/24.);
    float phase=fract(axis/24.);
    float count=3.+floor(lsStratumHash(section+41.)*4.);
    float f=(phase+.58*(lsStratumHash(section+10.)-.5)*phase*(1.-phase))*count;
    float facet=floor(f), slab=section*8.+facet, joint=fract(f);
    float slabDirection=lsStratumHash(slab+14.);
    float dip=mix(-1.06,1.23,slabDirection);
    float strike=mix(-.51,.59,lsStratumHash(slab+58.));
    float softFold=lsCliffNoise(vec2(along*.053,across*.058+p.y*.021));
    float q=.78*p.y+dip*(joint-.5)*(24./count)+strike*across+
      4.1*(softFold-.5)+.73*sin(.39*along+.165*p.y+slabDirection*2.1);
    float blocks=lsSlabTone(q,${JOINTED_BEDDING_SCALES[0].toFixed(2)},slab+42.);
    float flakes=lsSlabTone(q+.22*along,${JOINTED_BEDDING_SCALES[1].toFixed(2)},slab+119.);
    float leaves=lsSlabTone(q+.15*across+.09*along,${JOINTED_BEDDING_SCALES[2].toFixed(2)},slab+190.);
    float pore=lsCliffNoise(vec2(along*.49+across*.23,p.y*.82));
    float grain=lsCliffNoise(vec2(along*.14+.06*across,p.y*.29+.031*along));
    float tone=.77+.34*blocks+.12*flakes+.048*leaves+.20*(grain-.5)+.10*(pore-.5);
    float edge=min(joint,1.-joint);
    float jointMark=(1.-smoothstep(.006,.069+fwidth(joint)*.18,edge))*
      smoothstep(.39,.73,lsCliffNoise(vec2(section+facet*.21,p.y*.28)));
    tone*=1.-.19*jointMark;
    vec3 slate=mix(vec3(.103,.090,.076),vec3(.210,.195,.170),
      .20*lsStratumHash(slab+92.)+.45*softFold+.35*grain);
    // Iron washes down the fault walls and broadens at the lower end.
    float leak=mix(6.,${cape ? '51.' : '36.'},lsStratumHash(slab+21.))-p.y;
    float run=mix(4.,12.,lsStratumHash(slab+115.));
    float trickle=smoothstep(-.5,1.1,leak)*(1.-smoothstep(run*.56,run,leak));
    float runoff=smoothstep(.31,.77,lsCliffNoise(vec2(.17*along+.23*pore,.15*leak)));
    float iron=(1.-smoothstep(.031,.29+.15*grain,edge+.07*(pore-.5)))*runoff*
      trickle*smoothstep(.36,.79,lsStratumHash(slab+18.));
    vec3 oxide=mix(vec3(.181,.122,.084),vec3(.215,.096,.047),pore*.54+trickle*.46);
    slate=mix(slate,oxide,.61*iron);
    float broken=lsCliffNoise(vec2(p.y*.58,along*.51));
    float fissure=.21*along+.08*across-.21*p.y+.22*broken+.13*grain;
    float quartz=(1.-smoothstep(.007,.029+fwidth(fissure)*.20,abs(fract(fissure)-.46)))*
      step(.87,lsStratumHash(floor(fissure)+slab+34.))*smoothstep(.41,.79,grain+.25*pore);
    slate=mix(slate,vec3(.35,.332,.274),.45*quartz);
    float crown=smoothstep(${cape ? '22.,56.' : '11.,35.'},p.y);
    float lichens=smoothstep(.32,.77,.57*softFold+.35*pore+
      .32*lsCliffNoise(vec2(.36*along,.41*p.y)));
    slate=mix(slate,vec3(.170,.177,.116),.69*crown*lichens);
    slate=mix(slate,vec3(.205,.198,.168),.17*crown);
    float wet=1.-smoothstep(tide+.40,tide+3.8+.95*softFold,p.y);
    return slate*tone*(1.-.62*wet);
  }`;
}

export function createCliffMaterial(ctx, rock) {
  const { THREE } = ctx;
  const volcanic = rock === CLIFF_ROCK.BASALT, limestone = rock === CLIFF_ROCK.LIMESTONE;
  const material = new THREE.MeshStandardMaterial({
    name: 'landscape.cliff.' + names[rock], color: colors[rock], roughness: 0.94,
    vertexColors: !volcanic, side: THREE.DoubleSide,
  });
  const layers = cliffToneLayers(rock).map(({ u, v, strength, fissure }, i) =>
    `tone += (${strength}) * lsCliffLayer(vec2(dot(p, ${vec(u)}), dot(p, ${vec(v)})) + ${(37.5 * i).toFixed(1)}, ${Boolean(fissure)});`);
  const baseTone = rock === CLIFF_ROCK.CALCARENITE ? 0.74 : 0.82;
  const weathered = rock !== CLIFF_ROCK.GRANITE && !volcanic;
  const varying = volcanic ? CLIFF_VARYINGS :
    weathered ? CLIFF_VARYINGS + '\nvarying float vLsCliffView;' : 'varying vec3 vLsCliff;';
  const bedTone = limestone ? `
        float espichel = lsEspichelWeight(p);
        vec3 dx = dFdx(p), dy = dFdy(p);
        if (espichel > 0.0) tone = mix(tone, lsEspichelTone(p, dx, dy), espichel);
  ` : '';
  const vicentina = vicentinaFinish(rock);
  const jointedCape = jointedCapeFinish(rock);
  const finish = weathered ? `
    float lsSurface = floor(vColor.r / ${TIDAL_COLOR_STEP.toFixed(1)});
    bool lsPool = lsSurface == 2.0;
    {
    vec2 p = vLsCliff.xz;
    float h = vLsCliff.y;
    if (lsSurface > 0.0) {
      diffuseColor.r *= 1.0 - lsSurface * ${TIDAL_COLOR_STEP.toFixed(1)} / vColor.r;
      float coarse = lsCliffNoise(p * .31);
      float grain = lsCliffNoise(p * 3.8);
      float shore = smoothstep(-.40, .78, h-lsWaterLevel + .25*(coarse-.5));
      diffuseColor.rgb *= (.68 + .46*shore) * (.79 + .29*coarse + .11*grain);
      float algae = (1.0-smoothstep(.15,.43,abs(h+.56+.22*coarse))) *
        smoothstep(.34,.72,.72*grain+.36*coarse);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.115,.151,.048), .77*algae);
      float spots = smoothstep(.76,.91,lsCliffNoise(p*10.0+h*3.0));
      spots *= (1.0-smoothstep(.047,.16,length(fwidth(p)))) *
        smoothstep(-.58,-.26,h) * (1.0-smoothstep(.25,1.30,h));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.76,.73,.60), .68*spots);
      if (lsPool) {
        // A grazing-angle sky tint and small ripples approximate the
        // reflection without another texture or a planar reflection pass.
        float fresnel = pow(1.0-clamp(vLsCliffView,0.0,1.0),3.0);
        float glint = smoothstep(.44,.82,lsCliffNoise(p*vec2(1.8,9.3)+.21*lsWashTime));
        vec3 reflected = mix(vec3(.045,.085,.092),vec3(.34,.49,.59),fresnel*(.53+.27*glint));
        diffuseColor.rgb = mix(diffuseColor.rgb*.28,reflected,.87);
      }
    } else {
      diffuseColor.rgb *= lsCliffTone(vLsCliff);
      vec3 cliffNormal = normalize(vLsCliffNormal);
      diffuseColor.rgb *= lsOutcrop(vLsCliff, cliffNormal);
      ${vicentina ? `float face = 1.-smoothstep(.54,.91,cliffNormal.y);
        float folded = lsVicentinaWeight(vLsCliff)*face;
        float jointed = lsJointedCapeWeight(vLsCliff);
        if (folded > 0.0) {
          vec3 rockTone = jointed >= .999 ? lsJointedCapeTones(vLsCliff,lsWaterLevel) :
            lsVicentinaTones(vLsCliff,lsWaterLevel);
          if (jointed > 0.0 && jointed < .999)
            rockTone = mix(rockTone,lsJointedCapeTones(vLsCliff,lsWaterLevel),jointed);
          diffuseColor.rgb = mix(diffuseColor.rgb,rockTone,.91*folded);
        }` : ''}
    }
    // Broad gaps between travelling groups and fine foam within each group.
    // The line tracks the intersection of the swell and the surface.
    if (!lsPool && vLsCliff.z > 194000.0 && h < .50 && h > -1.23) {
      float wash = clamp(lsSwell*.14, .12, .46);
      float group = lsCliffNoise(p*.23-lsWashTime*.19);
      float pulse = sin(dot(p,vec2(.31,.52))-1.58*lsWashTime + 2.7*group);
      float froth = lsCliffNoise(p*5.7-lsWashTime*.25);
      float edge = h - lsWaterLevel - wash*(.6*pulse+.26*group);
      float spread = .068 + .062 * step(.5,lsSurface);
      float runup = 1.0 - smoothstep(.025,spread,abs(edge-.054+.049*(froth-.5)));
      float lace = smoothstep(.36,.61,group)*smoothstep(.22,.62,froth+.15*pulse);
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.89,.93,.87),(.46+.49*step(.5,lsSurface))*runup * lace);
    }
    }` : '\ndiffuseColor.rgb *= lsCliffTone(vLsCliff);';
  material.onBeforeCompile = shader => {
    if (weathered) {
      const ocean = ctx.services?.ocean?.coastalUniforms;
      shader.uniforms ??= {};
      shader.uniforms.lsWaterLevel = ocean?.oTide ?? {value:0};
      shader.uniforms.lsWashTime = ocean?.oTime ?? {value:0};
      shader.uniforms.lsSwell = ocean?.oSwell ?? {value:2};
    }
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + varying)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLsCliff = vec3(uv.x, position.y, uv.y);' +
        (volcanic || weathered ? '\nvLsCliffNormal = normal;' : ''));
    if (weathered) {
      shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        vLsCliffView = (cameraPosition.y-(modelMatrix*vec4(transformed,1.0)).y) / max(length(mvPosition.xyz),.001);`);
    }
    if (volcanic) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
        ${varying}
        ${CLIFF_NOISE}
        ${CLIFF_LAYER}
        ${volcanicColor(false)}`).replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        vec3 lsCliffDx = dFdx(vLsCliff), lsCliffDy = dFdy(vLsCliff);
        vec3 lsCliffFace = cross(lsCliffDx, lsCliffDy);
        lsCliffFace /= max(length(lsCliffFace), 1e-10);
        diffuseColor.rgb = lsVolcanicAlbedo(vLsCliff, lsCliffDx, lsCliffDy, lsCliffFace,
          max(0.0, normalize(vLsCliffNormal).y), 0.0);`);
      return;
    }
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', /* glsl */ `
      #include <common>
      ${varying}
      ${CLIFF_NOISE}
      ${CLIFF_LAYER}
      ${limestone ? ESPICHEL_COLOR : ''}
      ${weathered ? 'uniform float lsWaterLevel, lsWashTime, lsSwell;' + outcrop(rock) + vicentina + jointedCape : ''}
      float lsCliffTone(vec3 p) {
        float tone = ${baseTone};
        ${layers.join('\n        ')}
        ${bedTone}
        return tone;
      }
    `).replace('#include <color_fragment>', '#include <color_fragment>' + finish);
    if (weathered) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nif (lsPool) roughnessFactor = .19;');
    }
  };
  material.customProgramCacheKey = () => material.name;
  ctx.services?.sky?.patchMaterial?.(material);
  return material;
}
