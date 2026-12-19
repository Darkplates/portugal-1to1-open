import { hash32 } from '../../shared/hash.js';
import { insidePolygon } from '../decor/sites.js';
import { roadClearance } from './civic-sites.js';
import { laneSurface } from './lane-surface.js';
import { connectedWaiters, passengerHip, waitingStyles } from './waiting-style.js';

const waterfront = new Set(['gnd.bank', 'gnd.platform', 'gnd.quay', 'gnd.kerb']);
const station = new Set(['gnd.rail-platform', 'gnd.railPlatform']);
const platformStyles = new Set([29, 30, 31, 32]);
const seats = new Map([['rail-seat', .4445], ['bench', .431], ['bench-garden', .438], ['bench-aliados', .4885]]);
const dress = [0x495767, 0x74648a, 0x8e5148, 0xa59c79, 0x496653, 0x92566d, 0xb7af97, 0x364761];
const work = [0x236481, 0xb07d39, 0x685543, 0x42565d, 0x795350, 0x2d685c];

export function gatheringOpen(kind, weekday, hour, dry) {
  if (kind === 'church') return dry && weekday === 0 && hour >= 9.5 && hour < 12.5;
  if (kind === 'quay') return dry && hour >= 6 && hour < 15;
  if (kind === 'watch') return dry && hour >= 8 && hour < 19;
  return hour >= 6 && hour < 22.75;
}

export function platformRanges(mesh) {
  if (station.has(mesh.key)) return [0, mesh.indices.length];
  if (mesh.key !== 'gnd.kerb') return [];
  const styles = mesh.attrs?.aGroundStyle?.array;
  if (!styles) return [];
  const ranges = [];
  for (let i = 0; i < mesh.indices.length; i += 3) {
    if (!platformStyles.has(styles[mesh.indices[i]])) continue;
    if (ranges.at(-1) === i) ranges[ranges.length - 1] += 3;
    else ranges.push(i, i + 3);
  }
  return ranges;
}

function mountedSeats(payload) {
  const found = [];
  for (const { model, matrices } of payload.instances ?? []) {
    const height = seats.get(model.split('@')[0]);
    if (!height) continue;
    for (let i = 0; i < matrices.length; i += 16) {
      const x = matrices[i + 12], y = -matrices[i + 14], h = matrices[i + 13];
      const scale = matrices[i + 5], yaw = Math.atan2(-matrices[i + 2], matrices[i]);
      if (Number.isFinite(x + y + h + scale + yaw) && scale > 0) found.push({ x, y, h, seat: height * scale, yaw });
    }
  }
  return found;
}

export function fitGatherings(groups, payload, ground, clear) {
  if (!groups.length) return groups;
  const { originX, originY } = payload;
  const buildFloor = keys => laneSurface(payload, null, m => keys.has(m.key) ? [0, m.indices.length] : []);
  const hasRail = groups.some(g => g.kind === 'rail');
  const rail = hasRail ? laneSurface({ ...payload, terrain: undefined }, null, platformRanges) : undefined;
  const benches = hasRail ? mountedSeats(payload) : [];
  const poles = (payload.instances ?? []).filter(({ model }) => model.split('@')[0] === 'bus-pole');
  const usedBenches = new Set();
  const quay = groups.some(g => g.kind === 'quay' || g.kind === 'watch') ? buildFloor(waterfront) : undefined;
  const rails = (payload.instances ?? []).filter(b => /(?:^|[-.])(?:rail|railing|fence)(?:$|[-@])/.test(b.model));
  return groups.flatMap(group => {
    const floor = group.kind === 'rail' ? rail : group.kind === 'quay' || group.kind === 'watch' ? quay : undefined;
    const fit = p => {
      const base = ground(p.x, p.y, p.h);
      const railSite = group.kind === 'rail';
      const fallback = railSite ? -Infinity : base;
      const lifted = floor?.(originX + p.x, originY + p.y, fallback) ?? fallback;
      if (railSite && !Number.isFinite(lifted)) return;
      const h = Math.max(base, lifted);
      // The sampled triangles are surface families only. A high isolated
      // triangle or a steep plinth is no substitute for the planned floor.
      if (h - p.h > 1.05 || p.h - h > .34 || !clear(p.x, p.y, h)) return;
      return { ...p, h: h + .012 };
    };
    const centre = fit(group), people = group.people.map(fit).filter(Boolean);
    if (group.kind === 'rail' || group.kind === 'bus') {
      const waiting = connectedWaiters(people);
      if (group.kind === 'bus') {
        const pole = group.compact && mountedStopPole(poles, group.stop);
        const compact = pole && fitStopGroup(group.compact, pole, fit, waiting, group.people.length);
        if (compact) return [{ ...group, people: compact }];
        return waiting.length < 2 ? [] : [{ ...group, people: waiting }];
      }
      if (!group.polygon) return [];
      const authorised = (x, y) => insidePolygon([group.polygon], x, y);
      const result = waiting.length < 2 ? [] : [{ ...(centre ?? group), people: waiting }];
      if (!benches.length) return result;
      const drive = roadClearance(group.roadways);
      const offRoad = (x, y) => !drive(x, y, .34, true) &&
        !(group.carAreas ?? []).some(rings => insidePolygon(rings, x, y));
      for (const p of benches) {
        const key = [p.x.toFixed(2), p.y.toFixed(2)].join('/');
        if (usedBenches.has(key) || !authorised(p.x, p.y) || !offRoad(p.x, p.y)) continue;
        const x = p.x - .38 * Math.sin(p.yaw), y = p.y + .38 * Math.cos(p.yaw);
        const deck = rail?.(originX + x, originY + y, -Infinity);
        if (!authorised(x, y) || !offRoad(x, y) || !Number.isFinite(deck) || Math.abs(deck - p.h) > .27 ||
            !clear(p.x, p.y, p.h, true) || !clear(x, y, deck, true)) continue;
        const seated = { ...p, h: deck, seat: p.h + p.seat - deck };
        if (seated.seat < .18 || seated.seat > .73 || waiting.some(q => separation(q, seated) < .64)) continue;
        usedBenches.add(key);
        if (waiting.length >= 2 && waiting.every(q => separation(q, seated) >= .64) &&
            waiting.some(q => separation(q, seated) <= 2.45) && waiting.length < group.people.length) {
          result[0].people = [seated, ...waiting];
        } else {
          result.push({ ...group, ...seated, id: hash32(group.source, Math.round(p.x * 100), Math.round(p.y * 100)),
            people: [seated], bench: true });
        }
      }
      return result;
    }
    if (!centre || people.length < 2) return [];
    const line = centre.rail;
    if (!line) return [{ ...centre, people }];
    const mounted = rails.some(({ matrices }) => {
      for (let i = 0; i < matrices.length; i += 16) {
        if (Math.hypot(matrices[i + 12] - line.x, -matrices[i + 14] - line.y) < 2.3 &&
            Math.abs(matrices[i + 13] - line.h) < 1.7) return true;
      }
      return false;
    });
    const deck = quay?.(originX + line.x, originY + line.y, line.h) ?? line.h;
    const rendered = mounted || deck > centre.h + .38;
    return [{ ...centre, people, rail: rendered ? undefined : { ...line, h: Math.max(centre.h, deck) } }];
  });
}

