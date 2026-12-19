import { ARCH, AREA, LC, PLACE, PT, RF, ROAD, STYLE, SURF, ZONE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { contains, ringBounds } from '../ground/water-footprint.js';
import { roadWidth } from '../ground/styles.js';
import { BIOME, biomeAt } from '../landscape/biomes.js';
import { roadClearance } from './civic-sites.js';

const farm = new Set([LC.GRASS, LC.FARMLAND, LC.CORK_OAK]);
const sheepStyles = new Set([STYLE.ALENTEJO_WHITE, STYLE.EVORA_HISTORIC, STYLE.BEIRA_GRANITE, STYLE.BEIRA_SCHIST]);
const forbiddenAreas = new Set([AREA.WATER, AREA.WETLAND, AREA.SWIMMING_POOL, AREA.PARKING, AREA.ROAD_AREA,
  AREA.RAILWAY_YARD, AREA.INDUSTRIAL_YARD, AREA.CONSTRUCTION, AREA.SCHOOLYARD, AREA.MARINA, AREA.CEMETERY]);
const house = new Set([ARCH.RURAL_HOUSE, ARCH.DETACHED_HOUSE, ARCH.TERRACED_HOUSE]);
const church = new Set([ARCH.CHURCH, ARCH.CHAPEL]);
const pedestrian = new Set([ROAD.PEDESTRIAN, ROAD.FOOTWAY, ROAD.PATH]);
const offsets = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [.7071, .7071], [-.7071, .7071],
  [.7071, -.7071], [-.7071, -.7071]];
const unit = (seed, a, b = 0) => hash32(seed, a, b) / 2 ** 32;
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const within = (box, x, y) => box && x >= box.west && x <= box.east && y >= box.south && y <= box.north;

function segmentDistance(x, y, a, b, dx, dy) {
  const u = Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - a - dx * u, y - b - dy * u);
}

function reachesOutline(shape, x, y, radius) {
  if (x + radius < shape.west || x - radius > shape.east || y + radius < shape.south || y - radius > shape.north) return false;
  if (contains(shape, x, y)) return true;
  for (const ring of shape.rings) for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    if (segmentDistance(x, y, ring[j], ring[j + 1], ring[i] - ring[j], ring[i + 1] - ring[j + 1]) < radius) return true;
  }
  return false;
}

function shapes(areas) {
  return areas.flatMap(a => {
    const box = ringBounds(a.rings);
    return box ? [{ ...a, ...box }] : [];
  });
}

function siteRules(tile, heightAt, water) {
  const { n, cls } = tile.landcover ?? {}, scale = n / tile.size;
  const cover = (x, y) => cls?.[Math.floor(x * scale) + n * Math.floor(y * scale)];
  const blocking = shapes([
    ...(tile.areas ?? []).filter(a => forbiddenAreas.has(a.cls)),
    ...(tile.buildings ?? []).filter(b => b.ring?.length >= 6).map(b => ({ rings: [b.ring, ...(b.holes ?? [])] })),
  ]);
  const roads = roadClearance((tile.roads ?? []).map(r => r.flags & RF.BRIDGE ? { ...r, flags: r.flags & ~RF.BRIDGE } : r), 4.2);
  const blocked = (x, y, radius = 0) => roads(x, y, .21 + radius, true) ||
    blocking.some(p => reachesOutline(p, x, y, radius));
  function foot(x, y, radius, allowed, pitch = .4) {
    if (x < radius + 1 || y < radius + 1 || x > tile.size - radius - 1 || y > tile.size - radius - 1 ||
        blocked(x, y, radius)) return;
    const h = heightAt(x, y);
    if (!Number.isFinite(h)) return;
    for (const [e, n] of offsets) {
      const a = x + radius * e, b = y + radius * n, c = cover(a, b), z = heightAt(a, b);
      if (!Number.isFinite(z) || Math.abs(z - h) > pitch || c === LC.SEA || c === LC.WATER || c === LC.WETLAND ||
          Number.isFinite(water?.level(a, b)) || !allowed(a, b)) return;
    }
    return h;
  }
  function actor(role, x, y, dx, dy, yaw, radius, allowed, seed, slope = .4) {
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / .55));
    const heights = [];
    const swept = radius + Math.hypot(dx, dy) / steps / 2;
    for (let i = 0; i <= steps; i++) {
      const h = foot(x + dx * i / steps, y + dy * i / steps, swept, allowed, slope);
      if (h === undefined || i && Math.abs(heights[i - 1] - h) > .3) return;
      heights.push(h);
    }
    return { role, x, y, dx, dy, yaw, radius, seed, heights };
  }
  return { cover, foot, actor, blocked };
}

