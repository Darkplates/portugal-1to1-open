import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createLandmark, disposeLandmark, prepareLandmarkLevels } from '../../client/landmarks/models.js';
import { adapter, partsFor } from './elevations.mjs';
import { measure } from './polish-audit.mjs';

// Pre-polish projected bounds (east, north, elevation) and original raster area.
// Signature probes use model-space x,y,z and check the specified material.
const controls = [
  ['casa-da-musica', [-30,32,-24,23.15,0,37],1894.5,'glass',[-10.5,1.8,19.01]],
  ['se-do-porto', [-18.26,41.03,-31.98,38.25,0,39],2271.375,'marble',[0,30.65,29.27]],
  ['se-de-lisboa', [-19.55,19.55,-22.52,44.23,0,36],2118.375,'dark',[10.04,14.25,-27]],
  ['arco-da-rua-augusta', [-12.5,12.5,-6.02,5.07,0,30],274.5,'dark',[0,17,-5.06]],
  ['castelo-de-guimaraes', [-26.55,20.24,-29.02,29.37,0,28],674.4375,'dark',[1.04,7.8,2.58]],
  ['torre-vasco-da-gama', [-24,23.63,-14.3,28.6,-.32,145],1337.0625,'white',[0,120.3,14.03]],
];

// Sorted ground-contact vertices in millimetres from f5ea4f7. Includes
// sub-datum points of the sail struts and the entire castle curtain.
const footings = {
  'casa-da-musica': '4d3ba0844e1a8aa73a8d',
  'se-do-porto': 'beb49a81bab7a7e5244d',
  'se-de-lisboa': 'c713b6deca58159f36a7',
  'arco-da-rua-augusta': 'e312aa27b8412ff1f7bf',
  'castelo-de-guimaraes': '81f3ac9f257ae994ca01',
  'torre-vasco-da-gama': '7ae4e87fe513b737d57b',
};

function digest(parts) {
  const hash = createHash('sha256');
  for (const { material, points } of parts) {
    hash.update(material);
    hash.update(Buffer.from(new Float32Array(points.flat()).buffer));
  }
  return hash.digest('hex');
}

for (const [id,bounds,area,material,probe] of controls) test(id + ' preserves its plan and resolves facade details', t => {
  const build = () => prepareLandmarkLevels(createLandmark(id,{ THREE: adapter }));
  const root = build(), repeat = build();
  try {
    let last = 60001;
    for (const [i,{object}] of root.levels.entries()) {
      const stats = measure(object);
      t.diagnostic(i + ': ' + stats.triangles + ' triangles, ' + stats.draws + ' draws, ' + stats.area + ' m2');
      assert.ok(stats.materials <= 4 && stats.triangles > 0 && stats.triangles < last && stats.draws <= 30);
      last = stats.triangles;
      stats.bounds.forEach((value,k) => assert.ok(Math.abs(value-bounds[k]) < (k<4 ? .25 : .01)));
      assert.ok(Math.abs(stats.area/area-1) < .02);
      const parts = partsFor(object,false);
      assert.equal(digest(parts),digest(partsFor(repeat.levels[i].object,false)));
      const base = parts.flatMap(p => p.points.filter(v => v[1] <= .001))
        .map(v => v.map(n => Math.round(n * 1000)).join(',')).sort();
      assert.equal(createHash('sha256').update(base.join('|')).digest('hex').slice(0,20), footings[id]);
      if (!i) assert.ok(parts.some(p => p.material === 'landmark.'+material && probe.every((coord,k) =>
        p.points.some(v => v[k] <= coord+.03) && p.points.some(v => v[k] >= coord-.03))), 'missing signature detail');
    }
    assert.equal(root.levels.length,3);
  } finally {
    disposeLandmark(root);
    disposeLandmark(repeat);
  }
});
