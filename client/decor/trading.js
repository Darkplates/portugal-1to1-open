import { civilTime } from '../engine/solar.js';
import { hash32 } from '../../shared/hash.js';

const days = ['Su','Mo','Tu','We','Th','Fr','Sa'];
const minute = (h,m) => Number(h)*60+Number(m);

// Compile common weekly OSM rules once, outside the render loop. Ignore
// unsupported calendars as a whole rather than inventing holiday hours.
export function weeklyHours(source) {
  if (!source || source === '24/7') return;
  const week = Array.from({length:7},()=>[]);
  for (const rule of source.split(';')) {
    const match = rule.trim().match(/^(?:([A-Za-z,-]+)\s+)?(off|closed|[\d:, -]+)$/);
    if (!match) return;
    const selected = new Set();
    for (const span of (match[1] || 'Mo-Su').split(',')) {
      const [a,b=a,...extra] = span.split('-').map(d=>days.indexOf(d));
      if (a<0 || b<0 || extra.length) return;
      for (let d=a; ; d=(d+1)%7) {
        selected.add(d);
        if (d===b) break;
      }
    }
    for (const d of selected) week[d] = [];
    if (/^(off|closed)$/.test(match[2])) continue;
    for (const range of match[2].split(',')) {
      const times = range.trim().match(/^([01]?\d|2[0-3]):([0-5]\d)\s*-\s*([01]?\d|2[0-4]):([0-5]\d)$/);
      if (!times) return;
      const from = minute(times[1],times[2]), end = minute(times[3],times[4]);
      if (end>1440) return;
      for (const d of selected) week[d].push([from,end<=from ? end+1440 : end]);
    }
  }
  return week;
}

export function shopClock(date, zone) {
  if (!Number.isFinite(date?.getTime?.())) return;
  const { day, hour } = civilTime(date,zone);
  return { day:new Date(day).getUTCDay(), minute:Math.round(hour*60) };
}

export function shutterClosed(item, share, night, clock) {
  if (clock && item.hours) {
    const {day, minute:m} = clock;
    return !item.hours[day].some(([start,end])=>m>=start && m<end) &&
      !item.hours[(day+6)%7].some(([,end])=>m+1440<end);
  }
  if (item.service) return !!clock && night>=.58 && clock.minute<360;
  return item.shutter < share || (item.nightClose === true && night >= .58);
}

export const dimDisplay = item => item.shutter !== undefined && hash32(item.pointId,0x3537)%100<40;
