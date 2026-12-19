import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { ARCH, BF, LC, MAT, RF, ROAD, ROOF, STYLE } from '../../shared/enums.js';
import { tileBounds } from '../../shared/geo.js';
import { decodeTile, encodeTile } from '../../shared/tilecodec.js';
import { bakeCell } from '../../pipeline/bake/cell.js';
import { bounds, polygonMetrics, SpatialIndex } from '../../pipeline/bake/geometry.js';
import { mapArea } from '../../pipeline/bake/mappings.js';
import { parseArgs } from '../../pipeline/bake/run.mjs';
import { capInferredHeight, settlementLimit } from '../../pipeline/bake/settlement-heights.js';
import { landcoverGrid } from '../../pipeline/bake/terrain.js';
import { classifyCos } from '../../pipeline/enrich/thematic.js';

const rect = (w, s, e, n) => [[w, s], [e, s], [e, n], [w, n]];
const area = (id, tags, ring) => ({ id, tags, rings: [ring], box: bounds(ring), ...mapArea(tags) });

test('COS oak survives generic grass and meadow at L0–L2 while mapped surfaces and water keep priority', () => {
  for (const level of [0, 1, 2]) {
    const box = tileBounds(level, -1, 0), step = box.size / 128;
    const x = i => box.minX + i * step;
    const slab = (start, end) => rect(x(start), 0, x(end), box.maxY);
    const areas = [
      area(1, { natural: 'grassland' }, slab(0, 128)),
      area(2, { landuse: 'meadow' }, slab(4, 8)),
      area(3, { landuse: 'flowerbed' }, slab(8, 10)),
      area(4, { landuse: 'residential' }, slab(10, 12)),
      area(5, { natural: 'water' }, slab(12, 14)),
      area(6, { highway: 'pedestrian' }, slab(14, 16)),
    ];
    const lines = [
      { pts: [[x(16.5), 0], [x(16.5), box.maxY]], width: step, cls: ROAD.RESIDENTIAL, flags: 0 },
      { pts: [[x(12.5), 0], [x(12.5), box.maxY]], width: step, cls: ROAD.RESIDENTIAL, flags: 0 },
      { pts: [[x(17.5), 0], [x(17.5), box.maxY]], width: step, cls: ROAD.RESIDENTIAL, flags: RF.BRIDGE },
    ];
    const store = { sampleWater: (_zone, e) => e >= x(18) && e < x(20) ? 1 : 0 };
    const cos = { seed: (_, out) => {
      out.fill(LC.CORK_OAK);
      out[0] = LC.FOREST_MIXED;
    } };
    const { cls, cosUsed } = landcoverGrid(store, 0, box, areas, lines, cos);
    assert.deepEqual([0, 2, 5, 9, 11, 12, 15, 16, 17, 18].map(i => cls[i]), [
      LC.GRASS, LC.CORK_OAK, LC.CORK_OAK, LC.GRASS, LC.RESIDENTIAL, LC.WATER,
      LC.PLAZA, LC.ROAD_SURFACE, LC.CORK_OAK, LC.SEA,
    ]);
    assert.equal(cosUsed, true);
    assert.equal(landcoverGrid(store, 0, box, areas, lines).cls[2], LC.GRASS);
  }
});

test('the COS2025 crosswalk maps only cork and holm oak agroforestry to the open oak class', async () => {
  const classes = JSON.parse(await readFile(new URL('../../pipeline/bake/cos2025-oak-classes.json', import.meta.url)));
  assert.deepEqual(Object.keys(classes), ['4.1.1.1', '4.1.1.2', '4.2.1.1', '4.2.1.2']);
  for (const code of Object.keys(classes)) assert.equal(classifyCos({ code }, classes), LC.CORK_OAK);
  assert.equal(classifyCos({ code: '4.2.1.3', label: 'Superfícies silvopastoris de outros carvalhos' }, classes), LC.FOREST_MIXED);
});

const classified = { archetype: ARCH.MODERN_APARTMENT, style: STYLE.AZORES, material: MAT.AUTO,
  roofShape: ROOF.HIPPED, roofHeight: 2, roofDirection: -1, height: 17, minHeight: 0,
  levels: 5, facadeColor: -1, roofColor: -1, flags: BF.HEIGHT_ESTIMATED };

