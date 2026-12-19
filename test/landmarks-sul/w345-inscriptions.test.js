import test from 'node:test';
import assert from 'node:assert/strict';
import { ModelBuilder } from '../../client/landmarks/geometry.js';
import { cinemaSign, inscriptions, letters } from '../../client/landmarks/sul/w345-fronts.js';
import { regionalMaterials } from '../../client/landmarks/sul/materials.js';
import { countTriangles, disposeLandmark } from '../../client/landmarks/sul/index.js';
import { adapter } from '../landmarks/elevations.mjs';

for (const [site,text] of Object.entries(inscriptions)) test(site+' renders every inscription stroke',()=>{
  let segments=0;
  for (const char of text) {
    assert.ok(Object.hasOwn(letters,char),site+' lacks '+char);
    const strokes=letters[char];
    assert.equal(strokes.length===0,char===' ');
    for (const path of strokes) {
      assert.match(path,/^(?:[0-4][0-6]){2,}$/);
      segments+=path.length/2-1;
    }
  }
  const g=new ModelBuilder(adapter,regionalMaterials({THREE:adapter},['dark']),site);
  cinemaSign(g,{x:0,z:0,yaw:0},0,text);
  const model=g.finish();
  try {
    assert.ok(countTriangles(model)>0);
    let count=0;
    model.traverse(m=>{
      if (!m.isInstancedMesh) return;
      assert.ok(m.instanceMatrix.array.every(Number.isFinite));
      count+=m.count;
    });
    assert.equal(count,segments);
  } finally { disposeLandmark(model); }
});
