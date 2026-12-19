import test from 'node:test';
import { needsBake } from './bake.mjs';
import assert from 'node:assert/strict';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import poses from '../../tools/qa/cameras/polish-w341-r7.json' with { type: 'json' };
import { views, renderIcon } from './icon-pixels.mjs';
import { createLandmark, disposeLandmark, prepareLandmarkLevels } from '../../client/landmarks/models.js';
import { adapter, bounds3, partsFor } from './elevations.mjs';

const controls = [
  ['torre-de-belem',-.85,29.7],
  ['palacio-da-pena',-3.5,34.76],
];
for (const [id,base,top] of controls) {
  const river = id === 'torre-de-belem';
  test(id+' keeps its skyline features and surveyed height in every tier', () => {
    const root = createLandmark(id,{THREE:adapter});
    try {
      prepareLandmarkLevels(root);
      for (const {object} of root.levels) {
        const parts = partsFor(object,false);
        const {bottom,top:peak} = bounds3(parts);
        assert.ok(Math.abs(bottom-base)<.001 && Math.abs(peak-top)<.001);
        object.traverse(m => { if (m.isMesh) assert.ok(!m.material.transparent); });
        if (river) {
          const domes = parts.find(p => p.name==='Ribbed sentry cupolas');
          const caps = domes.points.filter(([,y]) => y<15);
          assert.ok(Math.max(...caps.map(p => p[1]))>11);
          const rebates = parts.filter(p => p.material==='landmark.dark' &&
            p.points.every(([,y]) => y>23 && y<23.52));
          assert.equal(rebates.length,4);
        } else {
          // Both outer clock surrounds, excluding the dials and square accents.
          const faces = parts.filter(p => p.material==='landmark.yellow' && p.points.length>8 &&
            p.points.every(([x,y]) => x < -24 && y>25.8 && y<28.2) && bounds3([p]).top>28);
          assert.equal(faces.length,2);
          for (const face of faces) {
            const dial = bounds3([face]);
            assert.ok(dial.top-dial.bottom>2.1);
          }
        }
      }
    } finally { disposeLandmark(root); }
  });

  test(id+' gives repeatable high-contrast views through 500 metres', needsBake, () => {
    const world = createWorld(tileReader('data/tiles-v10'));
    const targets = views(poses).filter(v => v.site.id===id);
    assert.deepEqual(targets.map(v=>v.camera.name),[10,50,200,500].map(d=>id+'-'+d+'m'));
    for (const view of targets) {
      const pixels = renderIcon(world,view);
      assert.deepEqual(renderIcon(world,view),pixels);
      let light=0, dark=0, red=0, yellow=0;
      for (let i=0;i<pixels.length;i+=3) {
        const r=pixels[i], g=pixels[i+1], b=pixels[i+2];
        if (r>185 && r>b) light++;
        // A 500 m pixel mixes the arcade and pier at this resolution.
        if (r<140 && g<140 && b<140 && r>b) dark++;
        if (r>2*g && r>2*b) red++;
        if (r>135 && g>95 && g>2*b) yellow++;
      }
      assert.ok(river ? light && dark : red && yellow,view.camera.name);
    }
  });
}
