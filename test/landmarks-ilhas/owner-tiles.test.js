import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { project, tileOf } from '../../shared/geo.js';
import { indexLandmarks, loadLandmarkSources } from '../../client/engine/landmarks.js';
import { frieze } from '../../client/landmarks/ilhas/inscriptions.js';
import { meshRay } from '../../client/ground/audit-pavement.mjs';
import { sampleTerrain } from '../../client/engine/collision.js';
import { listenForTiles } from '../../client/workers/tile-worker.js';
import * as islands from '../../client/landmarks/ilhas/index.js';
import plugin from '../../client/landmarks/ilhas/plugin.js';
import { tileReader } from '../../client/landmarks/ilhas/w248-survey.mjs';
import { THREE } from './three-fixture.mjs';

const cameras = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/polish-w346-r8.json', import.meta.url)));
const camera = cameras.find(c => c.name === 'vila-do-corvo-matriz');
const [east, north] = project(2, camera.lon, camera.lat);
const corvo = '2/0/' + tileOf(0, east, north).join('/');

// Use the worker's real dispatcher, local decoded tiles and the same placement
// as render.addLandmarks. Propagate create errors instead of logging and skipping.
test('Corvo camera and every island landmark owner tile build and mount', {
  skip: !existsSync('data/tiles-v10') && 'No local v10 tiles',
}, async t => {
  const { byTile } = indexLandmarks([islands]);
  assert.ok(byTile.get(corvo)?.some(entry => entry.id === camera.name));
  const landmarkIds = [...indexLandmarks(await loadLandmarkSources()).entries.keys()];
  // The repository's CPU-only Three fixture lacks Pico's mask texture.
  const runtime = THREE.DataTexture ? THREE : { ...THREE,
    Mesh: class extends THREE.Mesh {
      removeFromParent() { this.parent?.remove(this); }
    },
    DataTexture: class {
      constructor(data, width, height) { this.image = { data, width, height }; }
      dispose() { this.image = null; }
    },
  };
  const ctx = { THREE: runtime, settings: { quality: 'high' }, services: {} };
  plugin.init(ctx);
  let mounted = 0;
  try {
    for (const key of new Set([corvo, ...byTile.keys()])) {
      const [zone, level, x, y] = key.split('/').map(Number);
      const read = tileReader();
      let handle, response;
      listenForTiles({
        addEventListener(_, callback) { handle = callback; },
        postMessage(message, transfer) {
          response = key === corvo ? structuredClone(message, { transfer }) : message;
        },
      }, async address => {
        try { return await read(address.zone, address.x * 512, address.y * 512); }
        catch (error) {
          if (error.code === 'ENOENT') return null;
          throw error;
        }
      });
      const request = { zone, level, x, y, key, landmarkIds, quality: 'high', time: 10 };
      await handle({ data: { id: 1, type: 'load', request } });
      assert.equal(response.type, 'tile', key + ' ' + response.message);
      const payload = response.payload;
      const { terrain, size, originX, originY } = payload;
      assert.ok(terrain?.heights.length && !payload.sea, key);
      const group = new THREE.Group(), objects = [];
      for (const item of payload.meshes) {
        if (!['gnd.terrain', 'gnd.sett'].includes(item.key)) continue;
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(item.positions, 3));
        geometry.setAttribute('normal', new THREE.Float32BufferAttribute(item.normals, 3));
        geometry.setIndex(new THREE.Uint32BufferAttribute(item.indices, 1));
        const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0xffffff }));
        mesh.material.name = mesh.userData.meshKey = item.key;
        group.add(mesh);
      }
      const ground = group.children.find(child => child.userData.meshKey === 'gnd.terrain');
      assert.ok(ground?.geometry.attributes.position.count, key);
      if (key === corvo) {
        assert.ok(payload.meshes.some(item => item.key === 'bld.facade' && item.positions.length));
        assert.ok(ground.geometry.attributes.position.array.every(Number.isFinite));
        const h = sampleTerrain(terrain, size, east-originX, north-originY);
        t.diagnostic(key + ' camera ground ' + h + ' altitude ' + camera.h);
        assert.ok(camera.h > h);
        const church = byTile.get(key).find(entry => entry.id === camera.name);
        const ray = meshRay(payload.meshes.filter(m=>m.key==='gnd.terrain'),size);
        const heights = Array.from({ length: 41 }, (_,i) =>
          ray(east-originX+(church.e-east)*i/40, north-originY+(church.n-north)*i/40));
        t.diagnostic('Ground range on camera path ' + Math.min(...heights) + ' to ' + Math.max(...heights));
        assert.ok(heights.every(height => Number.isFinite(height) && height>0));
      }
      try {
        for (const { id, e, n, create, heightRef, rotationDeg } of byTile.get(key)) {
          const u = e-originX, v = n-originY;
          const groundZ = heightRef === 'sea' ? 0 : sampleTerrain(terrain, size, u, v);
          const root = create(id, { ...ctx, zone, e, n, groundZ });
          objects.push(root);
          root.position.set(u, groundZ, -v);
          root.rotation.y -= (rotationDeg ?? 0) * Math.PI / 180;
          group.add(root);
          mounted++;
        }
        plugin.onTileAdded(key, group, payload);
        assert.ok(group.children.includes(ground) && ground.visible, key);
        group.updateMatrixWorld(true);
        const baths=objects.find(o=>o.userData.landmark==='termas-do-carapacho');
        if (baths) {
          const model=baths.children[0], {rings:[ring],eave}=model.userData.foundation;
          const c=Math.cos(baths.rotation.y), s=Math.sin(baths.rotation.y);
          const ray=meshRay(payload.meshes.filter(m=>m.key==='gnd.terrain'),size);
          const soffit=baths.position.y+model.position.y+eave;
          let clearance=Infinity;
          for (let i=0;i<=16;i++) for (let j=0;j<=8;j++) {
            const coord=k=>((16-i)*((8-j)*ring[0][k]+j*ring[3][k])+
              i*((8-j)*ring[1][k]+j*ring[2][k]))/128;
            const x=coord(0), z=coord(1);
            const ground=ray(baths.position.x+c*x+s*z,-baths.position.z+s*x-c*z);
            assert.ok(Number.isFinite(ground));
            clearance=Math.min(clearance,soffit-ground);
          }
          t.diagnostic('Carapacho minimum clearance above rendered ground '+clearance.toFixed(3));
          assert.ok(clearance>0);
        }
        if (key === corvo) {
          for (const root of objects) {
            assert.ok(root.visible);
            root.traverse(child => {
              if (child.isMesh) assert.ok(child.geometry.attributes.position.array.every(Number.isFinite));
            });
          }
        }
      } finally {
        plugin.onTileRemoved(key);
        for (const root of objects) islands.disposeLandmark(root);
      }
    }
    assert.equal(mounted, islands.LANDMARKS.length);
    t.diagnostic(mounted + ' landmarks on ' + byTile.size + ' tiles');
  } finally { plugin.dispose(); }
});

test('The Corvo date has four inked digits and a missing glyph cannot abort a mount', () => {
  const ink = [];
  const face = { rect(material,l,r) { if (material==='ink') ink.push([l,r]); } };
  frieze(face,-10,10,0,7,'1795','base','ink',0);
  for (const x of [-8,-4,0,4]) assert.ok(ink.some(([l,r])=>l>=x && r<=x+3));
  assert.ok(ink.some(([l,r])=>l===-4 && r===-1), 'Missing top bar of 7');
  const before = ink.length;
  frieze(face,-10,10,0,7,'?','base','ink',0);
  assert.equal(ink.length,before);
});
