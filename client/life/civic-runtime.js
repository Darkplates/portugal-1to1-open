import { local } from '../decor/batches.js';
import { hash32 } from '../../shared/hash.js';
import { terraceSeats } from './terrace-seats.js';
import { fitGatherings, gatherCandidates } from './gathering-runtime.js';
import { connectedWaiters, waitingProp } from './waiting-style.js';

const PRESETS = {
  low: { range: 75, detail: 16, budget: 4200 },
  medium: { range: 105, detail: 23, budget: 6800 },
  high: { range: 145, detail: 35, budget: 10400 },
  ultra: { range: 185, detail: 44, budget: 13800 },
};
const tops = [0x53756b, 0x984f54, 0x536d8f, 0xb69b77, 0x786783, 0x5c6358, 0x6a4e42, 0xcbac83];
const benchTops = [0x464d48, 0x655346, 0x4a5871, 0x7d695b, 0x707354, 0x726268];
const phased = new Set(['stall', 'dog', 'shopper', 'waiter', 'market-shopper', 'diner', 'elder', 'gather',
  'passenger', 'passenger-seated']);
const seatBase = .434;
const unit = (id, salt) => hash32(id, salt) / 2 ** 32;
const mod = (x, n) => (x % n + n) % n;
const within = (value, a, b) => value >= a && value < b;
const distance = (a, b) => Math.hypot(a.e - b.e, a.n - b.n);
const benchModels = new Map([['bench', .431], ['bench-garden', .438], ['bench-aliados', .4885]]);

export function terraceCount(id, day, hour, seats) {
  seats = Math.min(3, seats);
  if (!seats) return 0;
  const rank = unit(hash32(id, day), 81);
  if (within(hour, 9, 11) || within(hour, 13, 14.5) || within(hour, 19.5, 22)) {
    return rank < .79 ? seats : Math.max(1, seats - 1);
  }
  if (hour >= 23 || hour < .5) return Number(rank < .13);
  if (hour < 7.5) return 0;
  return Math.min(seats, rank < .11 ? 2 : Number(rank < .42));
}

export function civicOpen(kind, hour, weekday, marketDay) {
  if (kind === 'stall') return weekday === marketDay && within(hour, 7, 13);
  if (kind === 'bench' || kind === 'cards') return within(hour, 9, 12) || within(hour, 15, 19);
  if (kind === 'shopper') return within(hour, 8, 12);
  if (kind === 'dog') return within(hour, 6, 9) || within(hour, 17, 22);
  return true;
}

function fittedBenches(payload, points) {
  const benches = [];
  for (const { model, matrices } of payload.instances ?? []) {
    const height = benchModels.get(model.split('@')[0]);
    if (!height) continue;
    for (let i = 0; i < matrices.length; i += 16) {
      const x = matrices[i + 12], y = -matrices[i + 14], h = matrices[i + 13];
      const source = points.find(p => Math.hypot(p.x - x, p.y - y) < .07);
      if (!source || benches.some(p => p.id === source.id)) continue;
      const yaw = Math.atan2(-matrices[i + 2], matrices[i]), scale = matrices[i + 5];
      if (Number.isFinite(h + yaw + scale) && scale > 0) benches.push({ ...source, x, y, h, seat: height * scale, yaw });
    }
  }
  return benches;
}

// Props may supply a permanent stall. Read the merged L0 instance buffer
// after its extension has arrived, so skipped placements reserve no space.
function mountedStalls(instances = []) {
  const stalls = [];
  for (const { model, matrices } of instances) {
    if (model.split('@')[0] !== 'market-stall') continue;
    for (let i = 0; i < matrices.length; i += 16) {
      const x = matrices[i + 12], y = -matrices[i + 14], h = matrices[i + 13];
      const scale = Math.max(Math.hypot(matrices[i], matrices[i + 2]), Math.hypot(matrices[i + 8], matrices[i + 10]));
      if (Number.isFinite(x + y + h + scale)) stalls.push({ x, y, h, radius: 1.5 * scale + .28 });
    }
  }
  return stalls;
}

