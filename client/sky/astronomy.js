import { project } from '../../shared/geo.js';

export const DEG = Math.PI / 180;
const DAY = 86_400_000;
const sin = x => Math.sin(x * DEG);
const cos = x => Math.cos(x * DEG);
const wrap = x => ((x % 360) + 360) % 360;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function gridConvergence(zone, lon, lat) {
  const [x, y] = project(zone, lon, lat);
  const [northX, northY] = project(zone, lon, lat + 0.001);
  return Math.atan2(northX - x, northY - y);
}

export function rotateToGrid([x, y, z], angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return [x * c - z * s, y, x * s + z * c];
}

export function equatorialVector(ra, dec) {
  return [cos(dec) * cos(ra), cos(dec) * sin(ra), sin(dec)];
}

export function siderealDegrees(instant, lon = 0) {
  const days = Number(instant) / DAY - 10_957.5;
  const t = days / 36_525;
  return wrap(280.46061837 + 360.98564736629 * days + t * t * (0.000387933 - t / 38_710_000) + lon);
}

// Row-major transform from equatorial coordinates to grid east/up/south.
export function equatorialToGrid(lat, lon, instant, convergence = 0) {
  const lst = siderealDegrees(instant, lon);
  const east = [-sin(lst), cos(lst), 0];
  const up = [cos(lat) * cos(lst), cos(lat) * sin(lst), sin(lat)];
  const south = [sin(lat) * cos(lst), sin(lat) * sin(lst), -cos(lat)];
  const c = Math.cos(convergence), s = Math.sin(convergence);
  return [
    east.map((x, i) => x * c - south[i] * s),
    up,
    south.map((x, i) => east[i] * s + x * c),
  ];
}

export function transformDirection(rows, vector) {
  return rows.map(row => dot(row, vector));
}

function eclipticVector(lon, lat, obliquity) {
  const [x, y, z] = equatorialVector(lon, lat);
  return [x, y * cos(obliquity) - z * sin(obliquity), y * sin(obliquity) + z * cos(obliquity)];
}

function eccentricAnomaly(meanAnomaly, eccentricity) {
  const m = wrap(meanAnomaly) * DEG;
  let e = m;
  for (let i = 0; i < 4; i++) e -= (e - eccentricity * Math.sin(e) - m) / (1 - eccentricity * Math.cos(e));
  return e;
}

function apparentHorizon(direction, altitude) {
  const horizontal = Math.hypot(direction[0],direction[2]);
  const elevation = Math.atan2(direction[1],horizontal) / DEG;
  if (elevation <= -1.6 || elevation >= 89.9) return direction;
  const effective = Math.max(-1,elevation);
  const blend = Math.min(1,(elevation+1.6)/0.6);
  const refraction = blend*Math.exp(-Math.max(0,altitude)/8500) *
    1.02/(60*Math.tan((effective+10.3/(effective+5.11))*DEG));
  const apparent = elevation+refraction;
  const scale = cos(apparent)/horizontal;
  return [direction[0]*scale,sin(apparent),direction[2]*scale];
}

// Low-precision mean elements with the principal lunar perturbations.
export function lunarPosition(lat, lon, instant, altitude = 0, convergence = 0) {
  const d = Number(instant) / DAY - 10_956;
  const node = wrap(125.1228 - 0.0529538083 * d);
  const perigee = wrap(318.0634 + 0.1643573223 * d);
  const m = wrap(115.3654 + 13.0649929509 * d);
  const ms = wrap(356.047 + 0.9856002585 * d);
  const ws = 282.9404 + 0.0000470935 * d;
  const ls = ms + ws, lm = m + perigee + node;
  const elongation = lm - ls, f = lm - node;
  const e = eccentricAnomaly(m, 0.0549);
  const inclination = 5.1454;
  const vx = Math.cos(e) - 0.0549, vy = Math.sqrt(1 - 0.0549 ** 2) * Math.sin(e);
  const argument = Math.atan2(vy, vx) / DEG + perigee;
  const x = cos(node) * cos(argument) - sin(node) * sin(argument) * cos(inclination);
  const y = sin(node) * cos(argument) + cos(node) * sin(argument) * cos(inclination);
  const z = sin(argument) * sin(inclination);

  const moonLon = Math.atan2(y, x) / DEG - 1.274 * sin(m - 2 * elongation) +
    0.658 * sin(2 * elongation) - 0.186 * sin(ms) - 0.059 * sin(2 * m - 2 * elongation) -
    0.057 * sin(m - 2 * elongation + ms) + 0.053 * sin(m + 2 * elongation) +
    0.046 * sin(2 * elongation - ms) + 0.041 * sin(m - ms) - 0.035 * sin(elongation) -
    0.031 * sin(m + ms) - 0.015 * sin(2 * f - 2 * elongation) + 0.011 * sin(m - 4 * elongation);
  const moonLat = Math.atan2(z, Math.hypot(x, y)) / DEG - 0.173 * sin(f - 2 * elongation) -
    0.055 * sin(m - f - 2 * elongation) - 0.046 * sin(m + f - 2 * elongation) +
    0.033 * sin(f + 2 * elongation) + 0.017 * sin(2 * m + f);
  const distance = 60.2666 * Math.hypot(vx, vy) - 0.58 * cos(m - 2 * elongation) - 0.46 * cos(2 * elongation);
  const obliquity = 23.4393 - 0.0000003563 * d;
  const sunEcc = 0.016709 - 1.151e-9 * d;
  const sunAnomaly = eccentricAnomaly(ms, sunEcc);
  const sunLon = Math.atan2(Math.sqrt(1 - sunEcc ** 2) * Math.sin(sunAnomaly),
    Math.cos(sunAnomaly) - sunEcc) / DEG + ws;
  const geocentric = eclipticVector(moonLon, moonLat, obliquity);
  const sun = eclipticVector(sunLon, 0, obliquity);
  const rows = equatorialToGrid(lat, lon, instant, convergence);
  const geodetic = lat * DEG;
  const flattening = 0.00335281;
  const primeVertical = 1 / Math.sqrt(1 - flattening * (2 - flattening) * Math.sin(geodetic) ** 2);
  const observerUp = primeVertical * (Math.cos(geodetic) ** 2 +
    (1 - flattening) ** 2 * Math.sin(geodetic) ** 2) + altitude / 6_378_137;
  const observerSouth = primeVertical * flattening * (2 - flattening) * Math.sin(geodetic) * Math.cos(geodetic);
  const observer = rotateToGrid([0, observerUp, observerSouth], convergence);
  const topocentric = transformDirection(rows, geocentric).map((value, i) => value * distance - observer[i]);
  const topocentricDistance = Math.hypot(...topocentric);
  return {
    direction: apparentHorizon(topocentric.map(value => value / topocentricDistance),altitude),
    lightDirection: transformDirection(rows, sun),
    illuminated: (1 - dot(geocentric, sun)) / 2,
    waxing: wrap(moonLon - sunLon) < 180,
    distanceKm: topocentricDistance * 6378.137,
    angularRadius: Math.asin(1737.4 / (topocentricDistance * 6378.137)),
  };
}
