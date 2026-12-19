import { mulberry32 } from '../../shared/hash.js';
import { CITIES } from './city-data.js';
import { DEG, equatorialVector } from './astronomy.js';
import { STAR_ANCHORS } from './star-anchors.js';

export const GALACTIC_POLE = equatorialVector(192.85948, 27.12825);
export const GALACTIC_CENTRE = equatorialVector(266.4051, -28.936175);

export const STAR_COUNT = 9000;
const pointMagnitudeLimit = 5.85;

// J2000 right ascension/declination in degrees, visual magnitude and B−V in magnitudes.
export const BRIGHT_STARS = Object.freeze(Array.from({ length: STAR_ANCHORS.length / 4 }, (_, i) => {
  const offset = i * 4;
  return Object.freeze([
    STAR_ANCHORS[offset] / 1000, STAR_ANCHORS[offset + 1] / 1000,
    STAR_ANCHORS[offset + 2] / 100, STAR_ANCHORS[offset + 3] / 100,
  ]);
}));

// Cumulative naked-eye counts at V = 4, 5, 6 and 6.5.
const magnitudeLimits = [4, 5, 6, 6.5];
const cumulativeCounts = [510, 1600, 4800, STAR_COUNT];
const exclusionCosine = Math.cos(0.3005 * DEG);
const dot = (a, b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];

export function createStarField(count = STAR_COUNT) {
  const random = mulberry32(0x57a250);
  const stars = new Float32Array(count * 5);
  const exclusion = [];
  const catalogued = Math.min(BRIGHT_STARS.length, count);
  for (let i = 0; i < catalogued; i++) {
    const [ra, dec, mag, bv] = BRIGHT_STARS[i];
    const ray = equatorialVector(ra, dec);
    stars.set([...ray, mag, bv], i * 5);
    if (mag < 4) exclusion.push(ray);
  }
  if (catalogued === count) return stars;

  const anchorsBeyond = magnitudeLimits.map(limit => BRIGHT_STARS.filter(star => star[2] > limit).length);
  const added = count - catalogued;
  const fraction = added / (STAR_COUNT - catalogued);
  let cursor = catalogued;
  let lower = 3.5;
  for (const [bin, upper] of magnitudeLimits.entries()) {
    const target = catalogued + Math.round((cumulativeCounts[bin] + anchorsBeyond[bin] - catalogued) * fraction);
    const planeStrength = lower >= 5 ? 1.85 : 0.75;
    // Interpolate the count curve within each bin in flux decades.
    const slope = 1.3;
    const span = Math.expm1(slope * (upper - lower));
    while (cursor < target) {
      const ra = random()*2*Math.PI, z = 2*random()-1;
      const equatorial = Math.sqrt(1-z*z);
      const ray = [equatorial*Math.cos(ra), equatorial*Math.sin(ra), z];
      const galacticZ = dot(ray, GALACTIC_POLE) / 0.28;
      const density = 1 + planeStrength*Math.exp(-galacticZ*galacticZ);
      if (random()*(1+planeStrength) > density || exclusion.some(anchor => dot(ray, anchor) > exclusionCosine)) continue;
      const mag = lower + Math.log1p(span*random())/slope;
      const bv = -0.22 + 1.95*(random()+random())*0.5;
      stars.set([...ray, mag, bv], cursor * 5);
      cursor++;
    }
    lower = upper;
  }
  return stars;
}

// Stars below the point budget are represented by the diffuse galactic band.
export function createDarkStarPoints() {
  const field = createStarField();
  const points = new Float32Array(field.length);
  let end = 0;
  for (let i = 0; i < field.length; i += 5) {
    if (field[i+3] > pointMagnitudeLimit) continue;
    points.set(field.subarray(i,i+5), end);
    end += 5;
  }
  return points.slice(0,end);
}

function smooth(lo, hi, value) {
  const t = Math.min(1,Math.max(0,(value-lo)/(hi-lo)));
  return t*t*(3-2*t);
}

export function starVisibility(sunUp, cityGlow, illuminated, moonUp) {
  const dark = smooth(Math.sin(17*DEG),Math.sin(19.5*DEG),-sunUp);
  const moonlight = illuminated*smooth(-0.02,0.28,moonUp);
  const moonless = 1-smooth(0.10,0.50,moonlight);
  const urban = smooth(0.36,1.30,cityGlow);
  return { rural: dark*moonless*(1-urban), urban: dark*moonless*urban };
}

// Eight weighted source vectors. Nearby sources broaden instead of forming a sharp point.
export function cityLights(zone, e, n, limit = 8) {
  if (!Number.isFinite(e) || !Number.isFinite(n)) return [];
  return CITIES.filter(row => row[0] === zone).map(([, x, y, population, name]) => {
    const east = x - e, south = n - y;
    const distance = Math.hypot(east, south);
    const strength = Math.min(1.3, (population / 100_000) ** 0.62 * Math.exp(-distance / 38_000) /
      (1 + distance / 16_000));
    const scale = Math.max(100, distance);
    return { east: east / scale, south: south / scale, strength, distance, name };
  }).sort((a, b) => b.strength - a.strength).slice(0, limit);
}

export function localCloudGlow(sources) {
  let nearby = 0;
  for (const { distance, strength } of sources) {
    const fade = Math.max(0, 1 - distance / 15_000);
    nearby += strength * fade * fade;
  }
  return Math.min(1, nearby);
}
