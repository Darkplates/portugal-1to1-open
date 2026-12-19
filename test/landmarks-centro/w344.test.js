import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { modelFootprint } from '../../client/landmarks/audit/geometry.mjs';
import { LANDMARKS, createLandmark, disposeLandmark, getLandmarkParts } from '../../client/landmarks/centro/index.js';
import { HEADLESS_THREE as THREE } from '../landmarks/headless-three.js';
import baseline from './w344-baseline.json' with { type: 'json' };

// Local extrema (east, north), signature material and minimum number of
// repeated elements: coping, doors, soffit, galleries, braces, shutters, trim.
// Round 17 brings the seven building envelopes back to the exact OSM perimeter.
const controls = {
  'miradouro-do-sitio-da-nazare': [-81.76,-1.13,0.26,41.50,'lioz',90],
  'basilica-da-santissima-trindade': [-62.89,-62.85,62.27,62.76,'dark',13],
  'capelinha-das-aparicoes': [-14.08,-14.9,14.07,14.9,'tile',23],
  'farol-do-cabo-carvoeiro': [-13.05,-17.63,16.26,15.7,'red',64],
  'farol-do-penedo-da-saudade': [-16.67,-11.54,17.44,3.13,'red',64],
  'forte-de-santa-catarina-figueira': [-26.09,-25.54,15.85,18.78,'red',37],
  'moinho-do-papel': [-23.02,-12.65,20.07,16.32,'wood',104],
  'sinagoga-de-tomar': [-9,-8.5,10.87,8.01,'lioz',38],
};

function digest(root) {
  const hash = createHash('sha256');
  root.traverse(m => {
    if (!m.isMesh) return;
    hash.update(m.material.name);
    for (const attr of [...Object.values(m.geometry.attributes), m.geometry.index, m.instanceMatrix]) {
      if (attr) hash.update(ArrayBuffer.isView(attr.array) ? attr.array : JSON.stringify(attr.array ?? attr));
    }
  });
  return hash.digest('hex');
}

for (const [id, [x0,y0,x1,y1,key,count]] of Object.entries(controls)) {
  test(id + ' retains its survey, silhouette and repeated High details', () => {
    const record = LANDMARKS.find(r => r.id === id);
    const root = createLandmark(id, { THREE });
    const copy = createLandmark(id, { THREE });
    try {
      assert.equal(digest(root), digest(copy));
      // The headless box has eight corners and an index count only. Supply
      // its actual faces for the triangle rasterizer (x, y, z bits 4, 2, 1).
      root.traverse(m => {
        const geom = m.geometry;
        if (geom?.attributes.position.count === 8 && geom.index?.count === 36 && !geom.index.array) {
          geom.setIndex([0,1,3,0,3,2, 4,6,7,4,7,5, 0,4,5,0,5,1,
            2,3,7,2,7,6, 0,2,6,0,6,4, 1,5,7,1,7,3]);
        }
      });
      const { box, minH, maxH, overlap } = modelFootprint(root);
      for (const [axis,value] of Object.entries({minX:x0,minY:y0,maxX:x1,maxY:y1})) {
        assert.ok(Math.abs(box[axis]-value)<0.05, axis);
      }
      assert.ok(Math.abs((maxH-minH)/record.heightM-1)<0.05);
      const before = baseline.find(r => r.id === id);
      for (const part of getLandmarkParts(id)) {
        if (part.type !== 'b') continue;
        const rings = part.points.map(r => r.map(([x,z]) => [x,-z]));
        const area = Math.abs(rings[0].reduce((s,[x,y],j,r) => s+x*r.at(j-1)[1]-y*r.at(j-1)[0],0))/2;
        assert.ok(overlap(rings,minH,maxH).plan >= 0.96*area, part.role + ' footprint coverage');
      }
      let instances = 0, triangles = 0;
      const centres = [];
      root.traverse(m => {
        if (!m.isMesh) return;
        if (m.material.name === 'landmark.'+key && m.isInstancedMesh) {
          // High includes the permanent shell and both independent detail batches.
          instances += m.count;
          for (let i=0; i<m.count; i++) centres.push(m.instanceMatrix.array.slice(i*16+12,i*16+15));
        }
        triangles += (m.geometry.index?.count ?? m.geometry.attributes.position.count)/3*(m.count ?? 1);
      });
      assert.ok(instances >= count);
      if (id === 'miradouro-do-sitio-da-nazare') {
        for (const part of getLandmarkParts(id).filter(p => p.path)) {
          for (const [x,y,z] of part.path) {
            assert.ok(centres.some(([a,b,c]) => Math.hypot(a-x,b-y-part.h,c-z)<0.8), 'cap follows the survey');
          }
        }
      }
      if (id === 'moinho-do-papel') {
        // The new recessed wall is 0.38 m behind the survey.
        const [ring] = getLandmarkParts(id)[0].points;
        for (const [x,,z] of centres) {
          assert.ok(ring.some(([a,b],i) => {
            const dx=ring.at(i-1)[0]-a, dz=ring.at(i-1)[1]-b;
            const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz)));
            return Math.hypot(x-a-t*dx,z-b-t*dz)<0.38;
          }), 'timber fitted to the wall');
        }
      }
      assert.ok(triangles > before.triangles && triangles < 32000);
    } finally {
      disposeLandmark(root);
      disposeLandmark(copy);
    }
  });
}
