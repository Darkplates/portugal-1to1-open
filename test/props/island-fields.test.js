import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { AREA, LC, RF, ROAD, ZONE } from '../../shared/enums.js';
import { project, zoneForLonLat } from '../../shared/geo.js';
import { hash32 } from '../../shared/hash.js';
import { decodeTile, emptyTile } from '../../shared/tilecodec.js';
import { buildProps } from '../../client/props/build.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { corralGrid, FIELD_MODELS, MAX_WALL_WIDTH, MIN_PITTOSPORUM_HEIGHT, visitContourRuns,
  visitPastureCells } from '../../client/props/field-layout.js';
import { hydrangeaBloom, hydrangeasInBloom } from '../../client/props/field-models.js';
import { fieldObstacles } from '../../client/props/field-obstacles.js';
import { contains } from '../../client/landscape/fields.js';
import { planPicoFields } from '../../client/props/island-fields.js';
import { build as buildIslandLandmarks } from '../../client/landmarks/ilhas/build.js';
import { PICO_PLANTS, PICO_WALL } from '../../client/landmarks/ilhas/pico-geometry.js';
import { picoLeafCover } from '../../client/landmarks/ilhas/pico-materials.js';
import { measureFieldCamera } from '../../client/props/field-probe.mjs';
import { createPropModels } from '../../client/props/models.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';

function fixture({ zone = ZONE.AZORES_E, level = 0, lc = LC.GRASS, h = 260, sx = 0, sy = 0.06,
  at = [-25.75, 37.86] } = {}) {
  const size = 512 * 4 ** level, [e, n] = project(zone, ...at);
  const tile = emptyTile(zone, level, Math.floor(e / size), Math.floor(n / size));
  tile.landcover.cls.fill(lc);
  const { heights, n: side } = tile.terrain;
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    heights[j * side + i] = h + size / (side - 1) * (sx * i + sy * j);
  }
  return tile;
}

function fields(tile, opts) {
  return buildProps(tile, opts).instances.filter(batch => batch.model.startsWith('island-'));
}

function segment(matrix, offset, t) {
  return [
    matrix[offset + 12] + t * matrix[offset],
    -matrix[offset + 14] - t * matrix[offset + 2],
    matrix[offset + 13] + t * matrix[offset + 1],
  ];
}

const frame = { minX: -45_870, minY: 28_000, maxX: -44_870, maxY: 29_000 };

// Reconstruct planar faces from the actual packed matrices. Add all crossings
// and T junctions before walking the directed edges around each interior.
function fieldFaces(matrices) {
  const length = Math.hypot(matrices[0], matrices[2]);
  const c = matrices[0] / length, s = -matrices[2] / length;
  const rounded = value => Math.round(value * 100);
  const rotate = ([x, y]) => [x * c + y * s, y * c - x * s];
  const segments = [];
  for (let i = 0; i < matrices.length; i += 16) {
    segments.push([rotate(segment(matrices, i, -0.5)), rotate(segment(matrices, i, 0.5))]);
  }
  // Snap the packed Float32 endpoints before rounding, even if a junction
  // lies exactly between two centimetre ticks.
  const points = segments.flat();
  for (const axis of [0, 1]) {
    points.sort((a, b) => a[axis] - b[axis]);
    let anchor = -Infinity;
    for (const point of points) {
      if (point[axis] - anchor > 0.001) anchor = point[axis];
      point[axis] = rounded(anchor);
    }
  }
  const axes = [[], []];
  for (const [a, b] of segments) {
    const axis = Number(Math.abs(a[0] - b[0]) < Math.abs(a[1] - b[1]));
    const at = Math.round((a[1 - axis] + b[1 - axis]) / 2);
    const lo = Math.min(a[axis], b[axis]), hi = Math.max(a[axis], b[axis]);
    axes[axis].push({ at, lo, hi, splits: [lo, hi] });
  }
  for (const h of axes[0]) for (const v of axes[1]) {
    if (v.at < h.lo || v.at > h.hi || h.at < v.lo || h.at > v.hi) continue;
    h.splits.push(v.at);
    v.splits.push(h.at);
  }
  const nodes = new Map();
  function node(x, y) {
    const key = `${x},${y}`;
    if (!nodes.has(key)) nodes.set(key, { x, y, neighbours: new Set(), visited: new Set() });
    return nodes.get(key);
  }
  for (const [axis, spans] of axes.entries()) for (const { at, splits } of spans) {
    splits.sort((a, b) => a - b);
    let start;
    for (const coord of splits) {
      const end = axis === 0 ? node(coord, at) : node(at, coord);
      if (start && start !== end) { start.neighbours.add(end); end.neighbours.add(start); }
      start = end;
    }
  }
  for (const point of nodes.values()) {
    const bearing = b => Math.atan2(b.y - point.y, b.x - point.x);
    point.links = [...point.neighbours].sort((a, b) => bearing(a) - bearing(b));
  }
  const faces = [];
  for (const first of nodes.values()) for (const next of first.links) {
    let a = first, b = next, area2 = 0;
    let loX = a.x, hiX = a.x, loY = a.y, hiY = a.y;
    while (!a.visited.has(b)) {
      a.visited.add(b);
      area2 += a.x * b.y - a.y * b.x;
      loX = Math.min(loX, b.x); hiX = Math.max(hiX, b.x);
      loY = Math.min(loY, b.y); hiY = Math.max(hiY, b.y);
      [a, b] = [b, b.links[(b.links.indexOf(a) + b.links.length - 1) % b.links.length]];
    }
    if (area2 > 0) faces.push([(hiX - loX) / 100, (hiY - loY) / 100]);
  }
  return { faces, free: [...nodes.values()].filter(point => point.links.length === 1).length };
}

