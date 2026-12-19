import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { ARCH, AREA, BF, MAT, PT, RF, ROAD, ROOF, STYLE } from '../../shared/enums.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { ROOF_SURFACE } from '../../client/buildings/appearance.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { canopySupportPlanner } from '../../client/buildings/canopy-supports.js';
import { cleanRing, containsPoint } from '../../client/buildings/polygon.js';
import { terrainSampler } from '../../client/ground/terrain.js';

const rectangle = (x, y, w, d) => Float32Array.of(x, y, x + w, y, x + w, y + d, x, y + d);
const canopy = (ring, extra = {}) => ({
  id: 21, ring, holes: [], archetype: ARCH.ROOF_ONLY, roofShape: ROOF.FLAT, material: MAT.AUTO,
  style: STYLE.ALGARVE, flags: 0, roofDirection: -1, height: 5.2, roofHeight: 0, levels: 1,
  baseZ: 1, groundZ: 1, minHeight: 4.98, facadeColor: -1, roofColor: -1, seed: 11, ...extra,
});
const tileAt = (x = -2, height = 0, buildings = []) => ({
  zone: 0, level: 0, x, y: -3, size: 512, originX: x * 512, originY: -1536, buildings,
  roads: [], points: [], areas: [], terrain: { n: 2, heights: Float32Array.of(height, height + 1, height + 2, height + 3) },
});
const underside = building => building.groundZ + building.minHeight;
const plan = (tile, building, neighbours = []) => canopySupportPlanner(tile, neighbours)(building,
  cleanRing(building.ring), building.holes.map(hole => cleanRing(hole, true)), underside(building));

function verifyCorners(posts, ring) {
  for (const [x, y] of cleanRing(ring)) {
    assert.ok(posts.some(post => Math.hypot(post.x - x, post.y - y) < .75), `Missing corner at (${x}, ${y})`);
  }
}

test('flat and pitched canopy batches preserve the soffit and add grounded geometry at every corner', () => {
  for (const roofShape of [ROOF.FLAT, ROOF.HIPPED]) {
    const pitched = roofShape === ROOF.HIPPED;
    const building = canopy(rectangle(20, 20, 17, 7), pitched ? { roofShape, height: 7.2, roofHeight: 2 } : {});
    const tile = tileAt(-2, 0, [building]);
    const sampler = terrainSampler(tile);
    const posts = plan(tile, building);
    verifyCorners(posts, building.ring);
    assert.deepEqual(posts, plan(tile, building));
    for (const detail of [0, 1, 2]) {
      const roofs = buildBuildings(tile, { detail, infillPlan: [] });
      const roof = roofs.find(mesh => mesh.key.startsWith('bld.roof.'));
      const noPosts = buildBuildings({ ...tile, level: 1 }, { detail, infillPlan: [] });
      assert.deepEqual(roofs.map(mesh => mesh.key), noPosts.map(mesh => mesh.key));
      const originalRoof = noPosts.find(mesh => mesh.key === roof.key);
      assert.deepEqual(roof.positions.slice(0, originalRoof.positions.length), originalRoof.positions);
      assert.deepEqual(roof.indices.slice(0, originalRoof.indices.length), originalRoof.indices);
      assert.equal(roof.indices.length - originalRoof.indices.length, posts.length * 24);
      assert.ok(originalRoof.positions.some((value, i) => i % 3 === 1 && Math.abs(value - underside(building)) < .001));
      for (const [i, post] of posts.entries()) {
        const offset = originalRoof.positions.length + i * 48;
        const coords = roof.positions.slice(offset, offset + 48);
        const heights = coords.filter((_, n) => n % 3 === 1);
        assert.ok(Math.abs(Math.min(...heights) - sampler(post.x, post.y)) < .0001);
        assert.ok(Math.abs(Math.max(...heights) - underside(building)) < .0001);
        if (pitched && detail > 0) {
          assert.ok(roof.attrs.aRoofDetail.array.subarray(offset / 3, offset / 3 + 16)
            .every(value => value === ROOF_SURFACE.stack));
        }
      }
    }
  }
});

test('same-frame and neighbouring walls, carriageways and road areas leave room for traffic', () => {
  const building = canopy(rectangle(505, 100, 19, 9));
  const tile = tileAt(-2, 0, [building]);
  const neighbour = tileAt(-1, 2);
  const wall = { ...building, id: 1, ring: rectangle(492, 99, 12.7, 11), archetype: ARCH.DETACHED_HOUSE,
    height: 8, minHeight: 0 };
  tile.buildings.push(wall);
  neighbour.roads.push({ cls: ROAD.SERVICE, width: 3, pts: Float32Array.of(9, 97, 9, 104) },
    { cls: ROAD.SERVICE, flags: RF.TUNNEL, width: 15, pts: Float32Array.of(5, 107, 30, 107) });
  tile.areas.push({ cls: AREA.ROAD_AREA, rings: [rectangle(508, 107, 6, 4)] });
  const posts = plan(tile, building, [tile, neighbour]);
  assert.ok(posts.length > 0);
  assert.ok(posts.every(({ x, y, width }) => x > 505.75 &&
    (y > 104 + 1.5 + width * Math.SQRT1_2 || Math.abs(x - 521) > 1.5 + width * Math.SQRT1_2) &&
    (x < 508 || x > 514 || y < 107)));
  const crossTile = posts.filter(post => post.x > 512);
  assert.ok(crossTile.length > 0);
  for (const post of crossTile) assert.equal(post.base, terrainSampler(neighbour)(post.x - 512, post.y));
});

