import { LC, STYLE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { timeZoneFor } from '../engine/solar.js';

const formatters = new Map();
const QUARTER = 900_000;

export function localSoundTime(date, zone) {
  const ms = date?.getTime?.();
  if (!Number.isFinite(ms)) return null;
  const timeZone = timeZoneFor(zone);
  if (!formatters.has(timeZone)) formatters.set(timeZone, new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
  }));
  const values = {};
  for (const { type, value } of formatters.get(timeZone).formatToParts(ms)) {
    if (type !== 'literal') values[type] = Number(value);
  }
  const { year, month, day, hour, minute } = values;
  return {
    ms, day, month, hour, minute, weekday: new Date(Date.UTC(year, month - 1, day)).getUTCDay(),
    slot: `${zone}/${year}/${month}/${day}/${hour}/${Math.floor(minute / 15)}`,
  };
}

export class BellClock {
  #previous;
  #played = new Set();
  reset() { this.#previous = undefined; }
  poll(time, sceneStep = 0, scale = 1, hasChurches = true) {
    if (!time) return null;
    const previous = this.#previous;
    this.#previous = time.ms;
    const boundary = Math.floor(time.ms / QUARTER) * QUARTER;
    const crossed = previous !== undefined && previous < boundary &&
      time.ms - previous <= Math.min(QUARTER, Math.max(2_000, (sceneStep + 0.1) * scale * 1000));
    if (!hasChurches || (time.ms - boundary > 1700 && !crossed) || this.#played.has(time.slot)) return null;
    this.#played.add(time.slot);
    if (this.#played.size > 384) this.#played.delete(this.#played.values().next().value);
    const quarter = Math.floor(time.minute / 15);
    return {
      count: quarter || time.hour % 12 || 12, quarter,
      peal: quarter ? null : time.hour === 12 || time.hour === 18 ? 'angelus'
        : time.weekday === 0 && time.hour === 11 ? 'mass' : null,
    };
  }
}

export function bellStrikes({ count, quarter, peal }, seed, chapel = false) {
  const variant = chapel ? 4 + seed % 4 : seed % 5, strikes = [];
  for (let i = 0; i < count; i++) {
    strikes.push(quarter
      ? { delay: i * 0.83, variant: Math.min(7, variant + 2), gain: 0.64 }
      : { delay: i * (chapel ? 1.28 : 1.63), variant, gain: 0.87 });
  }
  if (peal) {
    const start = strikes.at(-1).delay + 1.45;
    const pattern = peal === 'angelus' ? [0, 0, 0, 1, 1, 1, 0, 0, 0] : [0, 2, 1, 0, 3, 1, 0];
    for (let i = 0; i < pattern.length; i++) {
      const gap = peal === 'angelus' ? Math.floor(i / 3) * 1.4 : 0;
      strikes.push({ delay: start + i * 0.58 + gap, variant: (variant + pattern[i]) % 8, gain: 0.7 });
    }
  }
  return strikes;
}

export const BELL_RANGE = 2_200;

export function bellTravel(distance, seed) {
  // A fixed parish offset holds across tiles and for listeners on opposite banks.
  const phase = 0.25 + 4.5 * (hash32(seed, 207) / 0x100000000);
  return { delay: phase + distance / 343, gain: Math.max(0, Math.min(1, (BELL_RANGE - distance) / 650)) };
}

export function fadoHours(time) {
  return Boolean(time && (time.hour >= 21 || time.hour < 1));
}

export function birdVariant(cover, month, coast, seed) {
  const spring = month >= 3 && month <= 6;
  if (coast) return spring ? 3 : 0;
  if ([LC.FOREST_MIXED, LC.FOREST_CONIFER, LC.FOREST_BROADLEAF, LC.CORK_OAK].includes(cover)) {
    return spring ? 2 + hash32(seed) % 2 : 1;
  }
  if ([LC.BUILTUP, LC.PLAZA, LC.RESIDENTIAL, LC.INDUSTRIAL].includes(cover)) return spring ? 1 : 0;
  return spring ? 4 + hash32(seed) % 2 : 5;
}

export function wildlife(time, night, cover, style, rain, wind, weather = {}) {
  const { hour = 15, month = 6 } = time ?? {};
  const urban = [LC.BUILTUP, LC.PLAZA, LC.RESIDENTIAL, LC.ROAD_SURFACE, LC.INDUSTRIAL].includes(cover);
  const summer = month >= 6 && month <= 9;
  const south = [STYLE.ALENTEJO_WHITE, STYLE.EVORA_HISTORIC, STYLE.ALGARVE].includes(style);
  const hot = Number.isFinite(weather.temperature) ? weather.temperature >= 26 : rain < 0.3
    && (month === 7 || month === 8 || hour >= 14 && hour < 18 || weather.heat > 0.25);
  const quiet = (1 - 0.85 * rain) * (1 - Math.min(0.65, wind / 44));
  const dawn = hour >= 5 && hour <= 9;
  return {
    cicadas: summer && south && hot && hour >= 12 && hour < 19 && night < 0.3 ? quiet * (urban ? 0.46 : 0.95) : 0,
    crickets: month >= 4 && month <= 10 ? quiet * night * (urban ? 0.35 : 0.9) : 0,
    birds: quiet * (1 - night) * (dawn ? 1 : 0.59) * (urban ? 0.56 : 1),
    frogs: quiet * (0.33 + 0.64 * night) * (month >= 3 && month <= 10 ? 1 : 0.35),
  };
}