test('staggered Azores parcels range from 0.2 to 2 hectares', t => {
  const areas = [];
  for (let seed = 0; seed < 32; seed++) {
    visitPastureCells(frame, seed, (x, y, u, v) => {
      if (x >= frame.minX && y >= frame.minY && u <= frame.maxX && v <= frame.maxY) areas.push((u - x) * (v - y) / 10_000);
    });
  }
  const min = Math.min(...areas), max = Math.max(...areas);
  assert.ok(areas.length > 1_000 && min >= 0.2 && max <= 2 && max - min > 0.7);
  t.diagnostic(`${areas.length} full parcels, ${min.toFixed(3)}–${max.toFixed(3)} ha`);
  const tile = fixture();
  const rows = fields(tile);
  assert.deepEqual(rows, fields(tile));
  assert.deepEqual(new Set(rows.map(row => row.model)), new Set(Object.values(FIELD_MODELS)));
  const forms = new Set();
  for (const batches of [rows, fields(fixture({ level: 1 }))]) {
    const { matrices } = batches.find(row => row.model.startsWith(FIELD_MODELS.STRIP));
    for (let i = 0; i < matrices.length; i += 16) {
      const width = Math.hypot(matrices[i + 8], matrices[i + 10]);
      forms.add(width <= MAX_WALL_WIDTH ? 'wall' : matrices[i + 5] < MIN_PITTOSPORUM_HEIGHT ? 'hydrangea' : 'pittosporum');
    }
  }
  assert.deepEqual(forms, new Set(['wall', 'hydrangea', 'pittosporum']));
  assert.ok(fields(fixture({ lc: LC.DEFAULT })).length === 0, 'unclassified land without road access stays open');
});

test('pasture enclosures close before and after the strip budget, with no free ends', t => {
  const tile = fixture();
  const { originX, originY, size } = tile;
  const bounds = { minX: originX + 1.1, minY: originY + 1.1, maxX: originX + size - 1.1, maxY: originY + size - 1.1 };
  let proposed = 0;
  visitPastureCells(bounds, hash32(tile.zone, 0, 182), (x, y, u, v) => {
    if (x >= bounds.minX && y >= bounds.minY && u <= bounds.maxX && v <= bounds.maxY) proposed++;
  });
  const high = fields(tile, { quality: 'high' }).find(batch => batch.model === FIELD_MODELS.STRIP);
  const result = fieldFaces(high.matrices);
  assert.equal(result.free, 0);
  assert.ok(result.faces.length >= proposed * 0.9 && proposed >= 10);
  t.diagnostic(`${proposed} full-size proposals, ${result.faces.length} bounded fields including edge subdivisions`);
  tile.terrain.heights = tile.terrain.heights.map((height, i) => height + Math.sin(i % 129 * 0.44) * 1.5);
  const low = fields(tile, { quality: 'low' }).find(batch => batch.model === FIELD_MODELS.STRIP);
  const budgeted = fieldFaces(low.matrices);
  assert.equal(budgeted.free, 0);
  assert.ok(budgeted.faces.length >= 5);
  assert.ok(low.matrices.length / 16 <= 176);
});