function* sections(tile, select) {
  for (const road of tile.roads ?? []) {
    if (!select(road) || road.flags & (RF.BRIDGE | RF.TUNNEL | RF.AREA_EDGE) || road.layer) continue;
    const { pts = [] } = road;
    for (let i = 0; i + 2 < pts.length;) {
      const x = pts[i], y = pts[i + 1];
      let end = i + 2;
      extend: for (let j = end + 2; j < pts.length; j += 2) {
        const dx = pts[j] - x, dy = pts[j + 1] - y;
        if (Math.hypot(dx, dy) > 61) break;
        for (let k = i + 2; k < j; k += 2) {
          if (segmentDistance(pts[k], pts[k + 1], x, y, dx, dy) > .3) break extend;
        }
        end = j;
      }
      const dx = pts[end] - x, dy = pts[end + 1] - y, length = Math.hypot(dx, dy);
      if (length >= 5) yield { road, x, y, de: dx / length, dn: dy / length, length };
      i = end;
    }
  }
}

function group(kind, source, id, x, y, members) {
  return { kind, source, id, x, y, members };
}

function clearsHerd(member, herds) {
  for (let i = 0; herds && i < herds.length; i += 8) {
    if (segmentDistance(herds[i], herds[i + 1], member.x, member.y, member.dx, member.dy) < member.radius + 2.2)
      return false;
  }
  return true;
}

function shepherd(tile, rules, seed, herds) {
  if (unit(seed, 8) > .54) return;
  const avoidFields = shapes((tile.areas ?? []).filter(a => [AREA.VINEYARD, AREA.ORCHARD].includes(a.cls)));
  const pasture = (x, y) => farm.has(rules.cover(x, y)) && !avoidFields.some(a => within(a, x, y) && contains(a, x, y));
  const width = tile.size - 56;
  for (let i = 0; i < 38; i++) {
    const x = 28 + unit(seed, i, 1) * width, y = 28 + unit(seed, i, 2) * width;
    if (!pasture(x, y) || rules.blocked(x, y)) continue;
    if (herds?.some((v, j) => j % 8 === 0 && Math.hypot(x - v, y - herds[j + 1]) < 30)) continue;
    const angle = unit(seed, i, 3) * Math.PI * 2, de = Math.cos(angle), dn = Math.sin(angle);
    const dx = 13 * de, dy = 13 * dn, yaw = Math.atan2(-de, dn), id = hash32(seed, i, 224);
    const place = (role, along, side, radius, j) =>
      rules.actor(role, x + along * de - side * dn, y + along * dn + side * de, dx, dy, yaw, radius, pasture, hash32(id, j));
    const lead = place('shepherd', -4.8, .25, .48, 0), dog = place('dog', -2.35, 3.8, .66, 1);
    if (!lead || !dog) continue;
    const flock = [[-1.6,-1.2],[-1.95,1.35],[-.1,-.1],[.4,2.2],[1.2,-2.25],[2.25,.25],
      [3.05,-1.65],[3.6,1.24],[4.9,-.15]].map(([u, v], j) =>
      place('sheep', u + .28 * (unit(id, j, 1) - .5), v + .45 * (unit(id, j, 2) - .5), .7, j + 2)).filter(Boolean);
    const members = [lead, dog, ...flock];
    if (flock.length >= 6 && members.every(p => clearsHerd(p, herds)))
      return group('flock', rules.cover(x, y), id, x, y, members);
  }
}

