import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { ARCH, BF, STYLE } from '../../shared/enums.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { resolveStructure } from '../../client/buildings/structure-height.js';
import { audit, neighbourhood } from '../../client/buildings/tools/height-outliers.mjs';

const tavira = { id: 476288373, height: 100, levels: 29, archetype: ARCH.TOWER, style: STYLE.ALGARVE };

test('PTT1 water tower retains its source type without mutating decoded data', () => {
  const b = resolveStructure(Object.freeze(tavira));
  assert.equal(b.structureKind, 'water_tower');
  assert.equal(b.archetype, ARCH.TOWER);
  assert.equal(b.levels, 1);
  assert.equal(b.height, 28);
  assert.equal(tavira.height, 100);
});

const path = 'data/tiles-v10/0/0/83/-552.bin.gz';
test('Tavira has a plain shaft without window rows or distant night lights',
  { skip: !existsSync(path) && 'v10 Tavira tile unavailable' }, () => {
    const tile = decodeTile(gunzipSync(readFileSync(path)));
    tile.buildings = tile.buildings.filter(b => b.id === tavira.id);
    assert.equal(tile.buildings.length, 1);
    const [source] = tile.buildings;
    for (const detail of [0, 1, 2]) {
      const meshes = buildBuildings(tile, { detail, infillPlan: [] });
      assert.deepEqual(meshes.map(m => m.key), ['bld.roof.flat']);
      const ys = meshes[0].positions.filter((v, i) => i % 3 === 1);
      assert.ok(Math.abs(Math.max(...ys) - source.groundZ - 28) < .001);
      assert.ok(meshes[0].positions.every(Number.isFinite));
    }
  });

test('source dimensions, type defaults and high-rise exceptions', () => {
  const tagged = (man_made, height) => resolveStructure({ tags: { man_made, height }, height: 12 });
  assert.equal(tagged('water_tower', '100 ft').height, 30.48);
  assert.equal(tagged('water_tower', '310 dm').height, 31);
  assert.equal(tagged('water_tower', 'bad').height, 28);
  assert.equal(tagged('tower').height, 15);
  assert.equal(tagged('chimney', '234').height, 234);
  assert.equal(tagged('chimney').archetype, ARCH.TOWER);
  const tall = { levels: 32, height: 110, tags: { 'building:levels': '32' }, style: STYLE.PORTO_MODERN };
  assert.equal(resolveStructure(tall), tall);
  assert.equal(resolveStructure({ ...tall, style: STYLE.ALGARVE }).levels, 25);
  assert.equal(resolveStructure({ ...tall, style: STYLE.ALGARVE, tags: { height: '110' } }).height, 110);
  assert.equal(resolveStructure({ id: -19135703, height: 145, flags: BF.LANDMARK }).height, 145);
  assert.equal(resolveStructure({ id: 240817325, height: 110 }).height, 110);
});

test('250 m radius includes the boundary, excludes self and uses nearest-rank p90', () => {
  const a = { e: 0, n: 0, height: 80 };
  assert.deepEqual(neighbourhood(a, [[a, { e: 150, n: 200, height: 14 },
    { e: -250, n: 0, height: 6 }, { e: 251, n: 0, height: 30 }]]), { count: 2, median: 10, p90: 14 });
});

test('audit crosses negative tile seams, isolates zones and distinguishes caps from local anomalies', () => {
  const row = (id, x, h, arch = ARCH.GENERIC) => [id, x, 0, h, 1, arch, 0, STYLE.ALGARVE, ''];
  const { totals, outliers } = audit([
    { zone: 0, x: -1, rows: [row(1, -1, 90)] },
    { zone: 0, x: 0, rows: [row(2, 1, 8), row(3, 500, 60, ARCH.CHURCH)] },
    { zone: 0, x: 1, rows: [row(4, 514, 10)] },
    { zone: 1, x: 0, rows: [row(5, 1, 140)] },
  ]);
  assert.deepEqual(outliers.map(r => r[1]), [1]);
  assert.equal(totals.allowed, 1);
  assert.equal(totals.isolated, 1);
  assert.equal(totals.aboveCap, 2);
});

test('a contradictory low-rise floor count takes precedence over an implausible height', () => {
  const b = resolveStructure({ id: 666480551, height: 150, levels: 2, archetype: ARCH.TOWER });
  assert.equal(b.height, 7);
  assert.equal(b.levels, 2);
  assert.equal(b.archetype, ARCH.DETACHED_HOUSE);
});

