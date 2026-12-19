import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { adapter as THREE, bounds3, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, disposeLandmark, getLandmarkParts, LANDMARKS } from '../../client/landmarks/centro/index.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';

const sites = {
  'castelo-de-leiria': {
    anchor: [39.74668367,-8.80930917,-33.83,60], extent: [-37.58,23.02], limits: [24552,14],
    survey: '407145e4dbd7feb8a9ed63d8538f5f838961933a63b3470aea194d5ad9829bb5',
    osmIds: [-10482681,-10471506,-10472318,-10465998,725984737,-10474173,-10486872,-10483227,-10483226,
      -10483225,-10483224,-10483223,-10483228,-10482692,-10482691,-10482690,-10482689,-10482688,-10482687,
      -10482686,-10482685,-10482684,-10482683],
  },
  'fortaleza-de-almeida': {
    anchor: [40.72513494,-6.90819601,43,33], extent: [-17.62,14.8751], limits: [13645,8],
    survey: 'd435da2bd00197fa3264366cdba77168d8431de11cfceafe15d4b58ef6dbc5dd',
    osmIds: [414028326,414028325,414028323,491943195],
  },
  'castelo-de-belmonte': {
    anchor: [40.35936578,-7.34799554,32.52,17], extent: [-2.49,14.38], limits: [8002,12],
    survey: '03f4072196784115e19205c05dfb4e79705b60aa4c6d9d323376691177128b54', osmIds: [],
  },
};

const hashSurvey = parts => createHash('sha256').update(JSON.stringify(parts)).digest('hex');

function planDistance([x,z],[a,b]) {
  const dx=b[0]-a[0], dz=b[1]-a[1], length=dx*dx+dz*dz;
  const t=length ? Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/length)) : 0;
  return Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz);
}

function control(part) {
  const path=part.path?.map(([x,,z])=>[x,z]);
  const polygons=part.role==='belmonte-wall' ? [path] : part.rings;
  const widths={wall:1.1,'almeida-bastion':2.8,'belmonte-wall':1.175};
  const edges=path ? path.slice(1).map((b,i)=>[path[i],b]) :
    polygons.flatMap(ring=>ring.map((b,i)=>[ring.at(i-1),b]));
  return ([x,,z])=>Boolean(polygons && pointInPolygon(polygons,x,z)) ||
    edges.some(edge=>planDistance([x,z],edge)<(widths[part.role]??0)+.0001);
}

function geometryHash(model) {
  const hash=createHash('sha256');
  model.traverseVisible(mesh=>{
    if (!mesh.isMesh) return;
    hash.update(mesh.material.name);
    for (const attr of Object.values(mesh.geometry.attributes)) hash.update(attr.array);
    if (mesh.geometry.index?.array) hash.update(mesh.geometry.index.array);
    if (mesh.isInstancedMesh) hash.update(mesh.instanceMatrix.array);
  });
  return hash.digest('hex');
}

function isolated(model) {
  const owners = new Map();
  model.traverse(mesh=>{
    if (!mesh.isMesh) return;
    const owner=owners.get(mesh.geometry);
    assert.ok(!owner || owner===mesh.material, 'one material owns the geometry across the LOD tree');
    owners.set(mesh.geometry,mesh.material);
  });
}

function geometry(model, site, envelopes) {
  const parts=partsFor(model), { bottom, top }=bounds3(parts);
  assert.ok(Math.abs(bottom-site.extent[0])<.002 && Math.abs(top-site.extent[1])<.002,
    `vertical datum ${bottom} / ${top}`);
  const inside = point=>envelopes.some(contains=>contains(point));
  let triangles=0, draws=0;
  for (const part of parts) {
    for (const point of part.points) assert.ok(inside(point), `outside the survey ${point}`);
    for (const [a,b,c] of part.triangles) {
      const centre=a.map((v,j)=>(v+b[j]+c[j])/3);
      assert.ok(inside(centre),`crosses the survey ${centre}`);
      for (const [u,v] of [[a,b],[b,c],[c,a]]) {
        const mid=u.map((x,j)=>(x+v[j])/2);
        assert.ok(inside(mid),`cuts across the survey ${mid}`);
      }
    }
    triangles+=part.triangles.length;
  }
  model.traverseVisible(mesh=>{if (mesh.isMesh) draws++;});
  return [triangles,draws];
}

for (const [id,site] of Object.entries(sites)) {
  test(`${id} keeps the survey, isolates materials and stays within the three-tier budget`, t=>{
    const record=LANDMARKS.find(row=>row.id===id);
    assert.deepEqual([record.lat,record.lon,record.rotationDeg,record.heightM],site.anchor);
    assert.deepEqual(record.osmIds,site.osmIds);
    const survey=getLandmarkParts(id);
    assert.equal(hashSurvey(survey),site.survey);
    const envelopes=survey.filter(part=>part.role!=='reference').map(control);
    for (const quality of ['low','medium','high','ultra']) {
      const ctx={THREE,groundZ:record.groundM??0,settings:{quality}};
      const dynamic=createLandmark(id,ctx), camera=new THREE.Group(), levels=[];
      camera.zoom=1;
      try {
        isolated(dynamic);
        for (const [tier,range] of [50,200,500].entries()) {
          const fixed=createLandmark(id,ctx,tier);
          try {
            isolated(fixed);
            camera.position.z=range;
            camera.updateMatrixWorld(true);
            dynamic.updateMatrixWorld(true);
            dynamic.traverse(object=>{if (object.isLOD) object.update(camera);});
            assert.equal(geometryHash(dynamic),geometryHash(fixed));
            if (quality==='high') levels.push(geometry(fixed,site,envelopes));
          } finally { disposeLandmark(fixed); }
        }
      } finally { disposeLandmark(dynamic); }
      if (!levels.length) continue;
      assert.ok(levels[0][0] > levels[1][0] && levels[1][0] > levels[2][0]);
      assert.ok(levels.every(([triangles,draws])=>triangles<site.limits[0] && draws<=site.limits[1]));
      t.diagnostic(`50 m / 200 m / 500 m triangles and draws ${levels.map(level=>level.join('/')).join(', ')}`);
    }
    assert.equal(hashSurvey(getLandmarkParts(id)),site.survey);
  });
}

