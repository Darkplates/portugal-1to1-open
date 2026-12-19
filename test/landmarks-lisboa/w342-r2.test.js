import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { HEADLESS_THREE as THREE } from '../landmarks/headless-three.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/lisboa/index.js';
import { SURVEY } from '../../client/landmarks/lisboa/survey-data.js';
import { WAVE4_SURVEY } from '../../client/landmarks/lisboa/wave4-survey-data.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import { measure } from './w342-audit.mjs';

const cases = [
  ['gulbenkian','wood',6],
  ['forte-de-sao-juliao-da-barra','granite',7.2],
  ['fundacao-champalimaud','glass',7.55],
  ['estadio-da-luz','red',31.7],
  ['estadio-jose-alvalade','green',32.2],
  ['centro-cultural-de-belem','lioz',5.26],
];

function contains(rings,x,z) {
  if (pointInPolygon(rings,x,z)) return true;
  // Survey coordinates are rounded to centimetres. Allow 1 mm at a boundary.
  return rings.some(ring=>ring.some(([a,b],i)=>{
    const [u,v]=ring[(i+1)%ring.length], dx=u-a, dz=v-b;
    const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz || 1)));
    return Math.hypot(x-a-dx*t,z-b-dz*t)<.001;
  }));
}

function digest(root) {
  const hash=createHash('sha256');
  root.traverse(o=>{
    if (!o.isMesh) return;
    hash.update(o.material.name).update(o.geometry.attributes.position.array);
    if (o.instanceMatrix) hash.update(o.instanceMatrix.array);
  });
  return hash.digest('hex');
}

for (const [id,material,datum] of cases) test(id+' keeps each component inside a surveyed plan',()=>{
  const record=LANDMARKS.find(l=>l.id===id);
  const [lat,lon,rotation,parts]=(SURVEY[id]??WAVE4_SURVEY[id]);
  assert.deepEqual([record.lat,record.lon,record.rotationDeg],[lat,lon,rotation]);
  const stadium=parts[0].role==='stadium';
  const plans=stadium ? [[parts[0].points[0]]] :
    parts.filter(p=>!(p.role==='site' && id==='centro-cultural-de-belem')).map(p=>p.points);
  const build=()=>createLandmark(id,{THREE,settings:{quality:'high'}});
  const first=build(), second=build();
  try {
    assert.equal(digest(first),digest(second));
    assert.equal(first.levels.length,2);
    const [near,far]=first.levels.map(l=>l.object);
    assert.ok(measure(far).triangles < measure(near).triangles);
    assert.ok(measure(first).triangles<=60000);
    for (const root of [near,far]) {
      let top=-Infinity, bottom=Infinity, signature=0;
      const matched=new Set();
      root.traverse(mesh=>{
        if (!mesh.isMesh) return;
        mesh.updateMatrix();
        const pos=mesh.geometry.attributes.position.array;
        for (let k=0;k<(mesh.isInstancedMesh ? mesh.count : 1);k++) {
          const m=mesh.isInstancedMesh ? mesh.instanceMatrix.array.subarray(k*16,k*16+16) : mesh.matrix.elements;
          const size=mesh.isInstancedMesh ? pos.length : 9;
          for (let start=0;start<pos.length;start+=size) {
            const vertices=[];
            let high=-Infinity;
            for (let j=start;j<start+size;j+=3) {
              const x=pos[j],y=pos[j+1],z=pos[j+2];
              const h=m[1]*x+m[5]*y+m[9]*z+m[13];
              top=Math.max(top,h);
              high=Math.max(high,h);
              bottom=Math.min(bottom,h);
              if (Math.abs(h-datum)<.001 && mesh.material.name==='landmark.'+material) signature++;
              vertices.push([m[0]*x+m[4]*y+m[8]*z+m[12],m[2]*x+m[6]*y+m[10]*z+m[14]]);
            }
            // A broad fort site must not mask a detached lantern or roof.
            const index=plans.findIndex((rings,n)=>{
              if (id==='forte-de-sao-juliao-da-barra' && high>7.21) {
                if (high>8.46 ? parts[n].role!=='lighthouse' :
                    !['lighthouse','barrack'].includes(parts[n].role)) return false;
              }
              return vertices.every(([x,z])=>contains(rings,x,z));
            });
            if (index<0) assert.fail(mesh.material.name+' outside footprint '+JSON.stringify(vertices.slice(0,4)));
            matched.add(index);
          }
        }
      });
      assert.ok(signature>=3,'missing '+material+' at '+datum);
      assert.ok(Math.abs(top-record.heightM)<.025,'top '+top);
      assert.ok(Math.abs(bottom)<.001);
      assert.ok(matched.size>=Math.min(3,plans.length));
    }
  } finally {
    disposeLandmark(first);
    disposeLandmark(second);
  }
});
