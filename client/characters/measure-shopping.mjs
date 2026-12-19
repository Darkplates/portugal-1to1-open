import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeTile } from '../../shared/tilecodec.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { build as buildDecor } from '../decor/build.js';
import { build as buildLife } from '../life/build.js';
import { LifeRuntime } from '../life/plugin.js';
import { THREE } from '../../test/life/three.mjs';
import { build } from './build.js';
import { ShoppingCrowd } from './shopping-crowd.js';
import { walkShoppingLane } from './shopping-streets.js';

const root = new URL('../../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const revision = process.argv[2] ?? 'HEAD';
async function baselineModule(path, replacement = new Map()) {
  const source = execFileSync('git', ['show', revision + ':' + path], { cwd: root, encoding: 'utf8' });
  const base = new URL(path, root);
  const imports = source.replace(/(from\s+['"])(\.[^'"]+)(['"])/g, (_, prefix, spec, quote) =>
    prefix + (replacement.get(spec) ?? new URL(spec, base).href) + quote);
  return 'data:text/javascript,' + encodeURIComponent(imports).replaceAll("'", '%27');
}
const baseline = new Map([
  ['./batches.js', await baselineModule('client/decor/batches.js')],
  ['./poi.js', await baselineModule('client/decor/poi.js')],
]);
baseline.set('./commerce.js', await baselineModule('client/decor/commerce.js', baseline));
const { build: oldDecor } = await import(await baselineModule('client/decor/build.js', baseline));
const names = /lisboa-rua-augusta|augusta-arco|santa-catarina|rua-souto|bocage|cais-ribeira|portas/;
const views = JSON.parse(read('tools/qa/cameras/wave25-street.json')).filter(({ name }) => names.test(name));
const cameraFile = 'tools/qa/cameras/wave25-W155.json';
if (existsSync(new URL(cameraFile, root))) {
  views.push(...JSON.parse(read(cameraFile)).filter(({ name }) => name === 'lisboa-augusta-arco'));
}
const p95 = values => +values.sort((a, b) => a - b)[Math.floor(values.length * .95)].toFixed(3);

for (const view of views.filter(view => !process.argv[3] || view.name === process.argv[3])) {
  const zone = zoneForLonLat(view.lon, view.lat);
  const [e, n] = project(zone, view.lon, view.lat);
  const [tx, ty] = tileOf(0, e, n);
  const tiles = [];
  for (let x = tx - 1; x <= tx + 1; x++) for (let y = ty - 1; y <= ty + 1; y++) {
    const file = new URL(`data/tiles-v8/${zone}/0/${x}/${y}.bin.gz`, root);
    if (!existsSync(file)) continue;
    tiles.push(decodeTile(gunzipSync(readFileSync(file))));
  }
  if (!tiles.length) continue;
  const player = { e, n, zone };
  const data = tiles.map(tile => ({
    key: [tile.zone, tile.x, tile.y].join('/'),
    payload: { zone, originX: tile.originX, originY: tile.originY,
      plugins: { life: buildLife(tile).data, characters: build(tile).data } },
  }));
  const de = -Math.sin(view.yaw), dn = Math.cos(view.yaw);
  // Instantaneous occupancy in a 100 m × 14 m strip centred and oriented by the camera.
  const inside = (x, y, h = view.h - 1.65, width = 7) => Math.abs((x - e) * de + (y - n) * dn) < 50 &&
    Math.abs((x - e) * dn - (y - n) * de) < width && Math.abs(h + 1.65 - view.h) < 3;
  const decor = builder => {
    const totals = { draws: 0, triangles: 0, labels: 0, shops: 0, awnings: 0, terraces: 0 };
    for (const tile of tiles) {
      // Same conservative tile visibility envelope as the High decor preset.
      if (e + 180 < tile.originX || n + 180 < tile.originY ||
        e - 180 > tile.originX + tile.size || n - 180 > tile.originY + tile.size) continue;
      const { data } = builder(tile, { quality: 'high' });
      if (!data) continue;
      totals.draws += data.draws;
      totals.triangles += data.triangles;
      totals.awnings += data.counts.awning ?? 0;
      totals.terraces += data.counts.terrace ?? 0;
      for (const label of data.labels) {
        if (!inside(tile.originX + label.x, tile.originY + label.y, undefined, 15)) continue;
        totals.labels++;
        if (['heritage', 'deco', 'modern', 'atm', 'post'].includes(label.theme)) totals.shops++;
      }
    }
    return totals;
  };
  console.log(view.name, 'decor', JSON.stringify([decor(oldDecor), decor(buildDecor)]));
  for (const hour of [11, 16, 3]) {
    const settings = { quality: 'high', date: new Date(Date.UTC(2026, 5, 22, hour - Number(zone < 2))) };
    const context = { THREE, player, settings, scene: new THREE.Group(), uniforms: {}, services: {},
      origin: { e, n, local: (x, y, h) => [x - e, h, n - y] } };
    const runtime = new LifeRuntime(context, []);
    // Measure both simulations with the same view wedge and identical Life state.
    runtime.visible = at => {
      const x = at.e - e, y = at.n - n;
      return x * de + y * dn >= -.75 * Math.abs(x * dn - y * de);
    };
    context.services.life = runtime;
    const shopping = new ShoppingCrowd(context);
    for (const { key, payload } of data) {
      runtime.onTileAdded(key, payload);
      shopping.add(key, payload);
    }
    const base = [], extra = [];
    for (let i = 0; i < 720; i++) {
      const start = performance.now();
      runtime.update(1 / 12);
      const middle = performance.now();
      shopping.update(1 / 12);
      if (i >= 360) {
        base.push(middle - start);
        extra.push(performance.now() - start);
      }
    }
    const pos = {};
    const adds = shopping.people.filter(({ tile, lane, index, slots }) => {
      walkShoppingLane(lane, shopping.elapsed, index, slots, pos);
      return inside(tile.originX + pos.x, tile.originY + pos.y, pos.h);
    }).length;
    const baseline = runtime.simulation.walkers.filter(({ at }) => inside(at.e, at.n, at.h)).length;
    console.log(hour, JSON.stringify({ occupancy: [baseline, baseline + adds], base: runtime.stats(),
      extra: shopping.stats(), p95ms: [p95(base), p95(extra)] }));
    shopping.dispose();
    runtime.dispose();
  }
}