test('a roof part carried by a parent skips posts while an isolated part retains them', () => {
  const building = canopy(rectangle(30, 30, 8, 6), { flags: BF.PART });
  const parent = { ...building, id: 1, ring: rectangle(28, 28, 12, 12), archetype: ARCH.DETACHED_HOUSE,
    height: 8, minHeight: 0, flags: 0 };
  assert.deepEqual(plan(tileAt(-2, 0, [building, parent]), building), []);
  verifyCorners(plan(tileAt(-2, 0, [building]), building), building.ring);
});

test('span, holes and support type control the post layout', () => {
  const tile = tileAt();
  const long = canopy(rectangle(30, 30, 35, 7), { tags: { building: 'carport' } });
  const shortSpan = plan(tile, long);
  assert.ok(shortSpan.length > 4 && shortSpan.every(({ x, y, width }) => width >= .10 && width <= .15 &&
    (x < 30.5 || x > 64.5 || y < 30.5 || y > 36.5)));
  const broad = canopy(rectangle(30, 30, 32, 32));
  tile.points.push({ kind: PT.FUEL, x: 45, y: 45 });
  const petrol = plan(tile, broad);
  assert.ok(petrol.every(post => post.width >= .3 && post.width <= .45));
  assert.equal(petrol.filter(({ x, y }) => x > 31 && x < 61 && y > 31 && y < 61).length, 9);
  const hole = rectangle(38, 38, 16, 16);
  assert.ok(plan(tile, { ...broad, holes: [hole] }).every(post => !containsPoint(cleanRing(hole), post.x, post.y)));
  const clay = { ...long, tags: { building: 'roof', 'roof:material': 'roof_tiles' } };
  assert.ok(plan(tile, clay).every(post => post.width >= .30 && post.width <= .45));
});

test('elongated decks run medial rows between four corner supports', () => {
  for (const [width, rows] of [[10, [5]], [22, [5.5, 16.5]]]) {
    const tile = tileAt();
    // Rotate away from the tile axes so the long run comes from the footprint.
    const cos = .8, sin = .6;
    const ring = Float32Array.from([[0, 0], [88, 0], [88, width], [0, width]].flatMap(([u, v]) =>
      [80 + u * cos - v * sin, 80 + u * sin + v * cos]));
    const building = canopy(ring);
    const posts = plan(tile, building);
    verifyCorners(posts, ring);
    const interior = posts.map(({ x, y }) => [(x - 80) * cos + (y - 80) * sin, (y - 80) * cos - (x - 80) * sin])
      .filter(([u]) => u > 1 && u < 87);
    assert.equal(posts.length, interior.length + 4);
    assert.equal(interior.length, 8 * rows.length);
    assert.ok(interior.every(([, v]) => rows.some(row => Math.abs(row - v) < .001)));
    for (const row of rows) {
      const positions = interior.filter(([, v]) => Math.abs(row - v) < .001).map(([u]) => u).sort((a, b) => a - b);
      assert.ok(positions.slice(1).every((u, i) => u - positions[i] >= 8 && u - positions[i] <= 12));
    }
  }
});

test('large irregular decks reserve corners and cap columns by net deck area', () => {
  const outer = rectangle(30, 30, 110, 80);
  const holes = Array.from({ length: 7 }, (_, i) => rectangle(34, 35 + 10 * i, 102, 8));
  const building = canopy(outer, { holes, material: MAT.STONE });
  const tile = tileAt(-2, 0, [building]);
  const posts = plan(tile, building);
  const cap = Math.ceil((110 * 80 - 7 * 102 * 8) / 60);
  verifyCorners(posts, outer);
  assert.equal(posts.length, cap);
  assert.ok(posts.every(post => post.width >= .24 && post.width <= .36));
  for (const hole of holes) assert.ok(posts.every(({ x, y }) => !containsPoint(cleanRing(hole), x, y)));
});

const albufeira = new URL('../../data/tiles-v10/0/0/-21/-560.bin.gz', import.meta.url);
test('the v10 Cais Herculano hip roof has grounded posts in its existing material batch',
  { skip: !existsSync(albufeira) && 'v10 Albufeira tile unavailable' }, () => {
    const tile = decodeTile(gunzipSync(readFileSync(albufeira)));
    const building = tile.buildings.find(b => b.id === 174487794);
    assert.equal(building.archetype, ARCH.ROOF_ONLY);
    assert.equal(building.roofShape, ROOF.HIPPED);
    const posts = plan(tile, building);
    assert.equal(posts.length, 16);
    verifyCorners(posts, building.ring);
    const ranges = [];
    const meshes = buildBuildings(tile, { detail: 1, infillPlan: [], onGeometry(b, key, start, end) {
      if (b.id === building.id && key === 'bld.roof.tile') ranges.push([start, end]);
    } });
    assert.equal(ranges.length, 1);
    const [, end] = ranges[0];
    const roof = meshes.find(mesh => mesh.key === 'bld.roof.tile');
    const vertices = new Set(roof.indices.slice(end - posts.length * 24, end));
    assert.equal(vertices.size, posts.length * 16);
    for (const vertex of vertices) assert.equal(roof.attrs.aRoofDetail.array[vertex], ROOF_SURFACE.stack);
  });
