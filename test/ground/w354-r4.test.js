import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { tileReader } from '../../tools/qa/pose/world.mjs';
import { prepareWaterfront } from '../../client/ground/build.js';
import { RF, ROAD, SURF } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { buildRoads } from '../../client/ground/roads.js';
import { roundThreeRoads } from './w354-r3-reference.mjs';

function crossing(flags) {
  const tile = emptyTile(0,0,-1,0);
  tile.roads.push({ id:1, cls:ROAD.SECONDARY, surface:SURF.ASPHALT, lanes:2, width:7,
    pts:[10,30,30,30,50,30], z:[0,0,0], flags },
    { id:2, cls:ROAD.FOOTWAY, surface:SURF.CALCADA, width:2, pts:[30,22,30,30,30,38], z:[0,0,0] });
  return tile;
}
const heights = (mesh,x) => {
  const p = mesh.positions;
  return new Set(Array.from(p).flatMap((h,i) => i%3 === 1 && (x == null || Math.abs(p[i-1]-x)<0.001)
    ? [Math.round(h*1000)] : []));
};

test('both crossing approaches lower the walk and kerb with a 5 mm reveal', async () => {
  const previous = await roundThreeRoads();
  for (const direction of [0, RF.ONEWAY]) {
    const tile = crossing(RF.SIDEWALK_LEFT | RF.SIDEWALK_RIGHT | direction);
    const before = previous(tile), current = buildRoads(tile);
    assert.deepEqual(current,buildRoads(tile));
    assert.deepEqual(current.map(m=>m.key), before.map(m=>m.key));
    assert.deepEqual(current.find(m=>m.key==='gnd.asphalt'), before.find(m=>m.key==='gnd.asphalt'));
    for (const key of ['gnd.calcada','gnd.kerb']) {
      const mesh = current.find(m=>m.key===key);
      for (const x of [28,30,32]) assert.ok(heights(mesh,x).has(55),key+' at '+x);
      for (const x of [26.2,33.8]) assert.ok(heights(mesh,x).has(200));
      const sides = new Set();
      mesh.positions.forEach((v,i,p) => {
        if (i%3===1 && Math.abs(v-.055)<.0001) sides.add(Math.sign(-p[i+1]-30));
      });
      assert.equal(sides.size,2);
    }
    tile.roads[1].z[1] = 4;
    assert.deepEqual(buildRoads(tile),previous(tile));
  }
});

test('the mapped tram profile keeps the rail batch and lowers the head and groove', async () => {
  const previous = await roundThreeRoads();
  const tile = crossing(RF.TRAM_TRACKS);
  tile.roads.pop();
  const before = previous(tile), current = buildRoads(tile);
  const rail = meshes => meshes.find(m=>m.key==='gnd.rail');
  assert.equal(rail(current).indices.length,rail(before).indices.length);
  assert.deepEqual(heights(rail(current)),new Set([52,51,25]));
  assert.deepEqual(buildRoads(tile), current);
  tile.roads[0].flags = 0;
  assert.equal(rail(buildRoads(tile)),undefined);
  tile.roads[0].cls = ROAD.RAIL;
  assert.deepEqual(buildRoads(tile),previous(tile));
});

test('a separate mapped tram follows a raised street between track nodes', async () => {
  const tile = crossing(0);
  tile.roads[0].pts = [10,30,31,30,52,30];
  tile.roads[0].z = [0,0.12,0];
  tile.roads[1] = { id:2, cls:ROAD.TRAM, flags:0, surface:SURF.GRAVEL, width:0.9,
    pts:[10,30,52,30], z:[0,0] };
  const previous = await roundThreeRoads();
  const current = buildRoads(tile);
  assert.deepEqual(buildRoads(tile),current);
  assert.deepEqual(current.map(m=>m.key),previous(tile).map(m=>m.key));
  const rail = current.find(m=>m.key==='gnd.rail');
  assert.deepEqual(heights(rail,31),new Set([172,171,145]));
  assert.deepEqual(heights(rail,10),new Set([52,51,25]));
  tile.roads[0].z[1] = 4;
  const separate = buildRoads(tile).find(m=>m.key==='gnd.rail');
  assert.ok(Math.max(...heights(separate))<400);
});

test('Round 4 v10 street cameras preserve material batches and source placements', {
  skip: !existsSync('data/tiles-v10/manifest.json') && 'The v10 bake is unavailable',
}, async t => {
  const views=JSON.parse(readFileSync('tools/qa/cameras/polish-w354-r4.json'));
  const previous=await roundThreeRoads(), read=tileReader('data/tiles-v10');
  const seen=new Set(), opts={quality:'high',detail:1};
  const triangles=meshes=>meshes.reduce((n,m)=>n+m.indices.length/3,0);
  let before=0, after=0, batches=0, points=0;
  for (const {lon,lat} of views) {
    const z=zoneForLonLat(lon,lat), [x,y]=tileOf(0,...project(z,lon,lat));
    const key=[z,x,y].join('/');
    if (seen.has(key)) continue;
    seen.add(key);
    const tile=read(z,x,y);
    assert.ok(tile,key);
    await prepareWaterfront(tile);
    const count=tile.points.length;
    const base=previous(tile,opts), current=buildRoads(tile,opts);
    assert.deepEqual(current.map(m=>m.key),base.map(m=>m.key),key);
    assert.deepEqual(current,buildRoads(tile,opts),key);
    assert.equal(tile.points.length,count);
    assert.ok(current.every(m=>m.positions.every(Number.isFinite)));
    before+=triangles(base);
    after+=triangles(current);
    batches+=current.length;
    points+=count;
  }
  t.diagnostic([seen.size,'tiles',points,'points',batches,'batches',before,'to',after,'triangles'].join(' '));
});
