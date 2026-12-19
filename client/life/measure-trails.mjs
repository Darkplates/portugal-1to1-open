import { readFileSync } from 'node:fs';
import { plazaCrowdViews, plazaReplayInput } from './measure-plaza-crowds.mjs';
import { replayCrowdWeather } from './measure-crowd-weather.mjs';

const cameras = file => JSON.parse(readFileSync(new URL(
  `../../tools/qa/cameras/${file}.json`, import.meta.url)));
const controls = ['u-jeronimos-front', 'u-clerigos', 'u-porto-ribeira-night'];
const views = [...cameras('remote-crowds-w80'), ...cameras('tour-w70').filter(v => controls.includes(v.name)),
  plazaCrowdViews.find(v => v.name === 'comercio')];
for (const camera of views) {
  const view = { date: '2026-06-22', weather: 'clear_nortada', ...camera };
  const input = await plazaReplayInput(view, 'data/tiles-v10', { radius: 760, preset: 'high', includeDecor: true });
  const run = await replayCrowdWeather(view, input, { preset: 'high', settleSeconds: 40 });
  const { walkers, squareGuests } = run.simulation;
  console.log(view.name, walkers.length, squareGuests.length, run.stats.life.within69,
    run.stats.life.inSight, run.stats.digest);
  run.dispose();
}
