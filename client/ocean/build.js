import { AREA, LANDCOVER_N, LC, TILE_SIZE } from '../../shared/enums.js';
import { coastForTile, prepareCoast } from '../ground/coast-source.js';
import { renderLandcover } from '../ground/offshore.js';
import { buildImplicitPlatform } from '../ground/platforms.js';
import { smallRiverSurfaces } from '../ground/small-river-bed.js';
import { buildWater } from '../ground/water.js';
import { basinLandcover } from './basins.js';
import { sampleVectorShore, vectorShore, VECTOR_MASK_RANGE } from './coast-vector.js';
import { CLEAR_LAGOON, coastShelterForTile, ESTUARY_AREAS, HARBOUR_WATER_IDS, PORT_BASINS, TAGUS_MOUTH_AREA,
  tidalRegionForTile } from './regions.js';
import { DEEP_WATER, ENCLOSED_BED_Z, opticalDepth } from './depth.js';
import { bedCellCentres, raisedSlabCells, SLAB_TOP, terrainGridPositions } from './lagoon-bed.js';
import { LAKE_MESH_KEY, lakeLandcover, lowerLakeFloor, prepareLakes } from './lake-mesh.js';
import { lakePlanes } from './lake-planes.js';
import { buildAlquevaDeadwood, hasPumiceBeach } from './lake-shores.js';
import { riverPlanes } from './river-reaches.js';
import { lowerSmallRiverFloor, smallRiverPlan } from './small-rivers.js';
import { isBasinFeature, isReservoirFeature, WATER_PROFILE } from './water-optics.js';

export const MAX_SHORE = 512;
export const MAX_SLOPE = 2;
export const DRY = 1;
export const SEA = 2;
export const FIELD = 3;
export const SHELTERED = 240; // A wet texel with a tagged marina basin.
export const TIDAL = 248; // A wet texel inside a mapped estuary outline.

export function prepare(tile, signal) {
  const coast = prepareCoast(tile, signal);
  return tile.sea ? coast : Promise.all([coast, prepareLakes(tile, signal)]);
}

export function adjustLakeTerrain(tile, meshes) {
  const lake = meshes.some(mesh => mesh.key === LAKE_MESH_KEY);
  const river = smallRiverPlan(tile);
  if (!river && !lake) return;
  if (river) {
    const surfaces = smallRiverSurfaces(tile, river);
    if (surfaces.length) {
      // The base worker has already emitted a separate legacy inland batch.
      // Rebuild it without the vector bank polygons or their centre lines.
      const remainder = buildWater({ ...tile, landcover: undefined,
        areas: tile.areas.filter(area => !river.areas.has(area)),
        roads: tile.roads.filter(road => !river.roads.has(road)) });
      for (let i = meshes.length - 1; i >= 0; i--) {
        const mesh = meshes[i];
        if (mesh.key === 'gnd.water' && !mesh.seaSurface && mesh.attrs?.aWater?.array[1] !== 2) meshes.splice(i, 1);
      }
      meshes.push(...remainder.filter(mesh => mesh.key === 'gnd.water'), ...surfaces);
    }
  }
  for (const mesh of meshes) {
    if (mesh.key === 'gnd.terrain' || mesh.key === 'fallback.terrain') {
      if (lake) mesh.positions = lowerLakeFloor(mesh.positions, tile);
      if (river && !mesh.smallRiverBed) mesh.positions = lowerSmallRiverFloor(mesh.positions, river);
    }
  }
}

// Lower envelope of squared distances to a row of sites (Felzenszwalb/Huttenlocher).
function nearestLine(cost, sites, bounds, winners) {
  let k = -1;
  for (let q = 0; q < cost.length; q++) {
    if (!Number.isFinite(cost[q])) continue;
    let cross = -Infinity;
    while (k >= 0) {
      const p = sites[k];
      cross = ((cost[q] - cost[p]) / (q - p) + q + p) * 0.5;
      if (cross > bounds[k]) break;
      k--;
    }
    bounds[++k] = k === 0 ? -Infinity : cross;
    sites[k] = q;
  }
  if (k < 0) {
    winners.fill(-1);
    return;
  }
  bounds[k + 1] = Infinity;
  k = 0;
  for (let q = 0; q < cost.length; q++) {
    while (bounds[k + 1] < q) k++;
    winners[q] = sites[k];
  }
}

