import { scale } from '../engine/quality-budgets.js';
import { AREA, LC, ROAD, ZONE } from '../../shared/enums.js';
import { unproject } from '../../shared/geo.js';
import { hash32 } from '../../shared/hash.js';
import { terrainSampler } from '../ground/terrain.js';
import { contains, describeField, tileEdge, visitContours } from '../landscape/fields.js';
import { TEA, teaCoverage } from '../landscape/tea.js';
import { TEA_MODEL } from './field-canopies.js';
import { corralGrid, FIELD_MODELS, visitContourRuns, visitCorralEdges, visitEnclosureEdges, visitPastureCells } from './field-layout.js';
import { fieldObstacles, hardFieldCover, VERGE_STEP, VERGE_WIDTH, visitRoadVerges } from './field-obstacles.js';

const LOCAL_DISTRICT = 512;
const PASTURE = 1, CORRAL = 2, CULTIVATED = 3, CAMELLIA = 4;

// Western approach to Gorreana. Crop is inferred only on the farmland
// within this zone-metre window. The mapped orchards use Landscape's
// crop list, which also excludes the three landmark-owned parcels.
const approach = new Set([228056645, 228056647, 228056649, 228123803]);
function teaParcels(tile) {
  if (tile.zone !== ZONE.AZORES_E || tile.level !== 0 || !tile.areas?.length) return;
  const { originX, originY, size } = tile;
  if (originX >= 0 || originX + size < -2550 || originY >= 30210 || originY + size < 28690) return;
  const mapped = teaCoverage(tile, tile.areas);
  const parcels = tile.areas.filter(area => area.cls === AREA.FARMLAND && approach.has(area.id) ||
    area.cls === AREA.ORCHARD && mapped?.(0, 0, LC.ORCHARD, area));
  if (!parcels.length) return;
  return (x, y, lc) => parcels.some(area => area.cls === AREA.ORCHARD
    ? lc === LC.ORCHARD && contains(area.rings, x, y)
    : lc === LC.FARMLAND && originX + x > -620 && originX + x < -305 &&
      originY + y > 29355 && originY + y < 29630 && contains(area.rings, x, y));
}

function teaRows(tile, cover, sample, scale, windbreaks, add) {
  const { size, terrain, landcover: { n, cls } } = tile;
  const gradient = [0, 0];
  const limit = Math.floor(850 * scale);
  let count = 0;
  for (const orchard of [false, true]) {
    if (count >= limit || !cls.includes(orchard ? LC.ORCHARD : LC.FARMLAND)) continue;
    const inside = (x, y) => cover.at(x, y) === CAMELLIA &&
      (cls[Math.floor(y * n / size) * n + Math.floor(x * n / size)] === LC.ORCHARD) === orchard;
    const pieces = [];
    // On mapped tea, insert a row halfway between Landscape's existing
    // contours. The same northward bias keeps the phases aligned.
    const grid = orchard ? { ...tile, terrain: { ...terrain,
      heights: terrain.heights.map(z => z - TEA.rise / 2) } } : tile;
    visitContours(grid, inside, (x, y, u, v) => pieces.push([x, y, u, v]),
      orchard ? TEA.rise : 0.32, { orient: false, minGrade: 0.015,
        northGrade: orchard ? TEA.northGrade : 0, northAnchor: TEA.northAnchor });
    visitContourRuns(pieces, 0.18, ([x, y, u, v]) => {
      const length = Math.hypot(u - x, v - y);
      if (length < 0.45 || count >= limit) return;
      const dx = (u - x) / length, dy = (v - y) / length;
      const mx = (x + u) / 2, my = (y + v) / 2;
      sample(mx, my, gradient);
      const [gx, gy] = gradient, grade = Math.hypot(gx, gy);
      if (grade < 0.01 || Math.abs(dx * gx + dy * gy) > 0.34 * grade) return;
      const pitch = orchard ? TEA.rise / 2 / Math.hypot(gx, gy + TEA.northGrade) : 0.32 / grade;
      const width = Math.min(1.48, pitch * 0.72);
      if (width < 0.75 || orchard && pitch < 1.65) return;
      const steps = Math.ceil(length);
      for (let i = 0; i <= steps; i++) {
        const a = x + (u - x) * i / steps, b = y + (v - y) * i / steps;
        const ox = dy * width / 2, oy = dx * width / 2;
        if (!inside(a, b) || !inside(a + ox, b - oy) || !inside(a - ox, b + oy)) return;
      }
      const za = sample(x, y), zb = sample(u, v);
      const seed = hash32(Math.round(mx + tile.originX), Math.round(my + tile.originY), 330);
      add(TEA_MODEL, mx, my, (za + zb) / 2 - 0.04, Math.atan2(dy, dx), length + 0.08,
        undefined, 0, 0.97 + (seed % 8) * 0.01, width, zb - za);
      count++;
      // Shelter the west margin, leaving the harvesting lanes open.
      if (!inside(mx - 5, my) && inside(mx - 1.6, my) && windbreaks.length < 12 &&
          windbreaks.every(row => Math.hypot(mx - row[1], my - row[2]) > 7)) {
        windbreaks.push([FIELD_MODELS.WIND_BREAK, mx, my, sample(mx, my), seed % 6, 3,
          undefined, 0, 7 + seed % 4, 3]);
      }
    });
  }
}

