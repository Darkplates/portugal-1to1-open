import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { AREA, LC } from '../../shared/enums.js';
import { decodeTile, emptyTile } from '../../shared/tilecodec.js';
import { COAST_LAND, COAST_SEA } from '../../client/ground/coastline.js';
import { coastForTile, prepareCoast } from '../../client/ground/coast-source.js';
import { erodedEdge, MAX_SEAWARD_EROSION, platformRockStyle, samplePlatformPigment } from '../../client/ground/platform-rock.js';
import { buildImplicitPlatform, coastalPlatform, LOW_COAST, PLATFORM_KEY } from '../../client/ground/platforms.js';
import { buildTerrain, terrainSampler } from '../../client/ground/terrain.js';
import { rasterGroundColors } from '../../client/ground/texture.js';
import { createCoastAtlas } from '../../client/ocean/atlas.js';
import { build as buildOcean } from '../../client/ocean/build.js';

const rectangle = (x, y, w, h) => new Float32Array([x, y, x + w, y, x + w, y + h, x, y + h]);
const platformOf = tile => buildTerrain(tile).meshes.find(mesh => mesh.key === PLATFORM_KEY);
const readTile = path => decodeTile(gunzipSync(readFileSync(path)));

function triangles(mesh) {
  return Array.from({ length: mesh.indices.length / 3 }, (_, i) => {
    const indices = mesh.indices.subarray(i * 3, i * 3 + 3);
    const points = Array.from(indices, vertex => {
      const [x, h, z] = mesh.positions.subarray(vertex * 3, vertex * 3 + 3);
      return [x, -z, h];
    });
    const centre = [0, 1].map(axis => (points[0][axis] + points[1][axis] + points[2][axis]) / 3);
    const kind = Number(mesh.attrs.aGroundStyle.array[indices[0]] === 1);
    return { points, centre, kind };
  });
}

function inspectPlatform(tile, mesh) {
  let minimum = Infinity, maximum = -Infinity, sand = 0;
  const coast = coastalPlatform(tile, tile.size);
  for (const { points, centre, kind } of triangles(mesh)) {
    if (kind) assert.equal(coast.side(...centre), COAST_LAND);
    assert.equal(coast.substrate(...centre), kind);
    sand += kind;
    for (const [x, y, height] of points) {
      const inset = value => Math.max(0.0001, Math.min(tile.size - 0.0001, value));
      if (coast.side(inset(x), inset(y)) !== COAST_LAND) {
        assert.ok(distanceToCoast(coast.edges, x, y) <= MAX_SEAWARD_EROSION + 0.02,
          `seaward overrun at ${x}/${y}`);
      }
      minimum = Math.min(minimum, height);
      maximum = Math.max(maximum, height);
    }
  }
  assert.ok(minimum >= (coast.shelfWaterline ? 0 : 0.3) - 1e-6 && maximum <= 1.5 + 1e-6);
  return { minimum, maximum, sand, count: mesh.indices.length / 3 };
}

function distanceToCoast(edges, x, y) {
  let distance = Infinity;
  for (const edge of edges) {
    const dx = x - edge.x, dy = y - edge.y;
    const t = Math.max(0, Math.min(edge.length, dx * edge.ux + dy * edge.uy));
    distance = Math.min(distance, Math.hypot(dx - t * edge.ux, dy - t * edge.uy));
  }
  return distance;
}

function shorePerimeter(tile, mesh, coast) {
  const uses = new Map();
  for (const { points } of triangles(mesh)) {
    for (let i = 0; i < 3; i++) {
      const a = points[i], b = points[(i + 1) % 3];
      const key = [a, b].map(p => p.slice(0, 2).map(value => Math.round(value * 1000)).join('/')).sort().join(':');
      const entry = uses.get(key);
      if (entry) entry.count++;
      else uses.set(key, { a, b, count: 1 });
    }
  }
  return [...uses.values()].filter(({ a, b, count }) => count === 1 &&
    ![0, 1].some(axis => a[axis] === b[axis] && (a[axis] === 0 || a[axis] === tile.size)) &&
    distanceToCoast(coast.edges, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2) <= 2.82);
}