const farmTrack = road => road.cls === ROAD.TRACK && [SURF.UNKNOWN, SURF.GRASS, SURF.GRAVEL, SURF.DIRT].includes(road.surface ?? SURF.UNKNOWN);
const cattleLane = road => farmTrack(road) || road.cls === ROAD.PATH &&
  [SURF.UNKNOWN, SURF.GRASS, SURF.GRAVEL, SURF.DIRT].includes(road.surface ?? SURF.UNKNOWN);

function crossing(tile, rules, seed, herds) {
  if (unit(seed, 9) > .74) return;
  const pasture = (x, y) => farm.has(rules.cover(x, y));
  for (const { road, x, y, de, dn, length } of sections(tile, cattleLane)) {
    if (length < 8) continue;
    for (const t of [.5, .28, .73]) {
      const a = x + de * length * t, b = y + dn * length * t;
      const reach = 4.2 + Math.min(2, roadWidth(road, 'road') / 2);
      if (![reach, -reach].every(d => pasture(a - dn * d, b + de * d))) continue;
      const permitted = (x, y) => pasture(x, y) ||
        Math.abs((x - a) * dn - (y - b) * de) < roadWidth(road, 'road') / 2 + .25;
      const id = hash32(seed, road.id, Math.round(a), Math.round(b));
      const go = [dn * reach * 2, -de * reach * 2], yaw = Math.atan2(-dn, -de);
      const members = [[-2.65,-.6,'cow'],[0,0,'cow'],[2.65,.85,'cow'],[3.95,3.8,'farmer']].map(([along, back, role], i) =>
        rules.actor(role, a + de * along - dn * (reach + back), b + dn * along + de * (reach + back),
          ...go, yaw, role === 'cow' ? 1.36 : .45, permitted, hash32(id, i)));
      if (members.every(p => p && clearsHerd(p, herds))) return group('crossing', road.id, id, a, b, members);
    }
  }
}

function tractor(tile, rules, vineyards, seed) {
  for (const { road, x, y, de, dn, length } of sections(tile, farmTrack)) {
    if (length < 13 || roadWidth(road, 'road') < 2.4) continue;
    const cx = x + de * length * .5, cy = y + dn * length * .5;
    if (!vineyards.some(a => within({ west: a.west - 24, east: a.east + 24, south: a.south - 24, north: a.north + 24 }, cx, cy))) continue;
    const along = Math.min(28, length - 8), id = hash32(seed, road.id, Math.round(cx), Math.round(cy));
    const p = rules.actor('tractor', cx - along * de / 2, cy - along * dn / 2, de * along, dn * along,
      Math.atan2(-de, dn), 3.6, () => true, id, .8);
    if (p) return group('tractor', road.id, id, cx, cy, [p]);
  }
}

function vineyardPoints(tile, rules, vineyards, seed) {
  const picks = [];
  let attempts = 0;
  const ranked = vineyards.slice().sort((a, b) => hash32(seed, a.id) - hash32(seed, b.id)).slice(0, 15);
  for (const field of ranked) {
    const width = field.east - field.west, depth = field.north - field.south;
    const spacing = Math.max(2.9, Math.sqrt(width * depth / 105));
    const cols = Math.max(1, Math.ceil(width / spacing)), rows = Math.max(1, Math.ceil(depth / spacing));
    const allowed = (x, y) => within(field, x, y) && contains(field, x, y);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      if (++attempts > 700 || picks.length >= 260) return picks;
      const id = hash32(seed, field.id, i, j);
      const x = field.west + (i + .15 + .7 * unit(id, 1)) * width / cols;
      const y = field.south + (j + .15 + .7 * unit(id, 2)) * depth / rows;
      if (!allowed(x, y)) continue;
      const h = rules.foot(x, y, .38, allowed, .24);
      if (h !== undefined) picks.push({ x, y, h, id, source: field.id });
    }
  }
  return picks;
}

