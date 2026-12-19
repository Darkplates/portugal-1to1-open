const dayMs = 86_400_000;
const inHours = (hour, start, end) => hour >= start && hour < end;

export const tabuleirosYear = year => year >= 2023 && (year - 2023) % 4 === 0;

export function tabuleirosDay(year) {
  if (!tabuleirosYear(year)) return;
  const first = new Date(Date.UTC(year, 6, 1)).getUTCDay();
  return 8 + (7 - first) % 7;
}

export function feastNight(festival, monthDay, hour) {
  if (festival === 'lisbon') return monthDay === 612 && hour >= 18 ||
    monthDay === 613 && (hour < 3.5 || hour >= 18);
  if (festival === 'porto') return monthDay === 623 && hour >= 19 || monthDay === 624 && (hour < 4.5 || hour >= 19);
  return false;
}

export function festivalOpen(festival, kind, day, hour) {
  if (!Number.isInteger(day) || !inHours(hour,0,24)) return false;
  const date = new Date(day*dayMs), year = date.getUTCFullYear();
  const monthDay = (date.getUTCMonth()+1)*100 + date.getUTCDate();
  if (kind === 'fireworks') return festival === 'porto' && monthDay === 624 && inHours(hour,0,8/60);
  if (festival === 'lisbon' || festival === 'porto') return feastNight(festival,monthDay,hour);
  if (festival === 'viana') return monthDay >= 819 && monthDay <= 821 && inHours(hour,10,20.5);
  if (festival === 'tomar') return monthDay === 700+tabuleirosDay(year) && inHours(hour,15.5,19);
  return false;
}
