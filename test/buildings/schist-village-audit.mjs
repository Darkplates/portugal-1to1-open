import assert from 'node:assert/strict';
import { ROOF_SURFACE, PROFILES } from '../../client/buildings/appearance.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { planBuildingInfill } from '../../client/buildings/infill.js';
import { tileOf } from '../../shared/geo.js';
import { measurePairedRound, percentile } from '../shared/paired-timing.mjs';
import { sizes } from './fixture.js';
import { baselineBuilder, townWindow } from './town-centre-audit.mjs';

const sites = [
  ['Piódão', 40.2295511, -7.824757], ['Talasnal', 40.0917262, -8.2259315],
  ['Monsanto', 40.0398, -7.115], ['Sortelha', 40.329, -7.212],
  ['Belmonte', 40.359279, -7.350576], ['Castelo Rodrigo', 40.875, -6.963],
  ['Monsaraz', 38.44343, -7.38074], ['Évora', 38.57085, -7.90907],
];

function trace(build, tile, opts) {
  const surfaces = new Map(), walls = [];
  const meshes = build(tile, { ...opts, onGeometry(record, key, start, end) {
    if (key === 'bld.roof.tile') surfaces.set(record, { start, end });
    if (key === 'bld.facade') walls.push(start);
  } });
  const roof = meshes.find(mesh => mesh.key === 'bld.roof.tile');
  const facade = meshes.find(mesh => mesh.key === 'bld.facade');
  let slate = 0, schistSlate = 0, slateArea = 0, pitchedArea = 0, mapped = 0, mappedSlate = 0;
  for (const [record, { start, end }] of surfaces) {
    let houseSlate = false, houseSchist = false;
    for (let i = start; i < end; i += 3) {
      const a = roof.indices[i], b = roof.indices[i + 1], c = roof.indices[i + 2];
      if (roof.normals[a * 3 + 1] <= 0) continue;
      const flags = roof.attrs.aRoofDetail.array[a];
      if (flags & ROOF_SURFACE.stack) continue;
      const x = roof.positions[a * 3], z = roof.positions[a * 3 + 2];
      const area = 0.5 * Math.abs((roof.positions[b * 3] - x) * (roof.positions[c * 3 + 2] - z) -
        (roof.positions[c * 3] - x) * (roof.positions[b * 3 + 2] - z));
      pitchedArea += area;
      if (flags & ROOF_SURFACE.slate) {
        slateArea += area;
        houseSlate = true;
      }
      if (flags & ROOF_SURFACE.schist) houseSchist = true;
    }
    if (!record.userData?.synthetic) {
      mapped++;
      mappedSlate += Number(houseSlate);
    }
    slate += Number(houseSlate);
    schistSlate += Number(houseSchist);
  }
  const schistWalls = walls.filter(start => {
    const vertex = facade.indices[start], row = facade.attrs.aAppearance.array[vertex * 4];
    return PROFILES[row].decoration.includes('dry-stone-schist');
  }).length;
  return { roofs: surfaces.size, mapped, mappedSlate, slate, schistSlate, pitchedArea: Math.round(pitchedArea),
    slateAreaShare: +(slateArea / pitchedArea * 100).toFixed(2), schistWalls, ...sizes(meshes) };
}

const baseline = (await baselineBuilder(process.argv[2] ?? '97b9e72')).buildBuildings;
const describeTimes = samples => ({
  wallP50: +percentile(samples.wall, .5).toFixed(3),
  wallP95: +percentile(samples.wall, .95).toFixed(3),
  cpuP50: +percentile(samples.cpu, .5).toFixed(3),
});

for (const [name, lat, lon] of sites) {
  const window = townWindow({ lat, lon }, 180);
  const [x, y] = tileOf(0, window.e, window.n);
  const owner = window.tiles.find(tile => tile.x === x && tile.y === y);
  assert.ok(owner, name);
  const options = { detail: 1, quality: 'high', neighbours: window.neighbours };
  if (name !== 'Piódão' && name !== 'Talasnal') {
    for (const tile of window.tiles) for (const detail of [0, 1, 2]) {
      const opts = { ...options, detail };
      assert.deepEqual(buildBuildings(tile, opts), baseline(tile, opts), `${name}, ${tile.x}/${tile.y}, detail ${detail}`);
    }
    console.log(JSON.stringify({ name, tiles: window.tiles.length, parity: 'byte-identical at details 0, 1 and 2' }));
    continue;
  }
  const opts = { ...options, infillPlan: planBuildingInfill(owner, options) };
  const builds = [baseline, buildBuildings];
  const measures = builds.map(build => trace(build, owner, opts));
  const variants = builds.map(build => ({ freshTile: () => owner, run: tile => build(tile, opts) }));
  for (let i = 0; i < 16; i++) for (const { run } of variants) run(owner);
  const samples = variants.map(() => ({ wall: [], cpu: [] }));
  await measurePairedRound(variants, samples, { batchSize: 4, pairCount: 20 });
  console.log(JSON.stringify({ name, tile: `0/0/${x}/${y}`, measures, timings: samples.map(describeTimes) }));
}
