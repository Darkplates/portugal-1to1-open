import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { adapter, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, disposeLandmark, getLandmarkParts, LANDMARKS } from '../../client/landmarks/centro/index.js';
import { quality18 } from '../../client/landmarks/centro/w344-round18.js';
import { HEADLESS_THREE } from '../landmarks/headless-three.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import cameras from '../../tools/qa/cameras/polish-w344-r18.json' with { type: 'json' };

// The elevation adapter expands indexed primitives using its own triangle data.
const withElevationClone = Geometry => class extends Geometry {
  clone() {
    const copy = super.clone();
    copy.elevationTriangles = this.elevationTriangles;
    return copy;
  }
};
const THREE = {
  ...adapter,
  BoxGeometry: withElevationClone(adapter.BoxGeometry),
  CylinderGeometry: withElevationClone(adapter.CylinderGeometry),
};

// Registered height, sampled datum, foot, peaks by preset and OSM IDs.
const sites={
  'miradouro-do-sitio-da-nazare':[12,99.90020625599702,-1.87,[9.6479,9.6479,9.6479,9.6479]],
  'portas-do-sol-santarem':[29,100.04733005867394,-16.52,[12.5741,12.4788,12.5953,12.5953]],
  'castelo-e-muralhas-de-obidos':[40,68.83239020341469,-25.95,[15,15,15,15],1275468648,1275468649],
  'pontes-do-forum-aveiro':[8.7,0.42673033895519374,-2.37,[6.3329,6.3329,6.3329,6.3329]],
  'aqueduto-dos-pegoes':[30,99.90566787115672,-2.1411,[29.865,29.865,29.865,29.865]],
  'conimbriga':[10,107.19695388472994,-5.22,[4.56,4.56,4.56,4.56],639972970],
  'aqueduto-de-sao-sebastiao':[19,83.83883590103314,-0.9288,[18.4535,18.4535,18.4535,18.4535],112265805],
  'aqueduto-da-usseira':[32,57.82070944424025,-5.7076,[26.3965,26.3965,26.3965,26.3965],766302832]
};

test('quality18 gives each geometry one material owner across all LODs', () => {
  for (const id of Object.keys(quality18({}))) {
    for (const quality of ['low', 'medium', 'high', 'ultra']) {
      for (const tier of [undefined, 0, 1, 2]) {
        const model = createLandmark(id, { THREE: HEADLESS_THREE, settings: { quality } }, tier);
        const materialsByGeometry = new Map();
        try {
          // Include meshes in the LOD tree even when their range is hidden.
          model.traverse(mesh => {
            if (!mesh.isMesh) return;
            const { geometry, material } = mesh;
            const owner = materialsByGeometry.get(geometry);
            assert.ok(!owner || owner === material,
              `${id} ${quality} tier ${tier ?? 'dynamic'} shares geometry between ${owner?.name} and ${material.name}`);
            materialsByGeometry.set(geometry, material);
          });
          assert.ok(materialsByGeometry.size > 0, id);
        } finally {
          disposeLandmark(model);
        }
      }
    }
  }
});

// For line and point surveys use the physical cross sections, including
// copings, the two Pegoes terminal chambers and the four existing courts.
const widths={
  'sitio-parapet':.39,'medieval-wall':.975,wall:1.1,'obidos-keep':1.5,
  'roman-wall':1.2,'pegoes-aqueduct':1.53,'garden-aqueduct':1.21,
  'usseira-aqueduct':1.175,'forum-bridge':1.38,'ribbon-bridge':1.56
};
const plans={
  'town-gate':[7.06,4.5],lookout:[.54,.9],'roman-villa':[23.7,25.4],
  'roman-house':[32.7,34.7],'roman-forum':[44.7,28.7],'roman-baths':[29.7,35.7]
};

