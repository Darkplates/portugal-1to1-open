import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { project, unproject, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { buildingColliders, CollisionWorld } from '../../client/engine/collision.js';
import { findTeleportSpot, teleportTileRequests } from '../../client/engine/teleport.js';
import { World } from '../../client/engine/world.js';
import { LANDMARKS as islandLandmarks } from '../../client/landmarks/ilhas/registry.js';
import { LANDMARKS as southLandmarks } from '../../client/landmarks/sul/registry.js';

const directory = process.argv[2] ?? 'data/tiles-v3';
const cases = [
  ['Funchal block', 32.6478, -16.9084],
  ['Sé do Funchal', 32.648199188, -16.908210077, 'se-do-funchal'],
  ['Monsaraz', 38.44310, -7.38093, 'monsaraz'],
  ['Camões', 38.7107, -9.1432],
  ['Off Porto', 41.142, -8.704],
];

function measure(run) {
  for (let i = 0; i < 10; i++) run();
  const samples = [];
  for (let i = 0; i < 60; i++) {
    const now = performance.now();
    run();
    samples.push(performance.now() - now);
  }
  samples.sort((a, b) => a - b);
  return [samples[29], samples[56]].map(ms => Number(ms.toFixed(3)));
}

for (const [site, lat, lon, id] of cases) {
  const zone = zoneForLonLat(lon, lat), [e, n] = project(zone, lon, lat);
  const target = { zone, e, n };
  const entry = [...islandLandmarks, ...southLandmarks].find(item => item.id === id);
  let landmark;
  if (entry) {
    const [e, n] = project(zone, entry.lon, entry.lat);
    landmark = { ...entry, e, n };
  }
  let gzipBytes = 0;
  const requests = teleportTileRequests(target);
  const tiles = (await Promise.all(requests.map(async ({ key }) => {
    try {
      const content = await readFile(join(directory, key + '.bin.gz'));
      gzipBytes += content.length;
      return decodeTile(gunzipSync(content));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return null;
    }
  }))).filter(Boolean);

  const collision = new CollisionWorld();
  for (const tile of tiles) {
    collision.add({ ...tile, key: `${zone}/0/${tile.x}/${tile.y}`, colliders: buildingColliders(tile) });
  }
  const before = () => World.prototype.spawn.call({
    ground: (x, y) => collision.ground(zone, x, y),
    collideCircle: (x, y, radius, feet, head) => collision.collide(zone, x, y, radius, feet, head),
  }, e, n, 0.32);
  const after = () => findTeleportSpot(target, tiles, { landmark });
  const old = before(), spawn = after();
  const [spawnLon, spawnLat] = unproject(zone, spawn.e, spawn.n);
  console.log(JSON.stringify({ site, requests: requests.length, landTiles: tiles.length, gzipBytes,
    before: { distance: old ? Math.hypot(old.e - e, old.n - n) : null, ms: measure(before) },
    after: { distance: Math.hypot(spawn.e - e, spawn.n - n), surface: spawn.surface, h: spawn.h,
      lat: spawnLat, lon: spawnLon, yaw: spawn.yaw, pitch: spawn.pitch, ms: measure(after) },
  }));
}