function corkPoints(tile, rules, seed) {
  const { n, cls } = tile.landcover;
  const eligible = [], cell = tile.size / n;
  for (let i = 0; i < cls.length; i++) if (cls[i] === LC.CORK_OAK) eligible.push(i);
  const picks = [], samples = Math.min(720, eligible.length);
  const allowed = (x, y) => farm.has(rules.cover(x, y));
  for (let j = 0; j < samples && picks.length < 310; j++) {
    const i = eligible[Math.floor((j + unit(seed, j, 1)) * eligible.length / samples)];
    const id = hash32(seed, i, 25);
    const x = (i % n + .15 + .7 * unit(id, 2)) * cell, y = (Math.floor(i / n) + .15 + .7 * unit(id, 3)) * cell;
    const h = rules.foot(x, y, .72, allowed, .38);
    if (h !== undefined) picks.push({ x, y, h, id, source: LC.CORK_OAK });
  }
  return picks;
}

function fixtureCandidates(point, rules, seed, isFountain) {
  const candidates = [];
  const radii = isFountain ? [1.35, 1.75, 2.2, 2.8, 3.3, 4] : [.55, .85, 1.2, 1.6, 2.15];
  for (const [i, radius] of radii.entries()) for (let j = 0; j < 12; j++) {
    const angle = (j / 12 + unit(seed, i, 3) * .04) * Math.PI * 2;
    const x = point.x + Math.cos(angle) * radius, y = point.y + Math.sin(angle) * radius;
    const h = rules.foot(x, y, .39, () => true, .21);
    if (h !== undefined) candidates.push({ x, y, h });
  }
  return candidates;
}

function villageEligible(tile) {
  const buildings = tile.buildings ?? [];
  if (buildings.length > 170 || buildings.length < 3) return false;
  const labels = (tile.places ?? []).concat((tile.points ?? []).filter(p => p.kind === PT.PLACE_LABEL));
  return labels.some(p => [PLACE.HAMLET, PLACE.VILLAGE].includes(p.attr ?? p.rank ?? p.kind)) ||
    buildings.filter(b => b.archetype === ARCH.RURAL_HOUSE).length >= 3 ||
    (buildings.length < 65 && buildings.some(b => church.has(b.archetype)) &&
      buildings.filter(b => house.has(b.archetype)).length >= 5);
}

function village(tile, rules, seed) {
  const buildings = tile.buildings ?? [], points = tile.points ?? [];
  const exterior = type => buildings.filter(b => type.has(b.archetype) && b.ring?.length >= 6)
    .map(b => ({ x: b.ring[0], y: b.ring[1] }));
  const churches = exterior(church), houses = exterior(house);
  const squares = shapes((tile.areas ?? []).filter(a => a.cls === AREA.PLAZA || a.cls === AREA.FOOTWAY_AREA));
  const fixtures = [];
  for (const p of points) {
    const fountain = p.kind === PT.FOUNTAIN, bench = p.kind === PT.BENCH;
    if (!fountain && !(bench && churches.some(q => gap(p, q) < 35) &&
      (rules.cover(p.x, p.y) === LC.PLAZA || squares.some(a => reachesOutline(a, p.x, p.y, 3.2)) ||
        [...sections(tile, r => pedestrian.has(r.cls))].some(s =>
          segmentDistance(p.x, p.y, s.x, s.y, s.de * s.length, s.dn * s.length) < 4)))) continue;
    const id = hash32(seed, p.id, fountain ? 1 : 2), candidates = fixtureCandidates(p, rules, id, fountain);
    if (candidates.length) fixtures.push({ kind: fountain ? 'fountain' : 'bench', source: p.id,
      id, x: p.x, y: p.y, candidates });
  }
  const groups = [];
  for (const { road, x, y, length, de, dn } of sections(tile, r => pedestrian.has(r.cls))) {
    if (length < 10 || !houses.some(p => Math.hypot(p.x - x - de * length / 2, p.y - y - dn * length / 2) < 75)) continue;
    const travel = Math.min(15, length - 2), along = (length - travel) / 2, id = hash32(seed, road.id, 3);
    const p = rules.actor('dog', x + de * along, y + dn * along, de * travel, dn * travel,
      Math.atan2(-de, dn), .55, () => true, id, .32);
    if (p) { groups.push(group('dog', road.id, id, p.x, p.y, [p])); break; }
  }
  for (const garden of shapes((tile.areas ?? []).filter(a => a.cls === AREA.GARDEN || a.cls === AREA.GRASS))) {
    if (groups.some(g => g.kind === 'chickens')) break;
    const x = (garden.west + garden.east) / 2, y = (garden.south + garden.north) / 2;
    if (!houses.some(p => gap(p, { x, y }) < (garden.cls === AREA.GARDEN ? 25 : 13)) ||
      !((garden.east - garden.west) * (garden.north - garden.south) < 620)) continue;
    const id = hash32(seed, garden.id, 4), allowed = (x, y) => contains(garden, x, y);
    const members = [[-.85,.32],[.55,.62],[1.1,-.51],[-.53,-.92]].map(([dx, dy], i) => {
      const angle = unit(id, i) * Math.PI * 2;
      return rules.actor('chicken', x + dx, y + dy, .52 * Math.cos(angle), .52 * Math.sin(angle),
        Math.atan2(-Math.cos(angle), Math.sin(angle)), .26, allowed, hash32(id, i));
    }).filter(Boolean);
    if (members.length >= 2) groups.push(group('chickens', garden.id, id, x, y, members));
  }
  return [...fixtures.sort((a, b) => a.id - b.id).slice(0, 4), ...groups];
}