function cultivated(lc) {
  return lc === LC.FARMLAND || lc === LC.ORCHARD || lc === LC.VINEYARD;
}

function picoDistrict([lon, lat]) {
  return lon > -28.555 && lon < -27.99 && lat > 38.36 && lat < 38.59;
}

function districts(size, originX, originY) {
  const result = [];
  for (let y = 0; y < size; y += LOCAL_DISTRICT) {
    for (let x = 0; x < size; x += LOCAL_DISTRICT) {
      result.push({ minX: x, minY: y, maxX: Math.min(size, x + LOCAL_DISTRICT),
        maxY: Math.min(size, y + LOCAL_DISTRICT), ox: originX, oy: originY });
    }
  }
  return result;
}

// The surveyed vineyard narrows to a 15 m tongue at its eastern end.
// Continue its shelter walls into the unclassified strip between that
// parcel and the next vineyard. Never reclassify explicit land uses.
function criacaoFringe(tile) {
  if (tile.level !== 0 || !tile.areas) return;
  const parcels = id => tile.areas.filter(a => a.cls === AREA.VINEYARD && a.id === id);
  const north = parcels(180637141), south = parcels(180876444);
  if (!north.length || !south.length) return;
  // Extend by at most seven plots from the eastern tip, stopping at
  // the northern edge of the second parcel. Use live clipped geometry.
  let east = -Infinity, northing, limit = -Infinity;
  for (const { rings: [ring] } of north) {
    for (let k = 0; k < ring.length; k += 2) {
      if (ring[k] <= east) continue;
      east = ring[k];
      northing = ring[k + 1];
    }
  }
  for (const { rings: [ring] } of south) {
    for (let k = 1; k < ring.length; k += 2) limit = Math.max(limit, ring[k]);
  }
  if (east >= tile.size || northing <= limit || northing - limit > 90) return;
  return (x, y) => y > limit && x >= east - 20 && Math.hypot(x - east, y - northing) <= 58;
}

