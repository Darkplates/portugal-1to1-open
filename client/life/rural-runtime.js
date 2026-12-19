import { hash32 } from '../../shared/hash.js';
import { BIOME } from '../landscape/biomes.js';
import { ANIMAL } from './outdoor-layout.js';
import { ANIMAL_MODELS } from './outdoor-geometry.js';

export const RURAL_REACH = 250;
const budgets = { low: 1250, medium: 2600, high: 4700, ultra: 6200 };
const clothes = [0x45496a, 0x855144, 0x637b54, 0xad875c, 0x565e68, 0x877466, 0x335962, 0xb18a7e];
const benches = new Map([['bench', .431], ['bench-garden', .438], ['bench-aliados', .4885]]);
const animals = { sheep: ANIMAL.SHEEP, cow: ANIMAL.COW };
// Match the packed Landscape worker protocol. Missing groups are valid on older tiles.
export const RURAL_SCATTER = Object.freeze({ VINE: 2, TRELLIS: 3, OAK: 7, MONTADO_OAK: 48, STRIDE: 10 });
const { VINE, TRELLIS, OAK, MONTADO_OAK, STRIDE: SCATTER_STRIDE } = RURAL_SCATTER;

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const facing = (p, target) => Math.atan2(p.x - target.x, target.y - p.y);
const during = (hour, start, end) => hour >= start && hour < end;

export function ruralOpen(kind, monthDay, hour, dry) {
  if (!dry) return false;
  switch (kind) {
    case 'cork': return monthDay >= 601 && monthDay <= 831 && (during(hour, 7, 12.5) || during(hour, 16, 19.5));
    case 'vine': case 'tractor':
      return monthDay >= 915 && monthDay <= 1007 && (during(hour, 7.5, 13) || during(hour, 15, 18.5));
    case 'flock': return during(hour, 7, 11.5) || during(hour, 15.5, 19.5);
    case 'crossing': return during(hour, 6.5, 10.5) || during(hour, 16, 19);
    case 'fountain': return during(hour, 7, 11.5);
    case 'bench': return during(hour, 8, 12) || during(hour, 16, 19);
    case 'dog': return during(hour, 7.5, 12) || during(hour, 16, 19);
    case 'chickens': return during(hour, 7, 18.5);
    default: return false;
  }
}

function fixed(role, p, yaw, seed) {
  return { role, x: p.x, y: p.y, dx: 0, dy: 0, yaw, radius: .38, seed, heights: [p.h, p.h] };
}

function mounts(payload) {
  const result = { oak: [], fountain: [], bench: [], vine: [] };
  for (const { model, matrices } of payload.instances ?? []) {
    const name = model.split('@')[0];
    const kind = /(?:^|-)(?:fountain|fontanario|chafariz)(?:-|$)/.test(name) ? 'fountain' :
      benches.has(name) ? 'bench' : /^montado-(?:cork|stripped)(?:-|$)/.test(name) ? 'oak' : undefined;
    if (!kind || !matrices) continue;
    for (let i = 0; i < matrices.length; i += 16) {
      const x = matrices[i + 12], y = -matrices[i + 14], h = matrices[i + 13];
      const yaw = Math.atan2(-matrices[i + 2], matrices[i]), scale = matrices[i + 5];
      if (Number.isFinite(x + y + h + yaw + scale) && scale > 0) result[kind].push({ x, y, h, yaw, scale, name });
    }
  }
  const landscape = payload.plugins?.landscape;
  for (const { model, values } of landscape?.groups ?? []) {
    const vine = model === VINE || model === TRELLIS;
    const montado = model === MONTADO_OAK || model === OAK && landscape.biome === BIOME.ALENTEJO;
    if ((!vine && !montado) || !values || values.length % SCATTER_STRIDE) continue;
    for (let i = 0; i < values.length; i += SCATTER_STRIDE) {
      const x = values[i], h = values[i + 1], y = -values[i + 2], yaw = values[i + 3];
      if (!Number.isFinite(x + h + y + yaw)) continue;
      if (vine) {
        const halfLength = values[i + 4] * .5, halfWidth = values[i + 6] * .5;
        if (halfLength > 0 && halfWidth > 0) result.vine.push({ x, y, h, yaw, halfLength, halfWidth, model,
          de: Math.cos(yaw), dn: Math.sin(yaw) });
      } else if (values[i + 7] === 1 || values[i + 7] === 2) {
        result.oak.push({ x, y, h, yaw, model, name: 'landscape-montado-oak' });
      }
    }
  }
  return result;
}

