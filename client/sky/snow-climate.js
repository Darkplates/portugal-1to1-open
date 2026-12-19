import { project } from '../../shared/geo.js';
import { automaticWeather, WEATHER_PRESETS } from './weather.js';

const DAY = 86_400_000;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const mix = (a, b, t) => a + (b - a) * t;
export const snowSmooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const [estrelaE, estrelaN] = project(0, -7.613, 40.329);
const [, northStart] = project(0, -8.13, 40.74);
const [, northFull] = project(0, -8.13, 41.32);
export const SNOW_REGIONS = Object.freeze({ estrelaE, estrelaN, northStart, northFull,
  estrelaRadiusE: 30_000, estrelaRadiusN: 22_000 });

// Mid-month open-ground retention line (m ASL), potential summit depth (m)
// and cold-season activity. Calibrated against the references in Sky NOTES.
const ESTRELA = {
  region: 'interior', minimum: 1280, fresh: 0.29, memory: 4.5,
  lines: [1500, 1460, 1600, 1830, 2160, 2880, 3450, 3420, 2960, 2430, 1850, 1550],
  depths: [.36, .44, .29, .095, .02, 0, 0, 0, 0, 0, .08, .27],
};
const NORTH = {
  region: 'north_coast', minimum: 1100, fresh: 0.15, memory: 1.8,
  lines: [1370, 1340, 1570, 1950, 2390, 3020, 3540, 3530, 3000, 2440, 1840, 1450],
  depths: [.035, .045, .023, .004, 0, 0, 0, 0, 0, 0, .005, .022],
};
const MAINLAND = {
  region: 'interior', minimum: 1340, fresh: 0.10, memory: 1.5,
  lines: [1580, 1570, 1820, 2110, 2530, 3210, 3700, 3690, 3190, 2590, 2080, 1700],
  depths: [.012, .015, .006, 0, 0, 0, 0, 0, 0, 0, .001, .007],
};
const PICO = {
  region: 'azores', minimum: 1820, fresh: 0.18, memory: 2.8,
  lines: [2020, 1970, 2070, 2280, 2550, 3100, 3530, 3540, 3150, 2660, 2330, 2160],
  depths: [.19, .23, .16, .075, .014, 0, 0, 0, 0, 0, .015, .09],
};
const MADEIRA = {
  region: 'madeira', minimum: 1530, fresh: 0.058, memory: 0.65,
  lines: [1880, 1870, 2000, 2220, 2610, 3260, 3680, 3740, 3340, 2810, 2320, 2040],
  depths: Array(12).fill(0),
};
const NO_SNOW = [4500, 0, 5000];

function climatology(day, profile) {
  const date = new Date(day * DAY);
  const month = date.getUTCMonth();
  const year = date.getUTCFullYear();
  const mid = Date.UTC(year, month, 15) / DAY;
  const offset = day < mid ? -1 : 1;
  const adjacent = Date.UTC(year, month + offset, 15) / DAY;
  const other = (month + offset + 12) % 12;
  const t = (day - mid) / (adjacent - mid);
  return [mix(profile.lines[month], profile.lines[other], t),
    mix(profile.depths[month], profile.depths[other], t)];
}

function antecedentWeather(day, zone, profile) {
  let retained = 0;
  for (let ago = 4; ago >= 1; ago--) {
    const [line] = climatology(day - ago, profile);
    const air = WEATHER_PRESETS[automaticWeather((day - ago + 0.5) * DAY, profile.region, zone, 12)];
    const cold = 1 - snowSmooth(1850, 2460, line - 170 * air.storm);
    const snowfall = cold * snowSmooth(0.35, 1, air.rain);
    const melt = 0.30 + 0.62 * (1 - cold) + 0.32 * air.heat + 0.31 * (1 - air.rain);
    retained = retained * Math.exp(-melt / profile.memory) + snowfall;
  }
  return clamp(retained * 0.40, 0, 1);
}