test('full wall and hedge footprints clear baked carriageways and buildings', () => {
  const tile = fixture();
  tile.roads.push({ cls: ROAD.RESIDENTIAL, width: 10, pts: new Float32Array([0, 180, 512, 180]) },
    { cls: ROAD.WALL, width: 0.7, pts: new Float32Array([152, 0, 152, 512]) });
  tile.buildings.push({ ring: new Float32Array([250, 210, 330, 210, 330, 310, 250, 310]) });
  const rows = fields(tile);
  assert.ok(rows.some(row => row.model === FIELD_MODELS.STRIP));
  const { free, faces } = fieldFaces(rows.find(row => row.model === FIELD_MODELS.STRIP).matrices);
  assert.equal(free, 0);
  assert.ok(faces.length >= 10);
  for (const { model, matrices } of rows) {
    for (let i = 0; i < matrices.length; i += 16) {
      const length = Math.hypot(matrices[i], matrices[i + 2]);
      const halfWidth = Math.hypot(matrices[i + 8], matrices[i + 10]) / 2;
      const samples = Math.ceil(length * 2);
      for (let j = 0; j <= samples; j++) {
        const [x, y] = segment(matrices, i, j / samples - 0.5);
        assert.ok(Math.abs(y - 180) > 5 + halfWidth, model);
        assert.ok(Math.abs(x - 152) > 0.35 + halfWidth, model);
        assert.ok(x < 250 - halfWidth || x > 330 + halfWidth ||
          y < 210 - halfWidth || y > 310 + halfWidth, model);
      }
    }
  }
});

test('roadside hedges follow rural verges and stop at village streets and junctions', () => {
  const tile = fixture({ lc: LC.SCRUB });
  tile.roads.push({ cls: ROAD.TERTIARY, width: 7, pts: new Float32Array([0, 170, 170, 170, 512, 170]) },
    { cls: ROAD.RESIDENTIAL, width: 7, pts: new Float32Array([125, 0, 125, 512]) },
    { cls: ROAD.TERTIARY, flags: RF.BRIDGE, width: 7, pts: new Float32Array([0, 385, 512, 385]) });
  // The regional road continues through a village with and without mapped buildings.
  tile.buildings.push({ ring: new Float32Array([250, 143, 266, 143, 266, 152, 250, 152]) });
  const { n, cls } = tile.landcover;
  for (let j = 36; j <= 49; j++) for (let i = 83; i <= 100; i++) cls[j * n + i] = LC.RESIDENTIAL;
  for (let i = 0; i < n; i++) cls[41 * n + i] = LC.ROAD_SURFACE; // Cell [164, 168) covers part of the south verge.
  const [hedges] = fields(tile);
  assert.equal(hedges.model, FIELD_MODELS.STRIP);
  const sides = new Set();
  for (let i = 0; i < hedges.matrices.length; i += 16) {
    const m = hedges.matrices, width = Math.hypot(m[i + 8], m[i + 10]);
    const samples = Math.ceil(Math.hypot(m[i], m[i + 2]));
    for (let j = 0; j <= samples; j++) {
      const [x, y] = segment(m, i, j / samples - 0.5);
      const setback = Math.abs(y - 170) - 3.5;
      assert.ok(setback >= 0.5 && setback <= 1.5 && setback > width / 2, `verge setback: ${setback}`);
      assert.ok(Math.abs(x - 125) > 3.5 + width / 2);
      assert.ok(y > 170 || x < 232 || x > 284, 'keep away from the mapped house');
      assert.ok(x < 324 || x > 412, 'keep away from residential landcover');
      sides.add(Math.sign(y - 170));
    }
  }
  assert.deepEqual(sides, new Set([-1, 1]));
  tile.roads[0].flags = RF.SIDEWALK_RIGHT;
  assert.equal(fields(tile).length, 0, 'no planting on a street with a mapped sidewalk');
});

function distanceToCentreline(pts, x, y) {
  let distance = Infinity;
  for (let i = 2; i < pts.length; i += 2) {
    const a = pts[i - 2], b = pts[i - 1], dx = pts[i] - a, dy = pts[i + 1] - b;
    if (dx === 0 && dy === 0) continue;
    const t = Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy)));
    distance = Math.min(distance, Math.hypot(x - a - t * dx, y - b - t * dy));
  }
  return distance;
}