function seatSite(site, choices) {
  const m = choices.filter(p => distance(p, site) < 1).sort((a, b) => distance(a, site) - distance(b, site))[0];
  if (!m) return;
  const foot = { x: m.x - Math.sin(m.yaw) * .406, y: m.y + Math.cos(m.yaw) * .406 };
  const stand = site.candidates.find(p => distance(p, foot) < .64 && Math.abs(p.h - m.h) < .37);
  if (!stand) return;
  const base = m.h + benches.get(m.name) * m.scale - .503;
  if (Math.abs(base - stand.h) > .27) return;
  return { ...site, fixture: m, foot, members: [fixed('bench-man', { ...m, h: base }, m.yaw, site.id)] };
}

function fountainSite(site, choices) {
  const m = choices.filter(p => distance(p, site) < 5).sort((a, b) => distance(a, site) - distance(b, site))[0];
  if (!m) return;
  const wall = m.name !== 'fountain';
  const reach = (wall ? 1.18 : 1.96) * m.scale + .34;
  const pick = site.candidates.filter(p => distance(p, m) > reach && distance(p, m) < reach + 1.4 &&
    Math.abs(p.h - m.h) < .5 && (!wall || (p.x - m.x) * -Math.sin(m.yaw) + (p.y - m.y) * Math.cos(m.yaw) > .58))
    .sort((a, b) => distance(a, m) - distance(b, m))[0];
  if (!pick) return;
  return { ...site, fixture: m, members: [fixed('water-woman', pick, facing(pick, m), site.id)] };
}

function corkCrew(points, oaks, seed) {
  for (const point of points) {
    const fixtures = oaks.filter(o => distance(point, o) >= .9 && distance(point, o) < 1.2 &&
      Math.abs(point.h - o.h) < .38);
    if (!fixtures.length) continue;
    const fixture = fixtures.sort((a, b) => distance(point, a) - distance(point, b))[0];
    const second = points.filter(p => distance(fixture, p) > 1.12 && distance(fixture, p) < 5.4 &&
      Math.abs(point.h - p.h) < .45 && distance(point, p) > 1.22 &&
      !oaks.some(o => o !== fixture && distance(p, o) < 1.15))
      .sort((a, b) => distance(a, point) - distance(b, point))[0];
    if (!second) continue;
    const id = hash32(seed, point.id, 23);
    return { kind: 'cork', source: point.source, id, x: point.x, y: point.y, fixture,
      members: [fixed('cork-cutter', point, facing(point, fixture), id), fixed('cork-hauler', second, facing(second, fixture), id ^ 199)] };
  }
}

const rowKey = (x, y) => Math.floor(x / 12) + 128 * Math.floor(y / 12);

