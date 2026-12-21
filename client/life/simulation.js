import { scaleProfiles } from '../engine/quality-budgets.js';
﻿import { RF, ROAD, STYLE } from '../../shared/enums.js';
import { initialTraffic, bendSpeed } from './initial-traffic.js';
import { hash32 } from '../../shared/hash.js';
import { eveningHour, FOOD_CLOSE_END, VenueIndex } from '../characters/venue-hours.js';
import { CAR_BODIES, carBody } from '../props/vehicle-fleet.js';
import { GAIT_PER_METRE } from './crowd-gait.js';
import { LifeGraph, ROAD_SPEED, sampleLane, samplePath, sampleWalkLane } from './graph.js';
import { WALKER_SPACE } from './walker-space.js';
import { demandAt, hikerPause, rankHiker, walkerLimit } from './trail-demand.js';

export const QUALITY = scaleProfiles({
  low: { vehicles: 45, walkers: 140, radius: 300, transit: 900 },
  medium: { vehicles: 130, walkers: 500, radius: 460, transit: 1400 },
  high: { vehicles: 300, walkers: 1500, radius: 640, transit: 2000 },
  ultra: { radius: 800, transit: 2700 },
}, ['vehicles', 'walkers']);
export const VEHICLES = Object.freeze({
  ...Object.fromEntries(Object.entries(CAR_BODIES).map(([name, body]) => [name, body.length])),
  bus: 10.5, busStcp: 10.5, taxiBeige: CAR_BODIES.saloon.length, taxiGreen: CAR_BODIES.saloon.length, tukTuk: 2.8, motorbike: 2.05,
});
const HISTORIC_LISBON = new Set([STYLE.LISBOA_BAIXA_CHIADO, STYLE.LISBOA_ALFAMA_MOURARIA, STYLE.LISBOA_BAIRRO_ALTO]);
const METRO_STYLES = new Set([...HISTORIC_LISBON, STYLE.LISBOA_AVENIDAS, STYLE.LISBOA_MODERN,
  STYLE.PORTO_HISTORIC, STYLE.PORTO_MODERN, STYLE.SUBURBAN_GENERIC, STYLE.BELEM]);
const STEP = 1 / 12;
const ROAD_DENSITY = {
  [ROAD.MOTORWAY]: 1.5, [ROAD.TRUNK]: 1.15, [ROAD.PRIMARY]: 1.35, [ROAD.SECONDARY]: 1.1,
  [ROAD.TERTIARY]: 0.94, [ROAD.UNCLASSIFIED]: 0.56, [ROAD.RESIDENTIAL]: 0.64,
  [ROAD.LIVING_STREET]: 0.38, [ROAD.SERVICE]: 0.18, [ROAD.LINK]: 0.42,
};
const TAU = Math.PI * 2;
const CROWD_GRID_STRIDE = 1_048_576;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const unit = seed => seed / 0x100000000;
const finite = (value, fallback) => Number.isFinite(value) ? value : fallback;
const positionKey = (x, y) => Math.floor(x / 2) * CROWD_GRID_STRIDE + Math.floor(y / 2);
const byId = (a, b) => Number(a.id > b.id) - Number(a.id < b.id);

function random(agent) {
  agent.random = hash32(agent.random);
  return unit(agent.random);
}

export function outdoorDemand(month) {
  return month === 12 || month === 1 || month === 2 ? .82 : 1;
}

export function intensityAt(hour, pedestrian = false) {
  const cyclic = (hour % 24 + 24) % 24;
  const peak = (at, width) => Math.exp(-(((cyclic - at) / width) ** 2));
  const late = cyclic > 22 ? 1 - .32 * Math.min(1, cyclic - 22) : cyclic < 6 ? .68 + .32 * cyclic / 6 : 1;
  return pedestrian
    ? late * clamp(0.06 + 0.68 * peak(13.4, 5) + 0.57 * peak(18.9, 3.2) + 0.25 * peak(8.7, 1.7), 0.06, 1)
    : clamp(0.10 + 0.73 * peak(8.4, 2.1) + 0.45 * peak(13.2, 4.0) + 0.77 * peak(17.7, 2.4), 0.1, 1);
}

export function idmAcceleration(speed, target, gap = Infinity, leaderSpeed = speed) {
  const desired = 1.8 + Math.max(0, speed * 1.15 + speed * (speed - leaderSpeed) / (2 * Math.sqrt(1.7 * 2.8)));
  return clamp(1.7 * (1 - (speed / Math.max(0.5, target)) ** 4 -
    (desired / Math.max(0.15, gap)) ** 2), -8, 1.7);
}

export function signalAllows(node, de, dn, clock) {
  const offset = (Math.round(node.e * 100) * 13 + Math.round(node.n * 100) * 17) % 60;
  const phase = ((clock + offset) % 60 + 60) % 60;
  return Math.abs(de) > Math.abs(dn) ? phase >= 30 && phase < 55 : phase < 25;
}

export function trafficCategory(lane, seed, hour) {
  const { cls, style, flags, stcp } = lane.path;
  const metro = METRO_STYLES.has(style);
  const controlled = cls === ROAD.MOTORWAY || cls === ROAD.TRUNK || cls === ROAD.LINK;
  const r = unit(seed);
  if (!controlled && !(flags & RF.TRAM_TRACKS) && HISTORIC_LISBON.has(style) &&
      hour > 8 && hour < 21 && r < 0.085 && cls >= ROAD.TERTIARY) return 'tukTuk';
  // Former taxi slots retain the saloon footprint and yielding distance.
  if (!controlled && metro && r >= .145 && r < .26) return 'saloon';
  if (!controlled && metro && r < 0.145) return r < 0.102 ? 'taxiGreen' : 'taxiBeige';
  if ((metro || stcp && !controlled) && cls <= ROAD.TERTIARY && r > 0.88) return stcp ? 'busStcp' : 'bus';
  return r > 0.78 && r < 0.87 ? 'motorbike' : 'car';
}

