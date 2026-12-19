import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { buildWater } from '../../client/ground/water.js';
import { buildTerrain, terrainSampler } from '../../client/ground/terrain.js';
import { LAKE_BED_CLEARANCE, LAKE_MESH_KEY, LAKE_SHORE_RANGE, LAKE_SHORE_STEP, LAKE_WATER_TYPE,
  lakeShoreDistance, lakesForTile, lowerLakeFloor } from '../../client/ocean/lake-mesh.js';
import { lakeShoreRegime, RESERVOIR_SOILS } from '../../client/ocean/lake-shores.js';
import { WATER_PROFILE as P } from '../../client/ocean/water-optics.js';
import { AREA, TILE_SIZE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';

const national = existsSync('data/tiles-v7/manifest.json');
const noTiles = !national && 'No v7 national bake';

function tileAt(zone, level, x, y) {
  const size = TILE_SIZE[level];
  return { zone, level, x, y, size, originX: x * size, originY: y * size };
}

function baked(tile) {
  const { zone, level, x, y } = tile;
  return decodeTile(gunzipSync(readFileSync(`data/tiles-v7/${zone}/${level}/${x}/${y}.bin.gz`)));
}

function meshesFor(tile) {
  return buildWater(tile).filter(mesh => mesh.key === LAKE_MESH_KEY);
}

function triangles(mesh) {
  const points = [];
  const { positions, indices, attrs: { aWater: { array } } } = mesh;
  for (let i = 0; i < positions.length; i += 3) {
    points.push({ x: positions[i], y: -positions[i + 2], h: positions[i + 1], d: array[i], profile: array[i + 2] });
    assert.equal(array[i + 1], LAKE_WATER_TYPE);
  }
  const result = [];
  for (let i = 0; i < indices.length; i += 3) result.push([points[indices[i]], points[indices[i + 1]], points[indices[i + 2]]]);
  return result;
}

function edgeLookup(faces, x) {
  const segments = [];
  for (const [a, b, c] of faces) for (const [p, q] of [[a, b], [b, c], [c, a]]) {
    if (p.x === x && q.x === x && p.y !== q.y) segments.push([p, q]);
  }
  return y => {
    for (const [p, q] of segments) {
      if (y <= Math.min(p.y, q.y) || y >= Math.max(p.y, q.y)) continue;
      const t = (y - p.y) / (q.y - p.y), distance = (1 - t) * p.d + t * q.d;
      if (distance > 0) return [p.h, p.profile, distance];
    }
    return null;
  };
}

test('Alqueva uses the same wet interval, altitude and optical depth at equal and mixed LOD tile seams', () => {
  // The finest tile east of this boundary touches the retained 2 km tile west of it.
  const fine = tileAt(0, 0, 116, -308), west = tileAt(0, 0, 115, -308), parent = tileAt(0, 1, 28, -77);
  const lookup = (tile, x) => edgeLookup(meshesFor(tile).flatMap(triangles), x);
  const right = lookup(fine, 0), left = lookup(west, west.size), coarse = lookup(parent, parent.size);
  let wet = 0, shallow = 0;
  for (let y = 0.5; y < fine.size; y += 1) {
    const a = right(y), b = left(y), c = coarse(y + fine.originY - parent.originY);
    assert.deepEqual(a, b);
    assert.deepEqual(a, c);
    if (a) {
      wet++;
      if (a[2] < LAKE_SHORE_RANGE) shallow++;
    }
  }
  assert.ok(shallow > 0 && wet < fine.size, 'the boundary must cross the shore and include the shallow fringe');
});

const controls = [
  ['Lagoa Azul', tileAt(4, 0, -67, 67), P.AZUL, 259.70],
  ['Lagoa Verde', tileAt(4, 0, -67, 65), P.VERDE, 259.70],
  ['Fogo', tileAt(4, 0, -14, 46), P.FOGO, 574.70],
  ['Furnas', tileAt(4, 0, 12, 44), P.FURNAS, 277.70],
  ['Alqueva', tileAt(0, 0, 116, -308), P.ALQUEVA, 145.70],
  ['Castelo do Bode', tileAt(0, 0, -31, -27), P.CASTELO_DO_BODE, 116.20],
  ['Régua', tileAt(0, 0, 96, 329), P.DOURO, 73.20],
];

for (const [name, descriptor, profile, height] of controls) {
  test(`${name} L0 follows the vector bank within the 4 m interpolation bound`, { skip: noTiles }, t => {
    const tile = baked(descriptor);
    const lake = lakesForTile(tile).find(candidate => candidate.profile === profile);
    assert.ok(lake);
    const lakeFaces = meshesFor(tile).flatMap(triangles).filter(points => points[0].profile === profile);
    assert.ok(lakeFaces.length);
    let shoreError = 0, crossings = 0, above = 0, below = 0;
    const ground = terrainSampler(tile);
    for (const [a, b, c] of lakeFaces) {
      assert.equal(a.h, Math.fround(height));
      assert.equal(b.h, a.h);
      assert.equal(c.h, a.h);
      const cut = [];
      for (const [p, q] of [[a, b], [b, c], [c, a]]) {
        if ((p.d > 0) === (q.d > 0)) continue;
        const f = p.d / (p.d - q.d);
        cut.push([(1 - f) * p.x + f * q.x, (1 - f) * p.y + f * q.y]);
      }
      if (cut.length === 2) cut.push([(cut[0][0] + cut[1][0]) * 0.5, (cut[0][1] + cut[1][1]) * 0.5]);
      for (const [x, y] of cut) {
        shoreError = Math.max(shoreError, Math.abs(lakeShoreDistance(lake, x + tile.originX, y + tile.originY)));
        crossings++;
      }
      if (a.d + b.d + c.d <= 0) continue;
      const bed = ground((a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3);
      if (bed > a.h) above++;
      else below++;
    }
    assert.ok(crossings > 0 && below > 0);
    assert.ok(shoreError <= LAKE_SHORE_STEP * Math.SQRT1_2 + 0.0001, `${shoreError} m`);
    t.diagnostic(`${crossings} bank samples, max ${shoreError.toFixed(3)} m; ${above} above and ${below} below plane`);
  });

  test(`${name} render bed separates the flat DEM from the lake plane`, { skip: noTiles }, t => {
    const tile = baked(descriptor);
    const lake = lakesForTile(tile).find(candidate => candidate.profile === profile);
    const [{ positions, indices }] = buildTerrain(tile).meshes;
    const bed = lowerLakeFloor(positions, tile, [lake]);
    let minimum = Infinity, triangles = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const a = 3 * indices[i], b = 3 * indices[i + 1], c = 3 * indices[i + 2];
      // Interior flat-bed triangles are the source of widespread depth aliasing.
      // Elevated bank faces continue to intersect the water at the physical shore.
      if (![a, b, c].every(j => Math.abs(positions[j + 1] - (height - 0.20)) < 0.10 &&
          lakeShoreDistance(lake, tile.originX + positions[j], tile.originY - positions[j + 2], 8) === 8)) continue;
      const gap = lake.height - Math.max(bed[a + 1], bed[b + 1], bed[c + 1]);
      minimum = Math.min(minimum, gap);
      triangles++;
    }
    assert.ok(triangles > 0);
    assert.ok(minimum >= LAKE_BED_CLEARANCE - 1e-4);
    assert.ok(bed !== positions);
    t.diagnostic(`${triangles} interior DEM triangles, minimum separation ${minimum.toFixed(3)} m`);
  });
}

test('lake bed adjustment leaves above-plane shores and exterior points intact', () => {
  const tile = tileAt(4, 0, -14, 46);
  const [lake] = lakesForTile(tile);
  const [a, b, c] = meshesFor(tile).flatMap(triangles).find(face => face.every(p => p.d === LAKE_SHORE_RANGE));
  const x = (a.x + b.x + c.x) / 3, z = -(a.y + b.y + c.y) / 3;
  const exteriorX = lake.bounds[0] - tile.originX - 1;
  const input = Float32Array.of(x, lake.height, z, x, lake.height + 0.5, z, exteriorX, lake.height, z);
  const output = lowerLakeFloor(input, tile, [lake]);
  assert.equal(input[1], lake.height);
  assert.equal(output[1], Math.fround(lake.height - LAKE_BED_CLEARANCE));
  assert.deepEqual(output.slice(3), input.slice(3));
});

test('Fogo replaces both fragmented water IDs with a single plane', { skip: noTiles }, () => {
  const descriptor = tileAt(4, 0, -15, 47);
  const tile = baked(descriptor);
  assert.ok(tile.areas.some(area => area.cls === AREA.WATER && area.id === 183631998));
  assert.ok(tile.areas.some(area => area.cls === AREA.WATER && area.id === 26794042));
  const output = buildWater(tile);
  assert.equal(output.filter(mesh => mesh.key === LAKE_MESH_KEY).length, 1);
  const [mesh] = meshesFor(tile);
  const faces = triangles(mesh);
  assert.ok(faces.every(points => points.every(point => point.h === Math.fround(574.70))));
  assert.ok(faces.some(points => points.some(point => point.d === LAKE_SHORE_RANGE)));
  for (const other of output.filter(candidate => candidate.key !== LAKE_MESH_KEY)) {
    const { array } = other.attrs.aWater;
    assert.ok(!array.some((value, i) => i % 3 === 2 && value === P.FOGO));
  }
});

function visibleDistanceAt(faces, x, y) {
  for (const [a, b, c] of faces) {
    const abx = b.x - a.x, aby = b.y - a.y, acx = c.x - a.x, acy = c.y - a.y;
    const det = abx * acy - aby * acx;
    if (!det) continue;
    const u = ((x - a.x) * acy - (y - a.y) * acx) / det;
    const v = (abx * (y - a.y) - aby * (x - a.x)) / det;
    if (u >= 0 && v >= 0 && u + v <= 1) return (1 - u - v) * a.d + u * b.d + v * c.d;
  }
  return -Infinity;
}

test('procedural L3 Alqueva water keeps the main basin and dry land at the shared water level', t => {
  const tile = tileAt(0, 3, 1, -5);
  const [lake] = lakesForTile(tile).filter(candidate => candidate.profile === P.ALQUEVA);
  const faces = meshesFor(tile).flatMap(triangles);
  const [east, north] = project(0, -7.45, 38.25);
  const foot = 128 * Math.SQRT2;
  let dry = 0, wet = 0;
  for (let n = north - 2500; n <= north + 2500; n += 256) {
    for (let e = east - 2500; e <= east + 2500; e += 256) {
      const exact = lakeShoreDistance(lake, e, n);
      if (Math.abs(exact) <= foot) continue;
      const rendered = visibleDistanceAt(faces, e - tile.originX, n - tile.originY);
      assert.equal(rendered > 0, exact > 0, `water occupancy at ${e}, ${n}`);
      if (exact > 0) wet++;
      else dry++;
    }
  }
  assert.ok(wet > 10 && dry > 10);
  assert.ok(faces.every(face => face.every(point => point.h === Math.fround(145.70))));
  assert.ok(faces.length < 36_000);
  t.diagnostic(`${faces.length} triangles, ${wet} wet and ${dry} dry coarse-basin samples`);
});

test('Fogo does not cover the dry shore patches found on the v8 camera tiles', t => {
  const controls = [[-15, 46, 149.5, 117.5], [-15, 46, 251.5, 98], [-14, 46, 47, 507]];
  const cached = new Map();
  for (const [tx, ty, x, y] of controls) {
    const tile = tileAt(4, 0, tx, ty);
    const [lake] = lakesForTile(tile);
    const key = `${tx}/${ty}`;
    if (!cached.has(key)) cached.set(key, meshesFor(tile).flatMap(triangles));
    const faces = cached.get(key);
    let dry = 0, wet = 0;
    for (let dy = -3; dy <= 3; dy += 0.25) for (let dx = -3; dx <= 3; dx += 0.25) {
      const e = x + dx, n = y + dy;
      const exact = lakeShoreDistance(lake, tile.originX + e, tile.originY + n, 8);
      const mask = visibleDistanceAt(faces, e, n);
      if (exact < -1e-6) {
        assert.ok(mask <= 0, `water over dry outline at ${key}: ${e}, ${n}; ${exact} m`);
        dry++;
      }
      if (exact > 1.5) {
        assert.ok(mask > 0, `missing water at ${key}: ${e}, ${n}; ${exact} m`);
        wet++;
      }
    }
    assert.ok(dry > 0 && wet > 0);
    t.diagnostic(`${key} (${x}, ${y}): ${dry} dry and ${wet} interior control samples`);
  }
});
test('all water profiles have explicit operating-shore eligibility', () => {
  const expected = new Map([
    [P.DOURO, 'run-of-river'], [P.RESERVOIR, 'storage'], [P.ALQUEVA, 'storage'],
    [P.CASTELO_DO_BODE, 'storage'], [P.ALTO_LINDOSO, 'storage'],
  ]);
  for (const [name, profile] of Object.entries(P)) {
    const regime = lakeShoreRegime({ profile });
    assert.equal(regime?.kind, expected.get(profile), name);
    if (regime) assert.equal(RESERVOIR_SOILS[regime.soil].length, 3);
  }
  assert.equal(lakeShoreRegime({ profile: P.ALQUEVA }).fullSupply, 152);
  assert.equal(lakeShoreRegime({ cls: AREA.WATER, tags: { water: 'pond' } }), undefined);
  assert.equal(lakeShoreRegime({ cls: AREA.WATER, tags: { water: 'lake' } }), undefined);
  assert.equal(lakeShoreRegime({ cls: AREA.WATER, tags: { water: 'reservoir' } }).kind, 'storage');
});

test('only mapped or identified Douro reservoirs receive the drawdown of a run-of-river reach', () => {
  for (const id of [-3688751, -3688774, -18334925, -3688753, -3688749, -20269084,
    188466604, 53154472, -2520395, 47916216, 53085064]) {
    assert.equal(lakeShoreRegime({ cls: AREA.WATER, id })?.maxFreeboard, 1.5, String(id));
  }
  assert.equal(lakeShoreRegime({ cls: AREA.WATER, name: 'Albufeira da Régua' }).maxFreeboard, 1.5);
  assert.equal(lakeShoreRegime({ cls: AREA.WATER, id: -3688750, name: 'Rio Douro' }), undefined);
});
