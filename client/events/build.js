import { LC, PLACE, PT, RF, ROAD, STYLE, TILE_SIZE, TREE } from '../../shared/enums.js';
import { hash32, mulberry32 } from '../../shared/hash.js';
import { terrainSampler } from '../ground/terrain.js';
import { EVENT } from './calendar.js';
import { facadeIndex, facingWalls, openGround, owns, roadSamples, sillAt } from './placement.js';
import { BLOOM_AREA, ROUTES, SANTOS, TREES, near, overlaps, streetName } from './sites.js';

export const ROW = Object.freeze({ spans: 11, pots: 5, stalls: 5, tables: 5, trees: 6, panes: 6, petals: 4 });
export const QUALITY = Object.freeze({
  low: { spans: 16, stalls: 1, tables: 1, petals: 12, distance: 340, tiles: 4, sparks: 24 },
  medium: { spans: 28, stalls: 2, tables: 2, petals: 22, distance: 520, tiles: 7, sparks: 40 },
  high: { spans: 42, stalls: 3, tables: 3, petals: 32, distance: 740, tiles: 10, sparks: 64 },
  ultra: { spans: 62, stalls: 4, tables: 4, petals: 48, distance: 950, tiles: 14, sparks: 96 },
});
export const eventQuality = name => QUALITY[name] ?? QUALITY.high;
const PLAZA_COVER = new Set([LC.PLAZA, LC.PARK, LC.GRASS, LC.DEFAULT, LC.RESIDENTIAL, LC.BUILTUP]);
const NO_POLE = new Set([LC.SEA, LC.WATER]);
const URBAN_STYLES = new Set([STYLE.LISBOA_BAIXA_CHIADO, STYLE.LISBOA_ALFAMA_MOURARIA,
  STYLE.LISBOA_BAIRRO_ALTO, STYLE.LISBOA_AVENIDAS, STYLE.LISBOA_MODERN, STYLE.PORTO_HISTORIC,
  STYLE.PORTO_MODERN, STYLE.COIMBRA, STYLE.SUBURBAN_GENERIC, STYLE.AVEIRO_NOUVEAU,
  STYLE.EVORA_HISTORIC, STYLE.BELEM]);

function coverAt(tile, x, y) {
  const { n, cls } = tile.landcover ?? {};
  if (!owns(tile, x, y) || cls?.length !== n * n) return undefined;
  return cls[Math.floor(y * n / tile.size) * n + Math.floor(x * n / tile.size)];
}

function exactSpan(sample, hits, clearance) {
  const [a, b] = hits;
  if (!a?.valid || !b?.valid || -a.distance < .75 || b.distance < .75) return null;
  const h = Math.max(sample.z + clearance + .65, a.wall.bottom + .35, b.wall.bottom + .35);
  if (Math.min(a.wall.top, b.wall.top) < h + .2) return null;
  return [a.x, a.y, h, b.x, b.y, h, NaN, NaN];
}

function poleSpan(tile, point, hits, ground, d) {
  const ends = [-1, 1].map((side, i) => {
    const hit = hits[i];
    if (hit?.valid && Math.abs(hit.distance) <= d + 2.3 &&
        hit.wall.bottom < point.z + 5.5 && hit.wall.top > point.z + 6.7) {
      return [hit.x, hit.y, NaN];
    }
    // Keep an independent pole on the street side of any nearer obstruction.
    const distance = hit ? Math.min(d, Math.abs(hit.distance) - .45) : d;
    const x = point.x + point.nx * side * distance, y = point.y + point.ny * side * distance;
    return distance >= 1 && owns(tile, x, y) && !NO_POLE.has(coverAt(tile, x, y)) ? [x, y, ground(x, y)] : null;
  });
  if (ends.some(end => !end)) return null;
  const [[xa, ya, za], [xb, yb, zb]] = ends;
  const height = Math.max(point.z, Number.isNaN(za) ? -Infinity : za, Number.isNaN(zb) ? -Infinity : zb) + 6.5;
  if (Math.hypot(xa - xb, ya - yb) < 3) return null;
  if (ends.some((end, i) => Number.isNaN(end[2]) && hits[i].wall.top < height + .15)) return null;
  return [xa, ya, height, xb, yb, height, za, zb];
}

function nearItem(xs, x, y, distance) {
  return xs.some(([a, b]) => (x - a) ** 2 + (y - b) ** 2 < distance ** 2);
}