test('curved verge spans clear the rendered carriageway between placement samples', t => {
  const tile = fixture({ lc: LC.SCRUB });
  const pts = new Float32Array([0, 190, 126, 190, 126, 190, 256, 206, 390, 242, 512, 242]);
  // Absent width uses the rendered 6 m carriageway width.
  tile.roads.push({ cls: ROAD.SECONDARY, pts });
  const { matrices } = fields(tile)[0];
  assert.ok(matrices.length / 16 >= 10);
  let minimum = Infinity, maximum = 0;
  for (let i = 0; i < matrices.length; i += 16) {
    const count = Math.ceil(Math.hypot(matrices[i], matrices[i + 2]) * 12);
    for (let j = 0; j <= count; j++) {
      const setback = distanceToCentreline(pts, ...segment(matrices, i, j / count - 0.5)) - 3;
      minimum = Math.min(minimum, setback);
      maximum = Math.max(maximum, setback);
    }
  }
  assert.ok(minimum > 0.9 && maximum <= 1.5);
  t.diagnostic(`Curved carriageway setback: ${minimum.toFixed(3)}–${maximum.toFixed(3)} m`);
});

function largestOpenPatch(mask, n) {
  const cells = mask.slice();
  let largest = 0;
  for (let i = 0; i < cells.length; i++) {
    if (!cells[i]) continue;
    const queue = [i];
    cells[i] = 0;
    for (let j = 0; j < queue.length; j++) {
      const at = queue[j], col = at % n;
      for (const next of [at - n, at + n, col ? at - 1 : -1, col < n - 1 ? at + 1 : -1]) {
        if (!cells[next]) continue;
        cells[next] = 0;
        queue.push(next);
      }
    }
    largest = Math.max(largest, queue.length);
  }
  return largest;
}

const lajedoFixture = 'data/tiles-v8/2/0/-17/-34.bin.gz';

test('Lajedo pasture in the camera direction has no unpartitioned patch over two hectares', {
  skip: !existsSync(lajedoFixture) && 'v8 Lajedo fixture is unavailable',
}, t => {
  const tile = decodeTile(gunzipSync(readFileSync(lajedoFixture)));
  const { n, cls } = tile.landcover, step = tile.size / n;
  const { blocked, nearAccess } = fieldObstacles(tile, tile.size, n, 2.5, 265);
  const sample = terrainSampler(tile), gradient = [0, 0];
  assert.ok(!tile.areas.length && cls.filter(lc => lc === LC.DEFAULT).length > n * n * 0.9);
  // Audit the lower, gentler pasture visible from Lajedo as a stable control
  // even when the planner admits additional ground on the surrounding slopes.
  const open = Uint8Array.from(cls, (lc, index) => {
    if (lc !== LC.DEFAULT || blocked[index]) return 0;
    const x = (index % n + 0.5) * step, y = (Math.floor(index / n) + 0.5) * step;
    const z = sample(x, y, gradient), slope = Math.hypot(...gradient);
    return z > 6 && z < 450 && nearAccess(x, y) && (slope < 0.33 || slope < 0.57 &&
      Math.hypot(sample(x + 12, y) - sample(x - 12, y), sample(x, y + 12) - sample(x, y - 12)) < 24 * 0.43);
  });
  const hectares = count => count * step ** 2 / 10_000;
  const before = hectares(largestOpenPatch(open, n));
  assert.ok(before > 3, 'the fixture has enough eligible ground to reproduce the open field');
  const { matrices } = fields(tile, { quality: 'high' }).find(batch => batch.model === FIELD_MODELS.STRIP);
  const enclosures = [];
  for (let i = 0; i < matrices.length; i += 16) {
    if (Math.abs(matrices[i + 5] - 1.94) < 0.001) continue; // roadside hedge spans are not parcel sides
    enclosures.push(...matrices.subarray(i, i + 16));
    const steps = Math.ceil(Math.hypot(matrices[i], matrices[i + 2]));
    for (let j = 0; j <= steps; j++) {
      const [x, y] = segment(matrices, i, j / steps - 0.5);
      // Rasterize the boundary conservatively so diagonal sides join in the 4 m audit grid.
      for (let row = Math.max(0, Math.floor(y / step - 0.55)); row <= Math.min(n - 1, Math.floor(y / step + 0.55)); row++) {
        for (let col = Math.max(0, Math.floor(x / step - 0.55)); col <= Math.min(n - 1, Math.floor(x / step + 0.55)); col++) {
          open[row * n + col] = 0;
        }
      }
    }
  }
  const after = hectares(largestOpenPatch(open, n));
  const { faces, free } = fieldFaces(enclosures);
  assert.equal(free, 0);
  const areas = faces.map(([w, h]) => w * h);
  assert.ok(faces.length >= 3 && areas.every(area => area >= 1_998 && area <= 20_000), JSON.stringify(areas));
  assert.ok(after <= 2, `largest open patch: ${after.toFixed(2)} ha`);
  t.diagnostic(`${faces.length} closed paddocks; largest open patch ${before.toFixed(2)} → ${after.toFixed(2)} ha`);
});