function fitVines(points, rows, seed) {
  if (rows.length < 2) return;
  const cells = new Map();
  for (const row of rows) {
    const x = Math.abs(row.de) * row.halfLength + 5.6, y = Math.abs(row.dn) * row.halfLength + 5.6;
    for (let a = Math.floor((row.x - x) / 12); a <= Math.floor((row.x + x) / 12); a++) {
      for (let b = Math.floor((row.y - y) / 12); b <= Math.floor((row.y + y) / 12); b++) {
        const key = a + 128 * b, list = cells.get(key) ?? [];
        if (!list.length) cells.set(key, list);
        list.push(row);
      }
    }
  }
  const between = [];
  for (const p of points) {
    const local = [];
    for (const row of cells.get(rowKey(p.x, p.y)) ?? []) {
      const x = p.x - row.x, y = p.y - row.y;
      const along = x * row.de + y * row.dn, side = x * row.dn - y * row.de;
      if (Math.abs(along) > row.halfLength + .55 || Math.abs(side) > 5.6 || Math.abs(p.h - row.h) > 2.6) continue;
      local.push({ ...row, side });
    }
    if (local.some(r => Math.abs(r.side) < r.halfWidth + .4)) continue;
    local.sort((a, b) => Math.abs(a.side) - Math.abs(b.side));
    const first = local[0];
    if (!first) continue;
    const second = local.find(r => Math.abs(r.de * first.de + r.dn * first.dn) >= .86 &&
      (r.de * first.de + r.dn * first.dn) * r.side * first.side < 0);
    if (!second || p.h < Math.min(first.h, second.h) - .55 || p.h > Math.max(first.h, second.h) + .4) continue;
    between.push({ ...p, yaw: facing(p, first), rows: [first, second] });
  }
  for (const p of between) {
    const close = between.filter(q => q !== p && q.source === p.source && distance(q, p) > 1.05 && distance(q, p) < 16)
      .sort((a, b) => distance(a, p) - distance(b, p));
    if (!close.length) continue;
    const id = hash32(seed, p.id, 31);
    const cluster = [p, close[0], close.find(q => q !== close[0] && distance(q, close[0]) > 1.25)].filter(Boolean);
    return { kind: 'vine', source: p.source, id, x: p.x, y: p.y, rows: cluster.map(q => q.rows),
      members: cluster.map(q => fixed('picker', q, q.yaw, hash32(id, q.id))) };
  }
}

export function mountRuralLife(data, payload) {
  if (!data) return [];
  const { groups, vine, oak, seed } = data;
  const fixtures = mounts(payload);
  const events = groups.flatMap(site => {
    const bound = site.kind === 'bench' ? seatSite(site, fixtures.bench) :
      site.kind === 'fountain' ? fountainSite(site, fixtures.fountain) : site;
    return bound ? [bound] : [];
  });
  const crew = oak.length && corkCrew(oak, fixtures.oak, seed);
  const picking = vine.length && fitVines(vine, fixtures.vine, seed);
  if (crew) events.push(crew);
  if (picking) events.push(picking);
  return events;
}

function progress(site, member, clock) {
  const direction = site.kind === 'tractor' ? 45 : site.kind === 'crossing' ? 32 : site.kind === 'dog' ? 29 : 72;
  const theta = 2 * Math.PI * (clock.time / direction + hash32(site.id, clock.day) / 2 ** 32);
  const p = (1 - Math.cos(theta)) / 2;
  const drift = site.kind === 'flock' ? Math.sin(theta * 2 + member.seed % 19) * .06 * p * (1 - p) : 0;
  return [p + drift, Math.sin(theta)];
}

export function ruralPose(tile, site, member, clock) {
  const [u, direction] = progress(site, member, clock), { heights, dx, dy, yaw } = member;
  const index = u * (heights.length - 1), a = Math.min(heights.length - 2, Math.floor(index)), t = index - a;
  const h = heights[a] + (heights[a + 1] - heights[a]) * t;
  const heading = yaw + ((dx || dy) && member.role !== 'tractor' ? Math.PI * .5 * (1 - Math.tanh(6 * direction)) : 0);
  const pose = { e: tile.originX + member.x + dx * u, n: tile.originY + member.y + dy * u, h };
  const rise = member.role === 'tractor' ?
    (heights[Math.min(heights.length - 1, a + 5)] - heights[Math.max(0, a - 5)]) / 5.5 : 0;
  return { pose, yaw: heading, pitch: Math.atan(rise) };
}

function stage(models, members, simplify) {
  return members.map(({ member, d, ...at }) => {
    const animal = animals[member.role], far = d > 56 || simplify === 2 || simplify === 1 && animal !== undefined;
    const card = d > 148;
    const model = animal !== undefined ? ANIMAL_MODELS[animal] + (card ? '@card' : far ? '@far' : '') :
      'rural-' + member.role + (far ? '@far' : '');
    return { ...at, member, model, batch: models.batch(model), animal, far, card };
  });
}