function nearestCells(wet, n, target) {
  const horizontal = new Int16Array(n * n);
  const result = new Int32Array(n * n);
  const cost = new Float64Array(n), bounds = new Float64Array(n + 1);
  const sites = new Int16Array(n), winners = new Int16Array(n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) cost[x] = wet[y * n + x] === target ? 0 : Infinity;
    nearestLine(cost, sites, bounds, winners);
    horizontal.set(winners, y * n);
  }
  for (let x = 0; x < n; x++) {
    for (let y = 0; y < n; y++) {
      const i = horizontal[y * n + x];
      cost[y] = i < 0 ? Infinity : (x - i) ** 2;
    }
    nearestLine(cost, sites, bounds, winners);
    for (let y = 0; y < n; y++) {
      const row = winners[y];
      result[y * n + x] = row < 0 ? -1 : row * n + horizontal[row * n + x];
    }
  }
  return result;
}

function pointInRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    if ((ring[i + 1] > y) !== (ring[j + 1] > y) &&
      x < (ring[j] - ring[i]) * (y - ring[i + 1]) / (ring[j + 1] - ring[i + 1]) + ring[i]) inside = !inside;
  }
  return inside;
}

function paintAreas(tile, classes, n, step) {
  const beach = classes.map(value => Number(value === LC.SAND));
  const pools = new Uint8Array(n * n);
  let harbour, tidal, inland, port;
  function paint(shell, holes, cls, offsetX = 0, offsetY = 0) {
    if (!shell || shell.length < 6) return;
    const [minX, minY, maxX, maxY] = shell.reduce((bounds, value, i) => {
      const j = i % 2;
      bounds[j] = Math.min(bounds[j], value);
      bounds[j + 2] = Math.max(bounds[j + 2], value);
      return bounds;
    }, [Infinity, Infinity, -Infinity, -Infinity]);
    if (maxX + offsetX < 0 || minX + offsetX >= n * step ||
        maxY + offsetY < 0 || minY + offsetY >= n * step) return;
    const destination = cls === AREA.BEACH ? beach : cls === AREA.SWIMMING_POOL ? pools :
      cls === AREA.MARINA ? (harbour ??= new Uint8Array(n * n)) :
        cls === AREA.WATER ? (tidal ??= new Uint8Array(n * n)) :
          cls === 'port' ? (port ??= new Uint8Array(n * n)) : (inland ??= new Uint8Array(n * n));
    for (let j = Math.max(0, Math.floor((minY + offsetY) / step)); j <= Math.min(n - 1, Math.floor((maxY + offsetY) / step)); j++) {
      for (let i = Math.max(0, Math.floor((minX + offsetX) / step)); i <= Math.min(n - 1, Math.floor((maxX + offsetX) / step)); i++) {
        const x = (i + 0.5) * step - offsetX, y = (j + 0.5) * step - offsetY;
        if (pointInRing(x, y, shell) && !holes.some(ring => pointInRing(x, y, ring))) {
          destination[j * n + i] = 1;
        }
      }
    }
  }
  for (const area of tile.areas ?? []) {
    const { id, cls, rings } = area;
    if (!rings?.length) continue;
    if (isBasinFeature(area)) {
      const [shell, ...holes] = rings;
      paint(shell, holes, AREA.SWIMMING_POOL);
    } else if (cls === AREA.WATER && HARBOUR_WATER_IDS.has(id)) {
      const [shell, ...holes] = rings;
      paint(shell, holes, AREA.MARINA);
    } else if (cls === AREA.BEACH || cls === AREA.SWIMMING_POOL || cls === AREA.MARINA ||
        (tile.zone === 0 && cls === AREA.WATER && ESTUARY_AREAS.has(id))) {
      const [shell, ...holes] = rings;
      paint(shell, holes, cls);
    } else if (cls === AREA.WATER && isReservoirFeature(area)) {
      const [shell, ...holes] = rings;
      paint(shell, holes, null);
    }
  }
  for (const ring of PORT_BASINS[tile.zone] ?? []) paint(ring, [], 'port', -tile.originX, -tile.originY);
  return { beach, pools, harbour, tidal, inland, port };
}

