import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { onlyWithBake } from '../bake.mjs';
import { gunzipSync } from 'node:zlib';
import { ARCH, ROAD, STYLE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { residentMembraneRepair, residentRoofGeometry } from '../../client/buildings/resident-roofs.js';

const roof = style => ({
  ring:[[0,0],[24,0],[24,20],[0,20]], holes:[],
  finish:{arch:ARCH.MODERN_APARTMENT,style},
});

function fitting(kind, style, compact=false) {
  const faces=[];
  assert.ok(residentRoofGeometry({},roof(style),25,{kind,seed:42},
    (_mesh,points,tone)=>faces.push({points,tone}),()=>{},null,compact));
  return faces;
}

test('Lisbon thermal fittings separate pitch-black glass, white tanks and rust-streaked housings', () => {
  const colors = kind => fitting(kind,STYLE.LISBOA_MODERN).map(face=>face.tone);
  assert.equal(colors('solar')[0],0x071627);
  assert.ok(colors('solar').includes(0xffffff));
  assert.ok(colors('bulkhead').includes(0x925432));
  assert.ok(colors('dish').includes(0xffffff));
  assert.equal(fitting('solar',STYLE.ALGARVE)[0].tone,0x132d43);
  assert.deepEqual(fitting('bulkhead',STYLE.ALGARVE),[]);
});

test('compact aerials thicken within the existing triangle and height envelope', () => {
  const tall=fitting('antenna',STYLE.LISBOA_MODERN);
  const compact=fitting('antenna',STYLE.LISBOA_MODERN,true);
  const width = faces => Math.hypot(...faces[0].points[0].map((value,i)=>value-faces[0].points[1][i]));
  for (const faces of [tall,compact]) {
    assert.equal(faces.reduce((sum,face)=>sum+face.points.length-2,0),16);
    assert.ok(Math.max(...faces.flatMap(face=>face.points.map(point=>point[2])))<28);
  }
  assert.ok(width(compact)>width(tall) && width(compact)<.30);
});

test('dark membrane repair is bounded and deterministic on a real roof plane', () => {
  const patches = () => {
    const result=[];
    residentMembraneRepair({},roof(STYLE.LISBOA_MODERN),25,42,
      (_mesh,points,tone)=>result.push({points,tone}));
    return result;
  };
  const faces=patches();
  assert.deepEqual(faces,patches());
  assert.equal(faces.reduce((sum,face)=>sum+face.points.length-2,0),5);
  for (const {points} of faces) for (const [x,y,z] of points) {
    assert.ok(x>0 && x<24 && y>0 && y<20);
    assert.ok(z>25 && z<25.045);
  }
});

onlyWithBake('Quinta Nova looks from the pavement to the apartment facade without crossing a vehicle lane', () => {
  const cameras=JSON.parse(readFileSync(new URL('../../tools/qa/cameras/buildings-sample-r39.json',import.meta.url)));
  const {lon,lat,h,yaw}=cameras.find(({name})=>name==='amadora-marquises-street');
  const [e,n]=project(0,lon,lat);
  const [tx,ty]=tileOf(0,e,n);
  const load=(x,y)=>decodeTile(gunzipSync(readFileSync(new URL(`../../data/tiles-v10/0/0/${x}/${y}.bin.gz`,import.meta.url))));
  const tile=load(tx,ty);
  const [x,y]=[e-tile.originX,n-tile.originY];
  assert.ok(Math.abs(h-terrainSampler(tile)(x,y)-1.7)<.015);
  const owner=load(-186,-197);
  const building=owner.buildings.find(({id})=>id===813435218);
  assert.equal(building.levels,4);
  const [leftX,leftY,rightX,rightY]=building.ring.subarray(124,128);
  const [dx,dy]=[-Math.sin(yaw),Math.cos(yaw)];
  const [sx,sy]=[rightX-leftX,rightY-leftY];
  const [px,py]=[leftX+owner.originX-e,leftY+owner.originY-n];
  const determinant=dx*sy-dy*sx;
  const distance=(px*sy-py*sx)/determinant;
  const along=(px*dy-py*dx)/determinant;
  assert.ok(distance>=15 && distance<=25,distance);
  assert.ok(along>=0 && along<=1);
  assert.ok(Math.abs(determinant)/Math.hypot(sx,sy)>.95);
  for (const site of [tile,owner]) for (const road of site.roads.filter(({cls})=>cls<=ROAD.SERVICE)) {
    for (let i=0;i<road.pts.length-3;i+=2) {
      const [a,b,c,d]=road.pts.subarray(i,i+4);
      const length=(c-a)**2+(d-b)**2;
      if (!length) continue;
      const gap=(px,py)=>{
        const t=Math.max(0,Math.min(1,((px-a)*(c-a)+(py-b)*(d-b))/length));
        return Math.hypot(px-a-t*(c-a),py-b-t*(d-b));
      };
      for (let j=0;j<=32;j++) {
        assert.ok(gap(e-site.originX+dx*distance*j/32,n-site.originY+dy*distance*j/32)>(road.width??0)/2+1);
      }
    }
  }
});

test('720p readbacks retain strong roof cues up to 250 m and the profiles stay within budget', () => {
  const load = name => JSON.parse(readFileSync(new URL(`./r41/${name}.json`,import.meta.url)));
  const frames=load('readback');
  for (const name of ['amadora-resident-roofs','benfica-resident-roofs',
    'reboleira-roofs-120m','reboleira-roofs-200m','reboleira-roofs-250m']) {
    assert.ok(frames[name].roofMoreThan20>=2000,name);
  }
  for (const name of ['gpu','gpu-compact']) {
    const views=Object.values(load(name));
    assert.equal(views.length,3);
    for (const {baseline,candidate} of views) {
      assert.equal(baseline.frames,120);
      assert.equal(candidate.frames,120);
      assert.equal(candidate.draws,baseline.draws);
      assert.ok(candidate.p95-baseline.p95<=.4);
    }
  }
});
