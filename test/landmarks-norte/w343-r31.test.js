import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { buildWater } from '../../client/ground/water.js';
import { profiledBridgeRoad } from '../../client/ground/bridge-roads.js';
import { SAO_GONCALO_DECK, saoGoncaloApproaches } from '../../client/ground/sao-goncalo-approaches.js';
import { bridgeGradeProfile } from '../../client/landmarks/bridge-decks.js';
import { DAM_SITES, projectDam } from '../../client/landmarks/norte/dam-sites.js';
import { build as buildNorte } from '../../client/landmarks/norte/build.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import { bridgeRays } from '../ground/bridge-contact-mesh.mjs';
import { readBridgeTile } from '../ground/bridge-contact-screen.mjs';
import { mountedContacts, selectedScreen } from '../landmarks/bridge-contact-r26.mjs';
import { project, tileOf } from '../../shared/geo.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { adapter as THREE, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { digest } from './w343-checks.mjs';

const read = file => JSON.parse(readFileSync(new URL(file,import.meta.url),'utf8'));
const budgets = read('./w343-r31-budgets.json');
const cameras = read('../../tools/qa/cameras/polish-w343-r31.json');
const v10 = 'data/tiles-v10', v11 = 'data/tiles-v11';
const fixture = root => ({ skip: !existsSync(root+'/manifest.json') && 'The terrain bake is unavailable' });
const ctx = { THREE, groundZ:0, settings:{quality:'high'} };
const amarante = 'ponte-sao-goncalo';
const tileAt = (root,e,n) => readBridgeTile(root,'0/'+tileOf(0,e,n).join('/'));

test('the restored bridge deck agrees with W354 on both banks', fixture(v10), () => {
  assert.deepEqual(bridgeGradeProfile(amarante), [[-34.397,72.22],[34.392,72.22]]);
  const row = selectedScreen().rows.find(row=>row.id===150016241);
  const {full,cost} = mountedContacts(row);
  assert.equal(full.probes,60);
  assert.equal(full.missing,0);
  assert.ok(full.max<.01);
  assert.deepEqual(cost,{triangles:552,draws:7});
  for (const [id,points] of saoGoncaloApproaches.filter(([way])=>[1241658640,1276613691,150016239].includes(way))) {
    const [e,n] = points[0];
    const tile = tileAt(v10,e,n);
    const source = tile.roads.find(road=>road.id===id);
    const join = profiledBridgeRoad(tile,source).road;
    assert.ok(join.saoGoncaloApproach);
    const endpoint = Array.from(join.z).find((_,i) =>
      Math.hypot(tile.originX+join.pts[2*i]-e,tile.originY+join.pts[2*i+1]-n)<.02);
    assert.ok(Math.abs(endpoint+.05-SAO_GONCALO_DECK)<.01, String(id));
    const span = tile.roads.find(road=>road.id===150016241);
    const { decks } = buildNorte({...tile,roads:[source,span]}).data;
    for (const owned of [false,true]) {
      const contacts = decks.filter(deck=>Boolean(deck.boarding)===owned).flatMap(({pts,z})=>
        Array.from(z).filter((_,i)=>Math.hypot(tile.originX+pts[2*i]-e,tile.originY+pts[2*i+1]-n)<.02));
      assert.ok(contacts.length && contacts.every(h=>Math.abs(h-SAO_GONCALO_DECK)<.01),String(id));
    }
  }
});