function terrainAt(tile) {
  const { n, heights } = tile.terrain ?? {};
  if (!Number.isInteger(n) || n < 2 || heights?.length !== n * n) return () => 0;
  const at = i => Number.isFinite(heights[i]) ? heights[i] : 0;
  return (u, v) => {
    const x = Math.min(n - 1, Math.max(0, u * (n - 1)));
    const y = Math.min(n - 1, Math.max(0, v * (n - 1)));
    const i = Math.min(n - 2, Math.floor(x)), j = Math.min(n - 2, Math.floor(y));
    const a = j * n + i, dx = x - i, dy = y - j;
    return (at(a) * (1 - dx) + at(a + 1) * dx) * (1 - dy) +
      (at(a + n) * (1 - dx) + at(a + n + 1) * dx) * dy;
  };
}

function waterCells(tile, { n, cls }, size, level) {
  const step = size / n, elevations = terrainAt(tile);
  const { beach, pools, harbour, tidal, inland, port } = paintAreas(tile, cls, n, step);
  const waterClass = new Uint8Array(n * n);
  const wet = new Uint8Array(n * n);
  const shelter = tile.zone === 0 ? coastShelterForTile(tile.originX, tile.originY, size) : null;
  let wetCount = 0, classified = false;
  for (let i = 0; i < cls.length; i++) {
    const sea = cls[i] === LC.SEA;
    if ((!sea && cls[i] !== LC.WATER) || pools[i] || inland?.[i]) continue;
    const mapped = harbour?.[i] || tidal?.[i];
    if (sea || mapped || port?.[i] || shelter) {
      const u = i % n + 0.5, v = Math.floor(i / n) + 0.5;
      const tidalCell = tidal?.[i] || shelter?.(tile.originX + u * step, tile.originY + v * step, sea);
      const coast = harbour?.[i] || port?.[i] ? SHELTERED : tidalCell ? TIDAL : 255;
      // The DSM can smear the crest of a quay well into a mapped basin.
      // Keep the height guard for inferred water and the approximate port bounds.
      if (!sea && !harbour?.[i] && (coast === 255 || elevations(u / n, v / n) > 2.5)) continue;
      wet[i] = 1;
      waterClass[i] = coast;
      wetCount++;
      classified ||= coast !== 255;
    }
  }
  // The coastal raster can leave submerged rock/default cells on the dry side
  // of a cliff-foot patch. Flood only from exposed sea, and only through L0
  // cells whose four DEM corners are below the low-water margin.
  if (level === 0 && wetCount && wetCount < wet.length) {
    const pending = new Uint32Array(wet.length);
    let tail = 0;
    for (let i = 0; i < wet.length; i++) if (waterClass[i] === 255) pending[tail++] = i;
    const visit = i => {
      if (wet[i] || (cls[i] !== LC.DEFAULT && cls[i] !== LC.ROCK) || pools[i] || inland?.[i]) return;
      const x = i % n, y = Math.floor(i / n);
      if (Math.max(elevations(x / n, y / n), elevations((x + 1) / n, y / n),
        elevations(x / n, (y + 1) / n), elevations((x + 1) / n, (y + 1) / n)) > -0.5) return;
      wet[i] = 1;
      waterClass[i] = 255;
      pending[tail++] = i;
      wetCount++;
    };
    for (let head = 0; head < tail; head++) {
      const i = pending[head], x = i % n;
      if (x > 0) visit(i - 1);
      if (x + 1 < n) visit(i + 1);
      if (i >= n) visit(i - n);
      if (i + n < wet.length) visit(i + n);
    }
  }
  return { elevations, beach, waterClass, wet, wetCount, classified };
}

