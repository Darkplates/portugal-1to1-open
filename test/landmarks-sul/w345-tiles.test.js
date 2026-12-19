import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { project, tileOf } from '../../shared/geo.js';
import { BF } from '../../shared/enums.js';
import { plans } from '../../client/landmarks/sul/w345-plans.js';
import { indexLandmarks } from '../../client/engine/landmarks.js';
import { createTileAdapter } from '../../client/engine/render.js';
import { tileAdapterContext } from '../engine/tile-adapter-fixture.mjs';
import * as props from '../../client/props/build.js';
import * as landscape from '../../client/landscape/build.js';
import * as heritage from '../../client/heritage/build.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import * as ground from '../../client/ground/build.js';
import * as buildings from '../../client/buildings/build.js';
import * as ocean from '../../client/ocean/build.js';
import * as sul from '../../client/landmarks/sul/index.js';
import { tileReader } from '../../client/landmarks/sul/wave7-survey.mjs';
import { HEADLESS_THREE as THREE } from '../landmarks/headless-three.js';
import cameras from '../../tools/qa/cameras/polish-w345-r10.json' with { type: 'json' };
import regionalViews from '../../tools/qa/cameras/polish-w345-r13.json' with { type: 'json' };
import southernViews from '../../tools/qa/cameras/polish-w345-r14.json' with { type: 'json' };
import thirdViews from '../../tools/qa/cameras/polish-w345-r15.json' with { type: 'json' };
import round16Views from '../../tools/qa/cameras/polish-w345-r16.json' with { type: 'json' };
import round17Views from '../../tools/qa/cameras/polish-w345-r17.json' with { type: 'json' };
import round18Views from '../../tools/qa/cameras/polish-w345-r18.json' with { type: 'json' };
import round19Views from '../../tools/qa/cameras/polish-w345-r19.json' with { type: 'json' };
import round20Views from '../../tools/qa/cameras/polish-w345-r20.json' with { type: 'json' };
import round21Views from '../../tools/qa/cameras/polish-w345-r21.json' with { type: 'json' };
import round27Views from '../../tools/qa/cameras/polish-w345-r27.json' with { type: 'json' };
import round28Views from '../../tools/qa/cameras/polish-w345-r28.json' with { type: 'json' };
import round22Views from '../../tools/qa/cameras/polish-w345-r22.json' with { type: 'json' };

const tiles = new URL('../../data/tiles-v10/', import.meta.url);
const { byTile } = indexLandmarks([sul]);
const ctx = tileAdapterContext();
// Extend the engine's instance-only fixture for indexed static terrain
// and for landmark roots whose children are ordinary meshes or LODs.
ctx.THREE = { ...ctx.THREE, BufferAttribute: class {
  constructor(array,itemSize,normalized=false) {
    Object.assign(this,{array,itemSize,normalized,count:array.length/itemSize});
  }
}, MeshLambertMaterial: THREE.MeshStandardMaterial, Mesh: class extends THREE.Mesh {
  matrixWorld = new ctx.THREE.Group().matrixWorld;
}, BufferGeometry: class extends ctx.THREE.BufferGeometry {
  setIndex(index) {
    if (index?.array) this.index = index;
    else super.setIndex(index);
  }
  getAttribute(name) { return this.attributes[name]; }
}, Box3: class extends ctx.THREE.Box3 {
  constructor(min,max) {
    super();
    if (min) this.expand(min);
    if (max) this.expand(max);
  }
  setFromObject(group) {
    for (const mesh of group.children) {
      if (mesh.geometry?.boundingBox) this.union(mesh.geometry.boundingBox);
    }
    return this;
  }
}, Group: class extends ctx.THREE.Group {
  add(object) {
    object.parent?.remove(object);
    THREE.Group.prototype.add.call(this, object);
  }
} };
const adapter = await createTileAdapter(ctx, false);
adapter.problem = (key, issue) => assert.fail(key+' '+issue);
test.after(() => adapter.close());
const { landmarkIds } = adapter;
const modules = { ground, buildings, props, styleRuralBuildings: landscape.styleRuralBuildings,
  plugins: { ocean: ocean.build, landscape: landscape.build, heritage: heritage.build },
  adjustLakeTerrain: ocean.adjustLakeTerrain };
const keys = new Set();
for (const camera of [...cameras.filter(c => /alvor|cacela/.test(c.name)),...regionalViews,...southernViews,...thirdViews,...round16Views,...round17Views,...round18Views,...round19Views,...round20Views,...round21Views,...round22Views,...round27Views,...round28Views]) {
  const [x,y] = tileOf(0,...project(0,camera.lon,camera.lat));
  keys.add('0/0/'+x+'/'+y);
}
for (const key of byTile.keys()) keys.add(key);
for (const key of keys) {
  const rows = byTile.get(key) ?? [];
  test('Sul L0 '+key+' '+rows.map(row=>row.id).join(' '), {skip: !existsSync(tiles)}, async () => {
    const [zone,level,x,y] = key.split('/').map(Number);
    const tile = tileReader(tiles)(zone,x,y);
    assert.ok(tile,key);
    // Exercise the post-publication path on a fresh decode only.
    for (const {id} of rows) if (plans[id]) {
      for (const ref of plans[id].entry.osmIds) {
        const building = tile.buildings.find(b=>b.id===ref);
        assert.ok(building,String(ref));
        // Simulate only unpublished claims. Never mask a conflicting assignment.
        if (building.landmark || (building.flags & BF.LANDMARK)) {
          assert.equal(building.landmark,id,key+' OSM '+ref);
          assert.ok(building.flags & BF.LANDMARK,key+' OSM '+ref);
        } else {
          building.flags |= BF.LANDMARK;
          building.landmark = id;
        }
      }
    }
    await Promise.all([ocean.prepare(tile), landscape.prepare(tile)]);
    const quality = 'high';
    const payload = await buildTilePayload({zone,level,x,y,key,quality,time:15,landmarkIds},tile,modules);
    assert.ok(payload.meshes.some(m=>m.key==='gnd.terrain' && m.indices.length));
    const mounted = { ...payload, payload };
    adapter.mount(mounted, {e:tile.originX,n:tile.originY});
    try {
      adapter.show(mounted,true);
      assert.ok(mounted.node.visible);
      assert.ok(mounted.node.children.some(c=>c.userData.meshKey==='gnd.terrain' && c.visible));
      if (rows.some(row=>/matriz-de-(alvor|cacela)/.test(row.id))) {
        assert.ok(mounted.node.children.some(c=>c.userData.meshKey?.startsWith('bld.') && c.visible));
      }
      for (const {id} of rows) {
        const model = mounted.node.children.find(m=>m.userData.landmark===id);
        assert.ok(model,id);
        assert.ok(Number.isFinite(model.position.y));
        if (plans[id] || /matriz-de-(alvor|cacela)/.test(id)) {
          assert.equal(model.levels.length,3);
          assert.ok(model.levels[0].object.visible);
          assert.ok(model.levels.slice(1).every(level=>!level.object.visible));
        }
        assert.ok(sul.countTriangles(model)>0);
        model.traverse(child=>{
          if (!child.isMesh) return;
          assert.ok(child.material,id);
          for (const attr of Object.values(child.geometry.attributes)) assert.ok(attr.array.every(Number.isFinite),id);
        });
      }
    } finally { adapter.dispose(mounted); }
  });
}
