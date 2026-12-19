import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { serialize } from 'node:v8';
import { gunzipSync } from 'node:zlib';
import { build } from '../../client/audio/build.js';
import { DEMO_START, DEMO_TILE, demoTile } from '../../client/audio/demo-tile.js';
import { AudioTiles } from '../../client/audio/spatial.js';
import { SOUNDS, synthesize } from '../../client/audio/synthesis.js';
import { buildingColliders } from '../../client/engine/collision.js';
import { decodeTile } from '../../shared/tilecodec.js';

const [zone, tileX, tileY] = DEMO_TILE;
const bakedTiles = [];
for (let y = -1; y <= 1; y++) {
  for (let x = -1; x <= 1; x++) {
    const url = new URL(`../../data/tiles-v2/${zone}/0/${tileX + x}/${tileY + y}.bin.gz`, import.meta.url);
    if (existsSync(url)) bakedTiles.push(decodeTile(gunzipSync(await readFile(url))));
  }
}
const tiles = bakedTiles.length ? bakedTiles : [demoTile()];
const index = new AudioTiles();
const payloads = tiles.map(tile => ({
  ...tile, colliders: buildingColliders(tile), plugins: { audio: build(tile).data },
}));
for (const payload of payloads) index.add(`${payload.x}/${payload.y}`, payload);

function measure(run, warmup, repetitions) {
  for (let i = 0; i < warmup; i++) run(i);
  const samples = [];
  for (let i = 0; i < repetitions; i++) {
    const start = performance.now();
    run(i);
    samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  const ms = x => Number(x.toFixed(3));
  return { p50: ms(samples[Math.floor(samples.length / 2)]), p95: ms(samples[Math.ceil(samples.length * 0.95) - 1]),
    max: ms(samples.at(-1)) };
}

const scan = (i) => {
  const e = tileX * 512 + DEMO_START[0] + (i % 41) * 2.8 - 56;
  const n = tileY * 512 + DEMO_START[1] + (i % 33) * 3.2 - 54;
  const player = { e, n, h: 0, zone };
  const ear = { e, n, h: 1.7 };
  const fields = index.probe(player);
  index.room(zone, ear, fields.plaza);
  for (let j = 0; j < 8; j++) {
    const angle = j * Math.PI / 4;
    index.occluded(zone, ear, { e: e + 90 * Math.sin(angle), n: n + 90 * Math.cos(angle), h: 7 });
  }
};

const bake = i => build(tiles[i % tiles.length]);
const synthesis = Object.keys(SOUNDS).map(name => {
  const warm = measure(i => synthesize(name, i % 2), 2, 15);
  return { name, samples: synthesize(name).length, ...warm };
});

console.log(JSON.stringify({
  fixture: bakedTiles.length ? 'Baked Alfama 3x3 neighbourhood' : 'Synthetic scene (baked tiles unavailable)',
  tiles: tiles.length, roads: tiles.reduce((a, t) => a + t.roads.length, 0),
  colliders: payloads.reduce((a, t) => a + t.colliders.length, 0),
  sources: payloads.reduce((a, t) => a + t.plugins.audio.sources.length, 0),
  audioPayloadBytes: payloads.reduce((a, t) => a + serialize(t.plugins.audio).length, 0),
  buildMs: measure(bake, 20, 200),
  probeRoomAndEightRaysMs: measure(scan, 30, 250),
  synthesisMs: synthesis,
}, null, 2));