function intersects(parts, axis, from, to, p, q) {
  const [u,v]=[0,1,2].filter(index=>index!==axis);
  for (const {triangles} of parts) for (const [a,b,c] of triangles) {
    const x=b[u]-a[u], y=b[v]-a[v], z=c[u]-a[u], w=c[v]-a[v];
    const cross=x*w-z*y;
    if (Math.abs(cross)<1e-8) continue;
    const l=((p-a[u])*w-(q-a[v])*z)/cross, r=(x*(q-a[v])-y*(p-a[u]))/cross;
    if (l<-1e-5 || r<-1e-5 || l+r>1.00001) continue;
    const hit=a[axis]+l*(b[axis]-a[axis])+r*(c[axis]-a[axis]);
    if (hit>from && hit<to) return true;
  }
  return false;
}

test('castelo-de-leiria has eight open loggia bays divided by stone piers at the far tier',()=>{
  const model=createLandmark('castelo-de-leiria',{THREE,settings:{quality:'high'}},2);
  try {
    const parts=partsFor(model);
    for (let i=0;i<8;i++) {
      const x=(i-3.5)*2.6;
      assert.equal(intersects(parts,2,7.38,9.43,x,14.35),false,`open arch ${i+1}`);
      assert.equal(intersects(parts,2,7.38,9.43,x+1.3,14.35),true,`pier beside arch ${i+1}`);
    }
  } finally { disposeLandmark(model); }
});

test('castelo-de-belmonte has a through south gate and a real paired Manueline light at the far tier',()=>{
  const model=createLandmark('castelo-de-belmonte',{THREE,settings:{quality:'high'}},2);
  try {
    const parts=partsFor(model);
    assert.ok(!intersects(parts,2,32,35.35,-3.96,2));
    assert.ok(intersects(parts,2,32,35.35,-6.5,2));
    assert.ok(!intersects(parts,0,-23,-20.56,4.76,4.44));
    assert.ok(!intersects(parts,0,-23,-20.56,4.76,6.10));
    assert.ok(intersects(parts,0,-23,-20.56,4.76,5.27));
  } finally { disposeLandmark(model); }
});

test('fortaleza-de-almeida keeps six stone salients and distinct earthwork tones at the far tier',()=>{
  const model=createLandmark('fortaleza-de-almeida',{THREE,settings:{quality:'high'}},2);
  try {
    let earth;
    model.traverseVisible(mesh=>{ if (mesh.material?.name==='landmarks-centro.almeida-earth') earth=mesh; });
    assert.ok(earth?.material.vertexColors);
    const color=earth.geometry.attributes.color;
    assert.equal(color.count,earth.geometry.attributes.position.count);
    assert.equal(new Set(Array.from({length:color.count},(_,i)=>color.getY(i))).size,2);
    const masonry=partsFor(model).filter(part=>part.material==='landmark.sandstone');
    const salients=[[-214.12,-6.83,-45.04],[-131.02,-5.94,-412.7],[175.72,-16.27,-487.78],
      [391.11,-11.88,-245.69],[322.77,-13.49,62.8],[81.86,-8.07,186.91]];
    for (const [x,y,z] of salients) {
      assert.ok(masonry.some(part=>part.points.some(([u,v,w])=>Math.hypot(x-u,z-w)<1.9 &&
        Math.abs(v-y-5.9851)<.002)),`stone coping at salient ${x}, ${z}`);
    }
  } finally { disposeLandmark(model); }
});

test('the three fortifications map the horizontal masonry courses by elevation',()=>{
  const TexturedThree={...THREE,DataTexture:class {
    constructor(data,width,height){this.image={data,width,height};}
    dispose(){}
  }};
  for (const id of Object.keys(sites)) {
    const model=createLandmark(id,{THREE:TexturedThree,settings:{quality:'high'}},2);
    try {
      let walls=0;
      model.traverseVisible(mesh=>{
        const map=mesh.material?.map;
        if (!map?.name?.endsWith('-masonry') || mesh.isInstancedMesh) return;
        assert.ok(map.mipmaps.length>1);
        const { position,uv }=mesh.geometry.attributes;
        for (let i=0;i<position.count;i+=3) {
          const upright=[[0,1],[1,2],[2,0]].some(([j,k])=>
            Math.abs(position.getY(i+j)-position.getY(i+k))>4 &&
            Math.hypot(position.getX(i+j)-position.getX(i+k),position.getZ(i+j)-position.getZ(i+k))<.32);
          if (!upright) continue;
          for (let j=i;j<i+3;j++) assert.ok(Math.abs(uv.getY(j)*2.16-position.getY(j))<.00002, id);
          walls++;
        }
      });
      assert.ok(walls>20, `${id} has mapped vertical masonry`);
    } finally { disposeLandmark(model); }
  }
});
