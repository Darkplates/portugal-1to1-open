import { hash32 } from '../../shared/hash.js';
import { bridgeStation } from '../landmarks/bridge-decks.js';
import { bridgeTrafficProfile, bridgeTransitDatum } from '../landmarks/bridge-line-profile.js';
import { runningLengths, samplePath } from './graph.js';
import { carriageLift } from './rail-corridors.js';

const DAY = 86_400;
const getOffset = timeZone => new Intl.DateTimeFormat('en-GB', { timeZone, timeZoneName: 'shortOffset' });
const offsetFormatters = new Map([
  ['Europe/Lisbon', getOffset('Europe/Lisbon')],
  ['Atlantic/Azores', getOffset('Atlantic/Azores')],
]);
const OFFSET_CACHE_LIMIT = 48;
const offsetCache = new Map();
const BELL_MODELS = new Set(['tram', 'portoTram', 'articulated', 'funicular']);
const bridgeServices = new Map([
  ['Alfa-Sul', { profile: bridgeTrafficProfile(0, 22281159), approachRailhead: .175 }],
  ['Porto-D', { profile: bridgeTrafficProfile(0, 31572985), approachRailhead: .05 }],
  ['Alfa-Norte', { profile: bridgeTrafficProfile(0, 14262188), approachRailhead: .175 }],
  ['CP-Porto-Aveiro', { profile: bridgeTrafficProfile(0, 14262188), approachRailhead: .175 }],
]);

function bridgeCarriageHeight(route, { profile, approachRailhead }, at) {
  const { e, n, h } = at;
  const datum = bridgeTransitDatum(0, route, e, n, h, true);
  // An unchanged sample may already be on the deck. Check a second datum
  // so the shared adapter remains responsible for the corridor limits.
  if (datum === h && bridgeTransitDatum(0, route, e, n, h + 1, true) === h + 1) return h;
  const s = bridgeStation(profile.axis, e, n), [lo, hi] = profile.range;
  const outside = Math.max(lo - s, s - hi, 0);
  const feather = Math.min(1, (profile.blend - outside) / 18);
  // Submission adds .067 m. Match the procedural railhead on the ramp
  // and feather the contact convention into the unchanged track.
  return datum + (approachRailhead * outside / profile.blend - carriageLift) * feather;
}

function fitBridgeCarriage(route, bridge, path, along, span, at) {
  const h = bridgeCarriageHeight(route, bridge, at);
  if (h === at.h) return;
  at.h = h;
  const a = samplePath(path, along - span), b = samplePath(path, along + span);
  const distance = Math.hypot(b.e - a.e, b.n - a.n);
  if (distance > 0) at.grade = (bridgeCarriageHeight(route, bridge, b) - bridgeCarriageHeight(route, bridge, a)) / distance;
}

export const CONSISTS = Object.freeze({
  alfa: {
    spacing: 25.8, front: 'alfaCab', middle: 'alfaCoach', count: 6,
  },
  emuLisbon: {
    spacing: 20.3, front: 'emuLisbonCab', middle: 'emuLisbonCoach', count: 4,
  },
  emuPorto: {
    spacing: 17.1, front: 'emuPortoCab', middle: 'emuPortoCoach', count: 4,
  },
  diesel: {
    spacing: 20.6, front: 'dieselCab', middle: 'dieselCoach', count: 3,
  },
  metroPorto: {
    spacing: 11.6, front: 'metroPortoCab', middle: 'metroPortoCoach', count: 3,
  },
  metroLisbon: {
    spacing: 16.4, front: 'metroLisbonCab', middle: 'metroLisbonCoach', count: 3,
  },
  articulated: {
    spacing: 11.3, front: 'articulatedCab', middle: 'articulatedCoach', count: 3,
  },
});

