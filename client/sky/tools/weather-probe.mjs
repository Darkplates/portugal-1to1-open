import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { sampleTerrain } from '../../engine/collision.js';
import { localTimeToUtc, solarPosition, timeZoneFor } from '../../engine/solar.js';
import { project, tileOf, zoneForLonLat } from '../../../shared/geo.js';
import { decodeTile } from '../../../shared/tilecodec.js';
import { gridConvergence, rotateToGrid } from '../astronomy.js';
import { solarLightAt } from '../atmosphere.js';
import { makeWeatherMap } from '../noise.js';
import { coastalHumidity, createWeather } from '../weather.js';
import { rainbowStrength, showerAt, weatherLight } from '../weather-light.js';

const readCameras = name => JSON.parse(readFileSync(new URL(`../../../tools/qa/cameras/${name}.json`, import.meta.url), 'utf8'));
const winter = readCameras('wave30-winter');
const national = readCameras('tour-national');
const selected = ['lisboa-rua-augusta-rain', 'porto-ribeira-winter-storm', 'ponta-delgada-winter-front'];
const braga = national.find(shot => shot.name === 'braga-rain');
const survey = [...selected.map(name => winter.find(shot => shot.name === name)), braga];
const nazare = winter.find(shot => shot.name === 'nazare-praia-norte-storm');
const [mode, tileDir = 'data/tiles-v10'] = process.argv.slice(2);
const clear = shot => ({ ...shot, name: `${shot.name}-clear`, weather: 'clear_nortada' });

function camera(shot) {
  const { lat, lon, eye, h } = shot;
  if (Number.isFinite(h)) return shot;
  const zone = zoneForLonLat(lon, lat);
  const [e, n] = project(zone, lon, lat);
  const [tx, ty] = tileOf(0, e, n);
  const bytes = readFileSync(join(tileDir, String(zone), '0', String(tx), `${ty}.bin.gz`));
  const tile = decodeTile(gunzipSync(bytes));
  return { ...shot, h: sampleTerrain(tile.terrain, tile.size, e - tile.originX, n - tile.originY) + eye,
    mode: 'fly', wait: shot.wait ?? 40 };
}

function weatherAt(preset) {
  const weather = createWeather();
  weather.setPreset(preset);
  // Match capture.mjs, including its final settling steps.
  for (const [frames, dt] of [[9, 1], [16, 0.25], [8, 1 / 30]]) {
    for (let frame = 0; frame < frames; frame++) weather.update(dt, {});
  }
  return weather.getState();
}

function smooth(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

const mapSize = 128;
const weatherMap = makeWeatherMap(mapSize);
function probe({ name, date, time, lat, lon, h, weather }) {
  const zone = zoneForLonLat(lon, lat);
  const [e, n] = project(zone, lon, lat);
  const instant = localTimeToUtc(date, time, timeZoneFor(zone));
  const solar = solarPosition(lat, lon, instant);
  const { elevation, geometricElevation } = solar;
  const air = weatherAt(weather);
  const haze = air.haze * (0.90 + 0.32 * coastalHumidity(zone, lat, lon));
  const before = solarLightAt(h, geometricElevation, elevation, haze, air.cloudCover).intensity;
  const light = weatherLight(air, elevation, h);
  const [x, y, z] = rotateToGrid(solar.direction, gridConvergence(zone, lon, lat));
  const shower = showerAt(weatherMap, mapSize, air, { e, s: -n, height: h }, { x, y, z });
  const previousRainbow = air.recentRain * smooth(0.03, 0.33, air.rain + air.wetness * 0.38) *
    smooth(0, 7, elevation) * (1 - smooth(32, 42, elevation)) * (1 - smooth(0.54, 0.90, air.cloudCover));
  const intensity = before * light.beam;
  const rainbow = rainbowStrength(air, elevation, intensity, light.deck, shower);
  const format = value => value.toFixed(3);
  return { name, weather, h: format(h), sunDegrees: format(elevation), rain: format(air.rain),
    wetness: format(air.wetness), cover: format(air.cloudCover),
    sunBefore: format(before), sunAfter: format(intensity), diffuseScale: format(light.diffuse),
    rainbowBefore: format(previousRainbow), rainbowAfter: format(rainbow) };
}

if (mode === '--cameras') {
  const lisbon = survey[0];
  const dusk = { ...lisbon, name: 'lisboa-rua-augusta-rain-dusk', date: '2026-06-21', time: 21.25 };
  const later = { ...dusk, name: 'lisboa-rua-augusta-rain-night', time: 22.5 };
  const shots = [...survey, dusk, later];
  console.log(JSON.stringify([...shots, ...shots.map(clear)].map(camera), null, 2));
} else if (mode === '--national-clear') {
  console.log(JSON.stringify(national.filter(shot => !shot.weather || shot.weather === 'clear_nortada'), null, 2));
} else if (mode === undefined || mode === '--probe') {
  console.table([...survey, nazare].flatMap(shot => [shot, clear(shot)]).map(camera).map(probe));
} else {
  throw new Error('Expected --probe, --cameras or --national-clear');
}
