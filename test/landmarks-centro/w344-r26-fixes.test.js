import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { createLandmark, disposeLandmark, getLandmarkParts, LANDMARKS } from '../../client/landmarks/centro/index.js';
import { fitWorldGround } from '../../client/landmarks/centro/w344-round26-ground.js';
import { project } from '../../shared/geo.js';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';

const tiles='data/tiles-v10';
const unavailable=!existsSync(tiles);
const world=unavailable ? undefined : createWorld(tileReader(tiles));
const sites={
  'castelo-de-torres-vedras': [67.3853981531,[12270,10938,8588]],
  'castelo-de-penela': [286.8000594671,[10161,9041,7531]],
  'fortaleza-de-almeida': [750.6270871354,[7093,6997,6433]],
  'castelo-do-sabugal': [765.9889108186,[12904,11464,7888]],
};

function placement(id) {
  const record=LANDMARKS.find(row=>row.id===id);
  const { zone,lon,lat,rotationDeg }=record, [e,n]=project(zone,lon,lat);
  const angle=-rotationDeg*Math.PI/180, c=Math.cos(angle), s=Math.sin(angle);
  const ground=(x,z)=>world.ground(zone,e+c*x+s*z,n+s*x-c*z).h;
  const groundZ=ground(0,0);
  return { record, ground, ctx:{THREE,zone,e,n,groundZ,settings:{quality:'high'}} };
}

function compareGeometry(model) {
  const hash=createHash('sha256');
  model.traverseVisible(mesh=> {
    if (!mesh.isMesh) return;
    hash.update(mesh.material.name);
    for (const attr of Object.values(mesh.geometry.attributes)) hash.update(attr.array);
    if (mesh.geometry.index?.array) hash.update(mesh.geometry.index.array);
    if (mesh.isInstancedMesh) hash.update(mesh.instanceMatrix.array);
  });
  return hash.digest('hex');
}

function checkGrade(path, ground, anchor, skirt) {
  for (let i=1;i<path.length;i++) {
    const [x,y,z]=path[i-1], [u,v,w]=path[i];
    const count=Math.max(1,Math.ceil(Math.hypot(u-x,w-z)));
    for (let j=0;j<=count;j++) {
      const t=j/count, a=x+(u-x)*t, b=z+(w-z)*t;
      const error=anchor+y+(v-y)*t-skirt-ground(a,b);
      assert.ok(Math.abs(error)<2, `unsupported survey foot ${a}, ${b} (${error.toFixed(2)} m)`);
    }
  }
}

function rayTop(parts,x,z) {
  let crest=-Infinity;
  for (const part of parts) for (const [a,b,c] of part.triangles) {
    const dx=b[0]-a[0], dz=b[2]-a[2], ex=c[0]-a[0], ez=c[2]-a[2];
    const u=x-a[0], v=z-a[2], area=dx*ez-ex*dz;
    if (Math.abs(area)<1e-8) continue;
    const l=(u*ez-v*ex)/area, r=(dx*v-dz*u)/area;
    if (l>=0 && r>=0 && l+r<=1) crest=Math.max(crest,a[1]+l*(b[1]-a[1])+r*(c[1]-a[1]));
  }
  return crest;
}

for (const [id,[datum,budgets]] of Object.entries(sites)) {
  test(`${id} is grounded with the runtime v10 datum at all three LODs`, {skip:unavailable}, t=> {
    const { record,ground,ctx }=placement(id);
    assert.ok(Math.abs(ctx.groundZ-datum)<.02);
    const source=getLandmarkParts(id);
    const original=JSON.stringify(source);
    for (const part of fitWorldGround(source,ctx)) {
      if (part.fittedGround) {
        const skirt=id==='fortaleza-de-almeida' ? .31 : .35;
        checkGrade(part.path,ground,ctx.groundZ,skirt);
      }
      if (!part.footing) continue;
      for (const ring of part.rings) for (const [i,a] of ring.entries()) {
        checkGrade(part.footing(a,ring[(i+1)%ring.length]),ground,ctx.groundZ,.28);
      }
    }
    const observed=[];
    for (const [tier,budget] of budgets.entries()) {
      const first=createLandmark(id,ctx,tier), second=createLandmark(id,ctx,tier);
      try {
        assert.equal(compareGeometry(first),compareGeometry(second));
        assert.equal(first.position.y,0,'anchor offset is applied by the engine');
        const parts=partsFor(first);
        const count=parts.reduce((sum,part)=>sum+part.triangles.length,0);
        observed.push(count);
        assert.ok(count<=budget,`tier ${tier} has ${count} triangles against ${budget}`);
        for (const part of parts) for (const [x,y,z] of part.points) {
          assert.ok(Number.isFinite(x) && Number.isFinite(z));
          assert.ok(Number.isFinite(y) && y<record.heightM+10,'height outlier');
        }
        if (id==='fortaleza-de-almeida') {
          assert.equal(rayTop(parts,-20.92929,3.43861),-Infinity,'road 98870520 remains open');
          assert.ok(rayTop(parts,12,28)<753.03-ctx.groundZ,'the former beam clears the R25 eye');
        }
      } finally { disposeLandmark(first); disposeLandmark(second); }
    }
    t.diagnostic(`50 m / 200 m / 500 m triangles ${observed.join(' / ')}`);
    assert.equal(JSON.stringify(getLandmarkParts(id)),original);
  });
}