const solmarPath = 'data/tiles-v10/4/0/-46/41.bin.gz';
test('the Solmar apartment conflict is resolved from the two independent tags', () => {
  const b = resolveStructure({ id: 631321388, height: 137, levels: 21, archetype: ARCH.TOWER });
  assert.equal(b.height, 67.8);
  assert.equal(b.levels, 21);
  assert.equal(b.structureKind, undefined);
});

test('the decoded Solmar roof and apartment facade end at the corrected elevation',
  { skip: !existsSync(solmarPath) && 'v10 Ponta Delgada tile unavailable' }, () => {
    const tile = decodeTile(gunzipSync(readFileSync(solmarPath)));
    tile.buildings = tile.buildings.filter(b => b.id === 631321388);
    const [source] = tile.buildings;
    assert.ok(source.height > 136);
    for (const detail of [0, 1, 2]) {
      const meshes = buildBuildings(tile, { detail, infillPlan: [] });
      assert.ok(meshes.some(m => m.key.startsWith('bld.facade')));
      for (const mesh of meshes.filter(m => m.key.startsWith('bld.facade') || m.key === 'bld.roof.flat')) {
        const ys = mesh.positions.filter((v, i) => i % 3 === 1);
        assert.ok(Math.abs(Math.max(...ys) - source.groundZ - 67.8) < .001);
      }
    }
    assert.ok(source.height > 136);
  });

test('strict pitch limits, units, roof allowance, provenance and protected uses', () => {
  const base = { height: 60, levels: 10, archetype: ARCH.TOWER };
  const make = (building, height = '60', extra = {}) => ({ ...base,
    tags: { building, height, 'building:levels': '10', ...extra } });
  for (const use of ['office', 'residential', 'apartments']) {
    const limit = make(use, '50');
    assert.equal(resolveStructure(limit), limit);
    assert.ok(resolveStructure(make(use, '50.01')).height < 50);
  }
  assert.equal(resolveStructure(make('office', '200 ft', { 'roof:height': '2' })).height, 38);
  assert.equal(resolveStructure(make('house', '600 dm')).height, 32.6);
  for (const use of ['church', 'hangar', 'stadium', 'chimney', 'tower', 'industrial']) {
    assert.equal(resolveStructure(make(use)).height, 60);
  }
  for (const b of [make('office', 'bad'), make('office', '60', { 'building:levels': '0' }),
    make('apartments', '60', { 'building:levels': undefined }), { ...make('house'), minHeight: 55 },
    { ...make('commercial', '120'), id: 193025303, height: 120, levels: 17,
      tags: { building: 'commercial', height: '120', 'building:levels': '17' } }]) {
    assert.equal(resolveStructure(b), b);
  }
});

test('reviewed levels-only buildings use the correct above-ground programme', () => {
  for (const id of [263734219, 263734220]) {
    const b = resolveStructure({ id, height: 74, levels: 9, archetype: ARCH.INDUSTRIAL_SHED });
    assert.equal(b.archetype, ARCH.CONTEMPORARY);
    assert.equal(b.height, 33.4);
    assert.equal(b.roofHeight, 0);
  }
  const store = resolveStructure({ id: 96719280, height: 82.5, levels: 15, archetype: ARCH.RETAIL_BOX });
  assert.equal(store.levels, 9);
  assert.equal(store.height, 41.5);
  const factory = { id: 834040921, height: 80.04, levels: 8, archetype: ARCH.INDUSTRIAL_SHED };
  assert.equal(resolveStructure(factory).height, 39.4);
  const explicit = { ...factory, tags: { building: 'industrial', levels: 8, height: '79' } };
  assert.equal(resolveStructure(explicit), explicit);
  const glazed = { id: 440080145, height: 92, levels: 27, flags: BF.PART };
  assert.equal(resolveStructure(glazed), glazed);
});

test('ambiguous amenity and historic tags take precedence over inferred housing', () => {
  for (const tags of [{ amenity: 'cafe', building: 'yes' }, { historic: 'castle', building: 'house' }]) {
    const b = { height: 8, levels: 1, archetype: ARCH.DETACHED_HOUSE, tags: { ...tags, height: '8', levels: 1 } };
    assert.equal(resolveStructure(b), b);
  }
});
