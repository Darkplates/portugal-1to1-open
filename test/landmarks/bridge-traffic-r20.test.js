import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from './bake.mjs';
import { RF } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { createLandmark, disposeLandmark, prepareLandmarkLevels } from '../../client/landmarks/models.js';
import { bridgeForLine } from '../../client/landmarks/bridge-decks.js';
import { bridgeLineParts, bridgeTrafficProfile, bridgeTransitDatum } from '../../client/landmarks/bridge-line-profile.js';
import { bridgeRoadParts } from '../../client/ground/roads.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { adapter, bounds3, partsFor } from './elevations.mjs';
import { bridgeCoordinates, mappedRoads, railWitnesses, roadWitnesses, trafficBridges } from './traffic-evidence.mjs';

const near = (a, b) => Math.abs(a - b) < 1e-4;
const highProof = {
  'ponte-25-de-abril': [['road',82,2277,29.2], ['railway',73,2277,10.4]],
  'ponte-vasco-da-gama': [['road',50,826,30.6]],
  'ponte-da-arrabida': [['road',70,498.55,26.4]],
  'ponte-dom-luis-i': [['road',10.5,178.8,8.8], ['railway',62.5,411.4,10.3]],
};

test('all bridge traffic views use June 21 at 15:00 and Batalha is photographed from 400 to 800 m', () => {
  const views = validateCameras(JSON.parse(readFileSync(new URL(
    '../../tools/qa/cameras/polish-w341-r20.json', import.meta.url))), { complete: true });
  assert.equal(views.length, 20);
  for (const id of Object.keys(trafficBridges)) {
    const poses = views.filter(p => p.name.startsWith(id+'-'));
    assert.equal(poses.length, 4);
    for (const {time,date,h,eye} of poses) {
      assert.equal(time,15);
      assert.equal(date,'2026-06-21');
      assert.ok(Number.isFinite(h));
      assert.equal(eye,undefined);
    }
  }
  for (const id of ['castelo-de-guimaraes','mosteiro-da-batalha']) {
    const poses = views.filter(p => p.name.startsWith(id+'-'));
    assert.equal(poses.length,2);
    for (const p of poses) {
      assert.equal(p.time,21.5);
      if (id.startsWith('mosteiro')) {
        const [e,n] = project(0,p.lon,p.lat), [x,y] = project(0,p.target.lon,p.target.lat);
        const distance = Math.hypot(x-e,y-n,p.h-p.target.h);
        assert.ok(distance>=400 && distance<=800);
      }
    }
  }
});

for (const [id, proof] of Object.entries(highProof)) {
  test(id + ' v10 traffic datums match the actual road and rail surfaces in all LODs', t => {
    const root = prepareLandmarkLevels(createLandmark(id,{THREE:adapter}));
    try {
      for (const { object } of root.levels) {
        const parts = partsFor(object,false).map(p=>bounds3([p]));
        for (const [kind,h,length,width] of proof) {
          assert.ok(parts.some(p=>near(p.top,h) && near(p.maxX-p.minX,length) &&
            near(p.maxY-p.minY,width)), kind+' support surface at '+h);
        }
      }
    } finally { disposeLandmark(root); }
    const coordinates = bridgeCoordinates(id);
    const mismatches = [];
    for (const { tile, road } of mappedRoads(id)) {
      const { range, height } = bridgeTrafficProfile(0,road.id);
      const original = road.z.slice();
      const graded = bridgeLineParts(tile,road);
      assert.deepEqual(road.z,original);
      assert.deepEqual(graded,bridgeLineParts(tile,road));
      if (id==='ponte-25-de-abril') {
        // The shared adapter is a compatible replacement for the existing
        // Ground splitter on the two through ways per traffic class.
        const previous = bridgeRoadParts(tile,road,bridgeForLine(0,road.id));
        assert.equal(previous.length,graded.length);
        for (const [i,part] of graded.entries()) {
          assert.equal(part.owner,previous[i].owner);
          assert.deepEqual(part.road.pts,previous[i].road.pts);
          assert.ok(part.road.z.every((h,j)=>near(h,previous[i].road.z[j])));
        }
      }
      for (let i=0;i<road.z.length;i++) {
        const [x] = coordinates.local(tile.originX+road.pts[2*i],tile.originY+road.pts[2*i+1]);
        if (x>=range[0] && x<=range[1]) mismatches.push(road.z[i]-height);
      }
      for (const { road: part, owner } of graded) {
        for (let i=0;i<part.z.length;i++) {
          const [x] = coordinates.local(tile.originX+part.pts[2*i],tile.originY+part.pts[2*i+1]);
          if (owner || x>=range[0]-.00001 && x<=range[1]+.00001) {
            assert.ok(near(part.z[i],height),road.id+' near '+x);
          }
        }
      }
    }
    assert.ok(mismatches.length>20);
    const min = Math.min(...mismatches), max = Math.max(...mismatches);
    assert.ok(min < -4);
    t.diagnostic('v10 legacy deck error in metres, min/max: '+min.toFixed(2)+' / '+max.toFixed(2));
    const roadStation = id==='ponte-dom-luis-i'?30:0;
    const proposed = roadWitnesses(id,roadStation,70,true);
    assert.ok(proposed.length);
    for (const p of proposed) assert.ok(near(p.h,bridgeForLine(0,p.way).height));
    if (trafficBridges[id].train) {
      const train = railWitnesses(id,0,70);
      assert.ok(train.length>2);
      for (const p of train) assert.equal(bridgeTransitDatum(0,p.route,p.e,p.n,p.h),proof.at(-1)[1]);
    }
  });
}

test('approach joins keep a continuous model datum and stay outside replacement masks', () => {
  for (const [id, {approach}] of Object.entries(trafficBridges)) {
    const {world} = bridgeCoordinates(id);
    for (const way of approach) {
      const profile = bridgeTrafficProfile(0,way);
      const [lo,hi] = profile.range;
      assert.equal(profile.bridge,undefined);
      for (const x of [lo,hi]) {
        const [a,b]=world(x-2),[c,d]=world(x+2);
        const tile={zone:0,originX:a,originY:b};
        const road={id:way,flags:RF.BRIDGE,pts:[0,0,c-a,d-b],z:[47,47]};
        const [part]=bridgeLineParts(tile,road);
        assert.equal(part.owner,undefined);
        assert.ok(part.road.z.some(h=>near(h,profile.height)));
        assert.equal(part.road.z.length,3);
      }
    }
  }
  for (const [id,route] of [['ponte-25-de-abril','15E'],['ponte-da-arrabida','Porto-Tram-1']]) {
    const [e,n]=bridgeCoordinates(id).world(0);
    assert.equal(bridgeTransitDatum(0,route,e,n,5),5);
  }
  assert.equal(bridgeTrafficProfile(1,10073105),undefined);
  assert.equal(bridgeTrafficProfile(0,440216937),undefined);
});

test('25 de Abril railhead contact is continuous through both approach joins', () => {
  const {world}=bridgeCoordinates('ponte-25-de-abril');
  for (const sign of [-1,1]) {
    const reference=x=>bridgeTransitDatum(0,'Alfa-Sul',...world(sign*x,x>1450?50:0),48,true);
    assert.ok(near(reference(1138.499),73.16));
    assert.ok(near(reference(1138.501),73.16));
    assert.ok(reference(1571)>48.4);
    assert.ok(near(reference(1578.5),48));
    assert.equal(reference(1580),48);
  }
});
