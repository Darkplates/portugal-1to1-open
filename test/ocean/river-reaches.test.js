import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { AREA, ROAD } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { build } from '../../client/ocean/build.js';
import { RIVER_REACHES, riverPlanes, riverReachForView, sampleRiverLine } from '../../client/ocean/river-reaches.js';

test('urban water is reach-local, including the Douro-to-Atlantic and Tagus-to-estuary handoffs', () => {
  const places = [[41.1398, -8.6130], [41.1620, -7.7880], [40.2070, -8.4290], [39.2388, -8.6717]];
  for (const [i, [lat, lon]] of places.entries()) {
    const [e, n] = project(0, lon, lat);
    assert.equal(riverReachForView(0, e, n), RIVER_REACHES[i]);
    assert.equal(riverReachForView(1, e, n), null);
  }
  for (const [lat, lon] of [[41.1490, -8.6760], [38.6905, -9.2125], [41.1906, -7.5466]]) {
    assert.equal(riverReachForView(0, ...project(0, lon, lat)), null);
  }
  const ribeira = sampleRiverLine(RIVER_REACHES[0].line, ...project(0, -8.6130, 41.1398));
  assert.ok(ribeira.east < -0.95);
  assert.ok(Math.abs(Math.hypot(ribeira.east, ribeira.north) - 1) < 1e-12);
});

for (const reach of RIVER_REACHES) test(`${reach.name} follows the downstream order of its v7 river line`, t => {
  if (!existsSync('data/tiles-v7/manifest.json')) return t.skip('No v7 national bake');
  const segment = Math.floor((reach.line.length - 1) / 2);
  const [a, b] = reach.line.slice(segment, segment + 2);
  const [e, n] = a.map((value, i) => (value + b[i]) / 2);
  const [x, y] = tileOf(0, e, n);
  let closest, waterTiles = 0;
  for (let i = x - 1; i <= x + 1; i++) for (let j = y - 1; j <= y + 1; j++) {
    const path = `data/tiles-v7/0/0/${i}/${j}.bin.gz`;
    if (!existsSync(path)) continue;
    const tile = decodeTile(gunzipSync(readFileSync(path)));
    const water = tile.areas.find(area => area.cls === AREA.WATER && area.id === reach.area);
    if (water && !reach.tidal) {
      waterTiles++;
      assert.equal(build(tile).data.riverPlanes[reach.name], reach.name === 'Regua' ? Math.fround(45.20) : water.z);
    }
    for (const line of tile.roads.filter(road => road.cls === ROAD.RIVER && road.id === reach.way)) {
      const points = [];
      for (let p = 0; p < line.pts.length; p += 2) {
        points.push([tile.originX + line.pts[p], tile.originY + line.pts[p + 1]]);
      }
      const sample = sampleRiverLine(points, e, n);
      if (sample && (!closest || sample.distance < closest.distance)) closest = sample;
    }
  }
  assert.ok(closest && closest.distance < 65, 'simplified centreline should stay within the channel');
  const flow = sampleRiverLine(reach.line, e, n);
  const alignment = flow.east * closest.east + flow.north * closest.north;
  assert.ok(alignment > 0.8, `downstream tangent alignment ${alignment}`);
  if (!reach.tidal) assert.ok(waterTiles > 0, 'capture level comes from the matching baked water area');
});

test('planar levels ignore pools, invalid heights, coarse tiles and other zones', () => {
  const [reach] = RIVER_REACHES.filter(candidate => !candidate.tidal);
  const area = { id: reach.area, cls: AREA.WATER, z: 46.25 };
  const tile = { zone: 0, level: 0, areas: [area, { ...area, cls: AREA.SWIMMING_POOL, z: 1 }] };
  assert.deepEqual(riverPlanes(tile), { [reach.name]: area.z });
  assert.equal(riverPlanes({ ...tile, level: 1 }), undefined);
  assert.equal(riverPlanes({ ...tile, zone: 2 }), undefined);
  assert.equal(riverPlanes({ ...tile, areas: [{ ...area, z: NaN }] }), undefined);
});
