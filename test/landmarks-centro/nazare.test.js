import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeTile } from '../../shared/tilecodec.js';
import { project } from '../../shared/geo.js';
import { sampleTerrain } from '../../client/engine/collision.js';
import { buildProps } from '../../client/props/build.js';
import { createLandmark, LANDMARKS, getLandmarkParts, disposeLandmark } from '../../client/landmarks/centro/index.js';
import { replaceFortLight } from '../../client/landmarks/centro/nazare-fort.js';
import { HEADLESS_THREE as THREE } from '../landmarks/headless-three.js';

test('Nazare v10 footing crosses the tile seam and replaces only the collocated prop', t => {
  const files = [-13,-14].map(y => 'data/tiles-v10/0/0/-160/' + y + '.bin.gz');
  if (!files.every(f => existsSync(f))) return t.skip('Missing v10 Nazare tiles');
  const [north,south] = files.map(f => decodeTile(gunzipSync(readFileSync(f))));
  function ground(e,n) {
    const tile = n < north.originY ? south : north;
    return sampleTerrain(tile.terrain, 512, e - tile.originX, n - tile.originY);
  }
  const id = 'forte-de-sao-miguel-arcanjo';
  const record = LANDMARKS.find(r => r.id === id);
  const [e,n] = project(0, record.lon, record.lat), groundZ = ground(e,n);
  const [fort,light] = getLandmarkParts(id);
  const yaw = -record.rotationDeg * Math.PI / 180;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const outline = north.buildings.find(b => b.id === fort.id).ring;
  for (const world of [undefined, { sampleGround: ground }]) {
    const model = createLandmark(id, { THREE, e, n, groundZ, world });
    let worst = 0;
    for (const [i,[x,z]] of fort.rings[0].entries()) {
      const E = e + c*x + s*z, N = n + s*x - c*z;
      assert.ok(Math.hypot(E-north.originX-outline[i*2], N-north.originY-outline[i*2+1]) < .02);
      let base = Infinity;
      model.traverse(mesh => {
        if (!mesh.isMesh || mesh.isInstancedMesh) return;
        const p = mesh.geometry.attributes.position.array;
        for (let j = 0; j < p.length; j += 3) {
          if (Math.hypot(p[j]-x, p[j+2]-z) < .001) base = Math.min(base, p[j+1]);
        }
      });
      assert.ok(groundZ + base <= ground(E,N));
      worst = Math.max(worst, Math.abs(groundZ + base - ground(E,N)));
    }
    t.diagnostic(JSON.stringify({ groundZ, sampled: !!world, worst }));
    assert.ok(worst < 1);
    disposeLandmark(model);
  }
  const batch = buildProps(north, { detail: 2 }).instances.find(b => b.model === 'lighthouse');
  const prop = { isInstancedMesh: true, userData: { meshKey: 'prop.lighthouse' },
    instanceMatrix: { array: batch.matrices }, count: 1, visible: true };
  const other = { ...prop, instanceMatrix: { array: new Float32Array(16) } };
  replaceFortLight({ parent: { children: [prop,other] }, rotation: { y: yaw },
    position: { x: e - north.originX, z: north.originY - n },
    addEventListener(event, callback) { assert.equal(event, 'added'); callback(); } }, light);
  assert.equal(prop.count, 0);
  assert.equal(other.count, 1);
});
