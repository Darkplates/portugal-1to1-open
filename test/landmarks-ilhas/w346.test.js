import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { THREE } from './three-fixture.mjs';
import { createLandmark, LANDMARKS, disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { layouts } from '../../client/landmarks/ilhas/wave4-layouts.js';
import { layouts as eight } from '../../client/landmarks/ilhas/wave8-survey.js';
import { fronts, edgeFrame } from '../../client/landmarks/ilhas/civic.js';

const context = { THREE, settings: { quality: 'high' } };
function inspect(root) {
  const hash = createHash('sha256');
  const boxes = [], points = [];
  let triangles = 0, draws = 0;
  root.traverse(mesh => {
    if (!mesh.isMesh) return;
    draws++;
    const p = mesh.geometry.attributes.position;
    triangles += (mesh.geometry.index?.count ?? p.count) / 3 * (mesh.isInstancedMesh ? mesh.count : 1);
    hash.update(mesh.material.name);
    hash.update(Buffer.from(p.array.buffer));
    if (mesh.isInstancedMesh) {
      const a = mesh.instanceMatrix.array;
      hash.update(Buffer.from(a.buffer));
      for (let i = 0; i < mesh.count * 16; i += 16) {
        const [x,y,z] = a.slice(i+12,i+15);
        const w = Math.hypot(a[i],a[i+2]), h = a[i+5];
        boxes.push({ x, y, z, w, h, top: y+h/2, m: mesh.material.name.split('.').at(-1) });
      }
    } else {
      for (let i = 0; i < p.array.length; i += 3) points.push(p.array.slice(i,i+3));
    }
  });
  return { hash: hash.digest('hex'), boxes, points, triangles, draws };
}

for (const { id, heightM } of LANDMARKS) {
  const model = layouts[id]?.model, pico = id === 'fortaleza-do-pico';
  if (!pico && !fronts[model]) continue;
  test(id + ' retains its survey, silhouette and distinctive near details', t => {
    const ring = pico ? eight[id].parts.main.rings[0] : layouts[id].parts[0].rings[0];
    const root = createLandmark(id,context);
    try {
      assert.equal(root.levels.length,3);
      let previous = 60000;
      for (const [tier,level] of root.levels.entries()) {
        const stats = inspect(level.object);
        const { boxes, points, triangles, draws } = stats;
        assert.ok(triangles < previous && draws <= 12);
        previous = triangles;
        const copy = createLandmark(id,context,tier);
        try { assert.equal(inspect(copy).hash, stats.hash); }
        finally { disposeLandmark(copy); }
        const top = Math.max(...boxes.map(b => b.top), ...points.map(p => p[1]));
        assert.ok(Math.abs(top-heightM)<.02, String(top));
        for (const [i,[x,z]] of ring.entries()) {
          if (pico) {
            // The new coping ends exactly on both corners of each edge.
            assert.ok(points.some(([u,y,v])=>Math.hypot(u-x,v-z)<.001 && Math.abs(y-8.1)<.01));
          } else {
            assert.ok(points.some(([u,y,v]) => Math.hypot(u-x,v-z)<.001 && y < (id==='palacio-dos-capitaes-generais' ? 8 : -1)));
          }
        }
        t.diagnostic([tier,triangles,draws].join(' / '));
        if (tier) continue;
        const count = (m,w,h) => boxes.filter(b => b.m===m && Math.abs(b.w-w)<.01 && Math.abs(b.h-h)<.01).length;
        if (pico) {
          const dark=level.object.children.find(m=>m.material.name.endsWith('.dark'));
          const p=dark.geometry.attributes.position.array;
          let slits=0, windows=0;
          for(let i=0;i<p.length;i+=9) {
            const low=Math.min(p[i+1],p[i+4],p[i+7]),top=Math.max(p[i+1],p[i+4],p[i+7]);
            if(Math.abs(low-9.03)<.001 && Math.abs(top-9.57)<.001) slits++;
            else if(top-low>1) windows++;
          }
          assert.equal(slits,16); // two triangles per slit
          assert.equal(windows,32); // ten long-side windows and six end openings
          continue;
        }
        if(model==='shelter' || model==='colombo') {
          // The street joinery is cut into the surveyed edges, not boxes
          // positioned in front of a bounding rectangle.
          const house=model==='colombo';
          const p=level.object.children.find(m=>m.material.name.endsWith(house?'.dark':'.white'))
            .geometry.attributes.position.array;
          if(house) {
            let leaves=0;
            const f=edgeFrame(ring,1,2);
            const [x,,z]=f.at(0,0,0);
            for(let i=0;i<p.length;i+=9) {
              const vertices=[i,i+3,i+6];
              if(!vertices.every(j=>Math.abs((p[j]-x)*Math.sin(f.yaw)+(p[j+2]-z)*Math.cos(f.yaw))<.001)) continue;
              const y=vertices.map(j=>p[j+1]);
              if(Math.max(...y)-Math.min(...y)>1) leaves++;
            }
            assert.equal(leaves,20); // two triangles per shutter
          } else {
            const cap=[];
            for(let i=0;i<p.length;i+=3) if(p[i+1]>5.11) cap.push([p[i],p[i+1]]);
            for(const [j,span] of [[0,.8],[1,.18]]) {
              const values=cap.map(v=>v[j]);
              assert.ok(Math.abs(Math.max(...values)-Math.min(...values)-span)<.001);
            }
          }
          continue;
        }
        const f = edgeFrame(ring,...fronts[model]);
        const [x,,z] = f.at(0,0,.11);
        assert.ok(points.some(([u,,v]) => Math.abs((u-x)*Math.sin(f.yaw)+(v-z)*Math.cos(f.yaw))<.001));
        if (model==='funchal-hall') assert.equal(count('dark',.06,.065),22);
        if (model==='capitaes') assert.equal(count('trim',.38,16.8),2);
        if (model==='praia-hall') assert.equal(boxes.filter(b => Math.abs(b.w-.28)<.001).length,34);
        if (model==='sao-francisco') assert.equal(count('trim',.87,.15),1);
      }
    } finally { disposeLandmark(root); }
  });
}