function nearbyTiles(graph, player, radius) {
  const found = [];
  for (const [id, tile] of graph.tiles) {
    if (tile.zone === player.zone && Math.abs(player.e - (tile.originX + tile.size / 2)) <= radius + tile.size / 2 &&
        Math.abs(player.n - (tile.originY + tile.size / 2)) <= radius + tile.size / 2) found.push({ id, tile });
  }
  // Tile admission order can differ between clients.
  return found.sort(byId).map(({ tile }) => tile);
}

const venueWeightActive = hour => eveningHour(hour) > 20 && eveningHour(hour) < FOOD_CLOSE_END + .12;

export function walkerLaneWeight(lane, hour, venues, sample = {}) {
  const { path } = lane;
  if (!venues || !venueWeightActive(hour) || path.flags & RF.BRIDGE) return path.weight;
  const { e, n } = sampleLane(lane, path.length * .5, sample);
  const open = venues.count(e, n, 80, hour, 4);
  return path.weight * (1 + open * .85 * Math.min(1, (eveningHour(hour) - 20) / 1.5));
}

export function weightedLanes(tiles, player, radius, activity, salt, demand, vehicle, weightWalker = undefined, remote = false) {
  if (!demand || activity <= 0) return [];
  let total = 0;
  const sections = [];
  for (const tile of tiles) {
    // Keep the hashed spawn indices stable when a route is removed. Only
    // live lanes can contribute candidates or receive traffic at junctions.
    const lanes = vehicle ? tile.drivingSlots ?? tile.driving : tile.walkingSlots ?? tile.walking;
    if (lanes.length) {
      total += lanes.length;
      sections.push({ lanes, end: total });
    }
  }
  const candidates = [], visited = new Set(), at = {};
  const min2 = (vehicle ? radius * 0.30 : 9) ** 2, max2 = (radius * 1.02) ** 2;
  // Bound the spawn pass independently of streamed road density. Later passes explore different lanes.
  const probes = Math.min(total, vehicle ? 280 : 240);
  const laneAt = i => {
    const index = hash32(salt, i, Number(vehicle)) % total;
    const section = sections.find(item => index < item.end);
    return section.lanes[index - section.end + section.lanes.length];
  };
  let normalization = 1;
  const weights = weightWalker && !vehicle ? new Map() : undefined;
  if (weights) {
    let before = 0, after = 0;
    for (let i = 0; i < probes; i++) {
      const lane = laneAt(i);
      if (!lane?.live || weights.has(lane)) continue;
      const { path } = lane;
      const weight = weightWalker(lane);
      weights.set(lane, weight);
      // Include only local demand in the normalization, not neighbouring
      // graph tiles whose paths never enter the spawn radius.
      const { e, n } = samplePath(path, path.length * .5, at);
      const d2 = (e - player.e) ** 2 + (n - player.n) ** 2;
      if (d2 >= max2 || d2 < min2) continue;
      before += path.length * path.weight;
      after += path.length * weight;
    }
    if (after > 0) normalization = before / after || 1;
  }
  for (let i = 0; i < probes && candidates.length < demand * 3 + 16; i++) {
    const lane = laneAt(i);
    if (!lane?.live || visited.has(lane)) continue;
    visited.add(lane);
    const { path } = lane, { length } = path;
    if (vehicle && length < 10) continue;
    const region = METRO_STYLES.has(path.style) ? 1.45 :
      (path.style === STYLE.MADEIRA || path.style === STYLE.AZORES ? 0.72 : 0.88);
    const density = vehicle ? (ROAD_DENSITY[path.cls] ?? 0) * region * 0.02 :
      (weights ? weights.get(lane) * normalization : path.weight) * 0.105;
    const slots = Math.min(24, Math.max(1, Math.ceil(length / (vehicle ? 15 : 3.5))));
    const quota = Math.min(slots, length * density * activity);
    // Dither keeps short links represented without clustering everybody at their ends.
    const attempts = Math.min(slots, Math.ceil(quota * 2) + 1);
    const seedBase = hash32(path.source, Math.round(path.points[0] * 100), Math.round(path.points[1] * 100),
      lane.dir, lane.index ?? 0, lane.plaza ? 7 : Number(vehicle));
    const margin = Math.min(length * 0.25, vehicle ? 4 : 0.5);
    for (let j = 0; j < attempts; j++) {
      const seed = hash32(seedBase, j);
      if (unit(hash32(seed, salt)) >= quota / attempts) continue;
      const s = margin + (length - 2 * margin) * (j + unit(seed)) / attempts;
      sampleLane(lane, s, at);
      const d2 = (at.e - player.e) ** 2 + (at.n - player.n) ** 2;
      if (d2 >= min2 && d2 < max2) {
        const choice = { seed, lane, s };
        if (remote) rankHiker(choice, at, player);
        candidates.push(choice);
      }
    }
  }
  if (remote) candidates.sort((a, b) => a.rank - b.rank || a.seed - b.seed);
  return candidates;
}

function groupVehicles(vehicles) {
  const groups = new Map();
  for (const car of vehicles) {
    if (!groups.has(car.lane)) groups.set(car.lane, []);
    groups.get(car.lane).push(car);
  }
  for (const cars of groups.values()) cars.sort((a, b) => a.s - b.s || a.seed - b.seed);
  return groups;
}

const serviceLimit = 80 / 3.6;

function makeVehicle(choice, hour) {
  const categoryName = choice.service ?? trafficCategory(choice.lane, hash32(choice.seed, 53), hour);
  const model = categoryName === 'car' ? carBody(choice.seed) : categoryName;
  const speed = ROAD_SPEED[choice.lane.path.cls] * (choice.urban ? .46 : model === 'tukTuk' ? 0.65 : 0.79);
  return { ...choice, model, speed: choice.service ? Math.min(serviceLimit,speed) : speed, size: VEHICLES[model], random: hash32(choice.seed, 62),
    cruise: 0.85 + unit(choice.seed) * 0.18, at: sampleLane(choice.lane, choice.s), yaw: undefined };
}