function coverSampler(tile, { size, level }, pico, sample, spacing, includeCurrais = true, picoInterior) {
  const { n, cls } = tile.landcover;
  const step = size / n;
  const fringe = pico ? criacaoFringe(tile) : null;
  const tea = teaParcels(tile);
  const madeiran = tile.zone === ZONE.MADEIRA;
  const infer = !madeiran && cls.includes(LC.DEFAULT);
  // The western islands have broad tracts of untagged grazing land. A rural
  // road can provide evidence of access beyond its immediate field frontage.
  const western = tile.zone === ZONE.AZORES_W;
  const accessRadius = infer ? western ? 265 : 125 : 0;
  const roadside = !madeiran && !pico && !level &&
    tile.roads?.some(({ cls }) => cls >= ROAD.PRIMARY && cls <= ROAD.UNCLASSIFIED);
  const { blocked, bearings, nearAccess, clearVerge } = fieldObstacles(tile, size, n, spacing, accessRadius, roadside);
  const cache = new Uint8Array(cls.length).fill(255);
  const gradient = [0, 0];
  function kindAt(i, j) {
    const index = j * n + i;
    if (cache[index] !== 255) return cache[index];
    let kind = 0;
    const lc = cls[index];
    if (blocked[index] || hardFieldCover(lc)) return (cache[index] = kind);
    const x = (i + 0.5) * step, y = (j + 0.5) * step;
    if (tea?.(x, y, lc)) {
      kind = CAMELLIA;
    } else if (madeiran && cultivated(lc)) {
      const z = sample(x, y, gradient), slope = Math.hypot(...gradient);
      // The ground rises to grid north on these cultivated south-facing slopes.
      if (z > 12 && z < 850 && gradient[1] > 0.09 && slope >= 0.15 && slope < 0.65) kind = CULTIVATED;
    } else if (lc === LC.DEFAULT && fringe?.(x, y)) {
      const z = sample(x, y, gradient);
      if (includeCurrais && z > 0.8 && z < 155 && Math.hypot(...gradient) < 0.33) kind = CORRAL;
    } else if (pico && lc === LC.VINEYARD) {
      if (includeCurrais && (!picoInterior || picoInterior[index])) {
        const height = sample(x, y);
        if (height > 0.8 && height < 155) kind = CORRAL;
      }
    } else if (!madeiran && (lc === LC.GRASS || lc === LC.FARMLAND || lc === LC.DEFAULT && nearAccess(x, y))) {
      const z = sample(x, y, gradient), slope = Math.hypot(...gradient);
      if (z > 6 && z < (lc === LC.DEFAULT ? western ? 520 : 450 : 780)) {
        const maxSlope = lc === LC.DEFAULT ? 0.33 : 0.55;
        // A short bank or a rut must not split an otherwise gentle, grazed
        // hillside into fragments. Check the surrounding grade before infill.
        if (slope < maxSlope || western && lc === LC.DEFAULT && slope < 0.72 &&
            Math.hypot(sample(x + 12, y) - sample(x - 12, y),
              sample(x, y + 12) - sample(x, y - 12)) < 24 * 0.48) kind = PASTURE;
      }
    }
    return (cache[index] = kind);
  }
  function at(x, y) {
    if (x < 0 || y < 0 || x >= size || y >= size) return 0;
    return kindAt(Math.floor(x / step), Math.floor(y / step));
  }
  function containsCorral(west, south, east, north) {
    for (let j = Math.floor(south / step); j <= Math.floor(north / step); j++) {
      for (let i = Math.floor(west / step); i <= Math.floor(east / step); i++) {
        if (kindAt(i, j) !== CORRAL) return false;
      }
    }
    return true;
  }
  function kindsIn(district) {
    let kinds = 0;
    for (let j = Math.floor(district.minY / step); j < Math.ceil(district.maxY / step); j++) {
      for (let i = Math.floor(district.minX / step); i < Math.ceil(district.maxX / step); i++) {
        kinds |= 1 << kindAt(i, j);
      }
    }
    return kinds;
  }
  function vergeFits(x, y) {
    if (!clearVerge(x, y)) return false;
    const z = sample(x, y, gradient);
    return z > 8 && z < 780 && Math.hypot(...gradient) < 0.37;
  }
  function pastureInterior(x, y) {
    const index = Math.floor(y / step) * n + Math.floor(x / step);
    const lc = cls[index];
    return !blocked[index] && (lc === LC.DEFAULT || lc === LC.GRASS || lc === LC.FARMLAND);
  }
  return { at, containsCorral, kindsIn, bearings, westernInfill: western && infer,
    vergeFits: roadside ? vergeFits : undefined, pastureInterior };
}

function parcelAxis(district, bearings, fields, sample, corral) {
  let east = 0, north = 0;
  const { minX, minY, maxX, maxY } = district;
  const observe = (angle, weight) => {
    // A direction and both of its perpendiculars describe the same field grid.
    east += weight * Math.cos(angle * 4);
    north += weight * Math.sin(angle * 4);
  };
  for (const [x, y, u, v, weight] of bearings) {
    if (Math.max(x, u) < minX || Math.min(x, u) > maxX || Math.max(y, v) < minY || Math.min(y, v) > maxY) continue;
    observe(Math.atan2(v - y, u - x), Math.hypot(u - x, v - y) * weight);
  }
  for (const field of fields) {
    if (field.corral !== corral || field.maxX < minX || field.minX > maxX ||
        field.maxY < minY || field.minY > maxY) continue;
    observe(field.angle, Math.min(320, Math.sqrt((field.maxX - field.minX) * (field.maxY - field.minY))) *
      (corral ? 4 : 0.65));
  }
  const gradient = [0, 0];
  for (const s of [0.2, 0.5, 0.8]) {
    for (const t of [0.2, 0.5, 0.8]) {
      sample(minX + (maxX - minX) * s, minY + (maxY - minY) * t, gradient);
      observe(Math.atan2(gradient[1], gradient[0]), 40 * Math.hypot(...gradient));
    }
  }
  const angleStep = Math.PI / (corral ? 36 : 12);
  return Math.round(Math.atan2(north, east) / (4 * angleStep)) * angleStep;
}

