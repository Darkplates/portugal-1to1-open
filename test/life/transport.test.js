import test from 'node:test';
import assert from 'node:assert/strict';
import { THREE } from './three.mjs';
import { LifeModels } from '../../client/life/models.js';
import { CONSISTS } from '../../client/life/transit.js';

const names = ['bus','busStcp','motorbike','tram','portoTram','funicular','moliceiro','catamaran','ferry',
  ...Object.values(CONSISTS).flatMap(c => [c.front,c.middle])];

function submit() {
  const life = new LifeModels({ THREE, scene: new THREE.Group(), origin: { local: (e,n,h) => [e,h,-n] } });
  for (const name of names) {
    for (const distance of [10,50,200]) life.put(name,{e:-14,n:distance,h:3},.24,0,72);
  }
  life.end();
  return life;
}

test('transport retains three placements in one shared batch at all viewing distances', () => {
  const a = submit(), b = submit();
  try {
    assert.equal(a.stats().draws, names.length);
    assert.equal(a.stats().instances, names.length*3);
    for (const name of names) {
      const {mesh,triangles} = a.batch(name);
      assert.equal(mesh.material,a.roadMaterial);
      assert.ok(triangles <= 1024, name);
      assert.deepEqual(mesh.positions, [10,50,200].map(n => [-14,3.067,-n]));
      assert.deepEqual(mesh.geometry.attributes,b.batch(name).mesh.geometry.attributes);
    }
  } finally { a.dispose(); b.dispose(); }
});

test('heritage poles, modern collectors and painted stems keep distinct silhouettes', () => {
  const life = new LifeModels({ THREE, scene: new THREE.Group() });
  function points(name, predicate) {
    const {position, lifeGlow} = life.batch(name).mesh.geometry.attributes;
    const matches = [];
    for (let i = 0; i < position.count; i++) {
      const [x,y,z] = position.array.subarray(3*i, 3*i+3);
      if (predicate(x,y,z,lifeGlow.array[i])) matches.push([x,y,z]);
    }
    return matches;
  }
  try {
    for (const [name,sign] of [['tram',1],['portoTram',-1]]) {
      const shoe = points(name, (x,y) => y > 4.65);
      assert.ok(shoe.length && shoe.every(([x,,z]) => Math.abs(x) < .14 && sign*z > 2.2));
    }
    for (const name of ['emuLisbonCab','emuPortoCab','articulatedCoach']) {
      assert.ok(points(name, (x,y) => y > 5 && Math.abs(x) > .8).length, name);
    }
    for (const name of ['bus','busStcp']) {
      assert.ok(points(name, (x,y,z) => Math.abs(x) > 1.5 && y > 2 && z < -5.3).length);
      assert.ok(points(name, (x,y,z,glow) => glow > .9 && y > 2.6 && z < -5.3).length);
    }
    assert.ok(points('moliceiro', (x,y,z) => z < -6 && y > 2.5).length);
    assert.ok(points('moliceiro', (x,y,z) => z > 6 && y > 1.9).length);
    for (const name of ['xavega','xavega@far']) {
      assert.ok(points(name, (x,y,z) => z < -5 && y > 3.1).length);
    }
  } finally { life.dispose(); }
});