function makeWalker(choice) {
  const paceSeed = choice.pair ?? choice.seed;
  const speed = 0.95 + unit(hash32(paceSeed, 18)) * 0.69;
  const lateral = choice.side ?? (.26 + (unit(hash32(choice.seed, 13)) - .5) * (choice.lane.plaza ? .16 : .22));
  const at = sampleWalkLane(choice.lane, choice.s, {}, lateral);
  if (!at) return;
  return { ...choice, speed: choice.pause ? 0 : speed, pace: speed, lateral, rest: lateral, gait: unit(choice.seed) * TAU,
    random: hash32(paceSeed, 44), at, yaw: undefined };
}

function routeVehicle(car) {
  const options = [];
  const lane = car.lane;
  sampleLane(lane, lane.path.length, car.direction ??= {});
  const heading = car.direction;
  function consider(candidate, bridgeTransition) {
    if (candidate.path === lane.path) return;
    const departure = sampleLane(candidate, 0);
    const alignment = departure.de * heading.de + departure.dn * heading.dn;
    if (alignment < (bridgeTransition ? 0.67 : -0.78)) return;
    if (bridgeTransition && (Math.abs(candidate.path.cls - lane.path.cls) > 1 ||
        !((candidate.path.flags ^ lane.path.flags) & RF.BRIDGE))) return;
    const keepLane = Math.abs(candidate.index - lane.index);
    const value = (candidate.path.source === lane.path.source ? 2 : 1) * (alignment + 1.15) /
      (1 + keepLane * 0.65);
    options.push({ lane: candidate, value });
  }
  for (const candidate of lane.to.driving) consider(candidate, false);
  for (const peer of lane.to.location) {
    if (peer === lane.to || Math.abs(peer.h - lane.to.h) > 0.65) continue;
    for (const candidate of peer.driving) consider(candidate, true);
  }
  // At an actual dead end permit a turnaround. It remains illegal on a one-way.
  if (!options.length && lane.path.cls >= ROAD.UNCLASSIFIED && lane.path.cls <= ROAD.SERVICE) {
    const back = [...lane.to.driving].find(other => other.path === lane.path && other.index === lane.index);
    if (back) return back;
  }
  options.sort((a, b) => byId(a.lane, b.lane));
  let chance = random(car) * options.reduce((total, option) => total + option.value, 0);
  return options.find(({ value }) => (chance -= value) <= 0)?.lane;
}

function crossing(car, candidate, time, clock, group) {
  const { lane, s, size } = car, node = lane.to;
  const remaining = lane.path.length - s;
  if (!candidate) return Infinity;
  const slowPoint = remaining - size * 0.5 - 0.8;
  const entering = group.get(candidate)?.[0];
  const blocked = entering && entering.s - entering.size / 2 < size / 2 + 2;
  if (blocked || node.lockUntil > time) return slowPoint;
  if (node.signals && !signalAllows(node, car.direction.de, car.direction.dn, clock)) return slowPoint;
  if (node.signals || remaining > Math.max(13, car.speed * 1.35)) return Infinity;
  for (const otherLane of node.incoming) {
    if (otherLane.from === lane.from) continue;
    const other = group.get(otherLane)?.at(-1);
    if (!other || otherLane.path.length - other.s > Math.max(12, other.speed * 1.2)) continue;
    const right = car.direction.dn * other.at.de - car.direction.de * other.at.dn;
    const highPriority = (ROAD_DENSITY[otherLane.path.cls] ?? 0) > (ROAD_DENSITY[lane.path.cls] ?? 0) + 0.35;
    if (car.wait < 6 && (highPriority || right < -0.42 || (other.wait > car.wait + STEP &&
      Math.abs(right) > 0.25))) return slowPoint;
  }
  return Infinity;
}

function turnToward(agent, dt) {
  const yaw = Math.atan2(-agent.at.de, agent.at.dn);
  const last = agent.yaw ?? yaw;
  const delta = Math.atan2(Math.sin(yaw - last), Math.cos(yaw - last));
  agent.yaw = last + clamp(delta, -dt * 4.8, dt * 4.8);
}

function tickVehicles(vehicles, time, clock, occupiedCrossings) {
  const groups = groupVehicles(vehicles);
  // Compute intent before advancing any lane. This avoids dependence on a car's array position.
  for (const [lane, cars] of groups) {
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i], leader = cars[i + 1];
      let gap = leader ? leader.s - car.s - (car.size + leader.size) / 2 : Infinity;
      let leadSpeed = leader?.speed ?? car.speed;
      const remaining = lane.path.length - car.s;
      let target = ROAD_SPEED[lane.path.cls] * car.cruise;
      if (lane.path.cls>=ROAD.PRIMARY && target>7 && remaining>4 && car.urban) {
        const span=Math.min(remaining,13);
        const ahead=sampleLane(lane,car.s+span,car.preview ??= {});
        target=bendSpeed(target,span,car.at,ahead);
      }
      const occupied = occupiedCrossings.size && occupiedCrossings.get(lane.path.source);
      if (occupied) for (const crossing of occupied) {
        const de = crossing.e - car.at.e, dn = crossing.n - car.at.n;
        const ahead = de * car.at.de + dn * car.at.dn;
        if (ahead <= 0 || ahead >= 30 || Math.abs(de * car.at.dn - dn * car.at.de) > 8) continue;
        const stop = ahead - car.size / 2 - 1.4;
        if (stop < gap) { gap = stop; leadSpeed = 0; }
      }
      if (car.model === 'tukTuk') target = Math.min(target, 7.5);
      if (car.model === 'bus' || (car.model === 'busStcp' && lane.path.cls >= ROAD.PRIMARY)) target *= 0.88;
      if (car.service) target = Math.min(serviceLimit,target);
      if (remaining < Math.max(32, car.speed * 3)) {
        const next = car.next ??= routeVehicle(car) ?? null;
        car.wait ??= 0;
        const boundary = crossing(car, next, time, clock, groups);
        car.wait = boundary < Infinity && car.speed < 0.4 ? car.wait + STEP : 0;
        if (boundary < gap) { gap = boundary; leadSpeed = 0; }
        if (next && (lane.path.source !== next.path.source || lane.to.signals)) {
          target = Math.min(target, 5.2 + remaining * 0.38);
        }
      }
      car.nextSpeed = Math.max(0, car.speed + STEP * idmAcceleration(car.speed, target, gap, leadSpeed));
      car.advance = Math.max(0, Math.min(car.nextSpeed * STEP, gap + leadSpeed * STEP - 0.65));
    }
  }
  for (const car of vehicles) {
    if (car.ended) continue;
    const lane = car.lane;
    car.s += car.advance;
    car.speed = car.nextSpeed;
    if (car.s >= lane.path.length) {
      if (!car.next?.live) { car.ended = true; continue; }
      const node = lane.to;
      if (node.lockUntil > time) {
        car.s = Math.max(0, lane.path.length - car.size / 2 - 0.9);
        car.speed = 0;
      } else {
        const branching = node.signals || [...node.incoming].some(other => other.path !== lane.path &&
          other.path !== car.next.path);
        if (branching) node.lockUntil = time + ((car.model === 'bus' || car.model === 'busStcp') ? 1.6 : 1.05);
        car.lane = car.next;
        car.s = Math.min(car.s - lane.path.length, car.lane.path.length - 0.01);
        car.next = null;
        car.wait = 0;
      }
    }
    sampleLane(car.lane, car.s, car.at);
    turnToward(car, STEP);
  }
}

