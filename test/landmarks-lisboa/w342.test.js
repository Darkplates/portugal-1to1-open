import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { HEADLESS_THREE as THREE } from '../landmarks/headless-three.js';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/lisboa/index.js';
import { WAVE4_SURVEY } from '../../client/landmarks/lisboa/wave4-survey-data.js';
import { modelFootprint } from '../../client/landmarks/audit/geometry.mjs';
import { measure } from './w342-audit.mjs';
import { shells, signedArea } from '../../client/landmarks/lisboa/geometry.js';

const signatures = [
  ['museu-nacional-dos-coches', 'transverse beams', 1.7,.56,6],
  ['pavilhao-do-conhecimento', 'slit dividers', .08,.78,23],
  ['cinema-sao-jorge', 'marquee cap', 16.9674,.09,1],
  ['casino-estoril', 'door stiles', .09,3.25,9],
  ['casa-das-historias-paula-rego', 'pyramid reveals', .32,3.77,4],
  ['pavilhao-carlos-lopes', 'tile panels', 7.4,7.75,4],
];

function digest(root) {
  const hash = createHash('sha256');
  root.traverse(o => {
    if (!o.isMesh) return;
    hash.update(o.material.name).update(o.geometry.attributes.position.array);
    if (o.instanceMatrix) hash.update(o.instanceMatrix.array);
    if (o.geometry.index?.array) hash.update(o.geometry.index.array);
  });
  return hash.digest('hex');
}

for (const [id,part,width,height,count] of signatures) test(id + ' retains its survey and ' + part, () => {
  const site = LANDMARKS.find(r => r.id === id);
  const [lat,lon,angle,parts] = WAVE4_SURVEY[id];
  assert.deepEqual([site.lat,site.lon,site.rotationDeg],[lat,lon,angle]);
  const root = createLandmark(id,{ THREE }), copy = createLandmark(id,{ THREE });
  assert.equal(digest(root),digest(copy));
  const [near,far] = root.levels.map(l => l.object);
  assert.ok(measure(near).triangles > measure(far).triangles);
  let matches = 0;
  near.traverse(o => {
    if (!(o.geometry instanceof THREE.BoxGeometry) || !o.instanceMatrix) return;
    const m = o.instanceMatrix.array;
    for (let i=0; i<m.length; i+=16) {
      if (Math.abs(Math.hypot(m[i],m[i+1],m[i+2])-width)<.001 &&
          Math.abs(Math.hypot(m[i+4],m[i+5],m[i+6])-height)<.001) matches++;
    }
  });
  assert.equal(matches,count);
  for (const model of [near,far]) {
    const { box,minH,maxH,overlap } = modelFootprint(model);
    assert.ok(Math.abs(minH)<.001 && Math.abs(maxH-site.heightM)<.001);
    assert.ok(box.maxX-box.minX <= site.footprint.width+6);
    assert.ok(box.maxY-box.minY <= site.footprint.depth+6);
    for (const p of parts.filter(p => p.type === 'b')) {
      for (const rings of shells(p)) {
        const plan = rings.map(ring => ring.map(([x,z]) => [x,-z]));
        const area = Math.abs(plan.reduce((sum,ring) => sum + signedArea(ring),0));
        if (area > 100) assert.ok(overlap(plan,0,site.heightM).plan > area*.94, p.role);
        for (const hole of plan.slice(1)) {
          assert.ok(overlap([hole],0,site.heightM).plan < Math.abs(signedArea(hole))*.03);
        }
      }
    }
  }
  disposeLandmark(root);
  disposeLandmark(copy);
});
