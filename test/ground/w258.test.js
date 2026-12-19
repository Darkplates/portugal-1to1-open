import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { WATER_PROFILE } from '../../client/ocean/water-optics.js';
import { buildAreas, buildRoads, buildTerrain, buildWater, prepareWaterfront, terrainSampler } from '../../client/ground/build.js';
import { cuboBasin, cuboPlazaRings } from '../../client/ground/inland-water-surfaces.js';
import { SIDEWALK_WIDTH } from '../../client/ground/roads.js';
import { DECK_AREA_LIFT } from '../../client/ground/decks.js';
import { PAVING } from '../../client/ground/styles.js';
import { contains } from '../../client/ground/water-footprint.js';

const root = new URL('../../', import.meta.url);
const cameraList = name => JSON.parse(readFileSync(new URL('tools/qa/cameras/' + name + '.json', root)));
const street = cameraList('wave30-street');
const options = () => ({ quality: 'high', detail: 1 });

function tileAt(x, y) {
  const file = new URL('data/tiles-v10/0/0/' + x + '/' + y + '.bin.gz', root);
  if (existsSync(file)) return decodeTile(gunzipSync(readFileSync(file)));
}

function topAt(meshes, x, y) {
  let top;
  for (const mesh of meshes) {
    const { indices, positions: p } = mesh;
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
      const ex = p[b] - p[a], ey = p[a + 2] - p[b + 2];
      const fx = p[c] - p[a], fy = p[a + 2] - p[c + 2];
      const area = ex * fy - ey * fx;
      if (Math.abs(area) < 1e-10) continue;
      const dx = x - p[a], dy = y + p[a + 2];
      const u = (dx * fy - dy * fx) / area, v = (ex * dy - ey * dx) / area;
      if (u < -1e-7 || v < -1e-7 || u + v > 1 + 1e-7) continue;
      const height = p[a + 1] + u * (p[b + 1] - p[a + 1]) + v * (p[c + 1] - p[a + 1]);
      if (!top || height > top.height) top = { height, key: mesh.key, profile: mesh.attrs?.aWater?.array[a + 2] };
    }
  }
  return top;
}

test('the five reported street views include limestone sidewalks without an internal outer course', async t => {
  for (const name of ['castelo-de-vide-eye', 'moura-eye', 'alcoutim-eye', 'barrancos-eye', 'marvao-eye']) {
    await t.test(name, t => {
      const camera = street.find(camera => camera.name === name);
      const [e, n] = project(0, camera.lon, camera.lat);
      const tile = tileAt(...tileOf(0, e, n));
      if (!tile) return t.skip('No v10 camera tile');
      const x = e - tile.originX, y = n - tile.originY;
      let removed = 0, courses = 0;
      for (const mesh of buildRoads(tile, options()).filter(mesh => mesh.key === 'gnd.calcada')) {
        const { array: edges } = mesh.attrs.aPavingEdges;
        const { array: styles } = mesh.attrs.aGroundStyle;
        for (let i = 0; i < styles.length; i++) {
          const dx = mesh.positions[i * 3] - x, dy = -mesh.positions[i * 3 + 2] - y;
          if (dx ** 2 + dy ** 2 > 32 ** 2 || -dx * Math.sin(camera.yaw) + dy * Math.cos(camera.yaw) < 0 ||
              styles[i] !== PAVING.DIAGONAL) continue;
          const a = edges[2 * i], b = edges[2 * i + 1];
          if (Math.max(a, b) > SIDEWALK_WIDTH - 0.001 && Math.min(a, b) >= 0.55 &&
              Math.min(a, b) <= 0.61) removed++;
          if (Math.abs(Math.max(a, b) - (SIDEWALK_WIDTH + 0.6)) < 0.001 && Math.min(a, b) < 0.001) courses++;
        }
      }
      assert.ok(removed > 0, 'frontage-facing edge vertices fall beyond the outer course');
      assert.ok(courses > 0, 'kerb-facing edge vertices still carry the inner course');
      t.diagnostic(removed + ' joined and ' + courses + ' retained course vertices in the forward 32 m');
    });
  }
});

test('the exposed strip in the Coimbra river is hidden by the Mondego material', async t => {
  const tile = tileAt(-50, 116);
  if (!tile) return t.skip('No v10 Coimbra tile');
  const terrainBefore = terrainSampler(tile);
  await prepareWaterfront(tile);
  const terrain = buildTerrain(tile, options());
  const water = buildWater(tile);
  for (const [x, y] of [[358.65, 409.97], [370.16, 393.18]]) {
    const river = topAt(water, x, y);
    const bed = topAt(terrain.meshes, x, y);
    const visible = topAt([...terrain.meshes, ...water], x, y);
    assert.ok(terrainBefore(x, y) > river.height + 0.30);
    assert.ok(river.height - bed.height >= 0.055);
    assert.deepEqual(visible, river);
    assert.equal(river.key, 'gnd.water');
    assert.equal(river.profile, WATER_PROFILE.MONDEGO);
    t.diagnostic('river clearance ' + (river.height - bed.height).toFixed(3) + ' m');
  }
  assert.equal(terrain.heightAt(397, 428), terrainBefore(397, 428));
});

test('the Cubo coping rises one kerb above sett paving that reaches the basin', async t => {
  const tile = tileAt(-79, 319);
  if (!tile) return t.skip('No v10 Ribeira tile');
  const basin = cuboBasin(tile);
  assert.ok(basin);
  const plaza = tile.areas.find(area => area.id === -19127155);
  const restored = cuboPlazaRings(plaza, basin);
  assert.equal(restored[1], basin.rings[0]);
  const opts = options();
  await prepareWaterfront(tile);
  const sample = terrainSampler(tile), { meshes } = buildTerrain(tile, opts);
  const stone = buildAreas(tile, opts).filter(mesh => mesh.key === 'gnd.sett');
  const water = buildWater(tile);
  const coping = water.find(mesh => mesh.key === 'gnd.kerb');
  let tested = 0;
  for (let i = 0; i < coping.positions.length; i += 3) {
    if (coping.normals[i + 1] <= 0) continue;
    const x = coping.positions[i], y = -coping.positions[i + 2];
    assert.ok(Math.abs(coping.positions[i + 1] - sample(x, y) - DECK_AREA_LIFT - 0.15) < 0.00001);
    tested++;
  }
  assert.ok(tested > 0);
  for (const [x, y] of [[159.82, 296.37], [160.37, 295.45], [155.3, 292.4]]) {
    assert.ok(!contains(plaza, x, y), 'inside the old plaza hole');
    assert.ok(contains({ rings: restored }, x, y));
    assert.equal(topAt([...meshes, ...stone], x, y)?.key, 'gnd.sett');
  }
  const visible = topAt([...meshes, ...stone, ...water], 158, 294);
  assert.equal(visible.profile, WATER_PROFILE.BASIN);
  t.diagnostic(tested + ' coping vertices are 15 cm above the surrounding grade');
});
