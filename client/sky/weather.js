import { hash32, mulberry32 } from '../../shared/hash.js';

const DAY = 86_400_000;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);

/** Visible foreground rain. Trace drizzle belongs to the fog at night. */
export function rainStreakAmount(rain, night) {
  const amount = clamp(rain, 0, 1);
  const visible = smooth(clamp((amount - 0.08) / 0.14, 0, 1));
  return amount * lerp(1, visible, clamp(night, 0, 1));
}

// Wind heading is where the air comes from, clockwise from grid north.
const preset = (cumulus, stratocumulus, altostratus, cirrus, rain, haze, fog, ceiling, heading, wind, heat, storm) =>
  Object.freeze({ cumulus, stratocumulus, altostratus, cirrus, rain, haze, fog, ceiling, heading, wind, heat, storm });

export const WEATHER_PRESETS = Object.freeze({
  clear_nortada: preset(0.20, 0.16, 0.03, 0.22, 0, 0.53, 0.000018, 480, 345, 10.5, 0.06, 0),
  atlantic_front: preset(0.69, 0.78, 0.76, 0.35, 0.63, 1.36, 0.00014, 640, 255, 13, 0, 0.10),
  fog_sintra: preset(0.36, 0.90, 0.14, 0.13, 0.07, 1.32, 0.0027, 340, 295, 4.5, 0, 0),
  morning_mist_douro: preset(0.19, 0.45, 0.06, 0.17, 0, 0.87, 0.00155, 120, 35, 1.6, 0, 0),
  alentejo_heat: preset(0.12, 0.05, 0.04, 0.16, 0, 1.30, 0.000037, 510, 310, 3.2, 0.95, 0),
  levante: preset(0.39, 0.43, 0.11, 0.32, 0.02, 1.15, 0.00012, 470, 89, 11.5, 0.26, 0),
  storm: preset(0.91, 0.93, 0.87, 0.48, 1, 1.62, 0.00033, 680, 225, 22, 0, 1),
});

export const WEATHER_NAMES = Object.freeze(Object.keys(WEATHER_PRESETS));

export function weatherRegion(zone, lat, lon) {
  if (zone === 1) return 'madeira';
  if (zone >= 2 && zone <= 4) return 'azores';
  if (lat > 38.70 && lat < 39.05 && lon < -9.23 && lon > -9.54) return 'sintra';
  if (lat >= 40.94 && lat <= 41.42 && lon > -8.13) return 'douro';
  if (lat < 37.5) return 'algarve';
  if (lat < 39.27 && lon > -8.73) return 'alentejo';
  if (lat >= 40.75 && lon < -8.05) return 'north_coast';
  return lon < -8.74 ? 'west_coast' : 'interior';
}

export function coastalHumidity(zone, lat, lon) {
  if (zone > 0) return 1;
  const westApproximation = lat > 40.5 ? -8.82 : lat > 39.3 ? -9.07 : -9.41;
  return clamp(1 - Math.max(0, lon - westApproximation) / 1.12 + (lat < 37.35 ? 0.22 : 0), 0, 1);
}

export function weatherProbabilities(month, region, hour = 12) {
  const summer = 0.5 + 0.5 * Math.cos((clamp(month, 1, 12) - 7) * Math.PI / 6);
  const winter = 1 - summer;
  const dawn = 1 - smooth(clamp((hour - 7) / 4.5, 0, 1));
  const weights = [3 + 5.5 * summer, 1.2 + 5.8 * winter, 0.05, 0.06, 0.18 + 1.7 * summer, 0.14 + 0.5 * summer, 0.4 + 1.5 * winter];
  if (region === 'sintra') weights[2] += 2.1 + 4.1 * dawn;
  if (region === 'douro') weights[3] += (2.1 + 5.1 * dawn) * (0.55 + 0.45 * winter);
  if (region === 'alentejo') weights[4] += summer * 13;
  if (region === 'algarve') weights[5] += 1.1 + 4.2 * summer;
  if (region === 'azores' || region === 'madeira') {
    weights[1] *= region === 'azores' ? 1.9 : 1.2;
    weights[6] *= 1.45;
    weights[4] *= 0.17;
  }
  if (region === 'interior') {
    weights[1] *= 0.69;
    weights[4] *= 1.6;
  }
  if (region === 'north_coast') weights[1] *= 1.35;
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  return Object.fromEntries(WEATHER_NAMES.map((name, i) => [name, weights[i] / total]));
}

