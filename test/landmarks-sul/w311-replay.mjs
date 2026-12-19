import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { project, tileOf } from '../../shared/geo.js';
import { buildAreas, buildRoads, buildTerrain } from '../../client/ground/build.js';
import { prepareCoast } from '../../client/ground/coast-source.js';
import { sampleTerrain } from '../../client/engine/collision.js';
import { prepareCliffMount } from '../../client/landscape/cliff-job.js';
import { coastalShards } from '../../client/landscape/coastal-survey.js';
import { build as buildOcean, lowerSeaFloor } from '../../client/ocean/build.js';
import { fitRochaBeach } from '../../client/landmarks/sul/rocha-beach.js';
import { rochaMouths, rochaZonePoint } from '../../client/landmarks/sul/w287-rocha.js';
import { readTile, surfaceHeight } from './w263-cameras.mjs';

export async function replayRochaTile(x) {
  const tile = readTile(0, x, -558);
  if (!tile) return undefined;
  const opts = { detail: 2, quality: 'high' };
  await prepareCoast(tile);
  const { data: ocean } = buildOcean(tile, opts);
  const terrain = buildTerrain(tile, opts).meshes.map(mesh => mesh.key === 'gnd.terrain'
    ? { ...mesh, positions: lowerSeaFloor(mesh.positions, ocean, tile.size) } : mesh);
  const overlays = [...buildRoads(tile, opts), ...buildAreas(tile, opts)];
  const { patches, overlays: fitted } = prepareCliffMount({ tile, terrain,
    overlays: overlays.filter(mesh => mesh.key === 'gnd.sand'), quality: opts.quality }, coastalShards(tile));
  const surfaces = [
    ...terrain.flatMap((mesh, i) => patches[i]?.ground ? [
      { ...mesh, ...patches[i].ground },
      ...patches[i].faces.map(face => ({ ...face, key: 'landscape.cliff.calcarenite' })),
    ] : [mesh]),
    ...overlays.map(mesh => mesh.key === 'gnd.sand' && fitted?.[0]
      ? { ...mesh, ...fitted[0], indices: fitted[0].indices ?? mesh.indices } : mesh),
  ];
  return { tile, surfaces };
}

export async function replayRocha() {
  const raw = await Promise.all([-45, -44].map(replayRochaTile));
  if (raw.some(tile => !tile)) return undefined;
  return new Map(raw.map(result => [result.tile.x, result]));
}

export function seatRochaReplay(replay) {
  return new Map([...replay].map(([x, { tile, surfaces }]) => [x, { tile, surfaces: surfaces.map(mesh =>
    ({ ...mesh, positions: fitRochaBeach(tile, mesh.key, mesh.positions) })) }]));
}

export function heightProfile(replay, e, n) {
  const { tile, surfaces } = replay.get(tileOf(0, e, n)[0]);
  const x = e - tile.originX, y = n - tile.originY;
  const hits = Object.fromEntries(surfaces.map(mesh => [mesh.key, surfaceHeight(mesh, x, -y)])
    .filter(([, h]) => Number.isFinite(h))
    .sort((a, b) => a[1] - b[1]));
  return { raw: sampleTerrain(tile.terrain, tile.size, x, y), ...hits };
}

async function report() {
  const replay = await replayRocha();
  if (!replay) throw new Error('The two Rocha v10 tiles are required');
  const seated = seatRochaReplay(replay);
  const shots = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/rocha-tunnel-w48.json', import.meta.url))).cameras;
  const round = values => Object.fromEntries(Object.entries(values).map(([k, v]) => [k, +v.toFixed(2)]));
  for (const [i, shot] of shots.entries()) {
    const actual = [[37.09683, -8.38629], [37.09684, -8.38627], [37.09651, -8.38681], [37.09657, -8.38720]][i];
    console.log(shot.name, round(heightProfile(replay, ...project(0, shot.lon, shot.lat))),
      'captured HUD', round(heightProfile(replay, ...project(0, actual[1], actual[0]))));
  }
  const [west, east] = rochaMouths, dx = east.x - west.x, dz = east.z - west.z;
  const boreLength = Math.hypot(dx, dz);
  const show = (name, distance, x, z) => {
    const point = rochaZonePoint(x, z);
    console.log(name, +distance.toFixed(2), round(heightProfile(replay, ...point)),
      'fitted', round(heightProfile(seated, ...point)));
  };
  for (let d = -60; d < boreLength + 60; d += 4) {
    show('bore axis', d, west.x + dx * d / boreLength, west.z + dz * d / boreLength);
  }
  show('bore axis', boreLength + 60, east.x + dx * 60 / boreLength, east.z + dz * 60 / boreLength);
  for (const { side, x, z, direction: [dx, dz] } of rochaMouths) {
    const length = Math.hypot(dx, dz);
    for (let d = 0; d <= 60; d += 4) show(side, d, x + d * dx / length, z + d * dz / length);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await report();