test('a submerged V-shaped ledge follows the directed coast and keeps beach, pier and marina polygons', () => {
  const tile = emptyTile(0, 0, 0, 0);
  tile.coastlines = [[208, 512, 96, 266, 229, 0]];
  tile.terrain.heights.fill(-0.2);
  tile.areas = [
    { id: 1, cls: AREA.BEACH, rings: [rectangle(133.2, 231.7, 42, 44)] },
    { id: 2, cls: AREA.PIER, rings: [rectangle(133.2, 278.3, 38, 21)] },
    { id: 3, cls: AREA.MARINA, rings: [rectangle(194, 110, 30, 30)] },
  ];
  const mesh = platformOf(tile);
  const counts = inspectPlatform(tile, mesh);
  assert.ok(counts.count > 500 && counts.sand > 100 && counts.sand < counts.count / 2);
  for (const { points, kind } of triangles(mesh)) {
    for (const [x, y] of points) {
      assert.ok(x <= 133.2 + 1e-4 || x >= 171.2 - 1e-4 || y <= 278.3 + 1e-4 || y >= 299.3 - 1e-4);
      if (kind) assert.ok(x >= 133.2 - 1e-4 && x <= 175.2 + 1e-4 && y >= 231.7 - 1e-4 && y <= 275.7 + 1e-4);
    }
  }
  assert.equal(terrainSampler(tile)(170, 260), Math.fround(-0.2));
  assert.ok(tile.landcover.cls.every(value => value === LC.SEA));
});

class Texture {
  addLayerUpdate() {}
  dispose() {}
}
const atlasTypes = { DataTexture: Texture, DataArrayTexture: Texture, Vector2: class { set() {} } };

for (const [site, key] of [
  ['Espichel', '0/0/-186/-271'], ['Peniche', '0/0/-215/-66'], ['Arrábida', '0/0/-146/-260'],
]) {
  const file = `data/tiles-v8/${key}.bin.gz`;
  test(`${site} v8 platform is above datum and its exposed land-side samples have no marine colour or surface`, {
    skip: !existsSync(file) && 'The national coastal tile is unavailable',
  }, t => {
    const tile = readTile(file), mesh = platformOf(tile);
    const { minimum, maximum, count } = inspectPlatform(tile, mesh);
    assert.ok(count >= 500);
    const data = buildOcean(tile).data;
    assert.ok(data.shore);
    const atlas = createCoastAtlas(atlasTypes);
    t.after(() => atlas.dispose());
    atlas.set(key, { ...tile, plugins: { ocean: data } });
    atlas.update(tile.zone, tile.originX + 256, tile.originY + 256);
    const coast = coastalPlatform(tile, tile.size), sample = terrainSampler(tile);
    const n = 512, bitmap = rasterGroundColors(tile, n), side = coast.raster(n);
    let dryPixels = 0, drySurface = 0, rasterConflict = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = i + 0.5, y = j + 0.5;
      if (side[j * n + i] !== COAST_LAND || sample(x, y) > LOW_COAST || coast.substrate(x, y, false) < 0) continue;
      const k = ((n - 1 - j) * n + i) * 4;
      assert.ok(bitmap[k] >= bitmap[k + 2], `water pigment at ${x}/${y}`);
      dryPixels++;
    }
    const cells = tile.landcover.n;
    const cellSides = coast.raster(cells), size = tile.size / cells;
    for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
      const index = j * cells + i, x = (i + 0.5) * size, y = (j + 0.5) * size;
      if (cellSides[index] !== COAST_LAND || sample(x, y) > LOW_COAST || coast.substrate(x, y) < 0) continue;
      assert.equal(atlas.sample(tile.originX + x, tile.originY + y, false).wet, false, `water surface at ${x}/${y}`);
      drySurface++;
      rasterConflict += Number(tile.landcover.cls[index] === LC.SEA);
    }
    assert.ok(dryPixels > 1000 && drySurface > 60 && rasterConflict > 30);
    t.diagnostic(`${count} triangles at ${minimum.toFixed(3)}–${maximum.toFixed(3)} m; ${dryPixels} dry bitmap pixels and ` +
      `${drySurface} dry ocean samples (${rasterConflict} were baked as sea)`);
  });
}

test('missing exposed coast tiles can recover a platform while open-sea tiles remain empty', () => {
  const payload = { zone: 0, level: 0, x: -186, y: -271, sea: true };
  const mesh = buildImplicitPlatform(payload);
  assert.ok(mesh?.indices.length > 300);
  assert.ok(!buildImplicitPlatform({ ...payload, x: -220 }));
  assert.ok(!buildImplicitPlatform({ ...payload, sea: false }));
});