function snowProfile(base, profile, rain, storm, heat) {
  const [line, depth, retained] = base;
  const cooling = 102 * rain + 145 * storm;
  const warmth = 48 * (1 - rain) + 210 * heat;
  const freezing = mix(Math.max(profile.minimum - 40, line + warmth - cooling),
    NO_SNOW[2], snowSmooth(2350, 2530, line));
  // Recent simulated fronts improve retention. A warm, dry air mass raises
  // the exposed edge and reduces depth. Neither depends on elapsed frame time.
  const settle = Math.max(profile.minimum, line + warmth - cooling * 0.82 - 63 * retained);
  const fresh = snowSmooth(0.12, 0.94, rain) * (0.46 + 0.54 * storm);
  const season = 1 - snowSmooth(2140, 2530, line);
  const pack = Math.max(0, depth * (1 - 0.19 * (1 - rain) - 0.64 * heat) +
    profile.fresh * season * (0.48 * retained + fresh));
  return [settle, pack, freezing];
}

/** Daily climate and the preceding four days of the deterministic weather schedule. */
export function createSnowClimate() {
  let cachedDay, cachedZone, base, profiles, previousRain, previousStorm, previousHeat, result;
  return (instant, zone, air = {}) => {
    const day = Math.floor(Number(instant) / DAY);
    const rain = clamp(air.rain || 0, 0, 1), storm = clamp(air.storm || 0, 0, 1);
    const heat = clamp(air.heat || 0, 0, 1);
    if (day !== cachedDay || zone !== cachedZone) {
      cachedDay = day;
      cachedZone = zone;
      profiles = !Number.isFinite(day) ? [] :
        zone === 0 ? [MAINLAND, NORTH, ESTRELA] : zone === 1 ? [MADEIRA] : zone === 3 ? [PICO] : [];
      base = profiles.map(profile => [...climatology(day, profile), antecedentWeather(day, zone, profile)]);
      result = undefined;
    }
    if (result && rain === previousRain && storm === previousStorm && heat === previousHeat) return result;
    previousRain = rain;
    previousStorm = storm;
    previousHeat = heat;
    const [plain = NO_SNOW, north = plain, estrela = plain] = profiles.map((profile, i) =>
      snowProfile(base[i], profile, rain, storm, heat));
    result = { zone, plain, north, estrela, active: Math.max(plain[1], north[1], estrela[1]) > 0 };
    return result;
  };
}

/** [Retained snowline (m ASL), potential depth (m), wet-bulb zero level (m ASL)]. */
export function snowAt(climate, e, n) {
  const { zone, plain, north, estrela } = climate;
  if (zone !== 0) return plain;
  const region = SNOW_REGIONS;
  const northern = snowSmooth(region.northStart, region.northFull, n);
  const distance = Math.hypot((e - region.estrelaE) / region.estrelaRadiusE,
    (n - region.estrelaN) / region.estrelaRadiusN);
  const massif = 1 - snowSmooth(0.46, 1, distance);
  return plain.map((value, i) => mix(mix(value, north[i], northern), estrela[i], massif));
}

/** Mixed rain and wet snow is centred near the estimated wet-bulb zero level. */
export function precipitationPhase(freezing, height) {
  const wetBulb = (freezing - height) * 0.0062;
  const solid = 1 - snowSmooth(-0.65, 1.1, wetBulb);
  const snow = solid * (1 - snowSmooth(-1.25, 0.05, wetBulb));
  return { rain: 1 - solid, sleet: solid - snow, snow };
}

const sceneUniforms = new WeakMap();
export function snowUniforms(uniforms) {
  let state = sceneUniforms.get(uniforms);
  if (!state) {
    state = { lsSnowActive: { value: 0 }, lsSnowOrigin: { value: [0, 0] },
      lsSnowSun: { get value() { return uniforms.uSunDir?.value ?? [0, 1, 0]; } },
      lsSnowZone: { value: 0 }, lsSnowPlain: { value: NO_SNOW },
      lsSnowNorth: { value: NO_SNOW }, lsSnowEstrela: { value: NO_SNOW } };
    sceneUniforms.set(uniforms, state);
  }
  return state;
}

export function updateSnowUniforms(state, climate, originE, originN) {
  state.lsSnowActive.value = Number(climate.active);
  state.lsSnowOrigin.value[0] = originE;
  state.lsSnowOrigin.value[1] = -originN;
  state.lsSnowZone.value = climate.zone;
  state.lsSnowPlain.value = climate.plain;
  state.lsSnowNorth.value = climate.north;
  state.lsSnowEstrela.value = climate.estrela;
}