function encloseDistrict(district, angle, kind, cover, level, seed, sample, terrainStep, limit, wallShare, windbreaks) {
  const { minX, minY, maxX, maxY, ox, oy } = district;
  const c = Math.cos(angle), s = Math.sin(angle);
  const corners = [[minX, minY], [maxX, minY], [minX, maxY], [maxX, maxY]];
  const xs = corners.map(([x, y]) => (x + ox) * c + (y + oy) * s);
  const ys = corners.map(([x, y]) => (y + oy) * c - (x + ox) * s);
  const bounds = { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
  const corral = kind === CORRAL;
  const cells = [];
  const setback = corral ? 0.6 : 1.1;
  const interval = level ? 12 : 4;
  const localX = (x, y) => c * x - s * y - ox;
  const localY = (x, y) => s * x + c * y - oy;
  const parcelArea = ([west, south, east, north]) => (east - west) * (north - south);

  function accepts(x, y) {
    const a = localX(x, y), b = localY(x, y);
    return a >= minX + setback && a <= maxX - setback && b >= minY + setback && b <= maxY - setback &&
      cover.at(a, b) === kind;
  }

  function fits(west, south, east, north) {
    if (!accepts(west, south) || !accepts(west, north) || !accepts(east, south) || !accepts(east, north)) return false;
    const cols = Math.ceil((east - west) / interval), rows = Math.ceil((north - south) / interval);
    for (let j = 0; j <= rows; j++) {
      const y = south + (north - south) * (j / rows);
      for (let i = 0; i <= cols; i++) {
        const x = west + (east - west) * (i / cols);
        const interior = cover.westernInfill && i > 0 && i < cols && j > 0 && j < rows;
        if (!(interior ? cover.pastureInterior(localX(x, y), localY(x, y)) : accepts(x, y))) return false;
      }
    }
    return true;
  }

  function visitPasture(west, south, east, north) {
    const width = east - west, depth = north - south, minimum = level ? 42 : 19;
    if (cover.westernInfill && width * depth < 2_000) return;
    if (fits(west, south, east, north)) {
      cells.push([west, south, east, north]);
      return;
    }
    // Fit smaller whole paddocks along roads and patchy cover. Both halves
    // retain the same axes and can share partial sides with larger neighbours.
    const admitted = cells.length;
    if (Math.max(width, depth) >= minimum * 2) {
      if (width >= depth) {
        const mid = (west + east) / 2;
        visitPasture(west, south, mid, north);
        visitPasture(mid, south, east, north);
      } else {
        const mid = (south + north) / 2;
        visitPasture(west, south, east, mid);
        visitPasture(west, mid, east, north);
      }
    }
    if (!cover.westernInfill || cells.length > admitted) return;
    // Both halves can be too small even when a sizeable parcel fits off the
    // centre line. Trim the obstructed edge or corner before dropping it.
    for (const fraction of [0.125, 0.25, 0.375]) {
      const dx = width * fraction, dy = depth * fraction;
      const candidates = [
        [west + dx, south, east, north], [west, south, east - dx, north],
        [west, south + dy, east, north], [west, south, east, north - dy],
        [west + dx, south + dy, east, north], [west, south + dy, east - dx, north],
        [west + dx, south, east, north - dy], [west, south, east - dx, north - dy],
      ];
      for (const parcel of candidates) {
        if (parcelArea(parcel) < 2_000 || !fits(...parcel)) continue;
        cells.push(parcel);
        return;
      }
    }
  }

  let grid, corralCells, retained;
  if (corral) {
    grid = corralGrid(bounds, seed, level > 0);
    const { west, south, width, depth, cols, rows } = grid;
    corralCells = new Uint16Array(cols * rows);
    // Test the enclosing raster rectangle to keep even the corners clear of
    // roads and non-vineyard cells. The excess at oblique edges is intentional.
    const halfX = (Math.abs(c) * width + Math.abs(s) * depth) / 2;
    const halfY = (Math.abs(s) * width + Math.abs(c) * depth) / 2;
    retained = 0;
    for (let j = 0; j < rows; j++) {
      const y = south + (j + 0.5) * depth;
      for (let i = 0; i < cols; i++) {
        const x = west + (i + 0.5) * width;
        const a = localX(x, y), b = localY(x, y);
        const left = a - halfX, right = a + halfX, bottom = b - halfY, top = b + halfY;
        if (left < minX + setback || right > maxX - setback || bottom < minY + setback || top > maxY - setback) continue;
        if (cover.containsCorral(left, bottom, right, top)) corralCells[j * cols + i] = ++retained;
      }
    }
  } else {
    visitPastureCells(bounds, seed, visitPasture);
    if (cover.westernInfill) cells.sort((a, b) => parcelArea(b) - parcelArea(a));
    retained = cells.length;
  }
  const strips = [];
  function addRun(at, start, end, along) {
    const [x, y, u, v] = along
      ? [localX(start, at), localY(start, at), localX(end, at), localY(end, at)]
      : [localX(at, start), localY(at, start), localX(at, end), localY(at, end)];
    const id = hash32(seed, Math.round(at * 100), Number(along));
    const wall = corral || id % 100 < wallShare;
    const hydrangea = !wall && id % 7 !== 0;
    const height = wall ? 1.16 + (id % 9) * 0.01 : hydrangea ? 1.67 + (id % 24) * 0.01 : 2.17 + (id % 18) * 0.01;
    const width = wall ? 0.65 : level ? 2.04 : 1.8;
    const maxSpan = corral ? 96 : level ? 72 : wall ? 32 : 26;
    const count = Math.ceil((end - start) / maxSpan);
    for (let i = 0; i < count; i++) {
      const a = i / count, b = (i + 1) / count;
      placeLinear(FIELD_MODELS.STRIP, x + (u - x) * a, y + (v - y) * a,
        x + (u - x) * b, y + (v - y) * b, height, width, sample, strips, level, terrainStep);
    }
  }

  // Shed complete cells if terrain subdivision exceeds the budget. Every set
  // passed to the edge merger is closed, including at the lowest preset.
  while (retained) {
    if (corral) visitCorralEdges(grid, corralCells, retained, addRun);
    else visitEnclosureEdges(cells.slice(0, retained), addRun);
    if (strips.length <= limit) break;
    retained = Math.min(retained - 1, Math.floor(retained * limit / strips.length * 0.9));
    strips.length = 0;
  }
  if (!corral && !level && retained) {
    for (const [west, south, east] of cells.slice(0, retained)) {
      const id = hash32(seed, Math.round(west), Math.round(south));
      if (id % 11 !== 0) continue;
      for (let x = west + 7; x < east - 5; x += 8) {
        const a = localX(x, south + 3), b = localY(x, south + 3), z = sample(a, b);
        if (z < 230 || z > 680 || cover.at(a, b) !== PASTURE) continue;
        const variation = (hash32(id, Math.round(x)) % 100) / 100;
        windbreaks.push([FIELD_MODELS.WIND_BREAK, a, b, z, variation * Math.PI, 3.2,
          undefined, 0, 6.5 + variation * 3.2, 3.2]);
      }
    }
  }
  return strips;
}

function stripRuns([x, y, u, v], step, maxLength, accepts, emit) {
  const length = Math.hypot(u - x, v - y);
  if (length < 0.9) return;
  const samples = Math.ceil(length / step);
  const sampleLength = length / samples;
  const dx = (u - x) / samples, dy = (v - y) / samples;
  let start = -1;
  for (let i = 0; i <= samples; i++) {
    const okay = accepts(x + i * dx, y + i * dy);
    if (start >= 0 && (!okay || i === samples || (i - start) * sampleLength >= maxLength)) {
      const end = okay ? i : i - 1;
      if ((end - start) * sampleLength >= 0.9) {
        emit(x + start * dx, y + start * dy, x + end * dx, y + end * dy);
      }
      start = okay ? i : -1;
    } else if (okay && start < 0) start = i;
  }
}

function placeLinear(model, x, y, u, v, height, width, sample, output, level, terrainStep) {
  const dx = u - x, dy = v - y;
  const length = Math.hypot(dx, dy), a = sample(x, y), b = sample(u, v);
  const mx = (x + u) / 2, my = (y + v) / 2;
  const base = (a + b) / 2;
  let split = 0;
  if (terrainStep) {
    let error = level ? 0.45 : 0.24;
    // The DTM is piecewise linear. Its grade changes only at vertical,
    // horizontal or diagonal grid edges, so test all three sets of crossings.
    function checkCrossings(from, to) {
      if (Math.abs(to - from) < 1e-8) return;
      const limit = Math.max(from, to);
      for (let i = Math.floor(Math.min(from, to) / terrainStep) + 1; i * terrainStep < limit; i++) {
        const t = (i * terrainStep - from) / (to - from);
        if (t <= 1e-7 || t >= 1 - 1e-7) continue;
        const deviation = Math.abs(sample(x + dx * t, y + dy * t) - (a + (b - a) * t));
        if (deviation <= error) continue;
        error = deviation;
        split = t;
      }
    }
    checkCrossings(x, u);
    checkCrossings(y, v);
    checkCrossings(x + y, u + v);
  } else if (length > 5 && Math.abs(sample(mx, my) - base) > (level ? 0.7 : 0.25)) {
    split = 0.5;
  }
  if (split) {
    const sx = x + dx * split, sy = y + dy * split;
    placeLinear(model, x, y, sx, sy, height, width, sample, output, level, terrainStep);
    placeLinear(model, sx, sy, u, v, height, width, sample, output, level, terrainStep);
  } else {
    output.push([model, mx, my, base, Math.atan2(dy, dx), length, undefined, 0, height, width, b - a]);
  }
}

function roadsideHedges(tile, cover, sample, terrainStep, limit, add) {
  const pieces = [];
  visitRoadVerges(tile.roads, line => stripRuns(line, 1, 32, cover.vergeFits,
    (x, y, u, v) => pieces.push([x, y, u, v])));
  let count = 0;
  // The simplified chords can cut inside bends. Check again at the spacing
  // used to guarantee clearance between the final placement samples.
  visitContourRuns(pieces, 0.10, line => stripRuns(line, VERGE_STEP, 32, cover.vergeFits, (x, y, u, v) => {
    if (count >= limit || Math.hypot(u - x, v - y) < 8) return;
    const rows = [];
    placeLinear(FIELD_MODELS.STRIP, x, y, u, v, 1.94, VERGE_WIDTH, sample, rows, 0, terrainStep);
    if (count + rows.length > limit) return;
    count += rows.length;
    for (const row of rows) add(...row);
  }));
}

function mappedFields(tile, size) {
  const result = [];
  for (const area of tile.areas ?? []) {
    const corral = area.cls === AREA.VINEYARD;
    if (!corral && area.cls !== AREA.GRASS && area.cls !== AREA.FARMLAND) continue;
    const field = describeField(area.rings, size, area.id, 0);
    if (field) result.push({ ...field, angle: (area.angleByte ?? field.angleByte) * Math.PI / 255, corral });
  }
  return result;
}

function emitBudgeted(rows, limit, add) {
  const count = Math.min(rows.length, limit);
  for (let i = 0; i < count; i++) add(...rows[Math.floor((i + 0.5) * rows.length / count)]);
}

// Shared boundaries use the same displaced junctions. Varying both spacing
// and junction position retains the two local axes without ruling straight lines.
export function planCurrais(bounds, angle, seed, fits, { ox = 0, oy = 0 } = {}) {
  const c = Math.cos(angle), s = Math.sin(angle), stepX = 7.8, stepY = 9.0;
  const { minX, minY, maxX, maxY } = bounds;
  const corners = [[minX, minY], [maxX, minY], [minX, maxY], [maxX, maxY]];
  const xs = corners.map(([x, y]) => (x + ox) * c + (y + oy) * s);
  const ys = corners.map(([x, y]) => (y + oy) * c - (x + ox) * s);
  const plots = [], edges = new Map(), nodes = new Map();
  const unit = id => id / 0x100000000;
  function junction(i, j) {
    const key = `${i}/${j}`;
    let node = nodes.get(key);
    if (node) return node;
    const x = stepX * i + 2.8 * (unit(hash32(seed, i, 1)) - 0.5) +
      1.4 * (unit(hash32(seed, i, j, 2)) - 0.5);
    const y = stepY * j + 4.2 * (unit(hash32(seed, j, 3)) - 0.5) +
      1.4 * (unit(hash32(seed, i, j, 4)) - 0.5);
    node = { x: c * x - s * y - ox, y: s * x + c * y - oy };
    nodes.set(key, node);
    return node;
  }
  for (let j = Math.floor(Math.min(...ys) / stepY); j < Math.ceil(Math.max(...ys) / stepY); j++) {
    for (let i = Math.floor(Math.min(...xs) / stepX); i < Math.ceil(Math.max(...xs) / stepX); i++) {
      const a = junction(i, j), b = junction(i + 1, j), c = junction(i + 1, j + 1), d = junction(i, j + 1);
      const ring = [a, b, c, d], margin = 0.4;
      const west = Math.min(a.x, b.x, c.x, d.x) - margin, east = Math.max(a.x, b.x, c.x, d.x) + margin;
      const south = Math.min(a.y, b.y, c.y, d.y) - margin, north = Math.max(a.y, b.y, c.y, d.y) + margin;
      if (west < minX || east >= maxX || south < minY || north >= maxY || !fits(west, south, east, north)) continue;
      const id = hash32(seed, i, j, 5);
      // Share a weak patch bias so overgrowth clusters across adjacent plots.
      const patch = unit(hash32(seed, Math.floor(i / 3), Math.floor(j / 3), 6));
      const abandoned = unit(id) < 0.25 + 0.32 * (patch - 0.5);
      plots.push({ ring, id, abandoned });
      function edge(u, v, col, row, axis) {
        const key = `${col}/${row}/${axis}`;
        const shared = edges.get(key);
        if (shared) {
          shared.outer = false;
          return;
        }
        const id = hash32(seed, col, row, axis, 7);
        const gate = id % 13 < (axis === 0 ? 2 : 1);
        edges.set(key, { a: u, b: v, id, gate, outer: true });
      }
      edge(a, b, i, j, 0);
      edge(b, c, i + 1, j, 1);
      edge(d, c, i, j + 1, 0);
      edge(a, d, i, j, 1);
    }
  }
  return { plots, edges: [...edges.values()] };
}

// A baked class marks a raster cell by its centre. Trace the vector
// outlines as well so a wall or decal cannot overhang a mapped boundary.
function rasterVineyardInterior(fields, side, size) {
  const parcels = fields.filter(field => field.corral);
  if (!parcels.length) return;
  const inside = new Uint8Array(side * side), step = size / side;
  const near2 = step ** 2 * 0.50001;
  const grid = x => Math.max(0, Math.min(side - 1, Math.floor(x / step)));
  for (const { rings, minY, maxY } of parcels) {
    for (let j = grid(minY); j <= grid(maxY); j++) {
      const y = (j + 0.5) * step, crosses = [];
      for (const ring of rings) for (let i = 0, k = ring.length - 2; i < ring.length; k = i, i += 2) {
        const ay = ring[k + 1], by = ring[i + 1];
        if ((ay > y) !== (by > y)) crosses.push(ring[k] + (ring[i] - ring[k]) * (y - ay) / (by - ay));
      }
      crosses.sort((a, b) => a - b);
      for (let i = 1; i < crosses.length; i += 2) {
        const start = Math.max(0, Math.ceil(crosses[i - 1] / step - 0.5));
        const end = Math.min(side, Math.ceil(crosses[i] / step - 0.5));
        if (end > start) inside.fill(1, j * side + start, j * side + end);
      }
    }
  }
  const reach = Math.sqrt(near2);
  for (const { rings } of parcels) for (const ring of rings) {
    for (let i = 0, k = ring.length - 2; i < ring.length; k = i, i += 2) {
      const x = ring[k], y = ring[k + 1], u = ring[i], v = ring[i + 1];
      if (tileEdge(x, y, u, v, size)) continue;
      const dx = u - x, dy = v - y, d2 = dx * dx + dy * dy;
      if (d2 < 1e-8) continue;
      const left = grid(Math.min(x, u) - reach), right = grid(Math.max(x, u) + reach);
      const south = grid(Math.min(y, v) - reach), north = grid(Math.max(y, v) + reach);
      for (let row = south; row <= north; row++) for (let col = left; col <= right; col++) {
        const px = (col + 0.5) * step - x, py = (row + 0.5) * step - y;
        const t = Math.max(0, Math.min(1, (px * dx + py * dy) / d2));
        if ((px - dx * t) ** 2 + (py - dy * t) ** 2 <= near2) inside[row * side + col] = 0;
      }
    }
  }
  return inside;
}

/** Plan the detailed Pico fields for the island landmark tile builder. */
export function planPicoFields(tile) {
  const { zone, level, size, originX, originY, landcover } = tile;
  if (zone !== ZONE.AZORES_C || level !== 0 || !Number.isFinite(originX + originY) || !(size > 0) ||
      !landcover?.cls?.includes(LC.VINEYARD) ||
      !picoDistrict(unproject(zone, originX + size / 2, originY + size / 2))) return;
  const { n } = landcover;
  if (!Number.isInteger(n) || n < 1 || landcover.cls.length !== n * n) return;
  const sample = terrainSampler(tile);
  const fields = mappedFields(tile, size);
  const cover = coverSampler(tile, tile, true, sample, 2.5, true, rasterVineyardInterior(fields, n, size));
  const bounds = { minX: 0, minY: 0, maxX: size, maxY: size, ox: originX, oy: originY };
  const angle = parcelAxis(bounds, cover.bearings, fields, sample, true);
  const plan = planCurrais(bounds, angle, hash32(zone, 201), cover.containsCorral, bounds);
  const ground = new Uint8Array(n * n * 2);
  const step = size / n;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    if (cover.at((i + 0.5) * step, (j + 0.5) * step) === CORRAL) ground[2 * (j * n + i)] = 255;
  }
  return { ...plan, n, ground, sample };
}

