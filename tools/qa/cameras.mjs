import { validDay } from '../../client/engine/settings.js';
import { WEATHER_NAMES } from '../../client/sky/weather.js';

export function isCameraName(name) {
  return typeof name === 'string' && /^[a-z0-9][a-z0-9_-]{0,79}$/i.test(name) &&
    !/^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(name);
}

export function validateCameras(shots, { complete = false } = {}) {
  if (!Array.isArray(shots) || !shots.length) throw new Error('Expected a non-empty camera array');
  const names = new Set();
  for (const [i, shot] of shots.entries()) {
    if (!isCameraName(shot?.name)) throw new Error(`Camera ${i + 1} has an invalid name`);
    const { name } = shot;
    if (names.has(name.toLowerCase())) throw new Error(`Duplicate camera name: ${name}`);
    names.add(name.toLowerCase());
    const bounds = {
      lat: [-85, 85], lon: [-180, 180], h: [-500, 60_000], yaw: [-Infinity, Infinity],
      pitch: [-Math.PI / 2, Math.PI / 2], time: [0, 24], wait: [0, 90],
    };
    for (const [field, [min, max]] of Object.entries(bounds)) {
      const value = shot[field];
      if (!complete && field !== 'lat' && field !== 'lon' && value === undefined) continue;
      if (!Number.isFinite(value) || value < min || value > max || (field === 'time' && value === 24)) {
        throw new Error(`Camera ${name} has an invalid ${field}`);
      }
    }
    if ((complete || shot.mode !== undefined) && !['fly', 'walk', 'drive'].includes(shot.mode)) {
      throw new Error(`Camera ${name} has an invalid mode`);
    }
    if (shot.date !== undefined && !validDay(shot.date)) throw new Error(`Camera ${name} has an invalid date`);
    if (shot.weather !== undefined && shot.weather !== 'auto' && !WEATHER_NAMES.includes(shot.weather)) {
      throw new Error(`Camera ${name} has an invalid weather preset`);
    }
  }
  return shots;
}