function addStall(tile, buildings, ground, sample, width, mask, placed, out) {
  const { x, y, nx, ny, seed } = sample;
  for (const sign of seed % 2 ? [-1, 1] : [1, -1]) {
    const offset = sign * (width * .5 + 2);
    const px = x + nx * offset, py = y + ny * offset;
    if (!owns(tile, px, py) || nearItem(placed, px, py, 48) || !PLAZA_COVER.has(coverAt(tile, px, py)) ||
        !openGround(buildings, px, py, 1.8)) continue;
    const h = ground(px, py);
    if (Math.abs(h - sample.z) > .85 || [-1, 1].some(k => Math.abs(ground(px - ny * k, py + nx * k) - h) > .4)) continue;
    placed.push([px, py]);
    out.push(mask, px, py, h, Math.atan2(-ny * sign, -nx * sign));
    break;
  }
}

function addTable(tile, buildings, ground, sample, width, mask, placed, avoid, out) {
  const { x, y, nx, ny, seed } = sample;
  if (seed % 2) return;
  for (const sign of seed % 4 === 0 ? [-1, 1] : [1, -1]) {
    const offset = sign * (width * .5 + 2.4);
    const px = x + nx * offset, py = y + ny * offset;
    if (!owns(tile, px, py) || nearItem(placed, px, py, 4.5) || nearItem(avoid, px, py, 3.2) ||
        !PLAZA_COVER.has(coverAt(tile, px, py)) || !openGround(buildings, px, py, 1.6)) continue;
    const h = ground(px, py);
    if (Math.abs(h - sample.z) > .85 || [-1, 1].some(k => Math.abs(ground(px - ny * k, py + nx * k) - h) > .4)) continue;
    placed.push([px, py]);
    out.push(mask, px, py, h, Math.atan2(-ny * sign, -nx * sign));
    break;
  }
}

function streetDecor(tile, santos, routes, buildings, ground, config, rows) {
  const candidates = [];
  for (const road of tile.roads ?? []) {
    if (!(road.cls >= ROAD.PRIMARY && road.cls <= ROAD.STEPS) || road.flags & (RF.TUNNEL | RF.BRIDGE | RF.AREA_EDGE)) continue;
    const name = streetName(road.name);
    const route = routes.find(site => Object.hasOwn(site.routes, name));
    const width = Math.min(20, Math.max(1.5, road.width || 3.5));
    const street = santos.length && road.cls >= ROAD.TERTIARY && (name || width >= 2.3);
    if (!route && !street) continue;
    for (const sample of roadSamples(road, tile, route ? 23 : 12)) {
      const e = tile.originX + sample.x, n = tile.originY + sample.y;
      const festival = route && near(route, e, n) ? route : street && santos.find(site => near(site, e, n));
      if (!festival) continue;
      candidates.push({ ...sample, cls: road.cls, mask: festival.mask, width,
        motif: festival === route ? route.routes[name] : -1 });
    }
  }
  candidates.sort((a, b) => Number(b.motif >= 0) - Number(a.motif >= 0) || a.seed - b.seed || a.x - b.x || a.y - b.y);
  const occupied = new Map(), props = [], pots = new Set(), stalls = [], tables = [];
  let arches = 0;
  for (const point of candidates) {
    const { x, y, nx, ny, mask, seed, width, motif, cls } = point;
    if (!occupied.has(mask)) occupied.set(mask, []);
    const placed = occupied.get(mask);
    if (motif < 0 && stalls.length < config.stalls && (stalls.length === 0 || seed % 3 === 0)) {
      addStall(tile, buildings, ground, point, width, mask, stalls, rows.stalls);
    }
    if (motif < 0 && rows.tables.length < config.tables * ROW.tables && seed % 2 === 0) {
      addTable(tile, buildings, ground, point, width, mask, tables, stalls, rows.tables);
    }
    if (placed.length >= config.spans || nearItem(placed, x, y, motif < 0 ? 5.5 : 13)) continue;
    const hits = facingWalls(buildings, x, y, nx, ny, motif < 0 ? 8.5 : 14);
    const clearance = cls >= ROAD.PEDESTRIAN ? 3.8 : 5.1;
    const span = exactSpan(point, hits, clearance) ?? (motif >= 0 && poleSpan(tile, point, hits, ground, width * .5 + 1.7));
    if (!span) continue;
    const length = Math.hypot(span[3] - span[0], span[4] - span[1]);
    if (length > (motif < 0 ? 14 : 27)) continue;
    const arch = motif < 0 && arches < 2 && length >= 3.5 && length <= 12 &&
      (placed.length === 1 || (placed.length === 6 && arches === 1 && seed % 2 === 0));
    if (arch) arches++;
    placed.push([x, y]);
    rows.spans.push(mask, arch ? -2 : motif, ...span.map(v => Number.isNaN(v) ? -10_000 : v), seed & 0xffff);
    if (motif >= 0) continue;
    for (const hit of hits) {
      const wall = hit.wall;
      const key = `${mask}/${wall.building.id}/${wall.index}`;
      if (pots.has(key)) continue;
      const sill = sillAt(wall, hit.along);
      if (!sill || nearItem(props, sill[0], sill[1], 1)) continue;
      props.push(sill);
      pots.add(key);
      rows.pots.push(mask, ...sill.slice(0, 4));
    }
  }
}

