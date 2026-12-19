import { ZONE } from '../../shared/enums.js';

const DEG = Math.PI / 180;
const DAY = 86_400_000;
const wrap = (value, range) => ((value % range) + range) % range;
const formatters = new Map();

export function timeZoneFor(zone) {
  if ([ZONE.AZORES_W, ZONE.AZORES_C, ZONE.AZORES_E].includes(zone)) return 'Atlantic/Azores';
  return zone === ZONE.MADEIRA ? 'Atlantic/Madeira' : 'Europe/Lisbon';
}

function localParts(instant, timeZone) {
  if (!formatters.has(timeZone)) {
    formatters.set(timeZone, new Intl.DateTimeFormat('en-GB', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }));
  }
  return Object.fromEntries(formatters.get(timeZone).formatToParts(instant)
    .filter(part => part.type !== 'literal').map(part => [part.type, Number(part.value)]));
}

export function localDate(instant, timeZone) {
  return formatDay(localParts(instant, timeZone));
}

function formatDay({ year, month, day }) {
  return [year, month, day].map(part => String(part).padStart(2, '0')).join('-');
}

export function civilTime(instant, zone) {
  const parts = localParts(instant, timeZoneFor(zone));
  return { day: formatDay(parts), hour: parts.hour + parts.minute / 60 };
}

export function goldenHour(day, lat, lon, zone) {
  const timeZone = timeZoneFor(zone);
  let low = 13, high = 23;
  for (let i = 0; i < 12; i++) {
    const hour = (low + high) / 2;
    const elevation = solarPosition(lat, lon, localTimeToUtc(day, hour, timeZone)).elevation;
    if (elevation > 5) low = hour;
    else high = hour;
  }
  return Math.round((low + high) * 30) / 60;
}

function utcOffset(instant, zone) {
  const p = localParts(instant, zone);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - instant;
}

export function localTimeToUtc(date, hour, zone) {
  const day = Date.parse(`${date}T00:00:00Z`);
  if (!Number.isFinite(day) || !Number.isFinite(hour)) return NaN;
  const local = day + Math.round(hour * 3_600) * 1_000;
  const candidates = [...new Set([utcOffset(local - DAY, zone), utcOffset(local + DAY, zone)])]
    .map(offset => local - offset).sort((a, b) => a - b);
  // At a repeated hour choose the earlier instant. At a skipped hour advance
  // by the DST gap, preserving the requested minutes.
  return candidates.find(time => time + utcOffset(time, zone) === local) ?? candidates.at(-1);
}

function refraction(elevation) {
  if (elevation > 85) return 0;
  const tan = Math.tan(elevation * DEG);
  if (elevation > 5) return (58.1 / tan - 0.07 / tan ** 3 + 0.000086 / tan ** 5) / 3_600;
  if (elevation > -0.575) {
    return (1735 + elevation * (-518.2 + elevation * (103.4 + elevation * (-12.79 + elevation * 0.711)))) / 3_600;
  }
  return -20.772 / tan / 3_600;
}

// NOAA Global Monitoring Laboratory solar position equations (Meeus).
// Latitude and longitude are degrees north and east, and the instant is UTC.
export function solarPosition(lat, lon, instant) {
  const jd = Number(instant) / DAY + 2_440_587.5;
  const t = (jd - 2_451_545) / 36_525;
  const meanLon = wrap(280.46646 + t * (36000.76983 + t * 0.0003032), 360);
  const anomaly = (357.52911 + t * (35999.05029 - 0.0001537 * t)) * DEG;
  const eccentricity = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
  const centre = Math.sin(anomaly) * (1.914602 - t * (0.004817 + 0.000014 * t)) +
    Math.sin(2 * anomaly) * (0.019993 - 0.000101 * t) + Math.sin(3 * anomaly) * 0.000289;
  const omega = (125.04 - 1934.136 * t) * DEG;
  const apparentLon = (meanLon + centre - 0.00569 - 0.00478 * Math.sin(omega)) * DEG;
  const meanTilt = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60;
  const tilt = (meanTilt + 0.00256 * Math.cos(omega)) * DEG;
  const declination = Math.asin(Math.sin(tilt) * Math.sin(apparentLon));
  const y = Math.tan(tilt / 2) ** 2;
  const l = meanLon * DEG;
  const equationOfTime = 4 / DEG * (y * Math.sin(2 * l) - 2 * eccentricity * Math.sin(anomaly) +
    4 * eccentricity * y * Math.sin(anomaly) * Math.cos(2 * l) -
    0.5 * y * y * Math.sin(4 * l) - 1.25 * eccentricity * eccentricity * Math.sin(2 * anomaly));
  const minutes = wrap(Number(instant), DAY) / 60_000;
  const hourAngle = (wrap(minutes + equationOfTime + 4 * lon, 1_440) / 4 - 180) * DEG;
  const phi = lat * DEG;
  const east = -Math.cos(declination) * Math.sin(hourAngle);
  const north = Math.cos(phi) * Math.sin(declination) - Math.sin(phi) * Math.cos(declination) * Math.cos(hourAngle);
  const up = Math.sin(phi) * Math.sin(declination) + Math.cos(phi) * Math.cos(declination) * Math.cos(hourAngle);
  const azimuth = wrap(Math.atan2(east, north) / DEG, 360);
  const geometricElevation = Math.atan2(up, Math.hypot(north, east)) / DEG;
  const elevation = geometricElevation + refraction(geometricElevation);
  const horizontal = Math.cos(elevation * DEG);
  return {
    azimuth, elevation, geometricElevation, equationOfTime,
    direction: [horizontal * Math.sin(azimuth * DEG), Math.sin(elevation * DEG), -horizontal * Math.cos(azimuth * DEG)],
  };
}