test('Pico near currais share irregular edges, access gaps and patchy abandonment deterministically', t => {
  let min = Infinity, max = 0;
  for (let seed = 0; seed < 12; seed++) {
    const { width, depth } = corralGrid(frame, seed, false);
    min = Math.min(min, width, depth);
    max = Math.max(max, width, depth);
  }
  assert.ok(min >= 3 && max <= 10);
  const options = { zone: ZONE.AZORES_C, lc: LC.VINEYARD, at: [-28.39, 38.553], h: 48 };
  const tile = fixture(options);
  assert.equal(fields(tile).length, 0, 'the detailed L0 meshes replace the old strips');
  const { plots, edges } = planPicoFields(tile);
  const again = planPicoFields(tile);
  assert.deepEqual(plots, again.plots);
  assert.deepEqual(edges, again.edges);
  assert.ok(plots.length > 3_000);
  assert.ok(edges.length < plots.length * 2.1, 'neighbours share one boundary');
  const lengths = edges.map(({ a, b }) => Math.hypot(a.x - b.x, a.y - b.y));
  assert.ok(lengths.every(length => length >= 3 && length <= 15));
  assert.ok(new Set(lengths.map(length => length.toFixed(1))).size > 60);
  const abandoned = plots.filter(plot => plot.abandoned).length / plots.length;
  assert.ok(abandoned >= 0.20 && abandoned <= 0.30);
  assert.ok(edges.some(edge => edge.gate) && edges.some(edge => !edge.gate));
  assert.equal(planPicoFields(fixture({ ...options, h: 200 })).plots.length, 0);
  assert.equal(planPicoFields(fixture({ ...options, at: [-28.65, 38.55] })), undefined);
  assert.equal(planPicoFields(fixture({ ...options, lc: LC.ROCK })), undefined);
  assert.equal(fields(fixture({ ...options, level: 1 }))[0]?.model, FIELD_MODELS.STRIP + '@far');
  t.diagnostic(`${plots.length} plots, ${edges.length} edges, ${(abandoned * 100).toFixed(1)}% abandoned; ` +
    `sides ${Math.min(...lengths).toFixed(2)}–${Math.max(...lengths).toFixed(2)} m`);
});

test('Pico walls and vegetation follow vineyard grade, with a bare-winter leaf phase and bounded tile meshes', t => {
  const tile = fixture({ zone: ZONE.AZORES_C, lc: LC.VINEYARD, at: [-28.39, 38.553], h: 48, sx: 0.06, sy: 0.03 });
  const { n, heights } = tile.terrain;
  for (let j = 0; j < n; j++) for (let i = 12; i <= 16; i++) {
    heights[j * n + i] += (3 - Math.abs(14 - i)) * 0.8;
  }
  // A road and a non-vineyard gap run through the fixture.
  tile.roads.push({ cls: ROAD.RESIDENTIAL, width: 5, flags: 0, pts: new Float32Array([0, 256, 512, 256]) });
  tile.landcover.cls[40 * 128 + 50] = LC.ROCK;
  const result = buildIslandLandmarks(tile, { quality: 'high' });
  const [wall, plants] = result.meshes;
  assert.equal(wall.key, PICO_WALL);
  assert.equal(plants.key, PICO_PLANTS);
  assert.equal(result.data.pico.mask[2 * (40 * 128 + 50)], 0);
  assert.equal(result.data.pico.mask[2 * (64 * 128 + 50)], 0);
  assert.ok(plants.attrs.aPicoLeaf.array.some(value => value > 0));
  assert.ok(plants.attrs.aPicoLeaf.array.some(value => value < 0));
  assert.equal(picoLeafCover(new Date('2026-09-10T12:00Z')), 1);
  assert.equal(picoLeafCover(new Date('2026-12-10T12:00Z')), 0);
  const sample = terrainSampler(tile);
  let low = Infinity, high = -Infinity;
  for (let i = 0; i < wall.positions.length; i += 3) {
    const [x, z, y] = wall.positions.subarray(i, i + 3);
    assert.ok(Math.abs(-y - 256) > 5);
    const rise = z - sample(x, -y);
    low = Math.min(low, rise);
    high = Math.max(high, rise);
  }
  assert.ok(low > -0.5 && high >= 1.28 && high <= 1.43, `wall range ${low.toFixed(2)} to ${high.toFixed(2)} m`);
  assert.ok(wall.indices.length / 3 <= 230_000);
  assert.ok(plants.indices.length / 3 <= 100_000);
  t.diagnostic(`${wall.indices.length / 3} wall triangles and ${plants.indices.length / 3} plant triangles`);
});