function nextWalk(walker, weightWalker) {
  const lane = walker.lane;
  if (lane.square && lane.onward.length > 1) {
    const index = Math.floor(random(walker) * (lane.onward.length - 1));
    const reverse = lane.onward.indexOf(lane.reverse);
    return lane.onward[index + Number(index >= reverse)];
  }
  if (lane.plaza) return lane.reverse;
  const choices = [...lane.to.walking].sort(byId);
  const onward = choices.filter(next => next.path !== lane.path &&
    (next.path.source !== lane.path.source || next.offset * lane.offset >= 0));
  const sameSide = choices.filter(next => next.path === lane.path && next.index === lane.index);
  let pool = onward.length ? onward : sameSide;
  if (walker.approach) {
    const local = pool.filter(next => {
      const { points } = next.path, end = next.dir === 1 ? points.length - 3 : 0;
      return (points[end] - walker.homeE) ** 2 + (points[end + 1] - walker.homeN) ** 2 <= 48 ** 2;
    });
    pool = local.length ? local : sameSide.length ? sameSide : pool;
  }
  const choice = random(walker);
  if (weightWalker && pool.length > 1) {
    const weights = pool.map(lane => weightWalker(lane) / lane.path.weight);
    let remaining = choice * weights.reduce((sum, weight) => sum + weight, 0);
    for (let i = 0; i < pool.length; i++) {
      remaining -= weights[i];
      if (remaining < 0) return pool[i];
    }
  }
  return pool[Math.floor(choice * pool.length)];
}

function tickWalkers(walkers, grid, weightWalker, pace, crossingVehicles) {
  grid.clear();
  for (const walker of walkers) {
    const key = positionKey(walker.at.e, walker.at.n);
    walker.neighbor = grid.get(key);
    grid.set(key, walker);
  }
  for (const walker of walkers) {
    const { at } = walker;
    const plaza = walker.lane.plaza;
    const key = positionKey(at.e, at.n);
    let push = 0, front = 2, yieldFront = 2, stalled = 0, mixedFlows = false, checked = 0;
    for (let y = -1; y <= 1; y++) {
      for (let x = -1; x <= 1; x++) {
        for (let other = grid.get(key + x * CROWD_GRID_STRIDE + y); other && checked < 20; other = other.neighbor) {
          if (other === walker || other.ended || Math.abs(other.at.h - at.h) > 0.9) continue;
          checked++;
          const de = other.at.e - at.e, dn = other.at.n - at.n;
          const d2 = de * de + dn * dn;
          if (d2 > 2.9) continue;
          const stopped = plaza && other.speed < .15;
          if (stopped && d2 < 1.05 ** 2) {
            stalled++;
            mixedFlows ||= other.lane.plaza && Boolean(other.lane.square) !== Boolean(walker.lane.square);
          }
          const ahead = at.de * de + at.dn * dn, side = at.dn * de - at.de * dn;
          if (ahead > -0.12 && Math.abs(side) < 0.65) {
            const alignment = at.de * other.at.de + at.dn * other.at.dn;
            const oncoming = alignment < -.45;
            const right = oncoming && Math.abs(side) < .24 || side <= .02;
            push += (right ? 1 : -1) * (1.35 - Math.min(1.35, Math.sqrt(d2)));
            if (ahead > 0 && Math.abs(side) < WALKER_SPACE) {
              const gap = Math.max(0, ahead - Math.sqrt(WALKER_SPACE ** 2 - side ** 2));
              if (stopped && alignment < .45 && walker.seed < other.seed) yieldFront = Math.min(yieldFront, gap);
              else front = Math.min(front, gap);
            }
          }
        }
      }
    }
    const bounds = walker.lane.square ? .65 : walker.lane.plaza ? .36 : (walker.lane.offset === 0 ? .65 : .47);
    const target = clamp(walker.rest + push * 0.55, -bounds, bounds);
    walker.sideStep = (target - walker.lateral) * 0.24;
    // At an intersecting plaza flow, deterministic priority lets a jam
    // start moving again. Vehicles at a crossing gate still take precedence.
    walker.queued = stalled >= (mixedFlows ? 2 : 3) || Boolean(walker.queued && stalled);
    if (stalled < 3) front = Math.min(front, yieldFront);
    walker.nextSpeed = walker.pace * pace * clamp(front / .6, 0, 1);
    if (walker.pause > 0) {
      walker.pause -= STEP;
      walker.nextSpeed = 0;
    }
  }
  for (const walker of walkers) {
    walker.lateral += walker.sideStep;
    walker.speed += (walker.nextSpeed - walker.speed) * 0.35;
    let advance = walker.speed * STEP;
    if (walker.holdAt !== undefined) walker.holdAt = undefined;
    if (crossingVehicles.size && walker.lane.gates) for (const gate of walker.lane.gates) {
      const kerb = gate.at - gate.reach;
      if (walker.s > kerb + .001 || walker.s + advance < kerb) continue;
      const blocked = crossingVehicles.get(gate.id)?.some(car =>
        (car.at.e - gate.e) ** 2 + (car.at.n - gate.n) ** 2 <= (10 + car.size / 2) ** 2);
      if (blocked) {
        advance = Math.max(0, kerb - walker.s);
        walker.speed = advance / STEP;
        walker.holdAt = kerb;
        break;
      }
    }
    walker.s += advance;
    walker.gait = (walker.gait + walker.speed * STEP * GAIT_PER_METRE) % TAU;
    if (walker.s >= walker.lane.path.length) {
      const next = nextWalk(walker, weightWalker);
      if (!next?.live) { walker.ended = true; continue; }
      if (next.path === walker.lane.path) walker.lateral *= -1;
      walker.s = Math.min(walker.s - walker.lane.path.length, next.path.length - 0.01);
      walker.lane = next;
    }
    if (!sampleWalkLane(walker.lane, walker.s, walker.at, walker.lateral)) {
      walker.ended = true;
      continue;
    }
    turnToward(walker, STEP);
  }
}