export function planRuralLife(tile, style, heightAt, water, herds) {
  if (tile.sea || !tile.landcover?.cls || tile.size !== 512) return;
  const { zone, originX, originY, size } = tile, seed = hash32(zone, tile.x, tile.y, 35818);
  const buildings = tile.buildings?.length ?? 0;
  if (buildings > 170) return;
  const inhabited = villageEligible(tile);
  const cover = tile.landcover.cls, montado = zone === ZONE.MAINLAND && cover.includes(LC.CORK_OAK);
  const azores = zone >= ZONE.AZORES_W && zone <= ZONE.AZORES_E &&
    unit(seed, 9) <= .74 && tile.roads?.some(cattleLane) && (cover.includes(LC.GRASS) || cover.includes(LC.FARMLAND));
  const flock = zone === ZONE.MAINLAND && sheepStyles.has(style) && buildings < 45 && unit(seed, 8) <= .54 &&
    (cover.includes(LC.GRASS) || montado);
  const cork = montado && (style === STYLE.ALENTEJO_WHITE || style === STYLE.EVORA_HISTORIC) && unit(seed, 33) < .7;
  const vineyardAreas = zone === ZONE.MAINLAND && (tile.areas ?? []).filter(a => a.cls === AREA.VINEYARD);
  const biome = vineyardAreas?.length ? biomeAt(zone, originX + size / 2, originY + size / 2).biome : BIOME.DEFAULT;
  const vineyards = biome === BIOME.DOURO || biome === BIOME.MINHO ? shapes(vineyardAreas) : [];
  if (!inhabited && !azores && !flock && !cork && !vineyards.length) return;
  const rules = siteRules(tile, heightAt, water);
  const groups = inhabited ? village(tile, rules, seed) : [];
  if (azores) {
    const herd = crossing(tile, rules, seed, herds);
    if (herd) groups.push(herd);
  }
  if (flock) {
    const herd = shepherd(tile, rules, seed, herds);
    if (herd) groups.push(herd);
  }
  const vine = vineyards.length ? vineyardPoints(tile, rules, vineyards, seed) : [];
  const oak = cork ? corkPoints(tile, rules, seed) : [];
  if (vineyards.length) {
    const ride = tractor(tile, rules, vineyards, seed);
    if (ride) groups.push(ride);
  }
  if (groups.length || vine.length || oak.length) return { groups, vine, oak, seed };
}