test('all three original arch crowns clear the highest decoded water surface', fixture(v11), () => {
  const bridge = LANDMARKS.find(site=>site.id===amarante);
  const [e,n] = project(0,bridge.lon,bridge.lat), angle=bridge.rotationDeg*Math.PI/180;
  const root = createLandmark(amarante,ctx);
  try {
    const arches = partsFor(root).filter(part=>part.instance===undefined && part.material.endsWith('.sandstone'));
    assert.equal(arches.length,3);
    for (const [i,station] of [-22.75,0,22.75].entries()) {
      const positions=Float32Array.from(arches[i].triangles.flat(2));
      const indices=Uint32Array.from({length:positions.length/3},(_,k)=>k);
      const crown= i===1 ? 71.32 : 70.57;
      const underside={x:station,y:0,expected:crown,rail:false};
      bridgeRays([{key:'gnd.asphalt',positions,indices}],[underside],.125);
      assert.ok(Math.abs(underside.h-crown)<.03, 'Arch crown: '+underside.h);
      const x=e+Math.cos(angle)*station,y=n-Math.sin(angle)*station;
      const tile=tileAt(v11,x,y);
      const water={x:x-tile.originX,y:y-tile.originY,expected:100,rail:false};
      bridgeRays(buildWater(tile).map(mesh=>({...mesh,key:'gnd.asphalt'})),[water],60);
      assert.ok(underside.h-water.h>4.1, 'Water surface: '+water.h);
    }
  } finally { disposeLandmark(root); }
});

for (const [id,before] of Object.entries(budgets)) {
  test(id+' retains its budget and has attached industrial details at every tier', () => {
    const site=DAM_SITES[id];
    for (const [tier,baseline] of before.entries()) {
      const a=createLandmark(id,ctx,tier),b=createLandmark(id,ctx,tier);
      try {
        const {triangles,draws}=meshStats(a), parts=partsFor(a);
        assert.ok(triangles<=baseline.triangles*1.25 && draws<=baseline.draws,JSON.stringify({id,tier,triangles,draws}));
        assert.equal(digest(parts),digest(partsFor(b)));
        const concrete=parts.filter(p=>p.material.endsWith('.concrete')).flatMap(p=>p.points);
        const steel=parts.filter(p=>p.material.endsWith('.damGate')).flatMap(p=>p.points);
        if (site.plantFacade) {
          assert.ok(steel.some(p=>p[1]>site.crest+2), 'gantry above the pier heads');
          const [x,z]=site.plant.ring[0];
          assert.ok(concrete.some(([a,y,b])=>Math.hypot(a-x,b-z)<.002 && Math.abs(y-site.plant.floor)<.002),
            'the surveyed plant corner retains its foundation');
          assert.ok(concrete.some(([,y])=>Math.abs(y-site.plant.floor-site.plantHeight+site.plantFacade.roofRise)<.002),
            'the raised roof is seated on the eaves');
        } else {
          for (const {at:[x,z]} of site.spillways) {
            const [station]=projectDam(site,x,z,[0,0,0]);
            assert.ok(steel.some(([a,y,b])=>Math.abs(projectDam(site,a,b,[0,0,0])[0]-station)<5 &&
              Math.abs(y-site.spillSill)<.002),'each mouth starts at the mapped sill');
            assert.ok(concrete.some(([a,y,b])=>Math.abs(projectDam(site,a,b,[0,0,0])[0]-station)<5 &&
              Math.abs(y-site.spillSill+site.faceChutes.drop)<.002),'each chute descends to its return');
          }
        }
      } finally { disposeLandmark(a); disposeLandmark(b); }
    }
  });
}

test('Round 31 uses clear absolute-altitude views with side distances in range', fixture(v11), () => {
  assert.deepEqual(cameras.map(shot=>shot.name),[amarante,...Object.keys(budgets)].map(id=>'r31-'+id));
  const world=createWorld(tileReader(v11));
  for (const shot of cameras) {
    const [e,n]=project(0,shot.lon,shot.lat), [x,y]=project(0,shot.target.lon,shot.target.lat);
    const distance=Math.hypot(e-x,n-y);
    if (shot.name!=='r31-'+amarante) assert.ok(distance>=120 && distance<=250,shot.name);
    assert.ok(shot.eye===undefined && Number.isFinite(shot.h),shot.name);
    assert.equal(checkPose(world,shot).before.bad,false,shot.name);
  }
});