function fittedTerraces(payload, decor) {
  const rendered = decor?.near?.filter(p => p.kind === 'terrace') ?? [];
  return terraceSeats(decor).flatMap(table => {
    const detail = rendered.find(p => Math.hypot(table.x - p.anchor.x, table.y - p.anchor.y) < .015);
    const first = table.people[0];
    if (!first) return [];
    const raw = decor?.placements?.find(p => p.kind === 'terrace' &&
      Math.hypot(table.x - p.mounts[0].anchor.x, table.y - p.mounts[0].anchor.y) < .015);
    const anchor = detail?.anchor ?? raw?.mounts[0].anchor;
    return [{ ...table, id: hash32(payload.zone, Math.round((payload.originX + table.x) * 100),
      Math.round((payload.originY + table.y) * 100)), pointId: detail?.pointId ?? raw?.pointId,
    h: anchor?.h ?? first.z, yaw: anchor?.yaw ?? first.yaw + Math.PI / 2 }];
  });
}

function walkingRoute(points, ground, clear, maxGrade) {
  const line = [];
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    const [x, y, h] = points[i - 1], [ex, ey, eh] = points[i];
    const d = Math.hypot(ex - x, ey - y), steps = Math.ceil(d / .35);
    for (let j = i === 1 ? 0 : 1; j <= steps; j++) {
      const t = steps ? j / steps : 0;
      const a = x + (ex - x) * t, b = y + (ey - y) * t, z = ground(a, b, h + (eh - h) * t);
      if (!clear(a, b, z) || line.length && Math.abs(z - line.at(-1).h) > maxGrade) return;
      line.push({ x: a, y: b, h: z, d: length + t * d });
    }
    length += d;
  }
  if (length > 1.25) return { line, length };
}

function waiterRoutes(terraces, decor, ground, clear) {
  const fronts = new Map();
  for (const item of decor?.near ?? []) {
    if (item.kind === 'front' || item.kind === 'doorway') fronts.set(item.pointId, item);
  }
  const routes = new Map();
  for (const table of terraces) {
    if (routes.has(table.pointId) || !table.pointId) continue;
    const front = fronts.get(table.pointId);
    if (!front) continue;
    const a = front.anchor, door = local(a, 0, 0, .52);
    const d = Math.hypot(a.x - table.x, a.y - table.y);
    if (d < 1.5 || d > 20 || Math.abs(a.h - table.h) > .65) continue;
    for (const side of [-1, 1]) {
      const [x, y, h] = local(table, 0, 0, side * .94);
      for (const step of [.86, 1.33, 2.15, 0]) {
        const points = [door, ...(step ? [local(a, 0, 0, step)] : []), [x, y, h]];
        const route = walkingRoute(points, ground, clear, .17);
        if (route) { routes.set(table.pointId, { ...route, x, y, h, id: table.id }); break; }
      }
      if (routes.has(table.pointId)) break;
    }
  }
  return [...routes.values()];
}

export function civicMotion(route, time, seed, speed) {
  const { line, length } = route;
  const leg = length / speed + .9;
  const t = mod(time + unit(seed, 91) * 97, 2 * leg);
  const back = t >= leg, phase = t % leg;
  const d = Math.min(length, phase * speed);
  const along = back ? length - d : d;
  let lo = 0, hi = line.length - 1;
  while (hi > lo + 1) {
    const mid = (lo + hi) >> 1;
    if (line[mid].d < along) lo = mid;
    else hi = mid;
  }
  const a = line[lo], b = line[hi], k = (along - a.d) / (b.d - a.d);
  const turn = Math.max(0, phase - length / speed) / .9;
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, h: a.h + (b.h - a.h) * k,
    yaw: Math.atan2(a.x - b.x, b.y - a.y) + (Number(back) + turn) * Math.PI,
    phase: turn ? 1 : Math.floor((back ? length + d : d) * 8) % 4 };
}

function at(tile, localPose) {
  return { e: tile.originX + localPose.x, n: tile.originY + localPose.y, h: localPose.h };
}

export class CivicLife {
  tiles = new Map();
  barriers = [];
  candidates = [];
  submission = { attempts: 0, instances: 0 };