function contains(p) {
  const size=plans[p.role];
  const yaw=p.yaw*Math.PI/180, c=Math.cos(yaw), s=Math.sin(yaw);
  if(size) return ([x,,z])=> Math.abs((x-p.x)*c+(z-p.z)*s)<=size[0]/2+.0001 &&
    Math.abs((z-p.z)*c-(x-p.x)*s)<=size[1]/2+.0001;
  const path=p.deckPath??p.path;
  const keep=p.role==='obidos-keep';
  const polygon=keep?[path.map(([x,,z])=>[x,z])]:p.rings;
  const lines=path??[...polygon[0],polygon[0][0]].map(([x,z])=>[x,0,z]);
  const pieces=lines.slice(1).map(([x,,z],i)=>{
    const [a,,b]=lines[i], dx=x-a,dz=z-b;
    return {a,b,dx,dz,length:dx*dx+dz*dz};
  });
  const tolerance=((widths[p.role]??0)+.0001)**2;
  return ([x,,z])=>{
    if(polygon && pointInPolygon(polygon,x,z)) return true;
    if(p.role==='pegoes-aqueduct' && [path[0],path.at(-1)].some(([u,,v])=>Math.hypot(u-x,v-z)<2.281)) return true;
    for(const {a,b,dx,dz,length} of pieces){
      const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/length));
      if((x-a-dx*t)**2+(z-b-dz*t)**2<=tolerance) return true;
    }
    return false;
  };
}

function checkGeometry(parts,id,survey,control,level) {
  const shapes=survey.filter(p=>p.role!=='reference').map(contains);
  let min=Infinity,max=-Infinity,tris=0;
  for(const part of parts){
    tris+=part.triangles.length;
    for(const [a,b,c] of part.triangles){
      const centre=a.map((v,k)=>(v+b[k]+c[k])/3);
      if(!shapes.some(f=>f(centre))) assert.fail('Crosses survey '+id+' '+centre);
    }
    for(const q of part.points){
      if(!shapes.some(f=>f(q))) assert.fail('Outside '+id+' '+q);
      min=Math.min(min,q[1]);
      max=Math.max(max,q[1]);
    }
  }
  assert.ok(Math.abs(min-control[2])<.002 && Math.abs(max-control[3][level])<.002,'vertical limits '+[min,max]);
  return tris;
}

function digest(model) {
  const hash=createHash('sha256');
  model.traverse(m=>{
    if (!m.isMesh) return;
    hash.update(m.material.name);
    for (const attr of Object.values(m.geometry.attributes)) hash.update(attr.array);
    if (m.isInstancedMesh) hash.update(m.instanceMatrix.array);
    if (m.geometry.index?.array) hash.update(m.geometry.index.array);
  });
  return hash.digest('hex');
}

for (const [id,control] of Object.entries(sites)) {
  test(id+' keeps its own plan, height and deterministic LODs',()=>{
    const record=LANDMARKS.find(r=>r.id===id);
    assert.equal(record.heightM,control[0]);
    assert.deepEqual(record.osmIds,control.slice(4));
    assert.equal(cameras.filter(c=>c.name===id).length,1);
    const survey=getLandmarkParts(id);
    const before=JSON.stringify(survey);
    let previous=0;
    for (const [level,quality] of ['low','medium','high','ultra'].entries()) {
      const ctx={THREE,groundZ:control[1],settings:{quality}};
      const model=createLandmark(id,ctx), copy=createLandmark(id,ctx);
      try {
        assert.equal(digest(model),digest(copy));
        const count=checkGeometry(partsFor(model),id,survey,control,level);
        assert.ok(count>=previous && count<=(record.kind==='set'?120000:60000),quality+" "+count);
        previous=count;
        if (quality!=='high') continue;
        const camera=new THREE.Group();
        camera.zoom=1;
        let last=Infinity;
        for (const [tier,metres] of [30,200,500].entries()) {
          camera.position.z=metres;
          camera.updateMatrixWorld(true);
          model.traverse(o=>{ if (o.isLOD) o.update(camera); });
          const fixed=createLandmark(id,ctx,tier);
          try {
            const visible=checkGeometry(partsFor(model),id,survey,control,level);
            assert.equal(visible,partsFor(fixed).reduce((sum,p)=>sum+p.triangles.length,0));
            assert.ok(visible<last);
            last=visible;
          } finally { disposeLandmark(fixed); }
        }
      } finally { disposeLandmark(model); disposeLandmark(copy); }
    }
    assert.equal(JSON.stringify(getLandmarkParts(id)),before);
  });
}
