import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { placeContext } from '../characters/cast-sites.js';
import { populationClock, regionalAppearance } from '../characters/population.js';
import { FloatingOrigin } from '../engine/origin.js';
import { build } from './build.js';
import { createLifePlugin } from './plugin.js';
import { Group, THREE } from '../../test/life/three.mjs';

const zone = 0, [e, n] = project(zone, -9.1366, 38.7107);
const [tx, ty] = tileOf(0, e, n);
const date = new Date('2026-07-14T12:00:00Z');
const clock = populationClock(date, zone);
const scene = new Group();
const places = JSON.parse(readFileSync('data/tiles-v3/places.json', 'utf8')).filter(place =>
  place.z === zone && Math.abs(place.x - e) <= 1200 && Math.abs(place.y - n) <= 1200);
const ctx = { THREE, scene, origin: new FloatingOrigin(e, n), player: { zone, e, n },
  settings: { date, timeScale: 0, quality: 'high' }, uniforms: {}, services: {} };
if (!process.argv.includes('--no-characters')) {
  ctx.services.characters = {
    appearanceAt(seed, at) { return regionalAppearance(seed, { ...placeContext(at.zone, at.e, at.n, places), clock }); },
  };
}
const plugin = createLifePlugin();
try {
  await plugin.init(ctx);
  for (let x = tx - 1; x <= tx + 1; x++) {
    for (let y = ty - 1; y <= ty + 1; y++) {
      const key = `${zone}/0/${x}/${y}`;
      const tile = decodeTile(gunzipSync(readFileSync(`data/tiles-v3/${key}.bin.gz`)));
      plugin.onTileAdded(key, null, { plugins: { life: build(tile).data } });
    }
  }
  for (let i = 0; i < 180; i++) plugin.update(1 / 60);
  const samples = [], peaks = { draws: 0, pedestrianDraws: 0 };
  for (let i = 0; i < 600; i++) {
    const start = performance.now();
    plugin.update(1 / 60);
    samples.push(performance.now() - start);
    peaks.draws = Math.max(peaks.draws, ctx.services.life.stats().draws);
    peaks.pedestrianDraws = Math.max(peaks.pedestrianDraws,
      scene.children[0].children.filter(mesh => mesh.visible && mesh.name.includes('walker')).length);
  }
  samples.sort((a, b) => a - b);
  console.log({ ...ctx.services.life.stats(), peaks, p50Ms: samples[299], p95Ms: samples[569] });
} finally {
  plugin.dispose();
}