test('paired terrain tiles agree on the platform edge in zone coordinates', () => {
  const west = emptyTile(0, 0, -2, -2), east = emptyTile(0, 0, -1, -2);
  west.coastlines = [[-128, 200, 768, 320]];
  east.coastlines = [[-640, 200, 256, 320]];
  for (const tile of [west, east]) tile.terrain.heights.fill(-0.2);
  function edge(tile, x) {
    const values = new Map();
    const { positions } = platformOf(tile);
    for (let i = 0; i < positions.length; i += 3) {
      if (positions[i] === x) values.set(positions[i + 2], positions[i + 1]);
    }
    return [...values].sort((a, b) => a[0] - b[0]);
  }
  const line = edge(west, 512);
  assert.ok(line.length > 10);
  assert.deepEqual(line, edge(east, 0));
});

test('mapped sand and beach areas keep their sand on a reconstructed sea-level islet', () => {
  const tile = emptyTile(0, 0, 0, 0);
  tile.coastlines = [[160, 160, 240, 160, 240, 240, 160, 240, 160, 160]];
  tile.landcover.cls.fill(LC.GRASS);
  for (let j = 40; j < 60; j++) for (let i = 40; i < 50; i++) tile.landcover.cls[j * 128 + i] = LC.SAND;
  tile.areas = [
    { cls: AREA.SAND, rings: [rectangle(163, 183, 15, 20)] },
    { cls: AREA.BEACH, rings: [rectangle(218, 183, 15, 20)] },
  ];
  assert.equal(terrainSampler(tile)(181, 190), 0);
  const coast = coastalPlatform(tile, tile.size);
  assert.equal(coast.substrate(181, 190), 0);
  assert.equal(coast.substrate(170, 190), 1);
  assert.equal(coast.substrate(211, 210), 0);
  assert.equal(coast.substrate(220, 190), 1);
  const { sand } = inspectPlatform(tile, platformOf(tile));
  assert.ok(sand > 0);
  const image = rasterGroundColors(tile, 512);
  const rgb = (x, y) => [...image.subarray(4 * (x + (511 - y) * 512), 4 * (x + (511 - y) * 512) + 3)];
  assert.ok(rgb(181, 190).every((component, i) => Math.abs(component - rgb(211, 210)[i]) <= 5));
  assert.ok(rgb(221, 190)[0] > rgb(181, 190)[0] + 30);
  assert.ok(rgb(171, 190)[0] > rgb(181, 190)[0] + 30);
});

test('Espichel shore gains turn, colour variation, algae and tide pools', {
  skip: !existsSync('data/tiles-v8/0/0/-186/-271.bin.gz') && 'The national coastal tile is unavailable',
}, async t => {
  const tile = readTile('data/tiles-v8/0/0/-186/-271.bin.gz');
  await prepareCoast(tile);
  const mesh = platformOf(tile), coast = coastalPlatform(tile, tile.size);
  const style = platformRockStyle(tile, tile.size);
  const rocks = triangles(mesh).filter(({ kind }) => kind === 0);
  assert.ok(rocks.length > 500);
  const pigments = rocks.map(({ centre: [x, y], points }) =>
    samplePlatformPigment(tile.originX + x, tile.originY + y, points.reduce((h, p) => h + p[2] / 3, 0), style));
  const red = pigments.map(({ color }) => color[0]);
  const mean = red.reduce((sum, value) => sum + value, 0) / red.length;
  const deviation = Math.sqrt(red.reduce((sum, value) => sum + (value - mean) ** 2, 0) / red.length);
  const pools = pigments.filter(pigment => pigment.pools > 0.12).length;
  const algae = pigments.filter(pigment => pigment.algae > 0.12).length;
  assert.ok(deviation > 0.04 && pools > 0 && algae > 0);
  const edges = coast.edges.filter(edge => edge.length >= 5 &&
    [edge.x, edge.y, edge.bx, edge.by].every(value => value >= 0 && value <= tile.size));
  assert.ok(edges.length > 0);
  let max = 0, turn = 0, maxRecession = 0;
  for (const edge of edges) {
    const { points, offsets } = erodedEdge(edge, tile.originX, tile.originY);
    maxRecession = Math.max(maxRecession, ...offsets);
    for (let i = 1; i < points.length; i++) {
      const [x, y] = points[i - 1], [ex, ny] = points[i];
      max = Math.max(max, Math.hypot(ex - x, ny - y));
      if (i < points.length - 1) {
        const [bx, by] = points[i + 1];
        turn += Math.abs(Math.atan2((ex - x) * (by - ny) - (ny - y) * (bx - ex),
          (ex - x) * (bx - ex) + (ny - y) * (by - ny)));
      }
    }
  }
  assert.ok(max < 15 && turn / edges.length > 0.14 && maxRecession >= 1);
  inspectPlatform(tile, mesh);
  const perimeter = shorePerimeter(tile, mesh, coast);
  const maxMeshEdge = Math.max(...perimeter.map(({ a, b }) => Math.hypot(a[0] - b[0], a[1] - b[1])));
  assert.ok(perimeter.length > 30 && maxMeshEdge < 15);
  t.diagnostic(`${coastForTile(tile)?.precise ? 'Precise' : 'Fallback'} coast, ${rocks.length} rock triangles, ` +
    `red standard deviation ${deviation.toFixed(3)}, ${algae} algae and ${pools} pool samples, ` +
    `longest worn segment ${max.toFixed(2)} m, ${(turn / edges.length).toFixed(2)} rad of turn per source edge, ` +
    `maximum recession ${maxRecession.toFixed(2)} m, longest exposed mesh edge ${maxMeshEdge.toFixed(2)} m`);
});

