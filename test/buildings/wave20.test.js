import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ARCH, BF, LC, ROAD, ROOF, STYLE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { ROOF_SURFACE } from '../../client/buildings/appearance.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { planBuildingInfill } from '../../client/buildings/infill.js';
import { PORTO_BLOCK_FINISH, PORTO_WALL } from '../../client/buildings/porto.js';
import { building } from './fixture.js';
import { readTile } from './infill-audit.mjs';

const rect = (x, y, w, d) => Float32Array.of(x, y, x + w, y, x + w, y + d, x, y + d);
const porto = { style: STYLE.PORTO_HISTORIC, archetype: ARCH.HISTORIC_TOWNHOUSE, height: 17,
  levels: 4, roofShape: ROOF.GABLED, roofHeight: 3, groundZ: 5, baseZ: 5 };
const render = (tile, opts = {}) => buildBuildings(tile, { detail: 1, quality: 'low', synthetic: false, ...opts });

function frontages(meshes, record) {
  const { positions, normals, uvs, attrs } = meshes.find(mesh => mesh.key === 'bld.facade');
  const result = [];
  for (let i = 0; i < positions.length / 3; i += 4) {
    if (attrs.aSeedGrade.array[i * 3] !== ((record.seed >>> 8) & 65535) || Math.abs(uvs[i * 2]) > 1e-4) continue;
    result.push({
      x: positions[i * 3], y: -positions[i * 3 + 2], nx: normals[i * 3], south: normals[i * 3 + 2],
      width: attrs.aWallW.array[i], arched: (attrs.aAppearance.array[i * 4 + 3] & PORTO_WALL.arcade) !== 0,
      block: (attrs.aAppearance.array[i * 4 + 1] & PORTO_BLOCK_FINISH) !== 0,
      windows: (attrs.aAppearance.array[i * 4 + 3] & PORTO_WALL.frontage) !== 0,
      cornice: attrs.aRoofline.array[i], rgb: [...attrs.aColor.array.subarray(i * 3, i * 3 + 3)].join(),
    });
  }
  return result;
}

test('a long Porto row has 5–8 m plots with adjacent paint and cornice variation', () => {
  for (const [width, depth] of [[37, 22], [15, 5]]) {
    const row = building({ ...porto, ring: rect(10, 10, width, depth) });
    const meshes = render({ level: 0, buildings: [row] });
    const south = frontages(meshes, row).filter(face => face.south > .99).sort((a, b) => a.x - b.x);
    assert.ok(south.length >= 2);
    assert.equal(south[0].x, 10);
    assert.ok(Math.abs(south.at(-1).x + south.at(-1).width - 10 - width) < 1e-5);
    for (const [i, plot] of south.entries()) {
      assert.ok(plot.width >= 5 && plot.width <= 8 && plot.windows && plot.block);
      if (!i) continue;
      assert.notEqual(plot.rgb, south[i - 1].rgb);
      assert.notEqual(plot.cornice, south[i - 1].cornice);
    }
    const roof = meshes.find(mesh => mesh.key === 'bld.roof.tile');
    assert.ok(roof.attrs.aRoofDetail.array.every(word => (word & ROOF_SURFACE.marselha) !== 0));
    const roofHeights = roof.positions.filter((_, i) => i % 3 === 1);
    assert.equal(Math.max(...roofHeights), row.groundZ + row.height);
    assert.ok(Math.min(...roofHeights) < Math.max(...roofHeights));
  }
});

