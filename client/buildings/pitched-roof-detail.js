import { BF, ROOF, STYLE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { nearRoofPlan } from './near-roofs.js';
import { containsPoint } from './polygon.js';

const southern = new Set([STYLE.LISBOA_BAIXA_CHIADO, STYLE.LISBOA_ALFAMA_MOURARIA,
  STYLE.LISBOA_BAIRRO_ALTO, STYLE.BELEM, STYLE.ALENTEJO_WHITE, STYLE.EVORA_HISTORIC, STYLE.ALGARVE]);
const north = new Set([STYLE.PORTO_HISTORIC, STYLE.MINHO_GRANITE, STYLE.TRAS_OS_MONTES,
  STYLE.BEIRA_GRANITE, STYLE.BEIRA_SCHIST, STYLE.AZORES]);
const modern = new Set([STYLE.LISBOA_AVENIDAS, STYLE.LISBOA_MODERN, STYLE.PORTO_MODERN,
  STYLE.SUBURBAN_GENERIC, STYLE.MADEIRA, STYLE.AZORES]);
const shapes = new Set([ROOF.GABLED, ROOF.HIPPED, ROOF.HALF_HIPPED, ROOF.PYRAMIDAL,
  ROOF.SKILLION, ROOF.MANSARD, ROOF.GAMBREL]);
const service = new Set([STYLE.LISBOA_BAIXA_CHIADO, STYLE.LISBOA_ALFAMA_MOURARIA,
  STYLE.LISBOA_BAIRRO_ALTO, STYLE.PORTO_HISTORIC]);
// BF.HISTORIC also identifies ordinary old townhouse typology. Explicit
// protected sites and monuments are guarded separately from that style flag.
const protectedFlags = BF.LANDMARK | BF.PART | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND;
export const PITCHED_CERAMIC = 41000;
export const PITCHED_CERAMIC_END = PITCHED_CERAMIC + 1024;
// Ridge, hip and eave caps and dormer roofs of a ceramic roof carry the host
// code shifted into this range, so they take the same clay grade as the field.
export const PITCHED_CERAMIC_TRIM = PITCHED_CERAMIC_END + 1024;
export const PITCHED_CERAMIC_TRIM_END = PITCHED_CERAMIC_TRIM + 1024;

// Switch: `globalThis.PORTUGAL_ROOF_CAP_TONE = 0` leaves cap vertices without
// a finish code, as before. Only the finish attribute changes, never geometry.
export function ceramicCapTone(quality) {
  return detailPitchedRoof(quality) && globalThis.PORTUGAL_ROOF_CAP_TONE !== 0;
}

export function ceramicTrimCode(code) {
  return code >= PITCHED_CERAMIC && code < PITCHED_CERAMIC_END
    ? PITCHED_CERAMIC_TRIM + ((code - PITCHED_CERAMIC) & ~2) : 0;
}

export function detailPitchedRoof(quality) {
  return quality === 'high' || quality === 'ultra';
}

export function ceramicRoofCode(building, geometry, surface, explicitColor, slate, fibre, thatch) {
  const { finish, pitch, roofShape } = geometry;
  const tags = building.tags;
  if (!pitch?.heightAt || !shapes.has(roofShape) || slate || fibre || thatch || finish.utility ||
      geometry.roofOnly || geometry.min > .02 || explicitColor !== undefined ||
      building.landmark || building.flags & protectedFlags || building.heritage ||
      tags?.wikidata || tags?.historic && tags.historic !== 'no' || tags?.heritage && tags.heritage !== 'no') return 0;
  const covering = String(tags?.['roof:material'] ?? '').toLowerCase();
  if (covering && !['tile','tiles','roof_tiles','clay','clay_tiles','ceramic','terracotta'].includes(covering)) return 0;
  // Established historic cores keep barrel tiles even where modern Portland-style
  // interlocking clay is also common in the surrounding municipality.
  const marselha = surface.marselha || !surface.canal && modern.has(finish.style);
  // The compact finish word reserves its top bit for the historic terracotta
  // treatment. Keep six stable seed bits underneath it, plus the two slope
  // flags and the existing tile-family bit.
  const seed = hash32(building.id ?? finish.rawSeed, 0x726f6f66) & 63;
  const damp = north.has(finish.style);
  const historicCore = finish.style === STYLE.LISBOA_BAIXA_CHIADO ||
    finish.style === STYLE.LISBOA_ALFAMA_MOURARIA || finish.style === STYLE.LISBOA_BAIRRO_ALTO ||
    finish.style === STYLE.PORTO_HISTORIC;
  return PITCHED_CERAMIC + (historicCore ? 512 : 0) + seed * 8 + (damp ? 4 : 0) + (marselha ? 1 : 0);
}

export function pitchedDetailPlan(building, geometry, finishCode, compact, hiddenEdge) {
  const { finish, pitch, roofShape, ring, holes } = geometry;
  if (!finishCode) return;
  const plan = nearRoofPlan(building, geometry);
  if (!plan) return;
  const courses = southern.has(finish.style) ? 2 + Number(finish.rawSeed % 4 === 0) : 1;
  const seed = hash32(building.id ?? finish.rawSeed, 0x74696c65);
  const stride = compact ? .56 : .39;
  const edges = plan.edges.filter(edge => !hiddenEdge?.(edge)).map(edge => ({
    ...edge, count: Math.max(1, Math.ceil(edge.length / stride)),
  }));
  const seams = plan.seams.map(seam => {
    const length = Math.hypot(seam.b[0] - seam.a[0], seam.b[1] - seam.a[1], seam.b[2] - seam.a[2]);
    return { ...seam, count: Math.ceil(length / stride) };
  });
  const segments = seams.reduce((n, seam) => n + seam.count, 0);
  const noses = edges.reduce((n, edge) => n + edge.count, 0);
  // Cap the whole roof consistently. A single measured roof can trace an
  // entire attached row of houses, rather than one ordinary roof.
  const cost = segments * 4 + edges.length * courses * 10 + noses * (compact ? 0 : 4);
  if (cost > 1200) return;
  const fixture = service.has(finish.style) && (seed & 31) < (roofShape === ROOF.MANSARD ? 20 : 6)
    ? 'dormer' : geometry.area >= 45 && ((seed >>> 8) & 15) < 3 ? 'skylight' : null;
  return { courses, edges, seams, pitch, ring, holes, fixture, seed, cost, compact, code: finishCode };
}

function clayTone(color, shift) {
  return ((Math.min(255, Math.max(0, (color >> 16) + shift))) << 16) |
    ((Math.min(255, Math.max(0, ((color >> 8) & 255) + shift))) << 8) |
    Math.min(255, Math.max(0, (color & 255) + shift));
}

export function placePitchedFixture(plan, existing = []) {
  const { fixture, edges, pitch, ring, holes } = plan;
  if (!fixture) return;
  const reach = fixture === 'dormer' ? .74 : .52;
  const source = edges.slice().sort((a, b) => b.length - a.length);
  for (const edge of source.slice(0, 3)) {
    const { x, y, ux, uy, length } = edge;
    if (length < reach * 4) continue;
    const phase = ((plan.seed >>> 4) & 7) * .036;
    for (const part of [phase, phase - .24, phase + .24]) {
      const depth = fixture === 'dormer' ? 1.48 : 1.23;
      const fx = x + ux * length * part - uy * depth, fy = y + uy * length * part + ux * depth;
      if (existing.some(site => Math.hypot(site.x - fx, site.y - fy) < site.margin + reach)) continue;
      const at = (u,v) => [fx + ux*u - uy*v, fy + uy*u + ux*v];
      const seats = [at(-reach,-reach), at(reach,-reach), at(reach,reach), at(-reach,reach)];
      if (seats.some(([px,py]) => !containsPoint(ring,px,py) || holes.some(hole=>containsPoint(hole,px,py)))) continue;
      const levels = seats.map(pitch.heightAt);
      if (!levels.every(Number.isFinite) || Math.abs(levels[0] + levels[2] - levels[1] - levels[3]) > .05 ||
          Math.max(...levels) - Math.min(...levels) > 1.45) continue;
      return { x: fx, y: fy, ux, uy, kind: fixture };
    }
  }
}

export function emitPitchedDetail(mesh, plan, eave, color, face) {
  for (const { a, b, ux, uy, count } of plan.seams) {
    const at = (t, lateral, raise) => {
      const z = a[2] + t * (b[2] - a[2]);
      const x = a[0] + t * (b[0] - a[0]) + uy * lateral;
      const y = a[1] + t * (b[1] - a[1]) - ux * lateral;
      const seat = lateral ? plan.pitch.heightAt([x,y]) : z;
      return [x, y, (Number.isFinite(seat) ? Math.min(seat, z) : z) + raise];
    };
    for (let n = 0; n < count; n++) {
      const first = n / count, last = (n + 1) / count;
      const lap = n ? .025 / count : 0;
      const tail = Math.max(0, first - lap);
      const root = at(tail, 0, .173), crown = at(last, 0, .132);
      const colorTile = clayTone(color, 14 - (hash32(plan.seed,n,0x72696467) & 27));
      face(mesh, [at(tail,.17,-.017), at(last,.148,-.017), crown, root], colorTile);
      face(mesh, [root, crown, at(last,-.148,-.017), at(tail,-.17,-.017)], colorTile);
    }
  }
  for (const { x, y, ux, uy, length, count } of plan.edges) {
    const at = (along, out, z) => [x + ux * along + uy * out, y + uy * along - ux * out, z];
    const half = length * .5 - .018;
    for (let j = 0; j < plan.courses; j++) {
      const projection = .32 - .052*j;
      const high = eave + .025 - .086*j;
      const low = high - .097;
      const a = at(-half,projection,high), b = at(half,projection,high);
      const c = at(half,projection,low), d = at(-half,projection,low);
      const inner = j ? -.064 : -.105;
      face(mesh, [a,b,at(half,inner,high+.022),at(-half,inner,high+.022)], clayTone(color, 8 - 3*j));
      face(mesh, [d,c,b,a], clayTone(color, -12 - 3*j));
      face(mesh, [at(-half,inner,low),at(half,inner,low),c,d], clayTone(color, -28 - 3*j));
      face(mesh, [d,a,at(-half,inner,high+.022),at(-half,inner,low)], clayTone(color, -9));
      face(mesh, [at(half,inner,low),at(half,inner,high+.022),b,c], clayTone(color, -9));
      if (j || plan.compact) continue;
      for (let n = 0; n < count; n++) {
        const left = -half + 2*half*(n + .13)/count, right = -half + 2*half*(n + .87)/count;
        const mid = (left + right) * .5;
        face(mesh, [at(left,projection,low), at(mid,projection+.029,low+.031),
          at(mid,projection+.030,high+.035), at(left,projection-.093,high+.022)], clayTone(color, 13));
        face(mesh, [at(mid,projection+.029,low+.031), at(right,projection,low),
          at(right,projection-.093,high+.022), at(mid,projection+.030,high+.035)], clayTone(color, 6));
      }
    }
  }
}

export const ceramicTileGLSL = `
bool bldCeramicRoof(float code) {
  return code >= ${PITCHED_CERAMIC}.0 && code < ${PITCHED_CERAMIC_END}.0;
}
bool bldCeramicTrim(float code) {
  return code >= ${PITCHED_CERAMIC_TRIM}.0 && code < ${PITCHED_CERAMIC_TRIM_END}.0;
}
vec2 bldCeramicSpacing(int code) {
  return (code & 1) != 0 ? vec2(.242,.339) : vec2(.201,.373);
}
float bldCeramicGrain(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float bldCeramicNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.0-2.0*f);
  return mix(mix(bldCeramicGrain(i), bldCeramicGrain(i+vec2(1.,0.)), f.x),
    mix(bldCeramicGrain(i+vec2(0.,1.)), bldCeramicGrain(i+vec2(1.,1.)), f.x), f.y);
}
// Close-range tile field for rich pitched roofs. metres: x along the eave,
// y down the fall line (both in metres); footprint: their screen derivatives.
// Canal roofs are columns of round caps over concave channels; each course
// ends in a rounded nose that shades the head of the course below. Marselha
// roofs are flat interlocking tiles with a narrow roll. Every edge is widened
// by the pixel footprint and the whole field fades out (fine -> 0) once a
// tile period falls under a few pixels, where the mip-mapped map takes over.
// tone multiplies the albedo, tilt bends the normal (x across the slope, y
// down it, both as minus the height gradient); the caller blends them over
// the map by fine.
struct BldCanal { float tone; vec2 tilt; float rough; float fine; float dirt; };
BldCanal bldCanalTiles(vec2 metres, vec2 footprint, int code) {
  vec2 period = bldCeramicSpacing(code);
  vec2 px = footprint / period;
  BldCanal o = BldCanal(1.0, vec2(0.0), .86, 0.0, 0.0);
  o.fine = 1.0 - smoothstep(.14, .36, max(px.x, px.y));
  if (o.fine <= 0.0) return o;
  bool marselha = (code & 1) != 0;
  float seed = float((code & 511) >> 3);
  vec2 cell = metres / period;
  float course = floor(cell.y);
  float t = fract(cell.y);
  // Hand-laid columns wander a little from course to course.
  float column0 = floor(cell.x + .5);
  float wander = (bldCeramicGrain(vec2(column0 * 1.37 + seed, course * .71)) - .5) * .07;
  float sx = cell.x + wander;
  float column = floor(sx + .5);
  float s = sx - column;
  float ex = max(px.x * .7, .025), ey = max(px.y * .7, .02);
  float hash = bldCeramicGrain(vec2(column * 3.1 + seed * 5.3, course * 1.9 + 11.0));
  float hash2 = bldCeramicGrain(vec2(column * 7.7 - course * 2.3, seed + 3.0));
  float tone, slopeX, rough;
  if (!marselha) {
    // Caps taper towards the head of the course.
    float w = .27 + .06 * t;
    float a = abs(s) / w;
    float cap = 1.0 - smoothstep(1.0 - ex / w, 1.0 + ex / w, a);
    float q = sqrt(max(1.0 - a * a, .04));
    float capSlope = clamp(-s / (w * q), -1.6, 1.6);
    // The channel is a shallow trough, lowest midway between two caps.
    float d = .5 - abs(s);
    float chSlope = -sign(s) * .55 * d / max(.5 - w, .05);
    slopeX = mix(chSlope * .45, capSlope * .62, cap);
    float crown = 1.0 - a * a;
    float hollow = smoothstep(0.0, max(.5 - w, .05), d);
    // Channels are darker: they hold dirt and sit in the shade of the caps.
    float channel = .60 + .16 * (1.0 - hollow);
    tone = mix(channel, .98 + .10 * crown, cap);
    o.dirt = (1.0 - cap) * (.55 + .45 * hollow);
    rough = mix(.92, .80, cap);
  } else {
    // Flat interlocking tile: a narrow roll on one side, a lap groove on the other.
    float roll = 1.0 - smoothstep(.10 - ex, .10 + ex, abs(s - .28));
    float groove = 1.0 - smoothstep(.035 - ex * .5, .035 + ex, abs(s + .44));
    slopeX = -clamp((s - .28) / .10, -1.0, 1.0) * roll * .5;
    tone = 1.0 + .07 * roll - .38 * groove;
    o.dirt = groove;
    rough = .84;
  }
  // Nose of the course above: a dark band where it shades the head of this
  // course, and a lit rounded lip at the foot of this course.
  // Both bands are narrow, so they give way to their mean over a course
  // before the course itself gets close to the pixel size (no moire).
  float blurY = smoothstep(.07, .22, px.y);
  float shade = mix(1.0 - smoothstep(0.0, .11 + ey, t), .07, blurY);
  float lip = mix(smoothstep(.86 - ey, 1.0, t), .07, blurY);
  tone *= 1.0 - (marselha ? .34 : .46) * shade;
  tone *= 1.0 + .10 * lip;
  float slopeY = (marselha ? .10 : .16) - .9 * lip * lip * (1.0 - blurY);
  slopeX *= 1.0 - smoothstep(.12, .30, px.x);
  // Single tiles fired a little lighter, darker or browner than their neighbours.
  tone *= .90 + .20 * hash;
  // Scaled so the field averages the same as the map it fades into.
  o.tone = tone * (marselha ? 1.05 : 1.16);
  o.tilt = vec2(-slopeX, -slopeY);
  o.rough = rough;
  o.dirt *= o.fine * (.5 + .5 * hash2);
  return o;
}
// fine: weight of the close-range tile field drawn by bldCanalTiles, which
// replaces the single-frequency rib and course of this function. trim: ridge,
// hip and eave caps take the clay grade without any tile pattern.
vec3 bldCeramicTone(vec3 base, vec2 metres, vec2 footprint, int code, vec2 slope, float fine, bool trim) {
  vec2 period = bldCeramicSpacing(code);
  vec2 cell = metres / period;
  vec2 px = footprint / period;
  int seed = (code & 511) >> 3;
  bool historicCore = (code & 512) != 0;
  float phase = float(seed) * .317;
  bool canal = (code & 1) == 0;
  if (canal) cell.x += .10 * mod(floor(cell.y),2.0);
  float seamVisible = 1.0-smoothstep(.57,1.10,px.x);
  float courseVisible = 1.0-smoothstep(.54,1.16,px.y);
  float coarse = trim ? 0.0 : 1.0-fine;
  float rib = cos(6.2831853 * (cell.x + (canal ? .08 : .5)));
  float rim = mix(.072,.148,canal ? 1.0 : 0.0);
  float course = cos(6.2831853 * (cell.y-.23)) * .095 * courseVisible * coarse;
  vec2 id = floor(cell);
  float salt = fract(52.9829189 * fract(dot(id,vec2(.06711056,.00583715)) + phase));
  float tint = (salt-.5) * .26 * min(seamVisible, courseVisible) * coarse;
  float firing = .964 + .084 * cos(dot(metres,vec2(.83,.46)) + phase) *
    cos(dot(metres,vec2(-.49,.62)) - phase);
  // Old roofs never carry the broad two-axis interference of the modern clay.
  if (historicCore) firing = 1.0 + .05 * (bldCeramicNoise(vec2(metres.x*1.9,metres.y*2.4)+phase)-.5);
  if (trim) firing = 1.06;
  base *= firing + tint + course + rib * rim * seamVisible * coarse;
  // Distance from the eave, in metres, when the roof encodes its slope.
  float eaveNear = slope.x >= 0.0 ? 1.0-smoothstep(0.0,max(slope.y,2.0),slope.x) : .55;
  if (historicCore) {
    float age = fract(float(seed) * .618034);
    float luminance = dot(base,vec3(.2126,.7152,.0722));
    float saturation = .69 + .10*age;
    float hue = (fract(float(seed)*.754878)-.5)*.032;
    base = mix(vec3(luminance),base,saturation);
    base *= .77 + .13*age;
    base.r += hue;
    base.g -= hue*.16;

    // Weathered brick: a further quarter desaturation and fifteen percent
    // darkening over the salmon above, biased towards brown clay.
    float brick = dot(base,vec3(.2126,.7152,.0722));
    base = mix(vec3(brick),base,.75) * .85;
    base *= mix(vec3(1.0),vec3(1.05,.94,.86),.45);

    // One wash per roof, so neighbouring roofs never share the same tone.
    float roofTone = fract(float(seed)*.381966);
    base *= .93 + .14*roofTone;

    // Streaks run down the fall line: long along the slope, narrow across
    // it, and stronger towards the eave. Nothing is round or wider than
    // about half a metre.
    vec2 streakP = vec2(metres.x*2.3, metres.y*.31) + float(seed)*vec2(.37,.61);
    float streak = bldCeramicNoise(streakP)*.62 + bldCeramicNoise(streakP*vec2(3.7,.9))*.38;
    float streakMask = smoothstep(.50,.80,streak)*(.28+.72*eaveNear)*(trim ? 0.0 : 1.0);
    base = mix(base,base*vec3(.70,.68,.63),streakMask*.5);

    // Course-by-course firing variation, under one tile course tall.
    float courseTone = bldCeramicGrain(vec2(floor(metres.y/period.y),float(seed)));
    base *= 1.0 + .07*(courseTone-.5)*courseVisible*(trim ? 0.0 : 1.0);

    // Sub-tile lichen speckle, denser near the eave.
    vec2 speckP = metres*vec2(8.1,6.7) + phase;
    float speck = bldCeramicNoise(speckP)*.55 + bldCeramicNoise(speckP*2.17)*.45;
    float speckle = smoothstep(.60,.78,speck)*(.2+.8*eaveNear)*min(seamVisible,courseVisible);
    base = mix(base,vec3(.36,.39,.30),.26*speckle);

    // A small subset of old roofs have a few replaced tile patches. Hash
    // coarse roof cells so the repairs stay coherent rather than becoming grit.
    float roofRepair = step(.91,fract(float(seed)*.618034));
    vec2 patchCell = floor(metres/vec2(3.2,2.4));
    float patchHash = fract(sin(dot(patchCell+float(seed),vec2(12.9898,78.233)))*43758.5453);
    float repairPatch = roofRepair*step(.91,patchHash)*(1.0-smoothstep(1.0,2.4,max(px.x,px.y)))*(trim ? 0.0 : 1.0);
    vec3 newTile = mix(vec3(luminance),base,.91)*1.12;
    base = mix(base,newTile,repairPatch*.82);
  } else {
    // Newer clay outside the historic cores: the same weathered grade with a
    // little more colour left, so both read as one material from the air
    // instead of a fresh, saturated orange beyond the old quarters.
    float luminance = dot(base,vec3(.2126,.7152,.0722));
    base = mix(vec3(luminance),base,.62) * .74;
    base *= mix(vec3(1.0),vec3(1.05,.94,.86),.35);
    base *= .94 + .12*fract(float(seed)*.381966);
  }
  if ((code & 6) != 0) {
    // North-facing pitches stay damper: grey-green lichen colonies and soot
    // held between courses, both at sub-metre scale.
    float wet = (code & 2) != 0 ? 1.0 : .35;
    vec2 colonyP = metres*vec2(4.9,3.7) - phase;
    float colony = smoothstep(.55,.80, bldCeramicNoise(colonyP)*.6 + bldCeramicNoise(colonyP*2.9)*.4);
    base = mix(base,vec3(.27,.30,.22),.34*colony*wet*min(seamVisible,courseVisible));
    float soot = smoothstep(.68,.90, bldCeramicNoise(vec2(metres.x*2.1,metres.y*.45)+phase));
    base = mix(base,vec3(.14,.135,.12),.20*soot*wet);
  }
  return base;
}
`;

export const compactCeramicVertex = `
varying vec2 vBldCeramicMetres;
vec2 bldCompactCeramicUV(vec3 p, vec3 roofNormal) {
  vec3 n = normalize(roofNormal);
  float crossSlope = length(n.xz);
  if (crossSlope < .04) return p.xz;
  float invSlope = 1.0 / crossSlope;
  return vec2((p.x*n.z-p.z*n.x)*invSlope,
    (p.x*n.x+p.z*n.z)*invSlope*n.y-p.y*crossSlope);
}
`;
