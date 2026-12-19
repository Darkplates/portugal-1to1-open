import assert from 'node:assert/strict';
import { test } from './bake.mjs';
import { localTimeToUtc, solarPosition } from '../../client/engine/solar.js';
import { bridgeDeckHeight, BRIDGE_PLACEMENTS } from '../../client/landmarks/bridge-decks.js';
import { RAINHA_SANTA_ISABEL_GRADES, SANTA_CLARA_GRADE } from '../../client/landmarks/bridge-crossing-surveys.js';
import { bridgeLightPlan, bridgeRadiance } from '../../client/landmarks/bridge-light-plans.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { mount, version } from './bridge-night-r27.mjs';
import cameras from '../../tools/qa/cameras/polish-w341-r28.json' with { type: 'json' };

const guadiana = 'ponte-internacional-do-guadiana';
const saoJoao = 'ponte-sao-joao';
const santaClara = 'ponte-de-santa-clara';
const isabel = 'ponte-rainha-santa-isabel';
const luis = 'ponte-dom-luis-i';

test('all eleven major bridge audit cameras have absolute heights and full night lighting', () => {
  const night = validateCameras(cameras,{ complete: true }).filter(pose=>pose.time===22);
  const expected = new Map([
    [guadiana,42],['ponte-25-de-abril',250],['ponte-vasco-da-gama',600],
    ['ponte-da-arrabida',24],['ponte-do-infante',47],[luis,66],[saoJoao,52],
    ['ponte-do-freixo',44],['ponte-da-leziria',42],[santaClara,14],[isabel,21],
  ]);
  assert.equal(night.length, expected.size);
  for (const [id,count] of expected) {
    const poses = night.filter(pose=>pose.name.startsWith(id+'-night-'));
    assert.equal(poses.length,1,id);
    for (const { h, eye, lat, lon, date, time } of poses) {
      assert.ok(h>0 && eye===undefined,id);
      assert.ok(solarPosition(lat,lon,localTimeToUtc(date,time,'Europe/Lisbon')).elevation < -8,id);
    }
    const plan = bridgeLightPlan(id);
    assert.equal(plan.length,count,id);
    for (const { kind, x, y, z } of plan)
      assert.ok([x,y,z,...bridgeRadiance(id,kind)].every(Number.isFinite),id);
  }
});

test('Guadiana low lights stay on the deck edge and share one night batch with its obstruction markers', async () => {
  const deck = bridgeLightPlan(guadiana).filter(head=>head.kind==='deck');
  assert.equal(deck.length,40);
  for (const { x,y,z } of deck) {
    assert.ok(Math.abs(x)<333);
    assert.equal(y,24.6+.86);
    assert.ok(Math.abs(Math.abs(z)-7.84)<1e-10);
  }
  const markers = bridgeLightPlan(guadiana).filter(head=>head.kind==='aviation');
  assert.deepEqual(markers.map(({ x,y,z })=>[x,y,z]),[[-162,100.16,0],[162,100.16,0]]);
  const { sample, scene, runtime } = mount(await version(),guadiana);
  try {
    const lamps=sample(0,83,420);
    assert.equal(lamps.length,42);
    assert.equal(scene.children.filter(mesh=>mesh.visible && mesh.geometry?.attributes.aLight).length,1);
    assert.equal(lamps.filter(lamp=>lamp.radiance[2]>1.5).length,40);
    assert.ok(lamps.every(lamp=>lamp.cutoff===3950 && lamp.range<.65*lamp.cutoff));
    assert.deepEqual(sample(0,83,420,0),[]);
    assert.deepEqual(sample(0,83,4501),[]);
  } finally { runtime.dispose(); }
});

test('railway service lights sit at the edge and Luiz I has separate upper and lower mount heights', () => {
  for (const { kind,x,y,z } of bridgeLightPlan(saoJoao)) {
    assert.equal(kind,'footway');
    assert.ok(Math.abs(x)<BRIDGE_PLACEMENTS[saoJoao][3]/2);
    assert.equal(y,64.8+1.1);
    assert.equal(Math.abs(z),5.7);
  }
  const heads=bridgeLightPlan(luis);
  assert.equal(heads.filter(({ y,z })=>y===62.5+1.08 && Math.abs(z)===4.99).length,46);
  assert.equal(heads.filter(({ y,z })=>y===10.5+4.5 && Math.abs(z)===4.3).length,20);
});

test('Coimbra lamp rows follow the same grade controls as their deck edges', () => {
  for (const { x,y,z } of bridgeLightPlan(santaClara)) {
    assert.equal(Math.abs(z),8.74);
    assert.ok(Math.abs(y-bridgeDeckHeight(SANTA_CLARA_GRADE,x)-5)<1e-10);
  }
  const heads=bridgeLightPlan(isabel).filter(head=>head.kind==='deck');
  for (let i=0;i<heads.length;i+=2) {
    const [a,b]=heads.slice(i,i+2);
    assert.equal(a.x,b.x);
    assert.equal(a.y,bridgeDeckHeight(RAINHA_SANTA_ISABEL_GRADES[0],a.x)+7);
    assert.equal(b.y,bridgeDeckHeight(RAINHA_SANTA_ISABEL_GRADES[1],b.x)+7);
    assert.equal(a.z,-14.23);
    assert.equal(b.z,14.23);
  }
});