  add(key, data, payload, decor, clearance, surface) {
    this.tiles.delete(key);
    const { benches = [], table, routes = [], stalls = [], gatherings = [] } = data.civic ?? {};
    const terraces = fittedTerraces(payload, decor);
    const seats = benches.length ? fittedBenches(payload, benches) : [];
    if (!terraces.length && !seats.length && !table && !routes.length && !stalls.length && !gatherings.length) return;
    const { zone, originX, originY, size } = data;
    const ground = (x, y, hint) => {
      const e = originX + x, n = originY + y;
      const floor = clearance.surface(zone, e, n) ?? surface;
      const value = floor?.(e, n, hint) ?? hint;
      return Math.abs(value - hint) < .8 ? value : hint;
    };
    const clear = (x, y, h, seated = false) => x > .25 && x < size - .25 && y > .25 && y < size - .25 &&
      Number.isFinite(h) && !clearance.blocked(zone, originX + x, originY + y, h, seated);
    const waiters = waiterRoutes(terraces, decor, ground, clear);
    const mounted = stalls.length ? mountedStalls(payload.instances) : [];
    // Include the aisle side occupied by a shopper in the clearance check.
    const market = stalls.filter(p => !mounted.some(m => Math.abs(m.h - p.h) < 1.5 &&
      Math.hypot(m.x - p.x, m.y - p.y) < m.radius + 2.45) &&
      [-1.46, 0, 1.46].every(x => [-1.05, 0, 1.05, -1.84].every(z => {
        const [a, b, h] = local(p, x, 0, z);
        return clear(a, b, h) && Math.abs(ground(a, b, h) - h) < .17;
      })));
    const netCrews = data.activities?.filter(site => site.kind === 'net') ?? [];
    const groups = fitGatherings(gatherings.filter(g => !['quay', 'watch'].includes(g.kind) ||
      !netCrews.some(net => Math.hypot(net.x - g.x, net.y - g.y) < 6)), payload, ground, clear);
    this.tiles.set(key, { zone, originX, originY, size, terraces, seats, table, routes, market, waiters, ground, clear, groups });
  }

  blocked(e, n, h) {
    return this.barriers.some(b => {
      const x = e - b.e, y = n - b.n;
      return Math.abs(h - b.h) <= .8 && Math.abs(x * b.c + y * b.s) < b.w &&
        Math.abs(-x * b.s + y * b.c) < b.d;
    });
  }