const squareReach = 105;

export function plazaActivity(hour, weekday, month, transit, rain) {
  const peak = (at, width) => Math.exp(-(((hour - at) / width) ** 2));
  const leisure = .005 + .62 * peak(13.5, 4.1) + .82 * peak(17.6, 3.1);
  const commute = (weekday > 0 && weekday < 6 ? 1 : .45) * Math.min(.25, transit * .042) * peak(8.7, 1.9);
  const daylight = weekday === 0 ? .87 : weekday === 6 ? 1.05 : 1;
  const winter = Math.cos((month - 1) * Math.PI / 6) * .13;
  // Rain first reduces discretionary square visits. Life still applies its
  // normal turnout, umbrella selection and pace to people on the move.
  const stayHome = 1 - clamp((rain ?? 0) * 1.13, 0, .94);
  return Math.min(1, (leisure * daylight + commute + .16 * peak(20.3, 2.1)) * (.93 - winter)) * stayHome;
}

function plazaChoices(square, capacity) {
  // Spread starts along the full routes. A pair shares a direction and pace,
  // with independent clothes and gait phases.
  const lanes = square.lanes;
  const slots = [];
  const totalLength = lanes.reduce((length, lane) => length + lane.path.length, 0);
  for (let i = 0; i < lanes.length; i++) {
    const lane = lanes[i], p = lane.path.points;
    const base = hash32(square.osmId, lane.zone, Math.round(p[0] * 100), Math.round(p[1] * 100), i, 210);
    const count = Math.ceil(lane.path.length * Math.max(1 / 14, capacity * 1.5 / totalLength));
    for (let j = 0; j < count; j++) {
      const seed = hash32(base, j), s = lane.path.length * ((j + .2 + unit(seed) * .6) / count);
      if (lane.gates?.some(gate => Math.abs(gate.at - s) < gate.reach)) continue;
      const paired = hash32(seed, 12) % 4 === 0;
      const { e, n } = samplePath(lane.path, lane.dir === 1 ? s : lane.path.length - s);
      slots.push({ seed, s, lane, e, n, rank: unit(hash32(seed, 68)), ...(paired ? { pair: seed, side: -.42 } : {}) });
      if (paired) slots.push({ seed: hash32(seed, 77), pair: seed, side: .42, s, lane, e, n, rank: unit(hash32(seed, 68)) });
    }
  }
  // Sort groups with a shared key, so two people walking together survive
  // the same turnout decision. Equal ranks preserve their original order.
  return slots.sort((a, b) => a.rank - b.rank);
}

function localChoices(square, capacity, player) {
  const choices = square.choices ??= plazaChoices(square, capacity);
  if (square.metres < 650) return choices;
  const e = Math.floor(player.e / 12) * 12 + 6, n = Math.floor(player.n / 12) * 12 + 6;
  if (square.spawnE !== e || square.spawnN !== n) {
    square.spawnE = e; square.spawnN = n;
    const distance2 = choice => (choice.e - e) ** 2 + (choice.n - n) ** 2;
    square.localChoices = choices.map(choice => {
      const d2 = distance2(choice);
      const weight = 1 + 7 / (1 + (d2 / 1600) ** 2);
      return { choice, rank: choice.rank / weight };
    }).sort((a, b) => a.rank - b.rank).map(({ choice }) => choice);
  }
  return square.localChoices;
}

function busApproachWalker(square, person, seed) {
  let choice, best = 18 ** 2;
  for (const lane of square.lanes) {
    if (lane.dir !== 1) continue;
    const { points, length } = lane.path;
    const dx = points[3] - points[0], dy = points[4] - points[1];
    const t = clamp(((person.e - points[0]) * dx + (person.n - points[1]) * dy) / (dx * dx + dy * dy), 0, 1);
    const e = points[0] + t * dx, n = points[1] + t * dy;
    const d2 = (person.e - e) ** 2 + (person.n - n) ** 2;
    if (d2 >= best) continue;
    const forward = t < .18 || t < .82 && unit(seed) < .5;
    const path = forward ? lane : lane.reverse;
    const s = clamp((forward ? t : 1 - t) * length - 2.8, .26, length - .26);
    if (path.gates?.some(gate => Math.abs(gate.at - s) < gate.reach)) continue;
    best = d2;
    choice = { lane: path, s, seed, transitApproach: true };
  }
  return choice && makeWalker(choice);
}

function squareDistance2(square, e, n) {
  const [west, south, east, north] = square.bounds;
  return Math.max(west - e, e - east, 0) ** 2 + Math.max(south - n, n - north, 0) ** 2;
}

export function plazaCapacity(walkable, footfall, turnout, crowd = 1) {
  return Math.min(walkable * .04, walkable * .012 * footfall * turnout * crowd);
}

export function plazaBudget(walkLimit, quality) {
  return Math.min(quality === 'low' ? 64 : Infinity, Math.round(walkLimit * (quality === 'low' ? .46 : .34)));
}