const separation = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function mountedStopPole(batches, stop) {
  for (const { matrices } of batches) for (let i = 0; i < matrices.length; i += 16) {
    const p = { x: matrices[i + 12], y: -matrices[i + 14] };
    if (separation(p, stop) < .75) return p;
  }
}

function fitStopGroup(points, pole, fit, waiting, capacity) {
  const people = [];
  for (const p of points.slice().sort((a, b) => separation(a, pole) - separation(b, pole))) {
    const d = separation(p, pole);
    if (d < .53 || d > 3.5) continue;
    const nearest = people.length ? Math.min(...people.map(q => separation(p, q))) : 1;
    if (nearest < .66 || nearest > 2.35) continue;
    const fitted = fit(p);
    if (fitted) people.push(fitted);
    if (people.length >= capacity) break;
  }
  if (people.length < Math.max(2, waiting.length)) return;
  const average = group => group.reduce((sum, p) => sum + separation(p, pole), 0) / group.length;
  if (waiting.length && average(people) >= average(waiting) - .1) return;
  return people;
}

function aboveWater(ocean, tile, p) {
  const water = p.h < 4 ? ocean?.sampleSurface?.(tile.originX + p.x, tile.originY + p.y) : undefined;
  return !Number.isFinite(water) || p.h >= water + .24;
}

export function gatherCandidates(tile, group, clock, add) {
  if (!gatheringOpen(group.kind, clock.weekday, clock.hour, clock.dry)) return;
  const seed = hash32(group.id, clock.day);
  const crew = group.kind === 'quay', wait = group.kind === 'rail' || group.kind === 'bus';
  const busy = clock.hour < 10 || clock.hour >= 16;
  const people = group.people.filter(p => aboveWater(clock.ocean, tile, p));
  if (wait) {
    if (people.length < 2 && !people.some(p => p.seat)) return;
    const count = busy ? people.length : Math.max(2, Math.ceil(people.length * .63));
    const selected = connectedWaiters(people).slice(0, count);
    const styles = waitingStyles(seed, selected.length);
    const waiting = { id: group.id, kind: group.kind, source: group.source, yaw: group.yaw };
    for (const [i, p] of selected.entries()) {
      const { prop, top, stature } = styles[i];
      const h = p.seat ? p.h + p.seat - passengerHip * stature : p.h;
      add(tile, { ...p, h, stature, waiting }, p.seat ? 'passenger-seated' : 'passenger',
        hash32(seed, i), top, prop, 1.05, undefined, undefined, true);
    }
    return;
  }
  if (people.length < 2) return;
  let host;
  if (crew && aboveWater(clock.ocean, tile, group)) {
    host = add(tile, group, 'quay-kit', seed, 0xffffff, 0, 1.4, [.82, .64], undefined, true);
  }
  if (group.rail) host = add(tile, group.rail, 'quay-rail', seed, 0xffffff, 0, 1.8, undefined, undefined, true);
  for (const [i, person] of people.entries()) {
    const member = hash32(seed, i);
    const role = crew ? 'dockhand' : 'gather';
    const phase = role === 'gather' && group.kind === 'church' && i % 2 === 0 ? 1 : 0;
    add(tile, person, role, member, crew ? work[member % work.length] : dress[member % dress.length],
      phase, 1.05, undefined, host, true);
  }
}
