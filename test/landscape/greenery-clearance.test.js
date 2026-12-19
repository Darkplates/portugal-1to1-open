import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { AREA, LC, ROAD } from '../../shared/enums.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { groundSurface, frontageCoverage } from '../../client/ground/ground-surface.js';
import { build } from '../../client/landscape/build.js';
import { BIOME, COVER } from '../../client/landscape/biomes.js';
import { GREENERY_CLEARANCE, HARD_COVER, hardMeshQuery } from '../../client/landscape/greenery-clearance.js';
import { greeneryFeatures, greeneryTile, planGreenery, PLANT as P } from '../../client/landscape/greenery.js';
import { greeneryGroundEntry, groundFixture } from './greenery-ground-fixture.mjs';
import { gardenSurface } from '../../client/landscape/rural-gardens.js';

const JUNE = 171 / 365;
const rectangle = (x, y, u, v) => Float32Array.of(x, y, u, y, u, v, x, v);

test('the half-metre clear strip protects a hard mesh edge and the inner edge of a paved polygon hole', () => {
  const mesh = { key: 'gnd.platform', positions: Float32Array.of(20, 1, -60, 110, 1, -60, 110, 1, -78, 20, 1, -78),
    indices: Uint16Array.of(0, 1, 2, 0, 2, 3) };
  const query = hardMeshQuery([mesh], 128);
  assert.ok(query(64, 59.51, GREENERY_CLEARANCE));
  assert.ok(!query(64, 59.49, GREENERY_CLEARANCE));
  const eye = { zone: 0, e: 64, n: 64, h: 13.85 };
  const terrain = { n: 2, heights: Float32Array.of(12, 12, 12, 12) };
  const rings = [rectangle(41, 28, 94, 59), rectangle(54, 35, 83, 55)];
  const features = greeneryFeatures({ zone: 0, areas: [{ cls: AREA.PLAZA, rings }] });
  const tile = greeneryTile({ zone: 0, level: 0, size: 128, originX: 0, originY: 0, side: 1, biome: BIOME.DEFAULT,
    greenery: features, mask: Uint8Array.of(LC.GRASS, COVER.GRASS, 0, 0) }, { terrain, meshes: [mesh] });
  assert.ok(tile.hardNear(54.49, 45, GREENERY_CLEARANCE));
  assert.ok(!tile.hardNear(54.51, 45, GREENERY_CLEARANCE));
  const chosen = planGreenery([tile], eye, 'high', JUNE).flat();
  assert.ok(chosen.some(p => p.e > 55 && p.e < 82 && p.n > 36 && p.n < 54));
  assert.ok(chosen.every(p => !query(p.e, p.n, GREENERY_CLEARANCE)));
});

test('a pavement in the neighbouring tile reserves clear space across the seam', () => {
  const terrain = { n: 2, heights: Float32Array.of(12, 12, 12, 12) };
  const grass = { zone: 0, level: 0, size: 128, originX: 0, originY: 0, side: 1, biome: BIOME.DEFAULT,
    mask: Uint8Array.of(LC.GRASS, COVER.GRASS, 0, 0) };
  const paved = [{ cls: AREA.FOOTWAY_AREA, rings: [rectangle(0, 0, 7, 128)] }];
  const west = greeneryTile(grass, { terrain });
  const east = greeneryTile({ ...grass, originX: 128, greenery: greeneryFeatures({ zone: 0, areas: paved }) }, { terrain });
  const eye = { zone: 0, e: 125, n: 64, h: 13.85 };
  const after = planGreenery([west, east], eye, 'high', JUNE).flat();
  assert.ok(after.some(p => p.e > 120 && p.e < 127));
  assert.ok(after.some(p => p.e > 136));
  assert.ok(after.every(p => p.e < 127.5 || p.e > 135.5));
  const pending = planGreenery([west], eye, 'high', JUNE).flat();
  assert.ok(pending.every(p => p.e < 127.5));
});