/** Match ground underpainting to the exposed-water repair of submerged cliffs. */
export function marineLandcover(tile) {
  let landcover = basinLandcover(tile, lakeLandcover(tile, renderLandcover(tile)));
  const river = smallRiverPlan(tile);
  if (river && landcover?.cls.includes(LC.WATER)) {
    const { n, cls } = landcover;
    const step = river.size / n, margin = 1.5 * step;
    const { west, south, east, north } = river.limits;
    let cover;
    for (let j = Math.max(0, Math.floor((south - margin) / step)); j < n && j * step < north + margin; j++) {
      for (let i = Math.max(0, Math.floor((west - margin) / step)); i < n && i * step < east + margin; i++) {
        const index = j * n + i;
        if (cls[index] !== LC.WATER || river.bankAt((i + 0.5) * step, (j + 0.5) * step).bank < -margin) continue;
        (cover ??= new Uint8Array(cls))[index] = LC.DEFAULT;
      }
    }
    if (cover) landcover = { n, cls: cover };
  }
  const size = tile?.size ?? TILE_SIZE[0];
  if (tile?.level !== 0 || !Number.isFinite(size) || size <= 0 ||
      !landcover?.cls.includes(LC.SEA) ||
      !landcover.cls.some(value => value === LC.DEFAULT || value === LC.ROCK) ||
      !tile.terrain?.heights?.some(h => h <= -0.5)) return landcover;
  const { n, cls } = landcover;
  const { wet } = waterCells(tile, landcover, size, 0);
  let repaired = cls;
  for (let i = 0; i < cls.length; i++) {
    if (!wet[i] || (cls[i] !== LC.DEFAULT && cls[i] !== LC.ROCK)) continue;
    if (repaired === cls) repaired = new Uint8Array(cls);
    repaired[i] = LC.SEA;
  }
  return repaired === cls ? landcover : { n, cls: repaired };
}

/**
 * RGBA8 cells in SW-origin row-major order. R is marine occupancy, G encodes
 * sqrt(abs(signed distance) / 512 m), B is land-side slope / 2, A is beach.
 * Marine R values are 255 (exposed), 248 (estuary), and 240 (sheltered basin).
 */