export function addIslandFields(tile, frame, add) {
  const { size, level, originX, originY, quality } = frame;
  if (tile.sea || !Number.isFinite(originX + originY)) return;
  const { n, cls } = tile.landcover ?? {};
  const terrain = tile.terrain;
  if (!Number.isInteger(n) || n < 1 || cls?.length !== n * n ||
      !Number.isInteger(terrain?.n) || terrain.n < 2 || terrain.heights?.length !== terrain.n ** 2) return;
  const { zone } = tile;
  const madeiran = zone === ZONE.MADEIRA;
  if (madeiran && !cls.some(cultivated) || !madeiran && !cls.some(lc =>
    lc === LC.GRASS || lc === LC.FARMLAND || lc === LC.VINEYARD || lc === LC.DEFAULT || lc === LC.SCRUB ||
    zone === ZONE.AZORES_E && lc === LC.ORCHARD)) return;
  const pico = zone === ZONE.AZORES_C &&
    picoDistrict(unproject(zone, originX + size / 2, originY + size / 2));
  const spacing = level ? 6 : 2.5;
  const groundTile = { ...tile, size };
  const sample = terrainSampler(groundTile);
  const terrainStep = size / (terrain.n - 1);
  const cover = coverSampler(tile, frame, pico, sample, spacing, level > 0);
  const strips = [], windbreaks = [];
  const density = quality == null ? 1 : scale({ low: .55, medium: .8, high: 1 }, quality);
  if (madeiran) {
    const edge = 1.8;
    const within = (x, y) => x >= edge && y >= edge && x <= size - edge && y <= size - edge;
    // Interleave sparse retaining walls with the landscape's 2 m contour rows.
    // Odd-metre contours leave the existing faces room where both layers render.
    const contourTile = { ...groundTile, terrain: { ...terrain, heights: terrain.heights.map(z => z - 1) } };
    const pieces = [];
    visitContours(contourTile, (x, y) => within(x, y) && cover.at(x, y) === CULTIVATED,
      (x, y, u, v) => pieces.push([x, y, u, v]), level ? 12 : 8);
    visitContourRuns(pieces, level ? 1.2 : 0.45, line => stripRuns(line, spacing, 28,
        (a, b) => within(a, b) && cover.at(a, b) === CULTIVATED, (a, b, c, d) =>
          placeLinear(FIELD_MODELS.STRIP, a, b, c, d, level ? 1.42 : 1.12, level ? 1.35 : 0.8,
            sample, strips, level)));
    emitBudgeted(strips, Math.floor((level ? 320 : 360) * density), add);
  } else {
    const fields = mappedFields(tile, size);
    const regions = districts(size, originX, originY);
    const pastureBudget = Math.floor((level ? 250 : 320) * density);
    const corralBudget = Math.floor((level ? 230 : 820) * density);
    // The western zone origin lies between Corvo and Flores. Corvo's fields
    // are predominantly stone while the lower Flores paddocks use hedges.
    const wallShare = zone === ZONE.AZORES_W ? (originY >= 0 ? 65 : 18) : 33;
    const kindsByRegion = regions.map(cover.kindsIn);
    const count = kind => kindsByRegion.filter(k => k & (1 << kind)).length;
    if (count(CAMELLIA)) teaRows(groundTile, cover, sample, density, windbreaks, add);
    const pastureLimit = Math.floor(pastureBudget / Math.max(1, count(PASTURE)));
    const corralLimit = Math.floor(corralBudget / Math.max(1, count(CORRAL)));
    let pastureStrips = 0;
    for (const [index, district] of regions.entries()) {
      const kinds = kindsByRegion[index];
      if (kinds & (1 << PASTURE)) {
        const angle = parcelAxis(district, cover.bearings, fields, sample, false);
        const seed = hash32(zone, Math.round(angle * 100), 182);
        const rows = encloseDistrict(district, angle, PASTURE, cover, level, seed, sample, terrainStep,
          pastureLimit, wallShare, windbreaks);
        pastureStrips += rows.length;
        for (const row of rows) add(...row);
      }
      // The island landmark worker owns the detailed L0 meshes. Keep the
      // existing cheap strip proxy for L1.
      if (level > 0 && (kinds & (1 << CORRAL))) {
        const angle = parcelAxis(district, cover.bearings, fields, sample, true);
        const seed = hash32(zone, 201);
        for (const row of encloseDistrict(district, angle, CORRAL, cover, level, seed, sample, terrainStep,
          corralLimit, 100, windbreaks)) add(...row);
      }
    }
    if (cover.vergeFits && pastureStrips < pastureBudget) {
      roadsideHedges(tile, cover, sample, terrainStep, Math.min(Math.floor(24 * density), pastureBudget - pastureStrips), add);
    }
  }
  emitBudgeted(windbreaks, Math.floor(44 * density), add);
}
