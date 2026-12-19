import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { crowdWeatherInput, replayCrowdWeather } from '../../client/life/measure-crowd-weather.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import views from '../../tools/qa/cameras/polish-w358-r3.json' with { type: 'json' };

import { subjects, captureFrame, inspectSubject } from './transport-capture.mjs';

const data = 'data/tiles-v10';
test('W358 capture list covers every transport target', () => {
  validateCameras(views, { complete: true });
  assert.deepEqual(views.map(v=>v.name).sort(), Object.keys(subjects).sort());
});

for (const view of views) test('W358 capture frustum ' + view.name, {
  skip: !existsSync(data+'/places.json') && 'Requires the v10 tile set',
}, async t => {
  assert.ok(view.weather && view.mode === 'fly');
  const capture = { ...view, time: Math.round(view.time*60)/60 };
  const input = await crowdWeatherInput(capture,data,{ preset:'high',radius:760,includeDecor:true });
  // Default replay mirrors capture.mjs: civil time frozen, nine 1s steps,
  // sixteen quarter seconds, eight 30 Hz steps and a zero-step submission.
  const replay = await replayCrowdWeather(capture,input,{preset:'high',
    inspect: (life,sample,clear) => {
      captureFrame(life,sample);
      const targets = [subjects[view.name]];
      // The cycleway looks across the Cascais line and the avenue.
      if (view.name === 'belem-cycle-lane') targets.push(subjects['sodre-train']);
      return targets.map(target => [target[0], inspectSubject(life,clear,target)]);
    } });
  try {
    for (const [model, candidates] of replay.snapshot) {
      const minWidth = model === 'motorbike' ? 5 : 150;
      const hit = candidates.find(b => b.clear && (b.bow ?? b).edge < .95 && b.width >= minWidth && b.height >= 8);
      assert.ok(hit, model + ' ' + JSON.stringify(candidates));
      assert.equal(hit.blockers,0);
      if (model.startsWith('bus')) {
        assert.equal(hit.seed,model==='bus' ? 579609346 : 3087776594);
        assert.ok(hit.speed > 1 && hit.metres <= 20 && hit.height > 85);
      }
      if (model==='tram') assert.deepEqual([...hit.color],[0b111001111100111,0b111101111101111,0]);
      if (hit.bow) {
        t.diagnostic(JSON.stringify(hit.bow));
        assert.ok(hit.bow.width >= 360 && hit.bow.height >= 240);
      }
      t.diagnostic(model+' '+hit.metres+' m, '+Math.round(hit.width)+' x '+Math.round(hit.height)+' px');
    }
  } finally { replay.dispose(); }
});
