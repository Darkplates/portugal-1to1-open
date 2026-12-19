import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { buildAreas, buildRoads } from '../../client/ground/build.js';
import { prepareCoast } from '../../client/ground/coast-source.js';
import { PAVING_MOTIF, selectPavingPattern } from '../../client/ground/paving.js';
import { pavingRegion, PAVING } from '../../client/ground/styles.js';
import { AREA, LC, ROAD, SURF, ZONE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile, emptyTile } from '../../shared/tilecodec.js';

const WAVES = PAVING_MOTIF.SEAFRONT_WAVES;
const paving = meshes => meshes.find(mesh => mesh.key === 'gnd.calcada');
const styles = mesh => new Set(mesh.attrs.aGroundStyle.array);

function fixture(zone, lon, lat) {
  const [e, n] = project(zone, lon, lat);
  const tile = emptyTile(zone, 0, ...tileOf(0, e, n));
  tile.landcover.cls.fill(LC.BUILTUP);
  return { tile, x: e - tile.originX, y: n - tile.originY };
}

for (const [name, lon, lat, path, id] of [
  ['Avenida Marginal', -9.414, 38.7015, '0/0/-218/-209', 1452860594],
  ['Avenida Rei Humberto II de Itália', -9.421, 38.692, '0/0/-219/-211', 723921549],
  ['Avenida de 25 de Abril', -8.867, 40.152, '0/0/-123/105', 107960100],
  ['Largo do Passeio Alegre', -8.767, 41.379, '0/0/-104/371', 705930604],
  ['Avenida da República', -9.073, 39.6005, '0/0/-158/-14', 39328065],
]) {
  test(`${name} needs both a name match and coast or beach within 60 m`, () => {
    const { tile, x, y } = fixture(ZONE.MAINLAND, lon, lat);
    const road = { cls: ROAD.FOOTWAY, name, surface: SURF.CALCADA, width: 2, pts: [x - 5, y, x + 5, y] };
    tile.roads = [road];
    tile.coastlines = [[x - 20, y - 59, x + 20, y - 59]];
    assert.deepEqual(styles(paving(buildRoads(tile))), new Set([WAVES]));
    assert.ok(!styles(paving(buildRoads({ ...tile, roads: [{ ...road, name: 'Nearby unnamed control' }] }))).has(WAVES));
    tile.coastlines = [[x - 20, y - 61, x + 20, y - 61]];
    assert.ok(!styles(paving(buildRoads(tile))).has(WAVES), 'inland street with the same name');
    tile.areas = [{ cls: AREA.BEACH, rings: [[x - 8, y - 58, x + 8, y - 58, x + 8, y - 48, x - 8, y - 48]] }];
    assert.deepEqual(styles(paving(buildRoads(tile))), new Set([WAVES]));
  });

  const file = new URL(`../../data/tiles-v10/${path}.bin.gz`, import.meta.url);
  test(`v10 pavement at ${name} emits the wave style`, { skip: !existsSync(file) && 'v10 tile unavailable' }, async () => {
    const tile = decodeTile(gunzipSync(readFileSync(file)));
    await prepareCoast(tile);
    const road = tile.roads.find(road => road.id === id);
    assert.equal(road?.name, name);
    const areas = tile.areas.filter(area => area.cls === AREA.BEACH);
    const meshes = buildRoads({ ...tile, roads: [road], areas });
    assert.deepEqual(styles(paving(meshes)), new Set([WAVES]));
    if (road.surface === SURF.ASPHALT) assert.ok(meshes.some(mesh => mesh.key === 'gnd.asphalt'));
    if (id === 705930604) {
      const square = tile.areas.find(area => area.id === 1471723599);
      assert.deepEqual(styles(paving(buildAreas({ ...tile, areas: [...areas, square] }))), new Set([WAVES]));
    }
  });
}

test('all Azores zones select basalt and retain the Ponta Delgada and Angra square motifs', () => {
  for (const zone of [ZONE.AZORES_W, ZONE.AZORES_C, ZONE.AZORES_E]) {
    const tile = emptyTile(zone, 0, 0, 0);
    const region = pavingRegion(tile);
    assert.equal(region.calcada, PAVING.BASALT);
    assert.equal(selectPavingPattern(zone, { name: 'Ordinary footway' }, region), PAVING.BASALT);
  }
  for (const [zone, lon, lat, id, motif] of [
    [ZONE.AZORES_E, -25.66824, 37.73926, 126832410, PAVING_MOTIF.DIAGONAL_BANDS],
    [ZONE.AZORES_C, -27.2185, 38.656, 234771884, PAVING.RESTAURADORES],
  ]) {
    const { tile, x, y } = fixture(zone, lon, lat);
    tile.areas = [{ id, cls: AREA.PLAZA, rings: [[x, y, x + 15, y, x + 15, y + 15, x, y + 15]] }];
    assert.deepEqual(styles(paving(buildAreas(tile))), new Set([motif]));
  }
});

test('Alfama stairs keep landings across source vertices, nosings and an iron rail at the width threshold', () => {
  const { tile, x, y } = fixture(ZONE.MAINLAND, -9.1297, 38.7117);
  for (const reverse of [false, true]) {
    const distances = [0, 5, 11, 17, 24];
    if (reverse) distances.reverse();
    const road = { cls: ROAD.STEPS, surface: SURF.SETT, width: 2,
      pts: distances.flatMap(d => [x + d, y]), z: distances.map(d => 10 + d / 4) };
    tile.roads = [road];
    const meshes = buildRoads(tile);
    const stair = paving(meshes), rail = meshes.find(mesh => mesh.key === 'gnd.rail');
    assert.deepEqual(styles(stair), new Set([PAVING.DIAGONAL, PAVING_MOTIF.LIMESTONE_NOSING]));
    assert.equal(stair.laneSurface, undefined, 'Lisbon keeps its baked pedestrian lane profile');
    assert.ok(rail.indices.length > 0);
    assert.deepEqual(styles(rail), new Set([1]));
    const heights = new Map(), p = stair.positions;
    for (let i = 0; i < p.length; i += 3) {
      if (stair.normals[i + 1] <= 0) continue;
      const h = p[i + 1];
      const interval = heights.get(h) ?? [Infinity, -Infinity];
      interval[0] = Math.min(interval[0], p[i]);
      interval[1] = Math.max(interval[1], p[i]);
      heights.set(h, interval);
    }
    const treads = [...heights].sort(([a], [b]) => a - b);
    assert.equal(treads.length, 36);
    assert.deepEqual(treads.flatMap(([, [from, to]], i) => to - from > 1 ? [i + 1] : []), [11, 22, 33]);
    assert.ok(treads.every(([, [from, to]]) => to - from >= 0.23));
    for (let i = 2; i < rail.positions.length; i += 3) assert.ok(Math.abs(rail.positions[i] + y) <= 0.025);
    for (const mesh of meshes) {
      assert.ok(mesh.positions.every(Number.isFinite));
      assert.ok(mesh.indices.every(index => index < mesh.positions.length / 3));
    }
    assert.ok(!buildRoads({ ...tile, roads: [{ ...road, width: 1.99 }] }).some(mesh => mesh.key === 'gnd.rail'));
  }
});
