import { solarPosition } from '../../engine/solar.js';
import { smooth } from '../regions.js';
import { gridConvergence, lunarPosition, rotateToGrid } from '../../sky/astronomy.js';
import { AIR_TOP_KM, EARTH_RADIUS_KM, SUN_IRRADIANCE, transmittanceAt } from '../../sky/atmosphere.js';
import { waterFresnel } from '../water-optics.js';

const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);
const add = (a, b) => a.map((value, i) => value + b[i]);
const scale = (a, k) => a.map(value => value * k);
const mix = (a, b, t) => a + (b - a) * t;
const unit = a => scale(a, 1 / Math.hypot(...a));
const luminance = rgb => dot(rgb, [0.2126, 0.7152, 0.0722]);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// CPU equivalent of waterRiverGlitter for flat and perturbed reference normals.
export function riverGlitterTerms(normal, view, sun, light, wind, footprint) {
  const horizonSun = unit([sun[0], Math.max(0.002, sun[1]), sun[2]]);
  const half = unit(add(add(view, horizonSun), [0, 0.00001, 0]));
  const facing = Math.max(0, dot(half, normal));
  const rough = 0.036 + 0.042 * wind + Math.min(0.078, footprint * 0.014);
  const a2 = rough ** 2, den = 1 + facing ** 2 * (a2 - 1);
  const peak = a2 / Math.max(0.000001, Math.PI * den ** 2);
  const azimuth = dot(unit([0.00001 - view[0], -view[2]]), unit([sun[0] + 0.00001, sun[2]]));
  const path = mix(1, smooth(0.93, 0.998, azimuth), 1 - smooth(0.04, 0.22, sun[1]));
  const fresnel = waterFresnel(dot(view, half));
  const direct = Math.min(7, peak) * fresnel * light * smooth(-0.005, 0.055, dot(normal, sun));
  const twilight = smooth(-0.026, 0.002, sun[1]) * (1 - smooth(0.015, 0.10, sun[1]));
  const aureole = 0.42 * twilight * Math.min(1, peak * 0.23) * fresnel;
  return { direct: direct * path, aureole: aureole * path };
}

// CPU single-scattering equivalent of the sky-view integrator. It uses the same
// solar spectrum, phase functions, quadratic sampling and RGB extinction, with
// analytic solar transmittance in place of the GPU texture. Multiple scattering
// and clouds are excluded so all material evaluations receive the same input.
export function skyColumn(ray, sun, height, weather, cap = Infinity) {
  const radius = EARTH_RADIUS_KM + Math.max(5, height) / 1000;
  const b = radius * ray[1];
  const ground = b * b - radius ** 2 + EARTH_RADIUS_KM ** 2;
  const groundDistance = b < 0 && ground >= 0 ? -b - Math.sqrt(ground) : Infinity;
  const far = -b + Math.sqrt(b * b - radius ** 2 + AIR_TOP_KM ** 2);
  const end = Math.min(far, groundDistance, cap / 1000);
  const mu = dot(ray, sun);
  const phaseRay = 3 * (1 + mu * mu) / (16 * Math.PI);
  const g = 0.77;
  const phaseMie = (1 - g * g) / (4 * Math.PI * Math.max(0.001, 1 + g * g - 2 * g * mu) ** 1.5);
  const rayleigh = [0.005802, 0.013558, 0.0331], ozone = [0.00065, 0.001881, 0.000085];
  const radiance = [0, 0, 0], transmittance = [1, 1, 1];
  for (let i = 0; i < 28; i++) {
    const start = (i / 28) ** 2 * end, stop = ((i + 1) / 28) ** 2 * end;
    const p = add([0, radius, 0], scale(ray, (start + stop) / 2));
    const h = Math.max(0, Math.hypot(...p) - EARTH_RADIUS_KM);
    const rayDensity = Math.exp(-h / 8), mieDensity = Math.exp(-h / 1.2) * weather.haze;
    const ozoneDensity = Math.max(0, 1 - Math.abs(h - 25) / 15);
    const solar = transmittanceAt(h * 1000, dot(unit(p), sun), weather.haze);
    for (let c = 0; c < 3; c++) {
      const ray = rayleigh[c] * rayDensity, mie = 0.00444 * mieDensity;
      const extinction = ray + mie + ozone[c] * ozoneDensity;
      const step = Math.exp(-extinction * (stop - start));
      const direct = (ray * phaseRay + 0.9 * mie * phaseMie) * solar[c];
      radiance[c] += 16 * transmittance[c] * direct * (1 - step) / Math.max(1e-6, extinction);
      transmittance[c] *= step;
    }
  }
  return { sky: radiance, transmittance: luminance(transmittance) };
}

export function lightAt(lat, lon, height, date, weather, zone = 0) {
  const solar = solarPosition(lat, lon, date);
  const convergence = gridConvergence(zone, lon, lat);
  const sun = rotateToGrid(solar.direction, convergence);
  const moon = lunarPosition(lat, lon, date, height, convergence);
  const el = solar.elevation;
  const day = smooth(-8, 3, el), daylight = smooth(-13, 15, el);
  const warm = smooth(-9, 0, el) * (1 - smooth(5, 27, el));
  const lunar = moon.illuminated * smooth(0, 0.4, moon.direction[1]) * (1 - smooth(-13, -3, el));
  const skyFill = (night, noon, sunset, moonlight) =>
    night.map((value, i) => mix(value, noon[i], daylight) + warm * sunset[i] + lunar * moonlight[i]);
  const ambient = skyFill([0.013, 0.022, 0.047], [0.33, 0.48, 0.69], [0.095, 0.041, 0], [0.026, 0.035, 0.053]);
  const fog = skyFill([0.016, 0.026, 0.051], [0.51, 0.60, 0.71], [0.31, 0.115, 0.029], [0.027, 0.035, 0.054]);
  const sunTrans = transmittanceAt(height, Math.sin(solar.geometricElevation * Math.PI / 180), weather.haze);
  const strongest = Math.max(0.0001, ...sunTrans);
  const intensity = strongest * SUN_IRRADIANCE * smooth(-0.9, 1.4, el);
  const light = clamp(intensity, 0, 2.7) * day * smooth(-0.035, 0.055, sun[1]);
  return { sun, ambient, fog, el, day, light, intensity, tint: scale(sunTrans, 1 / strongest) };
}
