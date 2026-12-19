import { ARCH, BF, LC, PT, RF, ROAD, TILE_SIZE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { sampleTerrain } from '../engine/collision.js';
import { church } from './churches.js';
import { exposedGranite } from './granite.js';
import { WATER, CROSSES } from './precinct-sites.js';
import { precinctCross } from './approach.js';
import { waterSites, waterwork } from './waterworks.js';
import { azores, identifiesImperio, imperio, imperioNode, pointImperio, smallChapel } from './devotional.js';
import { Batch } from './geometry.js';
import { MATERIAL } from './keys.js';
import { pillory, windmill } from './mills.js';
import { pointFallbackPrefix, pointLandmarkOwner } from './point-claims.js';
import { OTHER_FAITHS, PILLORIES } from './source-features.js';
import { findFacade, footprint, paletteAt, roadIndex } from './site.js';
import { deduplicateWallSegments, wallFragments, wallMeshPrefix } from './wall-masks.js';
import { castleHeight, cityWall, fortification, MERLON_PITCH } from './walls.js';

export { findFacade } from './site.js';
export { stations } from './walls.js';
export { MATERIAL } from './keys.js';

export const PRESETS = Object.freeze({
  low: Object.freeze({ limit: 9000, arch: 5, round: 8, pitch: MERLON_PITCH, portals: true }),
  medium: Object.freeze({ limit: 17000, arch: 6, round: 10, pitch: MERLON_PITCH, portals: true, motion: true }),
  high: Object.freeze({ limit: 30000, arch: 8, round: 14, pitch: MERLON_PITCH, portals: true, motion: true,
    scroll: true, masonry: true, rigging: true }),
  ultra: Object.freeze({ limit: 45000, arch: 12, round: 20, pitch: MERLON_PITCH, portals: true, motion: true,
    scroll: true, masonry: true, rigging: true }),
});
const SILHOUETTE = Object.freeze({ limit: 10000, arch: 4, pitch: 4 });
const RELIGIOUS = new Map([[ARCH.CHURCH, 'church'], [ARCH.CHAPEL, 'chapel'], [ARCH.MONASTERY, 'monastery']]);
const RELIGIOUS_NAMES = new Set([...RELIGIOUS.values(), 'imperio']);
const SKIP = BF.LANDMARK | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND;

function validBuilding(b) {
  return [b.baseZ, b.groundZ, b.height].every(Number.isFinite) && b.height >= 1.6 && b.height <= 200;
}

function buildingKind(building) {
  if (building.tags?.man_made === 'windmill' || building.archetype === ARCH.WINDMILL) return 'windmillBuilding';
  if (building.archetype === ARCH.FORTIFICATION) return 'fortification';
  return RELIGIOUS.get(building.archetype);
}

function windmillCoverage(shape) {
  let radius = 0;
  for (const [x, y] of shape.vertices) radius = Math.max(radius, Math.hypot(x - shape.x, y - shape.y));
  return { x: shape.x, y: shape.y, radius: Math.min(radius + 1, 10) };
}

export function build(tile, opts = {}) {
  const level = opts.level ?? tile.level ?? 0;
  if (level !== 0 && level !== 1) return {};
  const buildings = tile.buildings ?? [], lines = tile.roads ?? [], points = tile.points ?? [];
  const key = `${tile.zone}/${tile.x}/${tile.y}`;
  const useSourceTags = !tile.mock && !opts.mock;
  const pilloryRows = level === 0 && useSourceTags ? PILLORIES[key] ?? [] : [];
  const wallIds = level === 0 && opts.landmarkWallIds ? new Set(opts.landmarkWallIds) : null;
  const wallLines = [];
  for (const line of lines) {
    if (line.flags & RF.TUNNEL || wallIds?.has(line.id)) continue;
    const height = castleHeight(line, tile.zone, useSourceTags);
    if (line.cls !== ROAD.CITY_WALL && height === undefined) continue;
    const pieces = level === 0 && useSourceTags ? wallFragments(tile, line) : [{ line }];
    for (const piece of pieces) wallLines.push({ ...piece, height });
  }
  const { walls, removed } = deduplicateWallSegments(tile.zone, wallLines);
  const eligible = [];
  for (const building of buildings) {
    if (building.flags & SKIP || !validBuilding(building)) continue;
    const kind = azores(tile.zone) && identifiesImperio(building) ? 'imperio' : buildingKind(building);
    if (!kind || (RELIGIOUS_NAMES.has(kind) && useSourceTags &&
        OTHER_FAITHS.has(`${tile.zone}/${building.id}`))) continue;
    eligible.push({ building, kind });
  }
  const festivals = level === 0 && azores(tile.zone) ? points.filter(imperioNode) : [];
  const millPoints = level === 0 ? points.filter(p => p.kind === PT.WINDMILL) : [];
  const pillories = new Map();
  if (level === 0) for (const p of points) {
    if (!((PT.PILLORY !== undefined && p.kind === PT.PILLORY) || p.tags?.historic === 'pillory')) continue;
    if ([p.x, p.y, p.z].every(Number.isFinite)) pillories.set(p.id, p);
  }
  const water = level === 0 ? waterSites(tile, useSourceTags ? WATER[key] : undefined) : [];
  if (!(eligible.length || festivals.length || millPoints.length || wallLines.length || pilloryRows.length ||
    pillories.size || water.length)) return {};

  const config = level === 1 ? SILHOUETTE : PRESETS[opts.quality] ?? PRESETS.high;
  const roads = roadIndex((water.length || wallLines.length || festivals.length ||
    eligible.some(({ kind }) => RELIGIOUS_NAMES.has(kind))) ? lines : []);
  const size = tile.size ?? TILE_SIZE[level];
  const land = tile.landcover;
  const plaza = level === 0 && land?.n > 0 && land.cls ? (x, y) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return false;
    return land.cls[Math.floor(y * land.n / size) * land.n + Math.floor(x * land.n / size)] === LC.PLAZA;
  } : undefined;
  const solid = new Batch(), sails = new Batch();
  const landmarkWalls = new Map(), landmarkPillories = new Map();
  const counts = {}, triangles = {};
  const coverage = [];
  const towerFootprints = new Map();
  for (const { building: b, kind } of eligible) {
    if (b.name || kind !== 'church' || b.ring?.length > 16) continue;
    const shape = footprint(b.ring);
    if (shape && shape.area < 15) towerFootprints.set(b.id, shape);
  }
  const hints = [...towerFootprints.values()];
  let omitted = 0, gates = 0, replacedMills = 0, used = 0;

  function add(kind, make, batch = solid) {
    if (used >= config.limit) { omitted++; return false; }
    const before = batch.triangles + sails.triangles;
    const staticCheckpoint = batch.checkpoint(), rotorCheckpoint = sails.checkpoint();
    const result = make();
    const added = batch.triangles + sails.triangles - before;
    if (used + added > config.limit) {
      batch.restore(staticCheckpoint);
      sails.restore(rotorCheckpoint);
      omitted++;
      return false;
    }
    if (!added) return false;
    used += added;
    counts[kind] = (counts[kind] ?? 0) + 1;
    triangles[kind] = (triangles[kind] ?? 0) + added;
    gates += result ?? 0;
    return true;
  }

  const crosses = level === 0 && useSourceTags ? CROSSES[key] ?? [] : [];
  const doors = [], claimed = new Set();
  // A point marking the same mill must not add another tower or rotor.
  if (millPoints.length) {
    for (const b of buildings) {
      if (buildingKind(b) !== 'windmillBuilding' || !(b.flags & BF.LANDMARK)) continue;
      const shape = footprint(b.ring);
      if (shape) coverage.push(windmillCoverage(shape));
    }
  }
  for (const { building, kind } of eligible) {
    const seed = building.seed ?? hash32(building.id);
    if (RELIGIOUS_NAMES.has(kind)) {
      if (towerFootprints.has(building.id)) continue;
      const f = findFacade(building.ring, roads, plaza, hints);
      if (!f) continue;
      const palette = paletteAt(tile, f.x, f.y, seed, building.style);
      if (crosses.length && (kind === 'church' || kind === 'chapel')) doors.push({f,palette});
      if (kind === 'imperio') {
        add(kind, () => imperio(solid, building, f, level, seed));
      } else if (kind === 'chapel' && f.width >= 2.4 && f.width <= 14 && f.shape.area <= 220 &&
          (palette.island || (palette.alentejo && /\bermida\b/i.test(building.name ?? '')))) {
        add(kind, () => smallChapel(solid, tile, building, f, palette, roads, level));
      } else {
        if (palette.north && kind !== 'monastery' &&
            exposedGranite(building, f.shape.area, seed, useSourceTags && tile.zone === 0)) {
          palette.exposed = true;
          palette.body = seed & 2 ? 0xaaa49c : 0xb5ab9d;
          palette.stone = 0x6a6561;
        }
        add(kind, () => church(solid, building, f, palette, config, level, seed, tile));
      }
    } else {
      const shape = footprint(building.ring);
      if (!shape) continue;
      const palette = paletteAt(tile, shape.x, shape.y, seed, building.style);
      if (kind === 'windmillBuilding') {
        if (add('windmillBuilding', () => windmill(solid, sails, building, shape, palette, config, level, seed))) {
          coverage.push(windmillCoverage(shape));
        }
      } else {
        add('fortification', () => solid.withStone(palette.masonry,
          () => fortification(solid, building, shape, palette, config, level, seed)));
      }
    }
  }

  for (const p of millPoints) {
    if (![p.x, p.y, p.z].every(Number.isFinite)) continue;
    if (coverage.some(c => Math.hypot(c.x - p.x, c.y - p.y) < c.radius)) {
      replacedMills++;
      continue;
    }
    const seed = hash32(p.id);
    if (add('windmillPoint', () => windmill(solid, sails, p, null, paletteAt(tile, p.x, p.y, seed), config, level, seed))) {
      replacedMills++;
      coverage.push({ x: p.x, y: p.y, radius: 1.1 });
    }
  }
  for (const {f, palette} of doors) for (const [id,x,y] of crosses) {
    if (claimed.has(id)) continue;
    if (add('cruzeiro', () => precinctCross(solid,tile,f,x,y,palette,roads))) claimed.add(id);
  }
  const supplied = [];
  for (const site of water) {
    if (supplied.some(q => Math.hypot(q.x-site.x,q.y-site.y) < 3)) continue;
    if (add(site.wash ? 'washhouse' : 'fontanario', () => waterwork(solid, tile, site, roads))) supplied.push(site);
  }
  const placed = [];
  for (const p of festivals) {
    if (placed.some(q => q.id === p.id || Math.hypot(q.x-p.x,q.y-p.y) < 4.8)) continue;
    if (add('imperio', () => pointImperio(solid, tile, p, roads, hash32(p.id)))) placed.push(p);
  }
  for (const [id, xCm, yCm] of pilloryRows) {
    if (pillories.has(id)) continue;
    const x = xCm / 100, y = yCm / 100;
    pillories.set(id, { id, x, y, z: sampleTerrain(tile.terrain, size, x, y) });
  }
  for (const p of pillories.values()) {
    if (![p.x, p.y, p.z].every(Number.isFinite)) continue;
    const owner = useSourceTags ? pointLandmarkOwner('pillory', tile.zone,
      (tile.originX ?? tile.x * size) + p.x, (tile.originY ?? tile.y * size) + p.y) : undefined;
    if (owner && !landmarkPillories.has(owner)) landmarkPillories.set(owner, new Batch());
    const batch = landmarkPillories.get(owner) ?? solid;
    const seed = hash32(p.id);
    add('pillory', () => pillory(batch, p.x, p.y, p.z, paletteAt(tile, p.x, p.y, seed), config, seed), batch);
  }
  function addWalls(wallDetail) {
    for (const { line, owner, height } of walls) {
      const x = line.pts?.[0], y = line.pts?.[1];
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const seed = hash32(line.id);
      if (owner && !landmarkWalls.has(owner)) landmarkWalls.set(owner, new Batch());
      const batch = landmarkWalls.get(owner) ?? solid;
      const palette = paletteAt(tile, x, y, seed);
      add('cityWall', () => batch.withStone(palette.masonry,
        () => cityWall(batch, line, tile, roads, palette, wallDetail, level, seed, height)), batch);
    }
  }
  const wallStart = solid.checkpoint(), omittedBeforeWalls = omitted, usedBeforeWalls = used;
  addWalls(config);
  const coarseWalls = omitted > omittedBeforeWalls;
  function retryWalls(detail) {
    solid.restore(wallStart);
    landmarkWalls.clear();
    used = usedBeforeWalls;
    delete counts.cityWall;
    delete triangles.cityWall;
    omitted = omittedBeforeWalls;
    gates = 0;
    addWalls(detail);
  }
  if (coarseWalls) {
    // Keep the merlon spacing fixed when reducing tower and coping detail.
    if (level === 0) retryWalls({ ...config, masonry: false, arch: Math.min(config.arch, 5),
      simpleTowers: true });
    if (level === 0 && omitted > omittedBeforeWalls)
      retryWalls({ ...config, arch: 4, curtainOnly: true, keepMerlons: true });
    if (omitted > omittedBeforeWalls) retryWalls({ ...config, arch: 4, curtainOnly: true });
  }
  const meshes = [];
  // The horizontal hash repeats every 8,192 m. A floating-origin rebase never changes this phase.
  const stoneOrigin = [(tile.originX ?? 0) % 8192, -(tile.originY ?? 0) % 8192];
  if (solid.triangles) meshes.push(solid.finish(MATERIAL.solid, stoneOrigin));
  for (const [owner, batch] of landmarkPillories) {
    if (batch.triangles) meshes.push(batch.finish(pointFallbackPrefix + owner, stoneOrigin));
  }
  for (const [owner, batch] of landmarkWalls) {
    if (batch.triangles) meshes.push(batch.finish(wallMeshPrefix + owner, stoneOrigin));
  }
  if (sails.triangles) meshes.push(sails.finish(MATERIAL.rotor));
  const replacesWindmillProps = millPoints.length > 0 && replacedMills === millPoints.length;
  if (!meshes.length && !replacesWindmillProps && !omitted) return {};
  return { meshes, data: { counts, triangles, gates, omitted, coarseWalls, replacesWindmillProps,
    ...(removed ? { duplicateWallSegments: removed } : {}) } };
}