export function automaticWeather(instant, region, zone = 0, hour = 12) {
  const date = new Date(Number(instant));
  const probabilities = weatherProbabilities(date.getUTCMonth() + 1, region, hour);
  const regionSeed = [...region].reduce((seed, character) => hash32(seed, character.charCodeAt(0)), 0);
  let draw = mulberry32(hash32(Math.floor(Number(instant) / (DAY / 2)), zone, regionSeed))();
  for (const name of WEATHER_NAMES) {
    draw -= probabilities[name];
    if (draw < 0) return name;
  }
  return 'clear_nortada';
}

function wind(heading) {
  const radians = heading * Math.PI / 180;
  return [-Math.sin(radians), Math.cos(radians)];
}

function mixWeather(a, b, t) {
  const result = {};
  for (const key of Object.keys(b)) result[key] = lerp(a[key], b[key], t);
  const turn = ((b.heading - a.heading + 540) % 360) - 180;
  result.heading = (a.heading + turn * t + 360) % 360;
  return result;
}

export function createWeather({ initial = 'clear_nortada', fairGoldenHourStart = false, onChange = () => {} } = {}) {
  if (!Object.hasOwn(WEATHER_PRESETS, initial)) throw new RangeError(`Unknown weather: ${initial}`);
  let mode = 'auto', target = initial, state = { ...WEATHER_PRESETS[initial] }, from = state;
  let duration = 0, progress = 0, wetness = state.rain * 0.62, recentRain = state.rain;
  let east = 0, south = 0;
  let autoKey = '', autoPreset = initial;
  let openingPeriod = fairGoldenHourStart ? undefined : null;
  const snapshot = () => ({
    ...state, mode, preset: target, transition: duration > 0 ? Math.min(1, progress / duration) : 1,
    wetness, recentRain, windDir: wind(state.heading), windOffset: [east, south],
    cloudCover: clamp(0.40 * state.cumulus + 0.36 * state.stratocumulus +
      0.18 * state.altostratus + 0.06 * state.cirrus, 0, 1),
  });
  function select(name, seconds) {
    if (name === target) {
      if (seconds === 0) {
        state = { ...WEATHER_PRESETS[name] };
        duration = progress = 0;
      }
      return;
    }
    from = state;
    target = name;
    progress = 0;
    duration = seconds;
    if (seconds === 0) state = { ...WEATHER_PRESETS[name] };
    onChange({ preset: target, mode, duration });
  }
  return {
    names: WEATHER_NAMES,
    getState: snapshot,
    setPreset(name, { seconds = 12 } = {}) {
      if (!Object.hasOwn(WEATHER_PRESETS, name)) throw new RangeError(`Unknown weather: ${name}`);
      openingPeriod = null;
      mode = 'manual';
      select(name, Number.isFinite(seconds) ? Math.max(0, seconds) : 12);
      return snapshot();
    },
    setAuto() { mode = 'auto'; openingPeriod = null; },
    update(dt, { instant, zone, lat, lon, hour, elevation }) {
      const step = Number.isFinite(dt) ? Math.max(dt, 0) : 0;
      if (mode === 'auto' && Number.isFinite(Number(instant))) {
        const region = weatherRegion(zone, lat, lon);
        const period = `${zone}/${region}/${Math.floor(Number(instant)/(DAY/2))}`;
        if (openingPeriod === undefined) {
          openingPeriod = elevation >= 2 && elevation <= 9 ? period : null;
        } else if (openingPeriod !== period || elevation < 0 || elevation > 12) {
          openingPeriod = null;
        }
        const key = `${period}/${Math.floor(hour*2)}/${openingPeriod !== null}`;
        if (key !== autoKey) {
          autoPreset = openingPeriod === null
            ? automaticWeather(instant, region, zone, Math.floor(hour*2)/2) : 'clear_nortada';
          autoKey = key;
        }
        select(autoPreset, 24);
      }
      if (progress < duration) {
        progress = Math.min(progress + step, duration);
        state = mixWeather(from, WEATHER_PRESETS[target], smooth(progress / duration));
      }
      const wetTarget = clamp(state.rain * 1.35, 0, 1);
      wetness = lerp(wetness, wetTarget, -Math.expm1(-step / (wetTarget > wetness ? 15 : 115)));
      recentRain = Math.max(state.rain, recentRain * Math.exp(-step / 48));
      const [x, z] = wind(state.heading);
      east += x * state.wind * step;
      south += z * state.wind * step;
      return snapshot();
    },
  };
}
