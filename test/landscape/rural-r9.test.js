import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { PT, ROAD } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { islandInterior } from '../../client/ground/roadside.js';
import { build, MODEL as M, STRIDE, TILE_INSTANCE_LIMIT } from '../../client/landscape/build.js';
import { COVER as C } from '../../client/landscape/biomes.js';
import { modelData } from '../../client/landscape/models.js';
import { vineyardModel } from '../../client/landscape/vineyard.js';
import { forestPropFilter, planScatter, QUALITY } from '../../client/landscape/plugin.js';
import { roadsidePlan, roadsideEntry } from '../../client/landscape/rural-roadside.js';

const cameras = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/polish-w357-r9.json', import.meta.url)));
const catalogue = [...modelData(), vineyardModel()];
const reference = {
  evora: [60,16], leiria: [108,11], regua: [4608,300], covelinhas: [2975,600],
  pinhao: [4608,1000], 'alentejo-row': [186,22], 'oeste-row': [4495,23],
};
const count = groups => groups.reduce((sum,g) => sum + g.values.length / STRIDE, 0);

test('seven-metre spacing alone cannot classify ordinary trees as mapped roadside rows', () => {
  const tile = { size:512, roads:[{ cls:ROAD.RESIDENTIAL, width:6, pts:[0,0,100,0] }] };
  const points = [0,1,2].map(i => ({ kind:PT.TREE, x:7+i*7, y:8, id:-1-hash32(1453378442,i) }));
  assert.equal(roadsidePlan({ ...tile, points }).roots.length, 12);
  for (const patch of [p => ({ id:-p.id }), p => ({ id:p.id-2**48 }),
    () => ({ y:3.5 }), () => ({ y:35 }), p => ({ x:7,y:p.x })]) {
    assert.equal(roadsidePlan({ ...tile, points:points.map(p => ({ ...p, ...patch(p) })) }), undefined);
  }
});

for (const camera of cameras) {
  const { name, lat, lon, yaw, focusM, h } = camera;
  const [e,n] = project(0, lon, lat);
  const x = e - focusM * Math.sin(yaw), y = n + focusM * Math.cos(yaw);
  const [a,b] = tileOf(0,x,y);
  const path = (i,j) => 'data/tiles-v10/0/0/' + i + '/' + j + '.bin.gz';
  const file = path(a,b), eyeFile = path(...tileOf(0,e,n));
  test('R9 ' + name + ' checks mapped placement, altitude and bounded deterministic High scatter', {
    skip: (!existsSync(file) || !existsSync(eyeFile)) && 'v10 fixture unavailable',
  }, () => {
    const [total, height] = reference[name.replace(/-r9$/, '')];
    const tile = decodeTile(gunzipSync(readFileSync(file)));
    const eye = decodeTile(gunzipSync(readFileSync(eyeFile)));
    assert.ok(Math.abs(h-terrainSampler(eye)(e-eye.originX,n-eye.originY)-height) < .001);
    const sample = terrainSampler(tile);
    const data = build(tile).data, repeat = build(tile).data;
    assert.deepEqual(data.groups, repeat.groups);
    assert.deepEqual(data.roadside, repeat.roadside);
    assert.equal(count(data.groups), total);
    const expand = d => roadsideEntry(d, tile.terrain, M, TILE_INSTANCE_LIMIT, STRIDE);
    const entry = expand(data);
    assert.deepEqual(entry.groups, expand(repeat).groups);
    assert.ok(count(entry.groups) <= TILE_INSTANCE_LIMIT);
    if (name.includes('row')) {
      const roots = data.roadside.roots;
      assert.ok(roots.length >= 400);
      const points = tile.points.filter(p => p.kind === PT.TREE && p.id<0);
      const ids = new Set();
      // Confirm against the actual natural=tree_row ways in the local PBF.
      const ways = name.startsWith('alentejo') ? [600267129,600267184] : [567088497,567093944,731937478];
      for (const id of ways) for (let k=0; k<2000; k++) ids.add(-1-hash32(id,k));
      const input = new Float32Array(roots.length*4);
      for (let k=0; k<roots.length; k+=4) {
        const p = points.find(p => Math.fround(p.x) === roots[k] && Math.fround(-p.y) === roots[k+1]);
        assert.ok(p && ids.has(p.id));
        input.set([1,0,0,0, 0,1,0,0, 0,0,1,0, roots[k],p.z,roots[k+1],1], k*4);
      }
      const output = forestPropFilter(data)(input);
      assert.equal(output.length,input.length);
      for (let i=0; i<input.length; i+=16) {
        assert.deepEqual(output.slice(i+12,i+16),input.slice(i+12,i+16));
        assert.ok(output[i]>1 && output[i+5]>1 && input[i]===1);
      }
    } else if (height<30) {
      const island = data.roadside.islands[0];
      const area = tile.areas.find(a => a.rings[0] === island.ring);
      const plan = islandInterior(area,tile.roads);
      assert.equal(plan.radius,island.radius);
      assert.equal(islandInterior(area,[]),undefined);
      const additions = entry.groups.filter(g=>g.roadside);
      assert.equal(count(additions.filter(g=>g.model===M.TERRACE)),24);
      assert.equal(count(additions.filter(g=>g.model===M.ORCHARD)),Number(plan.radius>=9));
      for (const {model,values} of additions) for (let i=0; i<values.length; i+=STRIDE) {
        const d = Math.hypot(values[i]-plan.x,-values[i+2]-plan.y);
        assert.ok(d<plan.radius);
        if (model===M.SCRUB) assert.ok(values[i+5]<.7);
        if (model===M.ORCHARD) assert.ok(d<.01 && values[i+5]<=3.25 && values[i+7]===C.OLIVE);
      }
    } else {
      const high = planScatter([entry], {zone:0,e,n,h}, 'high', catalogue);
      assert.ok(high.groups[M.TERRACE].length>100 && high.groups.at(-1).length>100);
      for (const g of entry.groups.filter(g => g.model===M.TERRACE)) {
        const original = data.groups.find(p => p.model===g.model).values;
        for (let i=0; i<g.values.length; i+=STRIDE) if (g.values[i+7]===C.TERRACE) {
          assert.deepEqual(g.values.slice(i,i+5),original.slice(i,i+5));
          assert.ok(Math.abs(g.values[i+5]-original[i+5]-.36)<.001);
        }
      }
    }
    for (const altitude of [null,10,50,200]) {
      const observer = altitude == null ? { zone:0,e,n,h } :
        { zone:0,e:x,n:y,h:sample(x-tile.originX,y-tile.originY)+altitude };
      const plan = planScatter([entry], observer, 'high', catalogue);
      assert.ok(plan.draws <= 25 && plan.triangles <= QUALITY.high.budget);
    }
  });
}
