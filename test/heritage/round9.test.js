import test from 'node:test';
import assert from 'node:assert/strict';
import { AREA, BF, PT, ROAD, STYLE } from '../../shared/enums.js';
import { build, findFacade, PRESETS } from '../../client/heritage/build.js';
import { demoTile } from '../../client/heritage/demo.js';
import { Batch } from '../../client/heritage/geometry.js';
import { church } from '../../client/heritage/churches.js';
import { approach } from '../../client/heritage/approach.js';
import { frame, paletteAt, roadIndex } from '../../client/heritage/site.js';

test('both tower crowns and four dark recesses per tower survive the LOD change', () => {
  for (const style of [STYLE.MINHO_GRANITE, STYLE.BEIRA_SCHIST, STYLE.ALENTEJO_WHITE, STYLE.MADEIRA]) {
    const b = { ...demoTile().buildings[0], style };
    const f = findFacade(b.ring, roadIndex([]));
    const p = paletteAt({}, f.x, f.y, b.seed, b.style);
    for (const level of [0,1]) {
      const faces = [];
      const batch = new Batch();
      batch.face = (color, vertices) => faces.push({color, vertices});
      church(batch, b, f, p, PRESETS.high, level, b.seed);
      const openings = faces.filter(face => face.color === 0x211e21);
      assert.equal(openings.length, 8);
      const highest = Math.max(...faces.flatMap(face => face.vertices.map(v => v[1])));
      assert.ok(Math.abs(highest - 1.59 * b.height) < .001);
      if (!level) assert.ok(faces.some(face => face.color === 0xd99845 ||
        (face.color >> 16) >= 205 && (face.color & 255) < 80));
    }
    const t = {zone:0, mock:true, buildings:[b]};
    const result = build(t);
    assert.deepEqual(result, build(t));
    assert.ok(result.data.triangles.church <= 2000);
    assert.equal(build({...t, buildings:[{...b, flags:BF.LANDMARK}]}).meshes, undefined);
  }
});

test('both wall returns require clear mapped space and leave a path through the adro', () => {
  const ring = [2,3,18,3,18,13,2,13];
  const tile = {areas:[{cls:AREA.PLAZA,rings:[ring]}], size:20,
    terrain:{n:2,heights:[0,0,0,0]}};
  const emit = changes => {
    const batch = new Batch();
    approach(batch, {...tile,...changes}, {...frame(10,10,1,0),width:10}, 0, 2,
      paletteAt({},10,10,1,STYLE.MINHO_GRANITE));
    return batch;
  };
  assert.equal(emit().triangles, 58);
  const road = {cls:ROAD.PATH, width:1, pts:[12,10,12,4]};
  assert.equal(emit({roads:[road]}).triangles,10);
  assert.equal(emit({roads:[{...road,pts:[10,10,10,4]}]}).triangles,58);
  assert.equal(emit({buildings:[{ring:[12,7,13,7,13,10,12,10]}]}).triangles,10);
  assert.equal(emit({areas:[]}).triangles,0);
});

test('the existing props kit keeps sole ownership of mapped wayside objects', () => {
  const points = ['wayside_cross','wayside_shrine'].map((historic,i)=>({
    id:45+i,kind:i?30:PT.CROSS,x:60+i*20,y:60,z:0,tags:{historic}
  }));
  assert.deepEqual(build({zone:0,mock:true,points}),{});
});
