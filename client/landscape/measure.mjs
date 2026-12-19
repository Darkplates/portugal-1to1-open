import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { performance } from 'node:perf_hooks';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { terrainSampler } from '../ground/terrain.js';
import { COVER } from './biomes.js';
import { build, MODEL, STRIDE } from './build.js';
import { modelData } from './models.js';
import { planScatter } from './plugin.js';
import { makePreviewTile, PRESETS } from './preview-fixture.js';

const sites = {
  Douro: [-7.548, 41.195], Minho: [-8.263, 41.875],
  'Trás-os-Montes': [-6.8066216, 41.7468992], Beiras: [-7.706, 40.304],
  'Centro litoral': [-8.8707122, 39.7327805], Alentejo: [-7.772, 38.255],
  'Algarve barrocal': [-8.1763798, 37.2305953], Ribatejo: [-8.7154012, 39.0142499],
  'Baixo Mondego': [-8.662, 40.173], 'Aveiro salinas': [-8.6749475, 40.6560559],
  'Ria Formosa salinas': [-7.9978863, 37.0275347], 'Castro Marim salinas': [-7.442, 37.213],
  Madeira: [-17.130327, 32.6949038], 'Madeira Laurisilva': [-17.1196378, 32.7595661],
  'Faial pastures': [-28.725, 38.584], 'Faial forest': [-28.7022609, 38.5902397],
  'Pico currais': [-28.534114178, 38.514241579],
};

const [root = 'data/tiles-v2'] = process.argv.slice(2);
const catalogue = modelData();
const names = Object.keys(MODEL);
const decoded = Object.entries(sites).flatMap(([name, [lon, lat]]) => {
  const zone = zoneForLonLat(lon, lat);
  const [x, y] = tileOf(0, ...project(zone, lon, lat));
  const path = join(root, String(zone), '0', String(x), y + '.bin.gz');
  if (!existsSync(path)) {
    console.warn(`Missing ${name} L0 tile ${zone}/${x}/${y}`);
    return [];
  }
  return [[name, decodeTile(gunzipSync(readFileSync(path))), {}]];
});
const synthetic = Object.keys(PRESETS).map(name => [name, makePreviewTile(name), { biome: name }]);

console.log('High preset. Observer at tile centre + 35 m above terrain. CPU topology before frustum culling.');
console.log('Tile | triangles | draws | candidates | worker p50 ms | worker p95 ms | rice mask cells | candidates by model');
for (const [label, entries] of [['Baked', decoded], ['Synthetic', synthetic]]) {
  console.log(label);
  for (const [name, tile, opts] of entries) {
    for (let i = 0; i < 10; i++) build(tile, opts);
    const times = [];
    let data;
    for (let i = 0; i < 25; i++) {
      const start = performance.now();
      ({ data } = build(tile, opts));
      times.push(performance.now() - start);
    }
    times.sort((a, b) => a - b);
    if (!data) continue;
    const centre = tile.size / 2;
    const plan = planScatter([data], {
      zone: tile.zone, e: tile.originX + centre, n: tile.originY + centre,
      h: terrainSampler(tile)(centre, centre) + 35,
    }, 'high', catalogue);
    const counts = Object.fromEntries(data.groups.map(group => [names[group.model], group.values.length / STRIDE]));
    const candidates = Object.values(counts).reduce((sum, count) => sum + count, 0);
    const riceCells = data.mask.filter((kind, i) => i % 4 === 1 && kind === COVER.RICE).length;
    console.log([`${name} (${tile.zone}/${tile.x}/${tile.y})`, plan.triangles, plan.draws, candidates,
      times[12].toFixed(2), times[23].toFixed(2), riceCells, JSON.stringify(counts)].join(' | '));
  }
}