test('Piedade restores rocky low terrain below the needle and keeps mapped sand nearby', {
  skip: !existsSync('data/tiles-v8/0/0/-93/-561.bin.gz') && 'The national coastal tile is unavailable',
}, async t => {
  const tile = readTile('data/tiles-v8/0/0/-93/-561.bin.gz');
  await prepareCoast(tile);
  const mesh = platformOf(tile);
  const { count, sand } = inspectPlatform(tile, mesh);
  assert.ok(count - sand > 100 && sand > 0);
  t.diagnostic(`${count - sand} rock and ${sand} mapped beach triangles`);
});

test('Piedade has no green terrain in the first 30 m seaward of its rock coast', {
  skip: !existsSync('data/tiles-v8/0/0/-93/-561.bin.gz') && 'The national coastal tile is unavailable',
}, async t => {
  let tested = 0, detached = 0;
  for (const y of [-562, -561, -560]) {
    const tile = readTile(`data/tiles-v8/0/0/-93/${y}.bin.gz`);
    await prepareCoast(tile);
    const terrain = buildTerrain(tile).meshes[0];
    const paint = rasterGroundColors(tile, 512), coast = coastalPlatform(tile, tile.size);
    for (let i = 0; i < terrain.indices.length; i += 3) {
      let x = 0, y = 0, h = 0, upper = true;
      for (let j = i; j < i + 3; j++) {
        const k = terrain.indices[j] * 3;
        x += terrain.positions[k] / 3;
        h += terrain.positions[k + 1] / 3;
        y -= terrain.positions[k + 2] / 3;
        upper &&= terrain.normals[k + 1] > 0;
      }
      if (!upper || h < 0 || h > 1.5 || coast.side(x, y) !== COAST_SEA || coast.substrate(x, y) !== 0 ||
          distanceToCoast(coast.edges, x, y) > 30) continue;
      const k = 4 * (Math.floor(x) + (511 - Math.floor(y)) * 512);
      assert.ok(paint[k] >= paint[k + 1] || paint[k + 2] >= paint[k + 1], `grass at ${tile.y}/${x}/${y}`);
      tested++;
    }
    if (y === -561) {
      // The east stack is a mapped rock polygon offshore from the directed coast.
      assert.equal(coast.side(165, 76), COAST_SEA);
      assert.ok(distanceToCoast(coast.edges, 165, 76) > 30);
      assert.ok(coast.rockPad(165, 76, terrainSampler(tile)(165, 76), false));
      detached++;
    }
  }
  assert.ok(tested > 100 && detached === 1);
  t.diagnostic(`${tested} seaward ground triangle centres and ${detached} detached rock control`);
});

test('coast correction is compatible with every v5–v8 bake at Cabo Espichel', t => {
  for (let version = 5; version <= 8; version++) {
    const path = `data/tiles-v${version}/0/0/-186/-271.bin.gz`;
    if (!existsSync(path)) { t.diagnostic(`v${version} tile unavailable`); continue; }
    const tile = readTile(path);
    assert.ok(platformOf(tile)?.indices.length >= 1500);
    assert.ok(buildOcean(tile).data.shore);
  }
});

for (const x of [-171, -172]) {
  const path = `data/tiles-v7/0/0/${x}/-208.bin.gz`;
  test(`Tagus L0 ${x}/-208 skips platform preparation inside the sheltered estuary`, {
    skip: !existsSync(path) && 'The v7 waterfront tile is unavailable',
  }, () => {
    const tile = readTile(path);
    assert.ok(tile.landcover.cls.includes(LC.SEA));
    assert.equal(coastalPlatform(tile, tile.size), undefined);
    assert.equal(platformOf(tile), undefined);
  });
}
