import { writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import * as ground from '../../client/ground/build.js';
import * as buildings from '../../client/buildings/build.js';
import * as props from '../../client/props/build.js';
import * as landscape from '../../client/landscape/build.js';
import * as ocean from '../../client/ocean/build.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/centro/index.js';
import { W288_SURVEY } from '../../client/landmarks/centro/w288-data.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { tileOf } from '../../shared/geo.js';
import { percentile } from '../shared/paired-timing.mjs';
import { withClaims } from './w288-cameras.mjs';
import { MOUNT_THREE, mountOnTerrain } from './w288-mount.mjs';

const modules = { ground, buildings, props, plugins: { ocean: ocean.build },
  styleRuralBuildings: landscape.styleRuralBuildings, adjustLakeTerrain: ocean.adjustLakeTerrain };
const selected = process.argv[2];
if (selected && !Object.hasOwn(W288_SURVEY, selected)) throw new RangeError('Unknown W288 site ' + selected);
const repeat = selected ? 64 : 32;
const pairs = selected ? 12 : 8;
const context = { THREE: MOUNT_THREE, settings: { quality: 'high' } };
const rows = [];
for (const [id, site] of Object.entries(W288_SURVEY)) {
  if (selected && id !== selected) continue;
  const record = LANDMARKS.find(row => row.id === id);
  const [e, n] = site.origin, anchor = tileOf(0, e, n).join('/');
  const tileKeys = new Set([anchor, ...site.parts.map(part => tileOf(0, e + part.at[0], n - part.at[1]).join('/'))]);
  for (const tileKey of tileKeys) {
    const key = '0/0/' + tileKey, baked = gunzipSync(readFileSync('data/tiles-v10/' + key + '.bin.gz'));
    async function run(candidate, tile) {
      const request = { ...tile, key, quality: 'high', baseOnly: true, landmarkIds: candidate ? [id] : [] };
      const payload = await buildTilePayload(request, tile, modules);
      if (!candidate || tileKey !== anchor) return;
      const model = createLandmark(id, { ...context, e, n, groundZ: site.groundM });
      model.position.set(e - tile.originX, site.groundM, tile.originY - n);
      model.rotation.y = -record.rotationDeg * Math.PI / 180;
      const unmount = id === 'torre-de-dornes' && mountOnTerrain(model, key,
        payload.meshes.find(mesh => mesh.key === 'gnd.terrain'));
      const resources = new Set();
      model.traverse(child => {
        if (child.geometry) resources.add(child.geometry);
        if (child.material) {
          resources.add(child.material);
          if (child.material.map) resources.add(child.material.map);
        }
      });
      if (unmount) unmount();
      disposeLandmark(model);
    }
    const cpu = [[], []], wall = [[], []];
    for (let pair = -3; pair < pairs; pair++) {
      for (const variant of pair % 2 ? [1, 0] : [0, 1]) {
        const tiles = Array.from({ length: repeat }, () => {
          const decoded = decodeTile(baked);
          return variant ? withClaims(decoded, id) : decoded;
        });
        const start = process.threadCpuUsage(), clock = performance.now();
        for (const tile of tiles) await run(variant, tile);
        const elapsed = process.threadCpuUsage(start);
        if (pair >= 0) {
          cpu[variant].push((elapsed.user + elapsed.system) / (1000 * repeat));
          wall[variant].push((performance.now() - clock) / repeat);
        }
      }
    }
    const q = series => [percentile(series, .5), percentile(series, .95)].map(n => +n.toFixed(3));
    const ratio = series => +percentile(series[1].map((time, i) => time / series[0][i]), .5).toFixed(3);
    const row = { id, key, mount: tileKey === anchor, buildsPerVariant: repeat * pairs,
      cpuMs: cpu.map(q), wallMs: wall.map(q), cpuRatio: ratio(cpu), wallRatio: ratio(wall) };
    rows.push(row);
    console.log(JSON.stringify(row));
  }
}
if (!selected) {
  await writeFile(new URL('./evidence/w288/timing.json', import.meta.url), JSON.stringify(rows, null, 2) + '\n');
}
