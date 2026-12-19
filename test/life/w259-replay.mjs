import { readFileSync } from 'node:fs';
import { crowdWeatherInput, replayCrowdWeather } from '../../client/life/measure-crowd-weather.mjs';
import { withArchivedRevision } from '../shared/paired-timing.mjs';

const cameras = name => JSON.parse(readFileSync(new URL(`../../tools/qa/cameras/${name}.json`, import.meta.url)));
export const chaves = cameras('wave30-street').find(view => view.name === 'chaves-eye');
export const controls = cameras('tour-national').filter(view => ['rossio-4m', 'alfama-golden'].includes(view.name));

export const replayInput = view => crowdWeatherInput(view, 'data/tiles-v10', { radius: 760, includeDecor: true });

export async function replay(view, input, base) {
  return replayCrowdWeather(view, input, { base, settleSeconds: view.wait,
    inspect: view.name === chaves.name ? inspectSpacing : undefined });
}

function inspectSpacing(life, step) {
  let peakCrowded = 0, peakVisible = 0, checked = 0, framesCrowded = 0, minimum = Infinity;
  for (let frame = 0; frame < 200; frame++) {
    step(1 / 12);
    const { slots, used } = life.walkerSpace;
    const crowded = new Set();
    for (let i = 0; i < used; i++) for (let j = 0; j < i; j++) {
      const a = slots[i], b = slots[j];
      if (Math.abs(a.h - b.h) > .9) continue;
      const distance2 = (a.e - b.e) ** 2 + (a.n - b.n) ** 2;
      minimum = Math.min(minimum, distance2);
      checked++;
      if (distance2 < .6 ** 2) { crowded.add(i); crowded.add(j); }
    }
    framesCrowded += Number(crowded.size > 2);
    peakCrowded = Math.max(peakCrowded, crowded.size);
    peakVisible = Math.max(peakVisible, used);
  }
  return { peakCrowded, peakVisible, checked, framesCrowded, minimum: Math.sqrt(minimum) };
}

if (import.meta.main && !process.env.NODE_TEST_CONTEXT) {
  const views = process.argv.includes('--chaves') ? [chaves] : [chaves, ...controls];
  const baseline = process.argv.find(arg => arg.startsWith('--baseline='))?.slice(11);
  const results = async base => {
    for (const pose of views) {
      const view = { eye: 1.7, weather: 'clear_nortada', ...pose };
      const input = await replayInput(view);
      for (const [label, revision] of base ? [['before', base], ['after', undefined]] : [['current', undefined]]) {
        const run = await replay(view, input, revision);
        try { console.log(JSON.stringify({ camera: view.name, h: input.player.h, label, digest: run.stats.digest,
          visible: run.stats.life.inSight, ...run.snapshot })); }
        finally { run.dispose(); }
      }
    }
  };
  if (baseline) await withArchivedRevision(baseline, 'pt-w259-', results);
  else await results();
}