function squareGroups(tiles, zone) {
  const groups = new Map();
  for (const tile of tiles) {
    if (tile.zone !== zone) continue;
    for (const square of tile.squares) {
      const id = square.capacityId ?? square.osmId;
      let group = groups.get(id);
      if (!group) {
        group = { metres: 0, walkable: 0, shops: 0, transit: 0, shopIds: new Set(), transitIds: new Set() };
        groups.set(id, group);
      }
      group.metres += square.metres;
      group.walkable += square.walkable ?? square.metres;
      group.shops = Math.max(group.shops, square.shops);
      group.transit = Math.max(group.transit, square.transit);
      for (const id of square.shopIds ?? []) if (Number.isFinite(id)) group.shopIds.add(id);
      for (const id of square.transitIds ?? []) if (Number.isFinite(id)) group.transitIds.add(id);
    }
  }
  for (const group of groups.values()) {
    group.shops = Math.max(group.shops, group.shopIds.size);
    group.transit = Math.max(group.transit, group.transitIds.size);
    const concentration = (group.shops + group.transit * .65) * 1000 / Math.max(group.walkable, group.metres * .9);
    group.footfall = Math.min(1.42, .65 + Math.log1p(group.shops) * .135 + Math.min(.25, group.transit * .056)) *
      (1 + Math.min(.95, Math.max(0, concentration - 3.6) * .32));
  }
  return groups;
}

function squareDemand(nearby, groups, crowd, hour, options) {
  const { weekday = 3, month = 6, weather } = options;
  let total = 0, approach = 0, approachCap = 64;
  for (const item of nearby) {
    const { square, distance } = item, [west, south, east, north] = square.bounds;
    const { metres, walkable, shops, transit, footfall } = groups.get(square.capacityId ?? square.osmId);
    if (!walkable) continue;
    const turnout = plazaActivity(hour, weekday, month, transit, weather?.rain);
    const short = Math.min(east - west, north - south), long = Math.max(east - west, north - south);
    const major = metres >= 24000 && distance < 25 ** 2;
    if (major) approachCap = 76;
    if (major || metres < 4200 && shops >= 60 && distance < 72 ** 2 ||
        metres >= 1200 && metres < 9000 && transit >= 8 && long > short * 1.8 && distance < 52 ** 2) {
      approach = Math.max(approach, turnout * crowd);
    }
    const piece = square.walkable ?? square.metres;
    item.turnout = turnout;
    item.capacity = plazaCapacity(piece, footfall, 1, 3);
    item.target = plazaCapacity(piece, footfall, turnout, crowd) * Math.min(1, (squareReach - Math.sqrt(distance)) / 42);
    total += item.target;
  }
  return { total, approach, approachCap };
}

function squareApproaches(graph, player) {
  const slots = [], at = {};
  const { e, n } = player;
  for (const tile of nearbyTiles(graph, player, 82)) for (const lane of tile.walking) {
    const { path, offset } = lane;
    if (lane.plaza || !lane.live || !offset && path.cls < ROAD.PEDESTRIAN) continue;
    const { points, length } = path;
    if (Math.min(Math.hypot(points[0] - e, points[1] - n), Math.hypot(points.at(-3) - e, points.at(-2) - n)) > 82 + length / 2) continue;
    const count = Math.ceil(length / 3.2);
    for (let i = 0; i < count; i++) {
      const s = length * (i + .5) / count;
      if (!sampleWalkLane(lane, s, at)) continue;
      const d2 = (at.e - e) ** 2 + (at.n - n) ** 2;
      if (d2 < 5 ** 2 || d2 > 68 ** 2) continue;
      const seed = hash32(path.source, Math.round(points[0] * 100), Math.round(points[1] * 100), lane.dir, lane.index ?? 0, i, 214);
      slots.push({ lane, s, seed, approach: true, homeE: e, homeN: n, rank: unit(seed) * (1 + d2 / 620) });
    }
  }
  return slots.sort((a, b) => a.rank - b.rank);
}

export class LifeSimulation {
  graph = new LifeGraph();
  vehicles = [];
  walkers = [];
  squareGuests = [];
  squareRefreshAt = 0;
  walkerGrid = new Map();
  occupiedCrossings = new Map();
  crossingVehicles = new Map();
  crossingWays = new Set();
  elapsed = 0;
  remainder = 0;
  refreshAt = 0;
  populated = false;

  eveningWeights(zone, hour) {
    if (!venueWeightActive(hour)) return undefined;
    if (this.venueZone !== zone || this.venueRevision !== this.graph.venueRevision) {
      const venues = new VenueIndex();
      for (const tile of this.graph.tiles.values()) {
        const { originX, originY, foodVenues } = tile;
        if (tile.zone !== zone || !foodVenues?.length) continue;
        for (let i = 0; i < foodVenues.length; i += 3) {
          venues.add({ id: foodVenues[i], e: originX + foodVenues[i + 1], n: originY + foodVenues[i + 2] });
        }
      }
      this.venues = venues;
      this.venueZone = zone;
      this.venueRevision = this.graph.venueRevision;
      this.venueWeights = undefined;
    }
    if (!this.venues.ids.size) return undefined;
    // The civil schedule and the cache have the same minute resolution.
    const minute = Math.floor(hour * 60);
    if (!this.venueWeights || this.venueMinute !== minute) {
      const weights = new WeakMap(), sample = {};
      this.venueMinute = minute;
      this.venueWeights = lane => {
        if (!weights.has(lane)) weights.set(lane, walkerLaneWeight(lane, minute / 60, this.venues, sample));
        return weights.get(lane);
      };
    }
    return this.venueWeights;
  }

  reset() {
    this.vehicles.length = 0;
    this.walkers.length = 0;
    this.squareGuests.length = 0;
    this.squareRefreshAt = this.elapsed;
    this.walkerGrid.clear();
    this.crossingWays.clear();
    this.refreshAt = this.elapsed;
    this.populated = false;
    for (const node of this.graph.nodes.values()) node.lockUntil = 0;
  }

