import { syntheticDepth } from './depth.js';
import { smooth } from './regions.js';
import { breakerHeight, breakerWave } from './storm-sea.js';

export { syntheticDepth };

export const TAU = 2 * Math.PI;
export const GRAVITY = 9.81;
export const MAX_IMPULSES = 12;
export const SURF_PERIOD = 12.4;
export const SURF_REACH = 145;
export const SWASH_REACH = 28;
export const ESTUARY_SWELL_LOSS = 0.97;
const TIDE_CYCLE_MS = 12.4206 * 3_600_000;

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const finite = (value, fallback) => Number.isFinite(value) ? value : fallback;

/** Drive swell from the interpolated W12 fields, including during preset transitions. */
export function seaWeather(state, wind, date, swellOverride) {
  const speed = clamp(finite(state?.wind, finite(wind, 10)), 0, 40);
  const storm = clamp(finite(state?.storm, 0), 0, 1);
  const rain = clamp(finite(state?.rain, 0), 0, 1);
  const month = date?.getUTCMonth?.();
  const winter = Number.isFinite(month) ? smooth(-0.15, 0.85, Math.cos(month * Math.PI / 6)) : 0;
  const front = Math.max(storm, rain * smooth(7, 16, speed) * 0.8);
  return {
    swell: swellOverride ?? clamp(0.85 + speed * 0.097 + front * 3.8, 0.85, 8.5),
    focus: winter * smooth(0.12, 0.84, front) * 8.5,
  };
}

/** A visual semidiurnal datum tied to game time, in metres above mean sea level. */
export function visualTide(date) {
  const time = date?.getTime?.();
  return Number.isFinite(time) ? 0.9 * Math.sin(TAU * ((time % TIDE_CYCLE_MS) / TIDE_CYCLE_MS)) : 0;
}

export function localSwell(swell, focus, nazare, algarve, shelter) {
  return (swell + focus * nazare) * (1 - 0.66 * algarve) * (1 - 0.975 * shelter);
}

// From NW toward SE in the east/south frame. Amplitudes are fractions of Hs
// and the first four terms carry almost all the long-wave energy.
const spectrum = [
  [42, 12.4, 0.40, 0.48, 0.73], [55, 10.8, 0.21, 0.40, 4.12],
  [26, 13.8, 0.17, 0.40, 1.56], [67, 11.6, 0.10, 0.37, 5.38],
  [18, 8.7, 0.048, 0.30, 2.48], [95, 6.4, 0.035, 0.30, 0.32],
  [35, 5.3, 0.023, 0.30, 3.41], [110, 4.4, 0.016, 0.30, 1.61],
];
const significantHeight = 4 * Math.sqrt(0.5 * spectrum.reduce((energy, [, , a]) => energy + a * a, 0));
export const SPECTRUM = Object.freeze(spectrum.map(([angle, period, amplitude, chop, phase]) =>
  Object.freeze([angle, period, amplitude / significantHeight, chop, phase])));

export function waveTable(originE, originN, time, count, periodScale, waveA, waveB) {
  for (let i = 0; i < count; i++) {
    const [angle, period, amplitude, chop, phase] = SPECTRUM[i];
    const omega = TAU / (period * periodScale);
    const k = omega ** 2 / GRAVITY;
    const x = Math.cos(angle * Math.PI / 180), z = Math.sin(angle * Math.PI / 180);
    waveA[i].set(x, z, k, omega);
    waveB[i].set(amplitude, chop, (k * (x * originE - z * originN) - omega * time + phase) % TAU, 0);
  }
}

// Travel time rises with distance, with shorter wavelengths in shallow water.
// The signed-distance contours set the crest direction. Alongshore variation is weak.
export function shorePhase(east, south, shore, time, period = SURF_PERIOD) {
  shore = Math.max(0, shore);
  const travel = 2.7 * (Math.sqrt(shore + 2) - Math.SQRT2) + 0.055 * shore;
  const along = Math.sin((east * 0.008 + south * 0.006) % TAU) * 0.17 +
    Math.sin((east * -0.014 + south * 0.011) % TAU) * 0.12;
  return TAU / period * (travel + time % period) + along;
}

function shoreAmplitude(shore, depth, beach, swell, estuary) {
  if (shore < 0 || shore >= SURF_REACH) return 0;
  const envelope = (1 - smooth(52, SURF_REACH, shore)) * smooth(0.04, 0.52, depth) *
    (0.52 + 0.48 * beach) * (1 - 0.88 * estuary);
  return Math.min(0.42 * depth, swell * 0.53 / Math.max(0.76, depth ** 0.18)) * envelope;
}

function swellAmplitude(shore, depth, swell, estuary) {
  const shoreBlend = (1 - smooth(25, SURF_REACH, shore)) * 0.94;
  return swell * (1 - ESTUARY_SWELL_LOSS * estuary) * smooth(0, 2.7, depth) * (1 - shoreBlend);
}

export function shoreWave(east, south, shore, slope, beach, time, swell, period, estuary) {
  const amplitude = shoreAmplitude(shore, syntheticDepth(shore, slope, beach), beach, swell, estuary);
  if (!amplitude) return 0;
  const phase = shorePhase(east, south, shore, time, period);
  return amplitude * (Math.sin(phase) - 0.25 * Math.cos(phase * 2));
}

// Four standard deviations of the combined long-wave and shallow-water spectra.
// The strongest offshore component and the surf carrier have the same period.
export function swellSnapshot(swell, estuary, shore = 512, slope = 0.12, beach = 0, exposure = 1,
  energy = 0, shelter = 0, focus = 0) {
  const depth = syntheticDepth(shore, slope, beach);
  const breaker = breakerHeight(swell, depth, shore, energy, Math.max(estuary, shelter), focus);
  const background = 1 - 0.78 * breaker / Math.max(0.3, swell);
  const long = swellAmplitude(shore, depth, swell, estuary) * background;
  const surf = shoreAmplitude(shore, depth, beach, swell, estuary) * exposure * background;
  return { height: Math.hypot(long, 4 * surf * Math.sqrt((1 + 0.25 ** 2) / 2), 1.17 * breaker), period: SURF_PERIOD };
}

export function verticalWave(east, north, time, {
  count = 8, shore = 512, slope = 0.12, beach = 0, swell = 2, periodScale = 1, estuary = 0, exposure = 1,
  energy = 0, shelter = 0, focus = 0,
} = {}) {
  const depth = syntheticDepth(shore, slope, beach);
  const breaker = breakerHeight(swell, depth, shore, energy, Math.max(estuary, shelter), focus);
  const background = 1 - 0.78 * breaker / Math.max(0.3, swell);
  const amp = swellAmplitude(shore, depth, swell, estuary) * background;
  let height = breaker > 0 ? breakerWave(east, north, time, breaker) : 0;
  for (let i = 0; i < count; i++) {
    const [angle, period, amplitude, , phase] = SPECTRUM[i];
    const omega = TAU / (period * periodScale), k = omega ** 2 / GRAVITY;
    const heading = angle * Math.PI / 180;
    height += amp * amplitude * Math.sin((k * (Math.cos(heading) * east -
      Math.sin(heading) * north) - omega * time + phase) % TAU);
  }
  const surf = shoreAmplitude(shore, depth, beach, swell, estuary) * exposure * background;
  if (!surf) return height;
  const phase = shorePhase(east, -north, shore, time, SURF_PERIOD * periodScale);
  return height + surf * (Math.sin(phase) - 0.25 * Math.cos(phase * 2));
}