export function build(tile, opts = {}) {
  if (tile?.sea) {
    if (!coastForTile(tile)?.precise) return {};
    const implicitPlatform = buildImplicitPlatform(tile) ?? null;
    const shore = vectorShore(tile, tile.size, LANDCOVER_N);
    return { data: { kind: SEA, marine: true, implicitPlatform, ...(shore && { shore }) } };
  }
  const landcover = renderLandcover(tile);
  const { n, cls } = landcover ?? {};
  const level = opts.level ?? tile?.level;
  const size = tile?.size ?? TILE_SIZE[level];
  if (!(Number.isFinite(size) && size > 0) || !Number.isInteger(n) || n < 1 ||
    n > LANDCOVER_N || cls?.length !== n * n) return {};
  const step = size / n;
  const river = riverPlanes(tile), lakes = lakePlanes(tile);
  const data = {};
  if (river) data.riverPlanes = river;
  if (lakes) data.lakePlanes = lakes;
  if (hasPumiceBeach(tile)) data.pumice = true;
  const deadwood = lakes?.some(([, profile]) => profile === WATER_PROFILE.ALQUEVA) ? buildAlquevaDeadwood(tile) : undefined;
  const result = deadwood ? { data, meshes: deadwood } : { data };
  const { elevations, beach, waterClass, wet, wetCount, classified } = waterCells(tile, landcover, size, level);
  if (classified) data.enclosed = true;
  if (classified && waterClass.includes(SHELTERED)) data.sheltered = true;
  // Use directed OSM coast segments on exposed coasts. Preserve the mapped
  // water extent of tidal channels, ports and marinas.
  const shore = !classified && n === LANDCOVER_N && vectorShore(tile, size, n);
  if (shore) data.shore = shore;
  // The mapped Tagus quay can split a 4 m dry cell above a cut bed. Preserve
  // its sub-cell shoreline without enabling exposed-coast waves or optics.
  if (level === 0 && n === LANDCOVER_N && classified && wetCount < wet.length && waterClass.includes(TIDAL) &&
      tile.areas?.some(({ id }) => id === TAGUS_MOUTH_AREA) && coastForTile(tile, { raw: true })?.precise) {
    const quayShore = vectorShore(tile, size, n);
    if (quayShore) data.quayShore = quayShore;
  }
  if (wetCount === wet.length && !classified && !shore) {
    data.kind = SEA;
    return result;
  }
  const hasBeach = beach.includes(1);
  if (!wetCount && !hasBeach && !shore && !cls.includes(LC.ROCK) &&
    !(tile.terrain?.heights?.some(h => Number.isFinite(h) && h > 4))) {
    data.kind = DRY;
    return result;
  }
  const mixed = wetCount > 0 && wetCount < wet.length;
  const toLand = mixed ? nearestCells(wet, n, 0) : null;
  const toWater = mixed ? nearestCells(wet, n, 1) : null;
  const cells = new Uint8Array(n * n * 4);
  const terrainStep = Math.max(step, Math.min(12, size / 4)) / size;
  for (let i = 0; i < wet.length; i++) {
    const x = i % n, y = Math.floor(i / n);
    const other = mixed ? (wet[i] ? toLand[i] : toWater[i]) : -1;
    const distance = other < 0 ? MAX_SHORE :
      Math.max(0, Math.hypot(x - other % n, y - Math.floor(other / n)) - 0.5) * step;
    const dry = wet[i] ? other : i;
    const p = i * 4;
    cells[p] = waterClass[i];
    cells[p + 1] = Math.round(Math.sqrt(Math.min(1, distance / MAX_SHORE)) * 255);
    if (dry < 0) {
      cells[p + 2] = Math.round(0.12 / MAX_SLOPE * 255);
      continue;
    }
    const u = (dry % n + 0.5) / n, v = (Math.floor(dry / n) + 0.5) / n;
    const h = elevations(u, v);
    const rise = Math.max(
      h - elevations(u - terrainStep, v), h - elevations(u + terrainStep, v),
      h - elevations(u, v - terrainStep), h - elevations(u, v + terrainStep),
    );
    const floor = beach[dry] ? 0.045 : cls[dry] === LC.ROCK ? 0.34 : 0.12;
    const slope = Math.max(floor, rise / (size * terrainStep));
    cells[p + 2] = Math.round(Math.min(1, slope / MAX_SLOPE) * 255);
    cells[p + 3] = beach[dry] * 255;
  }
  Object.assign(data, { kind: FIELD, n, cells, marine: wetCount > 0, beach: hasBeach });
  if (classified && waterClass.includes(TIDAL) && tidalRegionForTile(tile) === CLEAR_LAGOON) {
    data.clearLagoon = true;
    const heights = tile.terrain?.heights;
    if (level === 0 && n === LANDCOVER_N && tile.terrain?.n === n + 1 && heights?.some(h => h >= SLAB_TOP)) {
      const positions = terrainGridPositions(heights, n + 1, step);
      const bed = lowerSeaFloor(positions, data, size);
      const slabs = raisedSlabCells(n, cells, bedCellCentres(n, positions), bedCellCentres(n, bed), TIDAL);
      if (slabs) data.lagoonSlabs = slabs;
    }
  }
  return result;
}

/** Strip Wave 1 marine triangles while retaining inland water in the shared batch. */
export function filterLegacyWater(meshes, data, size) {
  return meshes.flatMap(mesh => {
    if (mesh.key === 'fallback.sea') return [];
    const attr = mesh.attrs?.aWater;
    if (mesh.key !== 'gnd.water' || attr?.itemSize !== 3) return [mesh];
    const { indices, positions } = mesh;
    const { kind, n, cells } = data ?? {};
    const zLimit = 2.5;
    function marine(x, north) {
      if (kind === SEA) return true;
      if (kind !== FIELD) return false;
      const clamp = value => Math.min(n - 1, Math.max(0, Math.floor(value * n / size)));
      return cells[(clamp(north) * n + clamp(x)) * 4] > 127;
    }
    function keep(a, b, c) {
      const waterKind = attr.array[3 * a + 1];
      if (waterKind === 0) return false;
      if (waterKind !== 1) return true;
      return ![a, b, c].every(i => positions[3 * i + 1] <= zLimit) ||
        !marine((positions[3 * a] + positions[3 * b] + positions[3 * c]) / 3,
          -(positions[3 * a + 2] + positions[3 * b + 2] + positions[3 * c + 2]) / 3);
    }
    let count = 0;
    const output = new Uint32Array(indices.length);
    for (let i = 0; i < indices.length; i += 3) {
      if (!keep(indices[i], indices[i + 1], indices[i + 2])) continue;
      output[count++] = indices[i];
      output[count++] = indices[i + 1];
      output[count++] = indices[i + 2];
    }
    if (count === indices.length) return [mesh];
    return count ? [{ ...mesh, indices: output.slice(0, count) }] : [];
  });
}