  populateSquares(player, limit, crowd, hour, options) {
    const nearby = [];
    if (limit) for (const tile of this.graph.tiles.values()) {
      if (tile.zone !== player.zone) continue;
      for (const square of tile.squares) {
        const distance = squareDistance2(square, player.e, player.n);
        if (distance < squareReach ** 2) nearby.push({ square, distance });
      }
    }
    nearby.sort((a, b) => a.distance - b.distance || byId(a.square, b.square));
    if (nearby.length && (this.squareRevision !== this.graph.tileRevision || this.squareZone !== player.zone)) {
      this.squareRevision = this.graph.tileRevision;
      this.squareZone = player.zone;
      this.squareGroups = squareGroups(this.graph.tiles.values(), player.zone);
    }
    const { total, approach, approachCap } = squareDemand(nearby, this.squareGroups, crowd, hour, options);
    const share = total > limit ? limit / total : 1;
    let walking = 0;
    const previous = new Map();
    while (this.walkers[walking]?.lane.square || this.walkers[walking]?.approach) {
      const walker = this.walkers[walking++];
      previous.set(walker.seed, walker);
    }
    const previousGuests = new Map(this.squareGuests.map(guest => [guest.seed, guest]));
    const arrivals = [];
    this.squareGuests.length = 0;
    let remaining = limit;
    this.crossingWays.clear();
    let allocated = 0, exact = 0;
    for (const { square, capacity, turnout, target: demand = 0 } of nearby) {
      exact += demand * share;
      const rounded = Math.round(exact);
      const target = Math.min(remaining, rounded - allocated);
      allocated = rounded;
      if (!target) continue;
      const choices = localChoices(square, capacity, player);
      if (!choices.length) continue;
      let guests = 0;
      // Allocate a share to lingering, then let movers use any empty places.
      for (const [i, group] of square.groups.entries()) {
        const { people, kind } = group;
        const transit = kind === 'transit' || kind === 'bus-approach';
        if (guests + people.length > Math.ceil(target * .2) ||
            options.outdoor === false && !transit || kind === 'terrace' && (hour < 8 || hour >= 21)) continue;
        if (kind === 'bench' && options.benchClear &&
            people.some(({ e, n, yaw }) => !options.benchClear(player.zone, e, n, yaw, group.anchor))) continue;
        const seed = hash32(square.choices[0].seed, i, 310);
        const threshold = transit ? Math.min(.85, turnout + .08) : turnout * .62;
        if (unit(seed) >= threshold) continue;
        for (const [j, at] of people.entries()) {
          const member = hash32(seed, j);
          if (kind === 'bus-approach') {
            const existing = previous.get(member);
            const walker = existing?.lane.live && !existing.ended ? existing : busApproachWalker(square, at, member);
            if (!walker) continue;
            arrivals.push(walker);
          } else {
            const existing = previousGuests.get(member);
            this.squareGuests.push(existing?.lane.live ? existing : { at, kind, seed: member, lane: square.lanes[0] });
          }
          guests++;
        }
      }
      for (const lane of square.lanes) {
        if (lane.gates) for (const gate of lane.gates) this.crossingWays.add(gate.id);
      }
      let added = 0;
      const moving = target - guests;
      for (let i = 0; i < Math.min(moving, choices.length); i++) {
        const choice = choices[i];
        if (i + 1 === moving && choice.pair !== undefined && choices[i + 1]?.pair === choice.pair) break;
        const old = previous.get(choice.seed);
        const walker = old?.lane.live && !old.ended ? old : makeWalker(choice);
        if (!walker) continue;
        arrivals.push(walker);
        added++;
      }
      remaining -= added + guests;
      if (!remaining) break;
    }
    // Keep a small cohort on mapped footways and pavements feeding major
    // squares and promenades. These places come out of the street budget.
    const approachTarget = Math.min(approachCap, Math.round(approach * limit * .21));
    if (approachTarget > 0) {
      const e = Math.floor(player.e / 16) * 16 + 8, n = Math.floor(player.n / 16) * 16 + 8;
      const key = `${player.zone}/${e}/${n}/${this.graph.tileRevision}`;
      if (this.approachKey !== key) {
        this.approachKey = key;
        this.approachChoices = squareApproaches(this.graph, { zone: player.zone, e, n });
      }
      let added = 0;
      for (const choice of this.approachChoices) {
        const old = previous.get(choice.seed);
        const walker = old?.lane.live && !old.ended &&
          (old.at.e - player.e) ** 2 + (old.at.n - player.n) ** 2 <= 80 ** 2 ? old : makeWalker(choice);
        if (!walker) continue;
        arrivals.push(walker);
        if (++added >= approachTarget) break;
      }
    }
    if (walking || arrivals.length) this.walkers.splice(0, walking, ...arrivals);
  }