export function decodePath(record) {
  const { packed, stops = [], vertices } = record;
  const bytes = atob(packed), points = new Float64Array(vertices * 3);
  const hidden = new Uint8Array(vertices);
  const previous = [0, 0, 0];
  let p = 0;
  for (let i = 0; i < vertices; i++) {
    for (let col = 0; col < 3; col++) {
      let shift = 0, value = 0, byte;
      do {
        if (p >= bytes.length || shift > 28) throw new RangeError('Corrupt transport path');
        byte = bytes.charCodeAt(p++);
        value |= (byte & 127) << shift;
        shift += 7;
      } while (byte & 128);
      previous[col] += (value >>> 1) ^ -(value & 1);
      points[i * 3 + col] = previous[col] / 100;
    }
    hidden[i] = bytes.charCodeAt(p++);
  }
  if (p !== bytes.length || vertices < 2) throw new RangeError('Corrupt transport vertex count');
  return createPath(points, stops, hidden);
}

export function createPath(points, stops = [], hidden = new Uint8Array(points.length / 3)) {
  const lengths = runningLengths(points);
  return { points, lengths, length: lengths.at(-1), stops, hidden };
}

function leg(start, end, speed, time, water) {
  const acceleration = water ? 0.21 : 0.75;
  const cruise = Math.min(speed, Math.sqrt((end - start) * acceleration));
  const ramp = cruise / acceleration;
  const middle = Math.max(0, (end - start - cruise * ramp) / cruise);
  return { time, duration: ramp * 2 + middle, start, end, ramp, middle, acceleration, cruise };
}

export function createService(spec, paths) {
  const interval = spec.every * 60;
  const directions = paths.map((path, dir) => {
    const stops = path.stops.filter(([distance]) => distance > 0 && distance < path.length);
    const legs = [];
    let start = 0, time = 0;
    for (const [end, name] of [...stops, [path.length, '']]) {
      if (end <= start) continue;
      const journey = leg(start, end, spec.speed, time, spec.water);
      time += journey.duration;
      journey.name = name;
      journey.dwell = end === path.length ? 0 : spec.dwell;
      time += journey.dwell;
      legs.push(journey);
      start = end;
    }
    const bounds = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < path.points.length; i += 3) {
      bounds[0] = Math.min(bounds[0], path.points[i]); bounds[1] = Math.min(bounds[1], path.points[i + 1]);
      bounds[2] = Math.max(bounds[2], path.points[i]); bounds[3] = Math.max(bounds[3], path.points[i + 1]);
    }
    return { dir, path, legs, duration: time, bounds };
  });
  const seed = hash32(...Array.from(spec.id, char => char.codePointAt(0)));
  return { ...spec, interval, directions, seed };
}

export function localServiceSeconds(unixSeconds, timeZone = 'Europe/Lisbon') {
  const halfHour = Math.floor(unixSeconds / 1800);
  const key = timeZone + '/' + halfHour;
  const formatter = offsetFormatters.get(timeZone) ?? offsetFormatters.get('Europe/Lisbon');
  let offset = offsetCache.get(key);
  if (offset === undefined) {
    const zone = formatter.formatToParts(new Date(halfHour * 1_800_000))
      .find(part => part.type === 'timeZoneName')?.value;
    offset = Number(zone?.slice(3) || 0) * 3600;
    if (offsetCache.size >= OFFSET_CACHE_LIMIT) offsetCache.delete(offsetCache.keys().next().value);
    offsetCache.set(key, offset);
  }
  return unixSeconds + offset;
}

function timingAt(direction, elapsed) {
  const { legs } = direction;
  let lo = 0, hi = legs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    const leg = legs[mid];
    if (leg.time + leg.duration + leg.dwell <= elapsed) lo = mid + 1;
    else hi = mid;
  }
  const link = legs[lo], t = elapsed - link.time;
  if (t >= link.duration) return { s: link.end, speed: 0, stop: link.name, stopStarted: link.time + link.duration };
  if (t < link.ramp) return { s: link.start + 0.5 * link.acceleration * t ** 2, speed: link.acceleration * t };
  const left = link.duration - t;
  if (left < link.ramp) return { s: link.end - 0.5 * link.acceleration * left ** 2, speed: link.acceleration * left };
  return { s: link.start + link.cruise * (t - link.ramp / 2), speed: link.cruise };
}