function reserve(models, members, budget) {
  for (const level of [0, 1, 2]) {
    const staged = stage(models, members, level);
    if (staged.reduce((sum, p) => sum + p.batch.triangles, 0) > budget) continue;
    const allocated = new Map();
    for (const p of staged) allocated.set(p.batch, (allocated.get(p.batch) ?? 0) + 1);
    if ([...allocated].every(([batch, count]) => batch.used + count <= batch.max)) return staged;
  }
}

export class RuralLife {
  tiles = new Map();
  witnesses = [];
  triangles = 0;

  add(key, data, payload, pavement) {
    this.tiles.delete(key);
    const events = mountRuralLife(data.rural, payload);
    if (events.length) this.tiles.set(key, { key, events, zone: data.zone, originX: data.originX, originY: data.originY,
      size: data.size, pavement });
  }

  remove(key) {
    this.tiles.delete(key);
  }

  submit(models, player, quality, visible, clock, remaining, seats, audit) {
    this.witnesses.length = 0;
    this.triangles = 0;
    const eye = models.observer ?? player;
    const candidates = [];
    for (const tile of this.tiles.values()) {
      if (tile.zone !== player.zone || Math.hypot(Math.max(tile.originX - eye.e, 0, eye.e - tile.originX - tile.size),
        Math.max(tile.originY - eye.n, 0, eye.n - tile.originY - tile.size)) > RURAL_REACH) continue;
      for (const site of tile.events) {
        if (!ruralOpen(site.kind, clock.monthDay, clock.hour, clock.dry)) continue;
        if (site.kind === 'bench' && seats.some(p => p.submitted && /elder|news|cards|passenger-seated/.test(p.name) &&
          Math.hypot(p.pos.e - tile.originX - site.fixture.x, p.pos.n - tile.originY - site.fixture.y) < .86 &&
          Math.abs(p.pos.h - site.fixture.h) < 1)) continue;
        const members = site.members.flatMap(member => {
          const at = ruralPose(tile, site, member, clock), { pose } = at;
          if (tile.pavement && ['fountain', 'dog', 'chickens'].includes(site.kind)) {
            const h = tile.pavement(pose.e, pose.n, pose.h);
            if (Math.abs(h - pose.h) <= .28) pose.h = h;
          }
          const d = Math.hypot(pose.e - eye.e, pose.n - eye.n, pose.h - (eye.h ?? pose.h));
          if (d > RURAL_REACH || !visible(pose, member.radius + .9)) return [];
          const water = pose.h < 4 ? clock.ocean?.sampleSurface?.(pose.e, pose.n) : undefined;
          if (Number.isFinite(water) && pose.h < water + .24) return [];
          return [{ ...at, member, d }];
        });
        if (members.length) candidates.push({ tile, site, members, d: Math.min(...members.map(p => p.d)) });
      }
    }
    let budget = Math.min(remaining, budgets[quality] ?? budgets.high);
    const tiles = new Map();
    for (const { tile, site, members } of candidates.sort((a, b) => a.d - b.d || a.site.id - b.site.id)) {
      const local = tiles.get(tile.key) ?? 0;
      const staged = reserve(models, members, Math.min(budget, 2800 - local));
      if (!staged) continue;
      let submitted = 0;
      for (const { batch, animal, far, card, model, pose, yaw, pitch, member } of staged) {
        const seed = hash32(member.seed, clock.day, 17), index = batch.used;
        if (animal !== undefined) models.putOutdoor(true, animal, card ? 'card' : far, pose, yaw,
          .9 + unitScale(seed), seed, pitch);
        else models.put(model, pose, yaw, pitch, seed, 0, 0, { top: clothes[seed % clothes.length] });
        if (batch.used > index) {
          submitted += batch.triangles;
          if (audit) this.witnesses.push({ tile: tile.key, site, member, model, index, pose });
        }
      }
      budget -= submitted;
      this.triangles += submitted;
      tiles.set(tile.key, local + submitted);
    }
  }
}

function unitScale(seed) {
  return (seed & 255) * .00056;
}
