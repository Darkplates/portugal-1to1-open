import assert from 'node:assert/strict';
import test from 'node:test';
import { createLandmark, disposeLandmark, getLandmarkParts } from '../../client/landmarks/centro/index.js';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';

const subtract = (a,b) => a.map((v,i)=>v-b[i]);
const dot = (a,b) => a.reduce((s,v,i)=>s+v*b[i],0);
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];

function firstHit(origin, direction, triangles) {
  let distance = Infinity;
  for (const [a,b,c] of triangles) {
    const ab = subtract(b,a), ac = subtract(c,a), normal = cross(direction,ac), scale = dot(ab,normal);
    if (Math.abs(scale) < 1e-8) continue;
    const local = subtract(origin,a), u = dot(local,normal)/scale;
    const q = cross(local,ab), v = dot(direction,q)/scale, t = dot(ac,q)/scale;
    if (u >= -1e-8 && v >= -1e-8 && u+v <= 1+1e-8 && t > 1e-8) distance = Math.min(t,distance);
  }
  return distance;
}

function faceRay(a,b,offset) {
  const [dx,dz] = [b[0]-a[0],b[1]-a[1]], width = Math.hypot(dx,dz);
  const [u,v] = [dx/width,dz/width];
  return { eye: y=>[(a[0]+b[0])/2-v*offset,y,(a[1]+b[1])/2+u*offset], inward:[v,0,-u] };
}

function eachTier(id, verify) {
  for (const tier of [0,1,2]) {
    const model = createLandmark(id,{ THREE,settings:{quality:'high'} },tier);
    try { verify(partsFor(model),tier); }
    finally { disposeLandmark(model); }
  }
}

test('Castelo Novo retains daylight in all four bell arches at all three LODs', () => {
  const id = 'castelo-de-castelo-novo';
  const tower = getLandmarkParts(id).find(p=>p.id===219475401);
  const ring = tower.rings[0];
  eachTier(id,(parts,tier)=>{
    const masonry = parts.filter(p=>p.material==='landmark.granite' || p.material==='landmark.lioz')
      .flatMap(p=>p.triangles??[]);
    assert.ok(masonry.length>0);
    for (const [i,a] of ring.entries()) {
      const { eye,inward } = faceRay(a,ring[(i+1)%ring.length],.30);
      assert.ok(firstHit(eye(tower.y+8.1),inward,masonry)>2.0,`LOD ${tier} opening ${i} is not backed by a false wall`);
      assert.ok(firstHit(eye(tower.y+9.6),inward,masonry)<.32,`LOD ${tier} opening ${i} retains its spandrel`);
    }
  });
});

test('Aveiro library retains deep horizontal slits in the curved brick screen', () => {
  const id = 'biblioteca-universidade-aveiro';
  const hull = getLandmarkParts(id)[0];
  const { eye,inward } = faceRay(hull.rings[0][10],hull.rings[0][12],.40);
  eachTier(id,(parts,tier)=>{
    const opaque = parts.filter(p=>p.material==='landmarks-centro.brick')
      .flatMap(p=>p.triangles??[]);
    assert.ok(opaque.length>0);
    for(const y of [2.77,7.05,10.94]){
      const passage=firstHit(eye(y),inward,opaque);
      assert.ok(passage>1.98,`LOD ${tier} slit ${y} remains open across the curved screen`);
      assert.ok(firstHit(eye(y+.95),inward,opaque)<1.9,`LOD ${tier} retains the brick screen above slit ${y}`);
    }
  });
});