function nearBounds(bounds, player, radius) {
  return player.e >= bounds[0] - radius && player.e <= bounds[2] + radius &&
    player.n >= bounds[1] - radius && player.n <= bounds[3] + radius;
}

function servicePhase(service, civilDay, dir) {
  // A small fixed daily phase offset gives shared, reproducible departures without copying a live schedule.
  const dayShift = (hash32(service.seed, civilDay) / 0x100000000) * service.interval * 0.24;
  return (service.model === 'funicular' ? 0 : dir * service.interval * 0.51) + dayShift;
}

export function collectTransit(services, time, player, radius, mountedRail) {
  if (!Number.isFinite(time)) return [];
  const poses = [];
  const civilDay = Math.floor(time / DAY);
  const limit2 = radius ** 2;
  for (const service of services) {
    if (service.zone !== player.zone) continue;
    const consist = CONSISTS[service.model];
    const bridge = service.zone === 0 && bridgeServices.get(service.id);
    const pad = consist ? consist.count * consist.spacing : 25;
    for (const direction of service.directions) {
      if (!nearBounds(direction.bounds, player, radius + pad)) continue;
      for (let day = civilDay - 1; day <= civilDay; day++) {
        const first = day * DAY + service.hours[0] * 3600 + servicePhase(service, day, direction.dir);
        const last = day * DAY + service.hours[1] * 3600;
        const minimum = Math.max(0, Math.ceil((time - direction.duration - first) / service.interval));
        const maximum = Math.floor((Math.min(time, last) - first) / service.interval);
        for (let k = minimum; k <= maximum; k++) {
          const depart = first + k * service.interval;
          const state = timingAt(direction, time - depart);
          const id = `${service.id}/${direction.dir}/${day}/${k}`;
          const basis = samplePath(direction.path, state.s, {}, 2);
          if ((basis.e - player.e) ** 2 + (basis.n - player.n) ** 2 > (radius + pad) ** 2) continue;
          const firstVisible = poses.length;
          for (let i = 0; i < (consist?.count ?? 1); i++) {
            // Centre the formation on the timetable position. Sample each carriage on the mapped track.
            const along = consist ? state.s + ((consist.count - 1) / 2 - i) * consist.spacing : state.s;
            if (along < 0 || along > direction.path.length) continue;
            const span = consist ? Math.min(consist.spacing * 0.42, 8) : 2;
            const at = consist ? samplePath(direction.path, along, {}, span) : basis;
            if (direction.path.hidden[at.segment] || (at.e - player.e) ** 2 + (at.n - player.n) ** 2 > limit2) continue;
            if (bridge?.profile) fitBridgeCarriage(service.id, bridge, direction.path, along, span, at);
            if (consist && mountedRail?.active.size) {
              const bogie = (consist.spacing - .21) * .305;
              mountedRail.fit(service.id, direction, along, bogie, at);
            }
            if (service.model === 'funicular') {
              // The paired runs share a centreline in the route catalogue.
              at.e += at.dn * 1.22;
              at.n -= at.de * 1.22;
            }
            const reverseCab = i !== 0 && i === (consist?.count ?? 0) - 1;
            const model = consist ? ((i === 0 || reverseCab) ? consist.front : consist.middle) : service.model;
            const reverse = reverseCab !== (service.model === 'funicular' && direction.dir === 1);
            const yaw = Math.atan2(-at.de, at.dn) + (reverse ? Math.PI : 0);
            const grade = service.model === 'funicular' ? 0 : Math.atan(at.grade) * (reverse ? -1 : 1);
            poses.push({ id, index: i, model, route: service.routeName ?? service.id, at, yaw, grade, speed: state.speed,
              stop: state.stop, bellAt: poses.length === firstVisible && BELL_MODELS.has(service.model) &&
                state.stopStarted !== undefined ? depart + state.stopStarted : undefined });
          }
        }
      }
    }
  }
  return poses;
}