test('Ribeira street walls retain openings beside a narrow alley and split around a partial party wall', () => {
  const row = building({ ...porto, id: 20, ring: rect(20, 20, 36, 16), archetype: ARCH.CIVIC });
  const adjacent = building({ ...porto, id: 21, ring: rect(20, 12, 12, 8), style: STYLE.PORTO_MODERN });
  const alley = building({ ...porto, id: 22, ring: rect(32, 12, 24, 7.52), style: STYLE.PORTO_MODERN });
  const tile = { zone: 0, level: 0, size: 512, buildings: [row, adjacent, alley],
    landcover: { n: 128, cls: new Uint8Array(128 ** 2).fill(LC.PLAZA) } };
  const south = frontages(render(tile), row).filter(face => face.south > .99);
  assert.deepEqual(south.filter(face => !face.windows).map(face => [face.x, face.width]), [[20, 12]]);
  const exposed = south.filter(face => face.windows);
  assert.deepEqual(exposed.map(face => [face.x, face.width]), [[32, 6], [38, 6], [44, 6], [50, 6]]);
  assert.ok(exposed.every(face => face.block && face.arched));
});

test('neighbour footprints screen party walls across the tile seam', () => {
  const row = building({ ...porto, id: 20, ring: rect(488, 20, 24, 22) });
  const next = building({ ...porto, id: 21, ring: rect(0, 20, 10, 22) });
  const tile = { zone: 0, level: 0, x: -1, y: 0, originX: -512, originY: 0, size: 512, buildings: [row] };
  const neighbour = { ...tile, x: 0, originX: 0, buildings: [next] };
  const east = meshes => frontages(meshes, row).filter(face => face.nx > .99);
  assert.ok(east(render(tile)).every(face => face.windows));
  assert.ok(east(render(tile, { neighbours: [neighbour] })).every(face => !face.windows));
});

test('the infill plan can be reused or explicitly empty without changing mapped building buffers', () => {
  const tile = emptyTile(0, 0, ...tileOf(0, ...project(0, -7.115, 40.0385)));
  const mapped = building({ style: STYLE.BEIRA_GRANITE, ring: rect(167, 95, 16, 14), height: 6 });
  tile.buildings.push(mapped);
  for (let j = 14; j < 108; j++) tile.landcover.cls.fill(LC.RESIDENTIAL, j * 128 + 21, j * 128 + 108);
  for (let i = 0; i < 10; i++) {
    const y = 73 + i * 27;
    tile.roads.push({ id: 100 + i, cls: ROAD.LIVING_STREET, width: 3, pts: Float32Array.of(85, y, 431, y) });
  }
  const opts = { detail: 1, level: 0, quality: 'high' };
  const plan = planBuildingInfill(tile, opts);
  assert.ok(plan.length > 50);
  assert.deepEqual(buildBuildings(tile, { ...opts, infillPlan: plan }), buildBuildings(tile, opts));
  assert.deepEqual(buildBuildings(tile, { ...opts, infillPlan: [] }), buildBuildings(tile, { ...opts, synthetic: false }));
});

test('the v8 Ribeira has windows and visible Marselha slopes on broad historic buildings', t => {
  const tile = readTile(...tileOf(0, ...project(0, -8.613, 41.1398)));
  if (!tile) return t.skip('Baked Ribeira L0 tile unavailable');
  const broadRows = tile.buildings.filter(record => [210555962, 226607065, 239020089].includes(record.id));
  assert.equal(broadRows.length, 3);
  const meshes = render(tile);
  for (const row of broadRows) {
    const faces = frontages(meshes, row);
    assert.ok(faces.some(face => face.block && face.windows && face.south > .3), row.id);
    const roofs = render({ ...tile, buildings: [row] }).find(mesh => mesh.key === 'bld.roof.tile');
    assert.ok(roofs?.attrs.aRoofDetail.array.includes(ROOF_SURFACE.marselha), row.id);
  }
  const excluded = [
    { archetype: ARCH.CHURCH }, { archetype: ARCH.MODERN_APARTMENT }, { appearanceEra: '1990+' },
    { landmark: 'registry-replacement', flags: BF.HISTORIC },
  ];
  for (const properties of excluded) {
    const record = building({ ...porto, ...properties, ring: rect(20, 20, 36, 16) });
    assert.ok(frontages(render({ level: 0, buildings: [record] }), record).every(face => !face.block && !face.windows));
  }
});