  update(dt, player, options = {}) {
    const { quality, clock, hour, weather } = options;
    if (!player || !Number.isFinite(player.e) || !Number.isFinite(player.n) || !Number.isFinite(player.zone)) return;
    const full = QUALITY[quality] ?? QUALITY.high;
    // Every agent costs time, seen or not. A smaller share keeps the density of the street on a smaller radius: the
    // agents that go are the far ones, a pixel or two high.
    const share = clamp(finite(options.share, 1), 0.1, 1);
    const preset = share === 1 ? full : { ...full, vehicles: Math.round(full.vehicles * share),
      walkers: Math.round(full.walkers * share), radius: full.radius * Math.sqrt(share) };
    if (player.zone !== this.zone || Math.hypot(player.e - this.e, player.n - this.n) > preset.radius * 0.9) {
      this.reset();
      this.zone = player.zone;
    }
    this.e = player.e; this.n = player.n;
    const maxDistance2 = (preset.radius * 1.18) ** 2;
    const density = clamp(finite(options.traffic, 1), 0, 3), crowd = clamp(finite(options.crowd, 1), 0, 3);
    const localHour = finite(hour, 15);
    const carLimit = Math.min(preset.vehicles, Math.round(preset.vehicles * density * intensityAt(localHour)));
    const intensity = crowd * outdoorDemand(options.month) * intensityAt(localHour, true);
    const ceiling = Math.min(preset.walkers, Math.round(preset.walkers * intensity));
    this.demand = demandAt(this.graph, player, options.month, this.demand);
    const walkLimit = walkerLimit(this.demand, ceiling, intensity);
    const squareLimit = plazaBudget(walkLimit, quality);
    this.keepNearby(this.vehicles, player, carLimit, maxDistance2);
    this.keepNearby(this.walkers, player, walkLimit, maxDistance2);
    this.remainder += clamp(finite(dt, 0), 0, 0.5);
    while (this.remainder + 1e-8 >= STEP) {
      this.elapsed += STEP;
      this.remainder = Math.max(0, this.remainder - STEP);
      if (this.elapsed >= this.squareRefreshAt) {
        this.squareRefreshAt = this.elapsed + .42;
        this.populateSquares(player, squareLimit, crowd, localHour, options);
      }
      const movingLimit = Math.max(0, walkLimit - this.squareGuests.length);
      if (this.walkers.length > movingLimit) {
        let next = this.walkers.findIndex(walker => !walker.lane.square && !walker.approach);
        if (next >= 0 && next < movingLimit) {
          for (let i = next; i < this.walkers.length && next < movingLimit; i++) {
            const walker = this.walkers[i];
            if ((walker.at.e - player.e) ** 2 + (walker.at.n - player.n) ** 2 >= 70 ** 2) continue;
            this.walkers[i] = this.walkers[next];
            this.walkers[next++] = walker;
          }
        }
        this.walkers.length = movingLimit;
      }
      const weightWalker = walkLimit && options.dry !== false ? this.eveningWeights(player.zone, localHour) : undefined;
      if (this.elapsed >= this.refreshAt && (this.vehicles.length < carLimit || this.walkers.length < movingLimit)) {
        this.refreshAt = this.elapsed + 0.38;
        const salt = hash32(Math.floor(finite(clock, this.elapsed) / 137), Math.round(this.elapsed / STEP));
        const tiles = nearbyTiles(this.graph, player, preset.radius);
        const driving = weightedLanes(tiles, player, preset.radius, density * intensityAt(localHour), salt,
          Math.min(carLimit - this.vehicles.length, 22), true);
        if (!this.vehicles.length && carLimit && !this.populated) {
          const first=initialTraffic(tiles,player,localHour,{radius:preset.radius,vehicles:carLimit});
          driving.unshift(...first);
        }
        const walking = weightedLanes(tiles, player, preset.radius, intensity, salt,
          Math.min(movingLimit - this.walkers.length, 140), false, weightWalker, this.demand.remote);
        this.populate({ driving, walking }, carLimit, movingLimit, localHour);
      }
      this.occupiedCrossings.clear();
      this.crossingVehicles.clear();
      if (this.crossingWays.size && this.vehicles.length) {
        for (const walker of this.walkers) {
          // Square walkers form the leading run of the population array.
          if (!walker.lane.square) break;
          if (walker.lane.gates) for (const gate of walker.lane.gates) {
            if (Math.abs(walker.s - gate.at) >= gate.reach - .02) continue;
            if (!this.occupiedCrossings.has(gate.id)) this.occupiedCrossings.set(gate.id, new Set());
            this.occupiedCrossings.get(gate.id).add(gate);
          }
        }
      }
      tickVehicles(this.vehicles, this.elapsed, finite(clock, this.elapsed) - this.remainder, this.occupiedCrossings);
      if (this.crossingWays.size) for (const car of this.vehicles) {
        const { source } = car.lane.path;
        if (car.ended || !this.crossingWays.has(source)) continue;
        if (!this.crossingVehicles.has(source)) this.crossingVehicles.set(source, []);
        this.crossingVehicles.get(source).push(car);
      }
      tickWalkers(this.walkers, this.walkerGrid, weightWalker, weather?.pace ?? 1, this.crossingVehicles);
    }
  }

  keepNearby(agents, player, limit, maxDistance2) {
    let count = 0;
    for (let i = 0; i < agents.length && count < limit; i++) {
      const agent = agents[i];
      if (agent.lane.live && !agent.ended &&
          (agent.at.e - player.e) ** 2 + (agent.at.n - player.n) ** 2 < maxDistance2) agents[count++] = agent;
    }
    agents.length = count;
  }

  populate({ driving, walking }, carLimit, walkLimit, hour) {
    const groups = groupVehicles(this.vehicles);
    const seenCars = new Set(this.vehicles.map(car => car.seed)), seenWalkers = new Set(this.walkers.map(walker => walker.seed));
    const carsPerTick = this.populated ? 22 : 80, walkersPerTick = this.populated ? 140 : 320;
    const carTarget = Math.min(carLimit, this.vehicles.length + carsPerTick);
    const walkTarget = Math.min(walkLimit, this.walkers.length + walkersPerTick);
    for (const choice of driving) {
      if (this.vehicles.length >= carTarget) break;
      if (seenCars.has(choice.seed) || choice.lane.path.length < 10) continue;
      const car = makeVehicle(choice, hour);
      let safe = true;
      for (const other of groups.get(choice.lane) ?? []) {
        // Keep a departure headway through the entry segment. Otherwise
        // variable admission of a slower leader can bunch services at launch.
        if (other.service && other.s < car.s && car.s-other.s < 3*other.speed) { safe = false; break; }
        if (Math.abs(other.s - car.s) < 5 + (other.size + car.size) / 2) { safe = false; break; }
      }
      if (!safe) continue;
      if (!groups.has(choice.lane)) groups.set(choice.lane, []);
      groups.get(choice.lane).push(car);
      this.vehicles.push(car);
      seenCars.add(choice.seed);
    }
    for (const choice of walking) {
      if (this.walkers.length >= walkTarget) break;
      if (seenWalkers.has(choice.seed)) continue;
      if (choice.gap) choice.pause = hikerPause(choice.seed, this.walkers.length);
      const walker = makeWalker(choice);
      if (!walker) continue;
      if (choice.gap && this.walkers.some(other =>
        (other.at.e - walker.at.e) ** 2 + (other.at.n - walker.at.n) ** 2 < choice.gap ** 2)) continue;
      this.walkers.push(walker);
      seenWalkers.add(choice.seed);
    }
    this.populated = this.vehicles.length + this.walkers.length > 0;
  }
}
