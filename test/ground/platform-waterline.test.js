import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { AREA } from '../../shared/enums.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { coastBox, coastForTile, prepareCoast } from '../../client/ground/coast-source.js';
import { COAST_LAND, COAST_SEA } from '../../client/ground/coastline.js';
import { coastalCells, PLATFORM_KEY, PLATFORM_TOP } from '../../client/ground/platforms.js';
import { buildTerrain } from '../../client/ground/terrain.js';
import { build as buildOcean } from '../../client/ocean/build.js';
import { sampleVectorShore, vectorOccupancy, VECTOR_RANGE } from '../../client/ocean/coast-vector.js';
import { cameraRay, hitHeadland, loadHeadland, renderMeshes } from '../landscape/headland-audit.mjs';

const file = key => `data/tiles-v10/0/0/${key}.bin.gz`;
const available = key => existsSync(file(key)) ? false : 'The v10 coastal tile is unavailable';
const readTile = key => decodeTile(gunzipSync(readFileSync(file(key))));
const shelfOf = tile => buildTerrain(tile).meshes.find(mesh => mesh.key === PLATFORM_KEY);

test('coastal cell spans agree with point-to-segment distance on the native grid', () => {
  const edges = [[-41, 118, 144, 118], [120, -64, 120, 115], [400, 565, 526, 361],
    [246, 94, 290, 309], [575, 340, 540, 80]].map(([x, y, bx, by]) => {
    const length = Math.hypot(bx - x, by - y);
    return { x, y, bx, by, ux: (bx - x) / length, uy: (by - y) / length, length };
  });
  const mask = coastalCells(edges, 128, 4);
  for (let j = 0; j < 128; j++) for (let i = 0; i < 128; i++) {
    const x = (i + 0.5) * 4, y = (j + 0.5) * 4;
    const hit = edges.some(({ x: ax, y: ay, ux, uy, length }) => {
      const dx = x - ax, dy = y - ay;
      const t = Math.max(0, Math.min(length, dx * ux + dy * uy));
      return (dx - t * ux) ** 2 + (dy - t * uy) ** 2 <= VECTOR_RANGE ** 2;
    });
    assert.equal(mask[j * 128 + i], Number(hit), `${i}/${j}`);
  }
});

test('Espichel exposes cliff-foot rock and admits water across both former ramp traces', {
  skip: available('-186/-271'),
}, async t => {
  const pose = { lat: 38.41398, lon: -9.22203, h: 79, yaw: -1.05, pitch: -0.06 };
  const pixels = [[195, 483], [210, 480], [225, 477], [240, 473], [255, 469], [270, 467],
    [285, 463], [300, 462], [315, 458], [330, 455], [270, 455], [285, 453]];
  const scene = await loadHeadland(pose, 2);
  const heights = hitHeadland(scene, pixels, true, 0, (entry, candidate) => {
    // The streamed Landscape cliff job receives only the tile address,
    // landcover and live terrain mesh. Its survey uses the source shoreline.
    const { zone, level, originX, originY, size, landcover } = entry.tile;
    return renderMeshes({ ...entry, tile: { zone, level, originX, originY, size, landcover } }, candidate);
  });
  assert.ok(heights.every(hit => hit.key === 'sea'), JSON.stringify(heights));
  const { tile, extras } = scene.tiles.get('-186/-271');
  const raw = coastForTile(tile, { raw: true }).index;
  assert.strictEqual(coastForTile({ ...tile, areas: undefined }).index, raw);
  const revised = coastForTile(tile).index;
  const { shore, n, cells } = buildOcean(tile).data;
  const mesh = extras.find(mesh => mesh.key === PLATFORM_KEY);
  assert.ok(mesh?.indices.length > 1500);
  let minimum = Infinity, maximum = -Infinity, waterline = 0;
  for (let i = 1; i < mesh.positions.length; i += 3) {
    const height = mesh.positions[i];
    minimum = Math.min(minimum, height);
    maximum = Math.max(maximum, height);
    waterline += Number(height === 0);
  }
  assert.ok(minimum >= 0 && maximum <= PLATFORM_TOP && waterline > 0);
  let recovered = 0;
  for (const [px, py] of pixels) {
    const [dx, dy, dz] = cameraRay(pose, px, py), distance = -pose.h / dy;
    const east = scene.e + dx * distance, north = scene.n - dz * distance;
    const u = (east - tile.originX) / tile.size, v = (north - tile.originY) / tile.size;
    const raster = cells[(Math.floor(v * n) * n + Math.floor(u * n)) * 4];
    assert.equal(revised.side(east, north), COAST_SEA);
    assert.equal(vectorOccupancy(raster, sampleVectorShore(shore, n, u, v)), 255);
    recovered += Number(raw.side(east, north) === COAST_LAND);
  }
  assert.ok(recovered >= 8, `Recovered ${recovered} probes within the raw vector land`);
  const box = coastBox(tile.originX, tile.originY, tile.size);
  for (let i = 0; i <= 128; i++) {
    const x = box.minX + i * 4, y = box.minY + i * 4;
    for (const [east, north] of [[x, box.minY], [x, box.maxY], [box.minX, y], [box.maxX, y]]) {
      assert.equal(revised.side(east, north), raw.side(east, north), 'Shared tile edge');
    }
  }
  t.diagnostic(`12 wet probes, ${recovered} previously vector land; ${mesh.indices.length / 3} shelf triangles at ` +
    `${minimum.toFixed(3)}–${maximum.toFixed(3)} m (${waterline} datum vertices)`);
});

for (const [site, key, pier] of [
  ['Leixões', '-95/328', 108385897], ['Nazaré', '-159/-18', 588706109],
  ['Peniche', '-210/-68', 1550824095], ['Sines', '-128/-373', 103073041],
]) {
  test(`${site} retains the directed shore at its mapped breakwater or pier`, { skip: available(key) }, async () => {
    const tile = readTile(key);
    await prepareCoast(tile);
    assert.ok(tile.areas.some(area => area.cls === AREA.PIER && area.id === pier));
    const source = coastForTile(tile, { raw: true });
    assert.ok(source.precise);
    assert.strictEqual(coastForTile(tile).index, source.index);
  });
}

for (const [site, key, minimum] of [
  ['Peniche', '-215/-66', 100], ['Ericeira', '-218/-151', 650], ['Ponta da Piedade', '-93/-561', 900],
]) {
  test(`${site} retains an exposed nearshore rock shelf`, { skip: available(key) }, async t => {
    const tile = readTile(key);
    await prepareCoast(tile);
    const mesh = shelfOf(tile);
    const { array: style, itemSize } = mesh.attrs.aGroundStyle;
    let triangles = 0, area = 0;
    for (let i = 0; i < mesh.indices.length; i += 3) {
      if (style[mesh.indices[i] * itemSize] === 1) continue;
      const a = mesh.indices[i] * 3, b = mesh.indices[i + 1] * 3, c = mesh.indices[i + 2] * 3;
      const p = mesh.positions;
      const projected = ((p[b + 2] - p[a + 2]) * (p[c] - p[a]) - (p[b] - p[a]) * (p[c + 2] - p[a + 2])) / 2;
      if (Math.min(p[a + 1], p[b + 1], p[c + 1]) >= 0.1) area += projected;
      triangles++;
    }
    assert.ok(triangles >= 100 && area >= minimum, `${triangles} rock triangles, ${area} m² above 0.1 m`);
    t.diagnostic(`${triangles} rock triangles, ${area.toFixed(1)} m² above 0.1 m`);
  });
}