test('valid source heights and storey counts take precedence even with an estimated flag', () => {
  for (const tags of [
    { height: '1200 cm' }, { height: '30′ 7″' }, { height: '15 feet' },
    { 'building:levels': '0' }, { levels: '2,5' }, { height: '20 m', 'building:levels': '2' },
  ]) {
    const result = capInferredHeight({ tags }, classified, undefined, () => assert.fail('Mapped dimensions were capped'));
    assert.equal(result, classified);
  }
  const feature = { area: 30, tags: { building: 'apartments', height: 'unknown' } };
  const result = capInferredHeight(feature, classified, undefined, () => 2);
  assert.equal(result.archetype, ARCH.MODERN_APARTMENT);
  assert.equal(result.height, 8);
  assert.equal(result.levels, 2);
  assert.equal(capInferredHeight(feature, classified, { lidar: { height: 14, coverage: .7, samples: 4 } }, () => 2), classified);
  const shed = { ...classified, archetype: ARCH.INDUSTRIAL_SHED };
  const cappedShed = capInferredHeight(feature, shed, undefined, () => 2);
  assert.ok(Math.abs(cappedShed.height - 3.8) < 1e-10);
  assert.equal(cappedShed.roofHeight, shed.roofHeight * cappedShed.height / shed.height);
  const metropolitan = { ...classified, style: STYLE.SUBURBAN_GENERIC };
  assert.equal(capInferredHeight(feature, metropolitan, undefined, () => 2), metropolitan);
});

test('settlement context distinguishes walls, tunnels, dense streets and city protection', () => {
  const feature = { area: 144, box: bounds(rect(42, 42, 54, 54)) };
  const segment = [[-220, 100], [240, 100]];
  const line = (cls, flags = 0) => ({ cls, flags, layer: 0, pts: segment, box: bounds(segment) });
  const index = (...items) => new SpatialIndex(items);
  const at = (centre, lines, nearby = []) => settlementLimit(centre, lines, feature, classified, nearby);
  const centre = rank => ({ x: 120, y: 120, rank, box: bounds(rect(-200, -200, 400, 400)) });
  const town = index(centre(1));
  assert.equal(at(town, index()), 3);
  assert.equal(at(town, index(line(ROAD.RESIDENTIAL)), [{ area: 8_000 }]), Infinity);
  assert.equal(at(index({ ...centre(1), island: true }), index(line(ROAD.RESIDENTIAL)), [{ area: 8_000 }]), 3);
  assert.equal(at(index(centre(2), centre(0)), index()), Infinity);
  assert.equal(at(index(centre(0)), index()), 2);
  const historic = { ...classified, flags: BF.HISTORIC | BF.HEIGHT_ESTIMATED };
  assert.equal(settlementLimit(undefined, index(line(ROAD.CITY_WALL)), feature, historic, []), 2);
  assert.equal(settlementLimit(undefined, index(line(ROAD.CITY_WALL, RF.TUNNEL)), feature, historic, []), Infinity);
  assert.equal(at(undefined, index(line(ROAD.CITY_WALL))), Infinity);
});

test('the same bake-time cap feeds L0, simplified L1 and L2 massing through PTT1', async () => {
  const ring = rect(32, 32, 64, 64);
  const building = { t: 'b', id: 101, tags: { building: 'yes' }, rings: [ring],
    box: bounds(ring), ...polygonMetrics([ring]) };
  const wall = { t: 'l', id: 102, tags: { barrier: 'city_wall' },
    pts: [[20, 20], [80, 20]], box: bounds([[20, 20], [80, 20]]) };
  const deps = { landmarks: [], styleAt: () => STYLE.AZORES,
    archetypes: { classifyBuilding: () => ({ ...classified, flags: classified.flags | BF.HISTORIC }) } };
  const job = { zone: 4, bx: 0, by: 0 };
  const store = { around: async () => [building, wall] };
  const tiles = bakeCell(job, store, deps, { places: [], classifier: { shared: 0, fallback: 0 } });
  const result = [];
  for await (const tile of tiles) {
    if (tile.x === 0 && tile.y === 0) result[tile.level] = decodeTile(encodeTile(tile));
  }
  for (const { buildings: [row] } of result.slice(0, 2)) {
    assert.equal(row.levels, 2);
    assert.ok(Math.abs(row.height - 8) < .02);
  }
  assert.equal(result[2].blocks.length, 1);
  assert.ok(Math.abs(result[2].blocks[0].h - 8) < .02);
});

test('the CLI accepts repeated signed L2 cells and rejects malformed selectors', () => {
  const base = ['--features', 'features-for-test', '--terrain', 'none', '--out', 'tiles-for-test'];
  assert.deepEqual([...parseArgs([...base, '--cell', '0/-11/-13', '--cell', '3/-6/-2']).cells], ['0/-11_-13', '3/-6_-2']);
  assert.throws(() => parseArgs([...base, '--cell', '1/8']), /Invalid L2 cell/);
  assert.throws(() => parseArgs([...base, '--cell', '5/0/0']), /Invalid L2 cell/);
});