  submit(models, player, quality, visible, clock, legacy = [], benchClear) {
    const { barriers, candidates, submission } = this;
    submission.attempts = submission.instances = 0;
    barriers.length = candidates.length = 0;
    const { day, hour, weekday, dry, density } = clock;
    if (!Number.isFinite(day + hour + weekday) || density === 0) return 0;
    const eye = models.observer ?? player, config = PRESETS[quality] ?? PRESETS.high;
    const walk = (tile, site, role, time, speed, seed, top) => {
      const p = civicMotion(site, time, seed, speed);
      const h = tile.ground(p.x, p.y, p.h);
      if (!tile.clear(p.x, p.y, h)) return;
      if (role === 'dog') {
        const [x, y] = local(p, .78, 0, -.47);
        if (!tile.clear(x, y, h) || Math.abs(tile.ground(x, y, h) - h) > .2) return;
      }
      add(tile, { ...p, h }, role, seed, top, p.phase);
    };
    function add(tile, p, role, seed, top = 0xffffff, phase = 0, halfExtent = .9, blocker, host, gathering = false) {
      const pos = at(tile, p), d = Math.hypot(pos.e - eye.e, pos.n - eye.n, pos.h - (eye.h ?? pos.h));
      if (d > config.range || !visible(pos, halfExtent)) return;
      const candidate = { pos, yaw: p.yaw, d, name: role, seed, top, phase, blocker, host, gathering,
        stature: p.stature, waiting: p.waiting };
      candidates.push(candidate);
      return candidate;
    }
    const occupied = (tile, seat, kind, margin = .16) => {
      const p = at(tile, seat);
      return legacy.some(g => g.kind === kind && distance(g.at, p) < margin && Math.abs(g.at.h - p.h) < .65);
    };
    for (const tile of this.tiles.values()) {
      if (tile.zone !== player.zone || Math.hypot(Math.max(tile.originX - eye.e, eye.e - tile.originX - tile.size, 0),
        Math.max(tile.originY - eye.n, eye.n - tile.originY - tile.size, 0)) > config.range) continue;
      for (const group of tile.groups ?? []) gatherCandidates(tile, group, clock, add);
      for (const stall of tile.market) {
        if (!civicOpen('stall', hour, weekday, stall.weekday)) continue;
        const seed = hash32(stall.id, day), stock = hash32(stall.id, 23) % 3;
        const host = add(tile, stall, 'stall', seed, 0xffffff, stock, 2.5, [1.71, 1.27]);
        if (!host) continue;
        const [x, y] = local(stall, .30, 0, .39);
        add(tile, { x, y, h: tile.ground(x, y, stall.h), yaw: stall.yaw }, 'vendor',
          seed, tops[seed % tops.length], 0, .9, undefined, host);
        if (unit(seed, 92) > .19) {
          const [sx, sy] = local(stall, .39 * Math.sin(clock.time * .31 + seed), 0, -1.45 - .23 * unit(seed, 83));
          add(tile, { x: sx, y: sy, h: tile.ground(sx, sy, stall.h), yaw: stall.yaw + Math.PI },
            'market-shopper', seed, tops[(seed >>> 11) % tops.length], Math.floor(clock.time * 2) % 4, .9, undefined, host);
        }
      }
      if (!dry) continue;
      for (const table of tile.terraces) {
        const guests = table.people.map(p => ({ ...p, h: p.z }));
        const order = guests.map((p, i) => ({ p, legacy: occupied(tile, p, 'terrace'), seed: hash32(table.id, day, i) }))
          .sort((a, b) => Number(b.legacy) - Number(a.legacy) || a.seed - b.seed);
        const count = Math.max(order.filter(p => p.legacy).length, terraceCount(table.id, day, hour, guests.length));
        const food = within(hour, 12, 15) || within(hour, 19, 23);
        for (const { p, legacy, seed } of order.slice(0, count)) {
          if (!legacy && tile.clear(p.x, p.y, p.h, true))
            add(tile, { ...p, h: p.h + p.seat - seatBase }, 'diner', seed, tops[seed % tops.length], seed % 2);
          const x = table.x + (p.x - table.x) * .32, y = table.y + (p.y - table.y) * .32;
          if (Math.hypot(x + tile.originX - eye.e, y + tile.originY - eye.n) < 27)
            add(tile, { x, y, h: table.h + .746, yaw: p.yaw }, food ? 'meal' : 'coffee', seed, 0xffffff, 0, .19);
        }
      }
      if (within(hour, 9, 11) || within(hour, 13, 14.5) || within(hour, 19.5, 22)) {
        for (const site of tile.waiters) {
          const seed = hash32(site.id, day);
          if (mod(clock.time + unit(seed, 213) * 75, 63) < 30)
            walk(tile, site, 'waiter', clock.time, .91, seed, 0xffffff);
        }
      }
      if (civicOpen('bench', hour)) {
        for (const p of tile.seats) {
          const centre = at(tile, p), seed = hash32(p.id, day);
          if (benchClear && !benchClear(tile.zone, centre.e, centre.n, p.yaw, p.id) ||
              occupied(tile, p, 'bench', .63) || unit(seed, 64) > .83) continue;
          const pair = unit(seed, 72) < .68;
          for (const i of pair ? [-1, 1] : [0]) {
            const [x, y, h] = local(p, i * .394, p.seat - seatBase, 0);
            if (tile.clear(x, y, h, true)) add(tile, { x, y, h, yaw: p.yaw + (pair ? i * .145 : 0) },
              pair ? 'elder' : 'news', seed, benchTops[(seed + i + 1) % benchTops.length], Number(i > 0));
          }
        }
        const p = tile.table;
        if (p && !tile.market.some(stall => civicOpen('stall', hour, weekday, stall.weekday) &&
          Math.hypot(stall.x - p.x, stall.y - p.y) < 3.2)) {
          const seed = hash32(p.id, day);
          const table = { ...p, h: tile.ground(p.x, p.y, p.h) };
          const host = add(tile, table, 'game-table', seed, 0xffffff, 0, 1.8, [1.1, 1.15]);
          if (host) for (const s of unit(seed, 34) < .76 ? [-1, 1] : [-1]) {
            const [x, y, h] = local(table, 0, .513 - seatBase, s * .813);
            add(tile, { x, y, h, yaw: table.yaw + (s < 0 ? Math.PI : 0) }, 'cards',
              seed, benchTops[(seed + s + 1) % benchTops.length], 0, .9, undefined, host);
          }
        }
      }
      for (const route of tile.routes) {
        if (civicOpen(route.kind, hour))
          walk(tile, route, route.kind, clock.time, route.kind === 'dog' ? 1.12 : .93,
            hash32(route.id, day), tops[hash32(route.id, day) % tops.length]);
      }
    }
    // Keep the approved terrace, bench, market and path population first.
    // Gatherings use the balance of the same global instanced budget.
    candidates.sort((a, b) => Number(a.gathering) - Number(b.gathering) ||
      Number(Boolean(a.waiting)) - Number(Boolean(b.waiting)) ||
      (a.host ?? a).d - (b.host ?? b).d || (a.host ?? a).seed - (b.host ?? b).seed ||
      Number(Boolean(a.host)) - Number(Boolean(b.host)) || a.name.localeCompare(b.name) || a.pos.e - b.pos.e || a.pos.n - b.pos.n);
    const waiting = new Map();
    for (const p of candidates) {
      if (!p.waiting) continue;
      if (!waiting.has(p.waiting)) waiting.set(p.waiting, []);
      waiting.get(p.waiting).push(p);
    }
    let remaining = config.budget;
    function reserve(p, budget, reserved, prop = p.phase) {
      const phase = phased.has(p.name) ? prop : '';
      const base = 'civic-' + p.name + phase;
      const dishes = p.name === 'coffee' || p.name === 'meal';
      let model = base + (p.d > config.detail && !dishes ? '@far' : '');
      let batch = models.batch(model);
      const fits = b => b.triangles <= budget && b.used + (reserved?.get(b) ?? 0) < b.max;
      if (!fits(batch) && model === base && !dishes) {
        model = base + '@far';
        batch = models.batch(model);
      }
      if (fits(batch)) return { p, model, batch, prop };
    }
    function draw({ p, model, batch, prop }) {
      const before = batch.used;
      submission.attempts++;
      models.put(model, p.pos, p.yaw, 0, p.seed, 0, 0, { top: p.top, stature: p.stature });
      if (batch.used === before) return;
      submission.instances++;
      Object.assign(p, { submitted: true, model, prop });
      remaining -= batch.triangles;
      if (p.blocker) barriers.push({ ...p.pos, c: Math.cos(p.yaw), s: Math.sin(p.yaw), w: p.blocker[0], d: p.blocker[1] });
    }
    for (const p of candidates) {
      if (p.host && !p.host.submitted) continue;
      if (!p.waiting) {
        const choice = reserve(p, remaining);
        if (choice) draw(choice);
        continue;
      }
      const members = waiting.get(p.waiting);
      if (!members) continue;
      waiting.delete(p.waiting);
      const ordered = connectedWaiters(members, q => ({ x: q.pos.e, y: q.pos.n }));
      const choices = [], reserved = new Map();
      let budget = remaining, briefcases = 0, carried = false;
      for (const q of ordered) {
        if (choices.length && !choices.some(({ p }) => distance(p.pos, q.pos) <= 2.5)) continue;
        const prop = waitingProp(q.phase, choices.length + 1, briefcases, carried);
        const choice = reserve(q, budget, reserved, prop);
        if (!choice) continue;
        choices.push(choice);
        reserved.set(choice.batch, (reserved.get(choice.batch) ?? 0) + 1);
        budget -= choice.batch.triangles;
        briefcases += Number(prop === 4);
        carried ||= prop === 2 || prop === 4;
      }
      if (choices.length < 2 && choices[0]?.p.name !== 'passenger-seated') continue;
      const standing = choices.map(choice => choice.p).filter(q => q.name === 'passenger');
      if (standing.length > 1 && Math.max(...standing.map(q => q.yaw)) - Math.min(...standing.map(q => q.yaw)) < .24) {
        standing[0].yaw = p.waiting.yaw - .23;
        standing.at(-1).yaw = p.waiting.yaw + .23;
      }
      for (const choice of choices) draw(choice);
    }
    return config.budget - remaining;
  }
}
