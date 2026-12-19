import assert from 'node:assert/strict';
import test from 'node:test';
import { needsBake } from './bake.mjs';
import { pathToFileURL } from 'node:url';
import { HEADLESS_THREE } from './headless-three.js';
import { LANDMARKS } from '../../client/landmarks/registry.js';
import { createLandmark, prepareLandmarkLevels, disposeLandmark } from '../../client/landmarks/models.js';
import { multiplyMatrices } from '../../client/landmarks/audit/geometry.mjs';
import { project, tileOf } from '../../shared/geo.js';
import { CollisionWorld } from '../../client/engine/collision.js';
import { indexLandmarks, loadLandmarkSources } from '../../client/engine/landmarks.js';
import { selectTiles, tileKey, tileLeaves } from '../../client/engine/lod.js';
import { tileReader } from '../../tools/qa/pose/world.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import poses from '../../tools/qa/cameras/polish-w341-r4.json' with { type: 'json' };

const local = process.env.PT1TO1_TEST_THREE;
const THREE = local ? await import(pathToFileURL(local).href) : {
  ...HEADLESS_THREE, DoubleSide: 2, ShaderMaterial: HEADLESS_THREE.MeshStandardMaterial,
  Uint32BufferAttribute: class { constructor(values) { return Uint32Array.from(values); } },
};

function finite(values, label) {
  for (let i=0; i<values.length; i++) {
    if (!Number.isFinite(values[i])) assert.fail(label+'['+i+'] = '+values[i]);
  }
}

function bounds(target, label) {
  const box = target.boundingBox, sphere = target.boundingSphere;
  if (box) finite([...box.min.toArray(), ...box.max.toArray()], label+' box');
  if (sphere) {
    finite([...sphere.center.toArray(), sphere.radius], label+' sphere');
    assert.ok(sphere.radius >= 0, label+' empty sphere');
  }
}

// Independently measure all transformed vertices. The CPU adapter's
// computeBoundingBox and computeBoundingSphere are no-ops.
function scan(root, id) {
  let meshes = 0;
  root.updateMatrixWorld(true);
  root.traverse(mesh => {
    const label = id+'/'+(mesh.name || meshes);
    finite(mesh.matrixWorld.elements, label+' world');
    if (!mesh.isMesh) return;
    meshes++;
    const geometry = mesh.geometry;
    for (const [name, attr] of Object.entries(geometry.attributes)) {
      finite(attr.array ?? attr, label+' '+name);
    }
    if (mesh.instanceColor) finite(mesh.instanceColor.array, label+' colours');
    if (mesh.instanceMatrix) finite(mesh.instanceMatrix.array, label+' instances');
    for (const obj of mesh.isInstancedMesh ? [geometry,mesh] : [geometry]) {
      bounds(obj,label);
      obj.computeBoundingBox?.();
      obj.computeBoundingSphere?.();
      bounds(obj,label);
    }
    const p = geometry.attributes.position.array;
    const min = [Infinity,Infinity,Infinity], max = [-Infinity,-Infinity,-Infinity];
    for (let j=0; j<(mesh.isInstancedMesh ? mesh.count : 1); j++) {
      const world = mesh.matrixWorld.elements;
      const m = mesh.isInstancedMesh
        ? multiplyMatrices(world, mesh.instanceMatrix.array.subarray(j*16,j*16+16)) : world;
      for (let i=0; i<p.length; i+=3) for (let k=0; k<3; k++) {
        const v = m[k]*p[i]+m[k+4]*p[i+1]+m[k+8]*p[i+2]+m[k+12];
        min[k] = Math.min(min[k],v);
        max[k] = Math.max(max[k],v);
      }
    }
    const centre = min.map((v,k) => (v+max[k])/2);
    const radius = Math.hypot(...max.map((v,k) => v-centre[k]));
    finite([...min,...max,...centre,radius],label+' transformed bounds');
  });
  assert.ok(meshes>0,id);
  return meshes;
}

function context(record) {
  const [e,n] = project(0,record.lon,record.lat);
  return { THREE, settings:{quality:'high'}, uniforms:{uNight:{value:0},uWetness:{value:0}},
    e,n,groundZ:record.groundM ?? 0,origin:{e,n},world:{} };
}

test('all national levels have finite attributes, instances and bounds', t => {
  let meshes = 0;
  for (const record of LANDMARKS) {
    // Include independent paving as well as the LOD children. Standalone
    // paving has vertices immediately, streamed paving waits for its tile.
    const root = createLandmark(record.id,{...context(record),groundZ:undefined,world:undefined});
    try {
      prepareLandmarkLevels(root);
      meshes += scan(root,record.id);
    } finally { disposeLandmark(root); }
  }
  t.diagnostic(LANDMARKS.length+' landmarks, '+meshes+' meshes');
});

test('Seia flight height is independent of L0 arrival and matches the surveyed ground', needsBake, () => {
  const pose = poses.find(c => c.name==='beira-seia');
  validateCameras(poses, {complete:true});
  const [e,n] = project(0,pose.lon,pose.lat), [x,y] = tileOf(0,e,n);
  const world = new CollisionWorld();
  assert.equal(world.ground(0,e,n),null);
  assert.ok(Number.isFinite(pose.h));
  const tile = tileReader('data/tiles-v10')(0,x,y);
  assert.ok(tile?.terrain);
  world.add({...tile,key:tileKey(0,0,x,y),colliders:[]});
  assert.ok(Math.abs(world.ground(0,e,n).h+111-pose.h)<.001);
});

test('all Seia tile landmarks have finite geometry across tiers', async t => {
  const pose = poses.find(c => c.name==='beira-seia');
  const [e,n] = project(0,pose.lon,pose.lat);
  const sources = await loadLandmarkSources();
  assert.ok(sources.every(Boolean),'a landmark module failed to load');
  const {byTile} = indexLandmarks(sources);
  const sites = new Set();
  for (const quality of ['low','medium','high','ultra']) {
    for (const {key} of tileLeaves(selectTiles(0,e,n,quality))) {
      for (const site of byTile.get(key) ?? []) sites.add(site);
    }
  }
  assert.ok([...sites].some(s => s.id==='igreja-matriz-de-seia'));
  for (const site of sites) for (const tier of [0,1,2]) {
    const root = site.create(site.id,context(site),tier);
    try {
      root.position.set(site.e-e,site.groundM ?? 0,n-site.n);
      root.rotation.y -= (site.rotationDeg ?? 0)*Math.PI/180;
      t.diagnostic(site.id+' tier '+tier+' '+scan(root,site.id)+' meshes');
    } finally { disposeLandmark(root); }
  }
});
