import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { PROFILES } from '../../client/buildings/appearance.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { buildRoads } from '../../client/ground/roads.js';
import { buildAreas } from '../../client/ground/areas.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { mergeTileMeshes } from '../../client/workers/merge.js';
import { denseTile, sizes } from './fixture.js';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const [bake = 'data/tiles-v7', ref = '76fb55d'] = process.argv.slice(2);
const files = [
  'client/buildings/build.js', 'client/buildings/appearance.js', 'client/ground/roads.js',
];
const baseline = new Map(files.map(file => [new URL('../../' + file, import.meta.url).href,
  execFileSync('git', ['show', ref + ':' + file], { encoding: 'utf8' })]));
const hook = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.endsWith('?baseline') && specifier === './appearance.js') specifier += '?baseline';
    return next(specifier, context);
  },
  load(url, context, next) {
    const source = url.endsWith('?baseline') && baseline.get(url.slice(0, -9));
    return source ? { source, format: 'module', shortCircuit: true } : next(url, context);
  },
});
const oldBuildings = (await import('../../client/buildings/build.js?baseline')).buildBuildings;
const oldProfiles = (await import('../../client/buildings/appearance.js?baseline')).PROFILES;
const oldRoads = (await import('../../client/ground/roads.js?baseline')).buildRoads;
hook.deregister();

function terrainPiercing(tile, build, options) {
  const street = tile.roads?.find(road => road.id === 167241001);
  if (!street) return undefined;
  const sample = terrainSampler(tile);
  const [{ positions, indices }] = build({ ...tile, roads: [street] }, options);
  let probes = 0, hidden = 0, deepest = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.subarray(i, i + 3).map(vertex => vertex * 3);
    for (let u = 1; u < 20; u++) {
      for (let v = 1; u + v < 20; v++) {
        const w = 20 - u - v;
        const at = axis => (u * positions[a + axis] + v * positions[b + axis] + w * positions[c + axis]) / 20;
        const depth = sample(at(0), -at(2)) - at(1);
        probes++;
        if (depth > 0) hidden++;
        deepest = Math.max(deepest, depth);
      }
    }
  }
  return { probes, hidden, deepestM: +deepest.toFixed(4) };
}

function audit(tile, [build, roads, profiles], refBuilding) {
  const options = { detail: 1, level: 0, quality: 'high', time: 11 };
  const area = buildAreas(tile, options);
  for (let i = 0; i < 10; i++) {
    build(tile, options);
    roads(tile, options);
  }
  const buildingMs = [], roadMs = [];
  for (let i = 0; i < 35; i++) {
    const start = performance.now();
    build(tile, options);
    const between = performance.now();
    roads(tile, options);
    buildingMs.push(between - start);
    roadMs.push(performance.now() - between);
  }
  const time = values => {
    values.sort((a, b) => a - b);
    return [values[17], values[33]].map(ms => +ms.toFixed(2));
  };
  const roadMeshes = roads(tile, options);
  const profile = refBuilding && build({ ...tile, buildings: [refBuilding] }, options).find(m => m.key === 'bld.facade');
  return {
    buildings: sizes(build(tile, options)), buildingMs: time(buildingMs),
    roadsAndAreas: sizes(mergeTileMeshes([...roadMeshes, ...area])), roadMs: time(roadMs),
    localPavingVertices: roadMeshes.reduce((sum, mesh) => sum + (mesh.key === 'gnd.calcada'
      ? mesh.attrs.aGroundStyle.array.filter(id => id >= 9).length : 0), 0),
    murcasTerrainPiercing: terrainPiercing(tile, roads, options),
    ...(profile && { sampleProfile: profiles[profile.attrs.aAppearance.array[0]].label,
      sampleMaterial: profile.attrs.aFinish.array[0],
      sampleLinearRGB: [...profile.attrs.aColor.array.slice(0, 3)] }),
  };
}

for (const [site, zone, lat, lon, id] of [
  ['Funchal Se / Murcas', 1, 32.6477393292, -16.9083856192, 1462372577],
  ['Funchal Rua de Santa Maria', 1, 32.6480844, -16.9025401, 657053786],
  ['Ponta Delgada Portas da Cidade', 4, 37.73926, -25.66802, 184350202],
  ['Angra Rua Direita', 3, 38.65495, -27.21882, 859405893],
  ['Lisbon Camões', 0, 38.7107, -9.1432],
  ['Synthetic Lisbon', 0],
]) {
  const metres = lat && project(zone, lon, lat);
  const [x, y] = metres ? tileOf(0, ...metres) : [];
  const path = metres && join(bake, String(zone), '0', String(x), y + '.bin.gz');
  if (path && !existsSync(path)) {
    console.log(JSON.stringify({ site, skipped: 'Baked tile unavailable', path }));
    continue;
  }
  const tile = path ? decodeTile(gunzipSync(readFileSync(path))) : denseTile();
  const camera = metres && terrainSampler(tile)(metres[0] - tile.originX, metres[1] - tile.originY);
  const building = tile.buildings.find(b => b.id === id);
  console.log(JSON.stringify({ site, tile: path, camera,
    before: audit(tile, [oldBuildings, oldRoads, oldProfiles], building),
    after: audit(tile, [buildBuildings, buildRoads, PROFILES], building) }));
}