const picoControl = 'data/tiles-v10/3/0/-92/-29.bin.gz';
test('Criação Velha currais stay inside the mapped vineyards on the v10 camera tile', {
  skip: !existsSync(picoControl) && 'v10 Pico fixture is missing',
}, () => {
  const tile = decodeTile(gunzipSync(readFileSync(picoControl)));
  const fields = tile.areas.filter(area => area.cls === AREA.VINEYARD);
  const { plots } = planPicoFields(tile);
  assert.ok(plots.length > 1_300);
  for (const { ring } of plots) {
    assert.ok(ring.every(({ x, y }) => fields.some(field => contains(field.rings, x, y))));
  }
});

test('Madeira ties stone walls to contours on cultivated south-facing slopes at both LODs', () => {
  const options = { zone: ZONE.MADEIRA, at: [-17.125, 32.695], lc: LC.ORCHARD, h: 90 };
  for (const level of [0, 1]) {
    const [walls] = fields(fixture({ ...options, level, sy: 0.27 }));
    assert.equal(walls.model, FIELD_MODELS.STRIP + (level ? '@far' : ''));
    assert.ok(walls.matrices.length / 16 > 30);
    for (let i = 0; i < walls.matrices.length; i += 16) {
      assert.ok(Math.abs(walls.matrices[i + 1]) < 0.001, 'contour stays level on a planar slope');
      const height = walls.matrices[i + 13];
      assert.ok(Math.abs((height - 1) / (level ? 12 : 8) - Math.round((height - 1) / (level ? 12 : 8))) < 0.001);
    }
    assert.equal(fields(fixture({ ...options, level, sy: -0.22 })).length, 0);
    assert.equal(fields(fixture({ ...options, level, lc: LC.FOREST_MIXED })).length, 0);
  }
  const runs = [];
  visitContourRuns([[2, 0, 3, 0], [1, 0, 0, 0], [1, 0, 2, 0]], 0.45, line => runs.push(line));
  assert.deepEqual(runs, [[3, 0, 0, 0]]);
});

class BufferGeometry {
  setIndex(indices) { this.index = { count: indices.length }; }
  attributes = {};
  setAttribute(name, attribute) { this.attributes[name] = attribute; }
  computeBoundingBox() {}
  computeBoundingSphere() {}
}
class Float32BufferAttribute {
  constructor(values, itemSize) { this.count = values.length / itemSize; }
}
class MeshStandardMaterial {}
const THREE = { BufferGeometry, Float32BufferAttribute, MeshStandardMaterial };