function villagePanes(tile, villages, { walls }, panes) {
  const seen = new Set();
  for (const wall of walls) {
    const b = wall.building;
    if (panes.length >= 24 * ROW.panes) break;
    if (seen.has(b.id) || URBAN_STYLES.has(b.style) || b.height > 11 || wall.len < 4 || hash32(b.id) % 4 === 0 ||
        !villages.some(p => (wall.x + wall.dx * .5 - p.x) ** 2 + (wall.y + wall.dy * .5 - p.y) ** 2 < 190 ** 2)) continue;
    const sill = sillAt(wall, wall.len * .5);
    if (!sill) continue;
    seen.add(b.id);
    panes.push(...sill);
  }
}

function scatterPetals(tile, trees, ground, petals, quota) {
  for (const tree of trees.slice(0, 120)) {
    const rand = mulberry32(hash32(tree.id, 0x70657461));
    for (let i = 0; i < quota; i++) {
      const angle = rand() * 2 * Math.PI, r = Math.sqrt(rand()) * 4.1 + .26;
      const x = tree.x + r * Math.cos(angle), y = tree.y + r * Math.sin(angle);
      if (!owns(tile, x, y) || NO_POLE.has(coverAt(tile, x, y))) continue;
      petals.push(x, y, ground(x, y), rand());
    }
  }
}

export function build(tile, opts = {}) {
  const level = opts.level ?? tile?.level;
  if ((level !== 0 && level !== 1) || !Number.isInteger(tile?.zone)) return {};
  const { originX, originY, size = TILE_SIZE[level] } = tile;
  if (!Number.isFinite(originX + originY + size) || size <= 0) return {};
  const bounds = { zone: tile.zone, originX, originY, size };
  const tree = TREES.find(site => site.zone === tile.zone && owns(bounds, site.e - originX, site.n - originY));
  const santos = level === 0 ? SANTOS.filter(site => overlaps(bounds, site)) : [];
  const routes = level === 0 ? ROUTES.filter(site => overlaps(bounds, site)) : [];
  const villages = [], jacarandas = [];
  if (level === 0) {
    const bloom = overlaps(bounds, BLOOM_AREA);
    for (const p of tile.points ?? []) {
      if (p.kind === PT.PLACE_LABEL && (p.attr === PLACE.VILLAGE || p.attr === PLACE.HAMLET) && owns(bounds, p.x, p.y)) {
        villages.push(p);
      }
      if (bloom && p.kind === PT.TREE && p.attr === TREE.JACARANDA && owns(bounds, p.x, p.y) &&
          near(BLOOM_AREA, originX + p.x, originY + p.y)) jacarandas.push(p);
    }
  }
  if (!tree && !santos.length && !routes.length && !villages.length && !jacarandas.length) return {};
  const config = eventQuality(opts.quality);
  const rows = { spans: [], pots: [], stalls: [], tables: [], trees: [], panes: [], petals: [] };
  const ground = terrainSampler(tile);
  let mask = 0;
  if (tree) {
    const x = tree.e - originX, y = tree.n - originY;
    if (!NO_POLE.has(coverAt(tile, x, y))) {
      rows.trees.push(x, y, ground(x, y), tree.height, tree.width, tree.style);
      mask |= EVENT.christmas;
    }
  }
  if (santos.length || routes.length || villages.length) {
    const buildings = facadeIndex(tile.buildings ?? [], size);
    if (santos.length || routes.length) streetDecor({ ...tile, size }, santos, routes, buildings, ground, config, rows);
    if (villages.length) villagePanes(tile, villages, buildings, rows.panes);
    if (rows.panes.length) mask |= EVENT.christmas;
    for (const name of ['spans', 'stalls', 'tables']) {
      for (let i = 0; i < rows[name].length; i += ROW[name]) mask |= rows[name][i];
    }
  }
  if (jacarandas.length) scatterPetals({ ...tile, size }, jacarandas, ground, rows.petals, config.petals);
  if (rows.petals.length) mask |= EVENT.bloom;
  if (!mask) return {};
  return { data: { ...bounds, level, mask,
    ...Object.fromEntries(Object.entries(rows).filter(([, values]) => values.length)
      .map(([name, values]) => [name, Float32Array.from(values)])),
  } };
}