/** Seat only known raised marine polygons so Ground's existing atlas mask can cede them. */
export function seatLegacyMarineWater(positions, attributes) {
  if (attributes?.itemSize !== 3 || attributes.array?.length !== positions.length) return positions;
  let seated = positions;
  for (let i = 0; i < positions.length; i += 3) {
    if (attributes.array[i + 1] !== 1 || attributes.array[i + 2] !== WATER_PROFILE.ELEVATED_MARINE) continue;
    if (seated === positions) seated = positions.slice();
    seated[i + 1] = 0;
  }
  return seated;
}

/** Lower only submerged render vertices, leaving collision terrain untouched. */
export function lowerSeaFloor(positions, data, size) {
  if (data.kind !== SEA && !data.marine && !data.shore) return positions;
  const { n, cells } = data;
  const clamp = i => Math.max(0, Math.min(n - 1, i));
  const coarse = size >= TILE_SIZE[1];
  const cellSize = size / (n ?? LANDCOVER_N);
  let lowered = positions;
  for (let i = 0; i < positions.length; i += 3) {
    const h = positions[i + 1];
    if (!Number.isFinite(h) || (!coarse && !data.enclosed && h > 2.5)) continue;
    let shore = MAX_SHORE, bed = -DEEP_WATER, exposed = true, turbid = false;
    if (data.kind === FIELD) {
      const u = positions[i] * n / size, v = -positions[i + 2] * n / size;
      const x0 = clamp(Math.ceil(u) - 1), x1 = clamp(Math.floor(u));
      const y0 = clamp(Math.ceil(v) - 1), y1 = clamp(Math.floor(v));
      const a = (y0 * n + x0) * 4, b = (y0 * n + x1) * 4;
      const c = (y1 * n + x0) * 4, d = (y1 * n + x1) * 4;
      const bank = data.shore && u >= 0 && u <= n && v >= 0 && v <= n ?
        sampleVectorShore(data.shore, n, u / n, v / n) : undefined;
      if (bank !== undefined && bank <= 0) continue;
      if (bank !== undefined && bank < VECTOR_MASK_RANGE) {
        // Keep real banks above sea level in the depth buffer. The coast field
        // takes over the flat/submerged render bed where the raster stair-stepped.
        if (h > 0.05) continue;
        shore = bank;
      } else {
        if (!(cells[a] && cells[b] && cells[c] && cells[d])) continue;
        exposed = cells[a] === 255 && cells[b] === 255 && cells[c] === 255 && cells[d] === 255;
        // Dock interiors retain their deeper bed inside a clear lagoon.
        // The shared lagoon/dock vertices keep the ordinary shore grade.
        turbid = data.clearLagoon ? cells[a] === SHELTERED && cells[b] === SHELTERED &&
          cells[c] === SHELTERED && cells[d] === SHELTERED : !exposed;
        shore = (Math.min(cells[a + 1], cells[b + 1], cells[c + 1], cells[d + 1]) / 255) ** 2 * MAX_SHORE;
      }
      bed = -opticalDepth(shore, cells[d + 2] / 255 * MAX_SLOPE, cells[d + 3] / 255);
    }
    // A coarse DEM can smear land heights offshore. Keep the low-water
    // guard on detailed tiles and within one coarse landcover cell of shore.
    if (h > 2.5 && (!turbid && (!coarse || !exposed || shore < cellSize))) continue;
    if (turbid) bed = Math.min(bed, ENCLOSED_BED_Z);
    if (h <= bed) continue;
    if (lowered === positions) lowered = positions.slice();
    lowered[i + 1] = bed;
  }
  return lowered;
}