test('the loaded material follows the June to August flowering season', () => {
  const settings = { date: new Date('2026-05-31T23:59:59Z') };
  const models = createPropModels({ THREE, settings });
  const strip = models[FIELD_MODELS.STRIP].material;
  const shader = { uniforms: {}, vertexShader: '#include <begin_vertex>', fragmentShader: '#include <color_fragment>' };
  strip.onBeforeCompile(shader);
  assert.match(shader.fragmentShader, /fieldSurface\(hit, start, ray, flower, r \* nearDetail/);
  assert.match(shader.fragmentShader, /!hydrangea \|\| uHydrangeaBloom <= 0.0/);
  assert.equal(models[FIELD_MODELS.STRIP + '@far'].material, strip);
  assert.equal(models[FIELD_MODELS.WIND_BREAK].material.onBeforeCompile, undefined);
  for (const [date, lo, hi] of [
    ['2026-05-31T23:59:59Z', 0, 0], ['2026-06-01T00:00:00Z', 0.08, 0.15],
    ['2026-06-21T12:00:00Z', 0.5, 0.75], ['2026-07-12T12:00:00Z', 1, 1],
    ['2026-08-31T23:59:59Z', 1, 1], ['2026-09-01T00:00:00Z', 0, 0],
    ['2026-09-30T12:00:00Z', 0, 0], ['2026-10-01T00:00:00Z', 0, 0],
    ['2026-12-01T12:00:00Z', 0, 0],
  ]) {
    settings.date = new Date(date);
    const flower = hydrangeaBloom(settings.date);
    assert.ok(flower >= lo && flower <= hi, date);
    assert.equal(hydrangeasInBloom(settings.date), flower > 0, date);
    assert.equal(shader.uniforms.uHydrangeaBloom.value, flower, date);
  }
  assert.equal(hydrangeasInBloom(new Date(NaN)), false);
  for (let month = 1; month <= 12; month++) {
    assert.equal(hydrangeasInBloom(new Date(Date.UTC(2026, month - 1, 15))), month >= 6 && month <= 8);
  }
  const palette = shader.fragmentShader.split('vec3 fieldFlowerColor')[1].split('vec3 farHydrangea')[0];
  const colors = [...palette.matchAll(/return vec3\(([^)]+)\)/g)].map(m => m[1].split(',').map(Number));
  assert.ok(colors.some(([r, g, b]) => b > g && g > r), 'blue');
  assert.ok(colors.some(([r, g, b]) => b > r && r > g), 'lilac');
  assert.ok(colors.some(([r, g, b]) => r > b && b > g), 'pink');
  assert.ok(colors.some(rgb => Math.min(...rgb) > 0.7), 'white');
  assert.match(shader.fragmentShader, /fieldLeaf\(hit, start, ray/);
});

test('island fields bound per-tile draws, triangles, buffers and warm build times', t => {
  const models = createPropModels({ THREE });
  for (const [name, tile, caps] of [
    ['Pasture L0', fixture(), [2, 12_000, 26_000]],
    ['Pasture L1', fixture({ level: 1 }), [1, 3_200, 21_000]],
    ['Pico L1', fixture({ zone: ZONE.AZORES_C, level: 1, lc: LC.VINEYARD, at: [-28.39, 38.553],
      h: 24, sy: 0.025 }), [1, 2_300, 14_720]],
  ]) {
    for (let i = 0; i < 10; i++) fields(tile);
    let rows;
    const times = Array.from({ length: 31 }, () => {
      const start = performance.now();
      rows = fields(tile);
      return performance.now() - start;
    }).sort((a, b) => a - b);
    const draws = rows.length;
    const triangles = rows.reduce((sum, { model, matrices }) =>
      sum + models[model].geometry.attributes.position.count * matrices.length / (3 * 16), 0);
    const bytes = rows.reduce((sum, { matrices }) => sum + matrices.byteLength, 0);
    assert.ok(draws > 0 && draws <= caps[0] && triangles <= caps[1] && bytes <= caps[2], name);
    t.diagnostic(`${name}: ${draws} draws, ${triangles} triangles, ${bytes} bytes, ` +
      `${times[15].toFixed(2)} ms median / ${times[27].toFixed(2)} ms p90`);
    assert.ok(times[15] < 10, name);
  }
});

const readCameras = path => JSON.parse(readFileSync(new URL(`../../tools/qa/cameras/${path}`, import.meta.url)));

test('Wave 20 camera set covers the four close views and the matched winter control', () => {
  const cameras = validateCameras(readCameras('wave20-W138.json'), { complete: true });
  assert.equal(cameras.length, 5);
  assert.equal(cameras.filter(camera => camera.date === '2026-07-12').length, 4);
  const [summer, winter] = cameras.slice(-2);
  for (const key of ['lat', 'lon', 'h', 'yaw', 'pitch', 'time', 'weather']) assert.equal(summer[key], winter[key]);
  assert.equal(winter.date, '2026-12-04');
});

test('Wave 21 camera set covers the July sites and a matched December control', () => {
  const file = new URL('../../client/props/wave21-W144.json', import.meta.url);
  const cameras = validateCameras(JSON.parse(readFileSync(file)), { complete: true });
  assert.deepEqual(cameras.slice(0, 4).map(({ name }) => name), [
    'corvo-shrub-hedges-july', 'flores-lajedo-enclosures-july',
    'faial-roadside-hydrangeas-july', 'sete-cidades-shrub-hedges-july',
  ]);
  assert.ok(cameras.slice(0, 4).every(camera => camera.date === '2026-07-12'));
  const [summer, winter] = cameras.slice(-2);
  for (const key of ['lat', 'lon', 'h', 'yaw', 'pitch', 'time', 'weather']) assert.equal(summer[key], winter[key]);
  assert.equal(winter.date, '2026-12-04');
});

test('Wave 22 cameras frame the Faial verge, Lajedo enclosures, and a green São Miguel windbreak', t => {
  const cameras = validateCameras(readCameras('wave22-W148.json'), { complete: true });
  assert.equal(cameras.length, 5);
  assert.ok(cameras.slice(0, 4).every(camera => camera.date === '2026-07-12'));
  const [eye, aerial, lajedo, windbreak, winter] = cameras;
  for (const key of ['lat', 'lon', 'h', 'yaw', 'pitch', 'time', 'weather']) assert.equal(eye[key], winter[key]);
  assert.equal(winter.date, '2026-12-04');
  for (const [camera, height, accepts, maxTarget] of [
    [eye, 1.7, h => Math.abs(h - 1.94) < 0.001, 14],
    [aerial, 30, h => Math.abs(h - 1.94) < 0.001, 38],
    [lajedo, 32, () => true, 44],
    [windbreak, 1.7, h => h >= MIN_PITTOSPORUM_HEIGHT, 22],
  ]) {
    const zone = zoneForLonLat(camera.lon, camera.lat);
    const [e, n] = project(zone, camera.lon, camera.lat);
    const tileFile = `data/tiles-v8/${zone}/0/${Math.floor(e / 512)}/${Math.floor(n / 512)}.bin.gz`;
    if (!existsSync(tileFile)) {
      t.diagnostic(`v8 fixture unavailable for ${camera.name}`);
      continue;
    }
    const tile = decodeTile(gunzipSync(readFileSync(tileFile)));
    const x = e - tile.originX, y = n - tile.originY;
    assert.ok(Math.abs(camera.h - terrainSampler(tile)(x, y) - height) < 0.04, camera.name);
    const { matrices } = fields(tile).find(batch => batch.model === FIELD_MODELS.STRIP);
    let nearest = Infinity;
    for (let i = 0; i < matrices.length; i += 16) {
      if (!accepts(matrices[i + 5]) || Math.hypot(matrices[i + 8], matrices[i + 10]) <= MAX_WALL_WIDTH) continue;
      const [a, b, z] = segment(matrices, i, 0);
      const dx = a - x, dy = b - y, dz = z + matrices[i + 5] / 2 - camera.h;
      const forward = -dx * Math.sin(camera.yaw) + dy * Math.cos(camera.yaw);
      const depth = forward * Math.cos(camera.pitch) + dz * Math.sin(camera.pitch);
      if (depth <= 0 || depth / Math.hypot(dx, dy, dz) < 0.88) continue;
      nearest = Math.min(nearest, Math.hypot(dx, dy));
    }
    assert.ok(nearest <= maxTarget, `${camera.name}: nearest forward hedge ${nearest.toFixed(2)} m`);
    t.diagnostic(`${camera.name}: ${nearest.toFixed(2)} m to nearest forward hedge centre`);
  }
});

test('v8 Sete Cidades, Pico, Rossio and Lajedo stay within their prop submission budgets', {
  skip: !existsSync('data/tiles-v8/manifest.json') && 'v8 tiles are unavailable',
}, t => {
  const cameras = [...readCameras('tour-national.json'), ...readCameras('wave19-W134.json'),
    ...readCameras('wave22-W148.json')];
  for (const [name, drawCap, triangleCap] of [
    ['sete-cidades', 177, 320_692], ['pico', 76, 106_736],
    // Rossio also submits the W319 leaf cards, including collapsed cards in near batches.
    // Their pixel and GPU budgets run separately in crown-foliage-angle.mjs.
    ['pico-criacao-fields-near', 111, 233_998], ['rossio-eye', 752, 2_760_000], // +3.2% High estate courtyards (batch 125), within the 2x High policy
    ['flores-lajedo-hedges-july', 111, 258_000], // Rebased to quality-budgets policy (W357 tiers1)
  ]) {
    const camera = cameras.find(pose => pose.name === name);
    const { centre, levels } = measureFieldCamera(camera, 'data/tiles-v8');
    assert.ok(centre, `${name} centre tile`);
    const totals = key => levels.reduce((sum, level) => sum + level.existing[key] + level.fields[key], 0);
    const draws = totals('draws'), triangles = totals('triangles');
    assert.ok(draws > 0 && draws <= drawCap && triangles <= triangleCap, name);
    t.diagnostic(`${name}: ${draws} draws, ${triangles} triangles; centre ${centre.ms.after.median}/${centre.ms.after.p90} ms`);
  }
});
