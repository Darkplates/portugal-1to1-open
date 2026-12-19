import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile, emptyTile } from '../../shared/tilecodec.js';
import { LC } from '../../shared/enums.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { build, MODEL as M, STRIDE, TILE_INSTANCE_LIMIT } from '../../client/landscape/build.js';
import { COVER as C } from '../../client/landscape/biomes.js';
import { modelData } from '../../client/landscape/models.js';
import { vineyardModel } from '../../client/landscape/vineyard.js';
import { planScatter, QUALITY } from '../../client/landscape/plugin.js';
import { sampleTidalMarsh } from '../../client/landscape/marsh.js';
import { backshoreEntry } from '../../client/landscape/rural-backshore.js';

const cameras = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/polish-w357-r8.json', import.meta.url)));
const catalogue = [...modelData(), vineyardModel()];
const reference = {
  guincho: [705,C.DUNE], jacinto: [670,C.DUNE], leiria: [2574,C.DUNE],
  troia: [2056,C.SCRUB], caparica: [1285,C.PINE],
  formosa: [458,C.TIDAL_MARSH], aveiro: [429,C.TIDAL_MARSH],
};
const count = groups => groups.reduce((sum,g) => sum + g.values.length / STRIDE, 0);

test('an identical marsh outside the two lagoon systems retains its existing planting', () => {
  for (const [a,b,lagoon] of [[47,-576,true],[-94,216,true],[-120,-260,false]]) {
    const tile = emptyTile(0,0,a,b);
    tile.landcover.cls.fill(LC.WETLAND);
    tile.landcover.cls.fill(LC.SEA,0,8*128);
    tile.terrain.heights.fill(.9);
    const { mask, shoreSites } = build(tile).data;
    assert.equal(mask[(8*128+10)*4+1], C.TIDAL_MARSH);
    assert.equal(Boolean(shoreSites), lagoon);
  }
});

test('open beach without a landward vegetation edge gains no planting', () => {
  const tile = emptyTile(0,0,-186,-225);
  tile.landcover.cls.fill(LC.SAND);
  tile.landcover.cls.fill(LC.SEA,0,8*128);
  tile.terrain.heights.fill(4);
  const { mask, shoreSites } = build(tile).data;
  assert.equal(mask[(16*128+10)*4+1], C.DUNE);
  assert.equal(shoreSites, undefined);
});

for (const camera of cameras) {
  const { name, lat, lon, yaw, focusM, h } = camera;
  const [e,n] = project(0, lon, lat);
  const x = e - focusM * Math.sin(yaw), y = n + focusM * Math.cos(yaw);
  const [a,b] = tileOf(0,x,y);
  const file = 'data/tiles-v10/0/0/' + a + '/' + b + '.bin.gz';
  test('R8 ' + name + ' preserves worker totals, dry roots and bounded High scatter', {
    skip: !existsSync(file) && 'v10 fixture unavailable',
  }, () => {
    const [total, cover] = reference[name.replace(/-r8$/, '')];
    const tile = decodeTile(gunzipSync(readFileSync(file)));
    const sample = terrainSampler(tile), original = tile.landcover.cls.slice();
    const data = build(tile).data, repeat = build(tile).data;
    const { groups, mask, side, shoreSites } = data;
    const cell = tile.size / side;
    const index = (u,v) => Math.floor(u / cell) + side * Math.floor(v / cell);
    assert.equal(mask[4*index(x-tile.originX,y-tile.originY)+1], cover);
    assert.ok(Number.isFinite(h) && camera.eye == null);
    assert.deepEqual(groups, repeat.groups);
    assert.deepEqual(mask, repeat.mask);
    assert.deepEqual(shoreSites, repeat.shoreSites);
    assert.equal(count(groups), total);
    const expand = d => backshoreEntry(d, tile.terrain, M, TILE_INSTANCE_LIMIT, STRIDE);
    const entry = expand(data);
    assert.deepEqual(entry.groups, expand(repeat).groups);
    assert.deepEqual(tile.landcover.cls, original);
    assert.ok(count(entry.groups) <= TILE_INSTANCE_LIMIT);
    const sites = new Set(shoreSites);
    const extra = entry.groups.filter(g => g.backshore);
    assert.ok(count(extra) > 80 && count(extra) <= 1152);
    assert.ok(extra.some(g => g.model === M.SCRUB));
    if (cover !== C.TIDAL_MARSH) assert.ok(extra.some(g => g.model === M.GRASS));
    for (const { values } of extra) for (let i=0; i<values.length; i+=STRIDE) {
      const u = values[i], v = -values[i+2], k = index(u,v);
      assert.ok(sites.has(k));
      assert.ok(Math.abs(values[i+1]-sample(u,v)) < .06);
      assert.ok(![LC.SEA,LC.WATER].includes(original[k]));
      if (cover === C.TIDAL_MARSH) {
        assert.equal(values[i+7], 6);
        assert.ok(sampleTidalMarsh(mask,side,tile.size,u,v).clearance >= 1.65);
      } else {
        assert.ok([C.DUNE,C.SCRUB,C.PINE].includes(mask[4*k+1]));
        const col = k%side, row = Math.floor(k/side);
        for (let r=Math.max(0,row-6); r<=Math.min(side-1,row+6); r++)
          for (let c=Math.max(0,col-6); c<=Math.min(side-1,col+6); c++)
            assert.ok(![LC.SEA,LC.WATER].includes(original[r*side+c]));
      }
    }
    if (/leiria|troia|caparica/.test(name)) {
      const pines = groups.find(g => g.model === M.PINE).values;
      let shaped = 0;
      for (let i=0; i<pines.length; i+=STRIDE) if (pines[i+4] > 8.61) {
        assert.ok(pines[i+6] < pines[i+4] && pines[i+1] < 45);
        shaped++;
      }
      assert.ok(shaped >= 10);
    }
    for (const height of [null,10,50,200]) {
      const observer = height == null ? { zone:0,e,n,h } :
        { zone:0,e:x,n:y,h:sample(x-tile.originX,y-tile.originY)+height };
      const plan = planScatter([entry], observer, 'high', catalogue);
      assert.ok(plan.draws <= 25 && plan.triangles <= QUALITY.high.budget);
    }
  });
}