for (const [name, lat, lon, expected] of [
  ['Três Castelos, Portimão', 37.13, -8.54, 'paved'],
  ['Lisbon Baixa', 38.7092, -9.1376, 'paved'],
  ['Cascais beach', 38.6989, -9.4177, 'sand'],
]) {
  const zone = zoneForLonLat(lon, lat), [e, n] = project(zone, lon, lat);
  const files = [];
  for (let a = Math.floor((e - 70) / 512); a <= Math.floor((e + 70) / 512); a++) {
    for (let b = Math.floor((n - 70) / 512); b <= Math.floor((n + 70) / 512); b++) {
      files.push('data/tiles-v10/' + zone + '/0/' + a + '/' + b + '.bin.gz');
    }
  }
  test(name + ' excludes tufts on real Ground paving and sand masks and within half a metre', {
    skip: !files.every(existsSync) && 'v10 fixture unavailable',
  }, t => {
    const fixtures = files.map(file => {
      const raw = decodeTile(gunzipSync(readFileSync(file)));
      const entry = greeneryGroundEntry(raw, build(raw).data);
      const surface = groundSurface(raw, true);
      const mesh = hardMeshQuery(groundFixture(raw).meshes, raw.size);
      return { raw, entry, surface, mesh };
    });
    function fixture(u, v) {
      return fixtures.find(({ raw }) => u >= raw.originX && v >= raw.originY &&
        u < raw.originX + raw.size && v < raw.originY + raw.size);
    }
    const centre = fixture(e, n).entry;
    assert.ok(centre);
    const eye = { zone, e, n, h: centre.sample(e - centre.originX, n - centre.originY) + 1.85 };
    const entries = fixtures.map(f => f.entry).filter(Boolean);
    let sampleCount = 0, sandCount = 0, pavingCount = 0;
    for (let u = -45; u <= 45; u += 2) for (let v = -45; v <= 45; v += 2) {
      const f = fixture(e + u, n + v);
      if (!f?.entry) continue;
      const x = e + u - f.raw.originX, y = n + v - f.raw.originY;
      const { cover, surface } = f.surface;
      const value = cover.cls[Math.floor(y * cover.n / f.raw.size) * cover.n + Math.floor(x * cover.n / f.raw.size)];
      const paved = value === LC.PLAZA || value === LC.ROAD_SURFACE || surface?.paving &&
        frontageCoverage(surface.paving, x, y, f.raw.size) >= .5;
      if (value === LC.SAND || paved) {
        sampleCount++;
        if (value === LC.SAND) sandCount++;
        if (paved) pavingCount++;
        assert.ok(f.entry.hardNear(x, y, 0));
      }
    }
    assert.ok((expected === 'sand' ? sandCount : pavingCount) >= 20, 'exercise the actual ' + expected + ' mask');
    const before = planGreenery(entries, eye, 'high', JUNE, { clearance: false, urban: false }).flat();
    const after = planGreenery(entries, eye, 'high', JUNE).flat();
    const offendingBefore = before.filter(p => {
      const f = fixture(p.e, p.n);
      return f.entry.hardNear(p.e - f.raw.originX, p.n - f.raw.originY, GREENERY_CLEARANCE);
    });
    assert.ok(offendingBefore.length > 0, 'the old planner emits plants at excluded sites');
    for (const p of after) {
      for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 4) {
        const u = p.e + GREENERY_CLEARANCE * Math.cos(angle), v = p.n + GREENERY_CLEARANCE * Math.sin(angle);
        const f = fixture(u, v);
        if (!f) continue;
        const x = u - f.raw.originX, y = v - f.raw.originY;
        const { cover, surface } = f.surface;
        assert.ok(!HARD_COVER.has(cover.cls[Math.floor(y * cover.n / f.raw.size) * cover.n + Math.floor(x * cover.n / f.raw.size)]));
        assert.ok(!surface?.paving || frontageCoverage(surface.paving, x, y, f.raw.size) < .5);
        assert.ok(!f.mesh(x, y, 0));
      }
    }
    if (expected === 'sand') assert.ok(after.length > 100, 'nearby natural vegetation survives');
    t.diagnostic(sampleCount + ' hard mask probes, ' + offendingBefore.length + ' excluded old roots, ' + after.length + ' safe roots');
  });
}

test('clipped hedges stay beside mapped paths, shrub species respond to region and roses stay in mapped beds', () => {
  const terrain = { n: 2, heights: Float32Array.of(12, 12, 12, 12) };
  const bed = rectangle(45, 70, 55, 80);
  const road = { cls: ROAD.FOOTWAY, width: 1.5, pts: [10, 64, 120, 64] };
  const areas = [{ cls: AREA.PARK, rings: [rectangle(6, 12, 122, 114)] }, { id: 1303727349, cls: AREA.GRASS, rings: [bed] }];
  const eye = { e: 64, n: 62, h: 13.85 };
  for (const [zone, biome, species] of [[0, BIOME.ALGARVE, P.OLEANDER], [0, BIOME.MINHO, P.HYDRANGEA], [4, BIOME.AZORES, P.HYDRANGEA]]) {
    const tile = greeneryTile({ level: 0, zone, size: 128, originX: 0, originY: 0, side: 1, biome,
      mask: Uint8Array.of(LC.PARK, COVER.GRASS, 0, 0), greenery: greeneryFeatures({ zone, areas, roads: [road] }) }, { terrain });
    const plan = planGreenery([tile], { ...eye, zone }, 'high', JUNE);
    assert.ok(plan[8].length > 8 && plan[8].every(p => p.kind === P.CLIPPED_HEDGE && p.height < .60));
    assert.ok(plan[9].some(p => p.kind === species));
    assert.ok(plan[8].every(p => Math.abs(p.n - 64) > .75 + GREENERY_CLEARANCE));
    const roses = plan[9].filter(p => p.kind === P.ROSE);
    if (zone === 0) assert.ok(roses.length > 0 && roses.every(p => p.e > 45 && p.e < 55 && p.n > 70 && p.n < 80));
    else assert.equal(roses.length, 0);
  }
  const roseGarden = { id: 1297416871, cls: AREA.GARDEN, rings: [rectangle(38, 40, 88, 85)] };
  const zone = 4;
  const azores = greeneryTile({ zone, level: 0, size: 128, originX: 0, originY: 0, side: 1, biome: BIOME.AZORES,
    mask: Uint8Array.of(LC.PARK, COVER.GRASS, 0, 0), greenery: greeneryFeatures({ zone, areas: [roseGarden] }) }, { terrain });
  const atRoseGarden = planGreenery([azores], { ...eye, zone }, 'high', JUNE);
  assert.ok(atRoseGarden[0].some(p => p.e > 38 && p.e < 88 && p.n > 40 && p.n < 85));
  assert.ok(atRoseGarden[9].some(p => p.kind === P.ROSE));
  assert.equal(gardenSurface([azores], { ...eye, zone }).length, 0);
});

