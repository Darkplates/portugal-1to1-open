import { ZONE } from '../../shared/enums.js';
import { civilTime, localTimeToUtc, timeZoneFor } from '../engine/solar.js';

const DAY = 86_400_000;
export const FIREWORK_SECONDS = 480;
export const EVENT = Object.freeze({
  antonio: 1, joao: 2, pedro: 4, christmas: 8, torres: 16, ovar: 32, bloom: 64,
});
const INACTIVE = Object.freeze({ mask: 0, fireTime: -1 });
const easters = new Map();

// Gregorian computus (Meeus/Jones/Butcher). The result is a civil day in UTC notation.
export function easterSunday(year) {
  const a = year % 19;
  const b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4;
  const h = (19 * a + b - d - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * e + 2 * Math.floor(c / 4) - h - c % 4) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return Date.UTC(year, Math.floor(n / 31) - 1, n % 31 + 1);
}

export function eventsOnDay(day) {
  const [year, month, date] = day.split('-').map(Number);
  if (!Number.isInteger(year) || !(month >= 1 && month <= 12) || !(date >= 1 && date <= 31)) return 0;
  if (month === 12 || (month === 1 && date <= 6)) return EVENT.christmas;
  if (month === 6) {
    let active = EVENT.bloom;
    if (date === 12 || date === 13) active |= EVENT.antonio;
    if (date === 23 || date === 24) active |= EVENT.joao;
    if (date === 28 || date === 29) active |= EVENT.pedro;
    return active;
  }
  if (month === 5 && date >= 21) return EVENT.bloom;
  if (month < 2 || month > 3) return 0;
  if (!easters.has(year)) {
    if (easters.size >= 8) easters.delete(easters.keys().next().value);
    easters.set(year, easterSunday(year));
  }
  const daysUntilEaster = (easters.get(year) - Date.UTC(year, month - 1, date)) / DAY;
  const torres = daysUntilEaster >= 46 && daysUntilEaster <= 51;
  const ovar = daysUntilEaster >= 47 && daysUntilEaster <= 50;
  return (torres ? EVENT.torres : 0) | (ovar ? EVENT.ovar : 0);
}

export function createCalendar() {
  let minute, lastZone, day, midnight, state = INACTIVE;
  return (date, zone) => {
    const now = date instanceof Date ? date.getTime() : NaN;
    if (!Number.isFinite(now)) return INACTIVE;
    const tick = Math.floor(now / 60_000);
    if (tick !== minute || zone !== lastZone) {
      minute = tick;
      lastZone = zone;
      const local = civilTime(now, zone);
      if (local.day !== day) {
        const mask = eventsOnDay(local.day);
        if (state.mask !== mask) state = mask ? Object.freeze({ mask, fireTime: -1 }) : INACTIVE;
      }
      day = local.day;
      midnight = zone === ZONE.MADEIRA && day.endsWith('-01-01') && local.hour < 8 / 60
        ? localTimeToUtc(day, 0, timeZoneFor(zone)) : undefined;
    }
    if (midnight === undefined) return state;
    const seconds = (now - midnight) / 1_000;
    return seconds >= 0 && seconds < FIREWORK_SECONDS ? { mask: state.mask, fireTime: seconds } : state;
  };
}
