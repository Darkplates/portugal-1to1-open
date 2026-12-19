import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as buildings from '../../client/buildings/build.js';
import * as ground from '../../client/ground/build.js';
import * as landscape from '../../client/landscape/build.js';
import * as ocean from '../../client/ocean/build.js';
import * as props from '../../client/props/build.js';
import * as centro from '../../client/landmarks/centro/index.js';
import { W288_SURVEY } from '../../client/landmarks/centro/w288-data.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { percentile, withArchivedRevision } from '../shared/paired-timing.mjs';
import { withClaims } from './w288-cameras.mjs';
import { MOUNT_THREE, mountOnTerrain } from './w288-mount.mjs';

const modules = { ground, buildings, props, plugins: { ocean: ocean.build },
  styleRuralBuildings: landscape.styleRuralBuildings, adjustLakeTerrain: ocean.adjustLakeTerrain };
const context = { THREE: MOUNT_THREE, settings: { quality: 'high' } };
const selected = process.argv[2];
if (selected && !Object.hasOwn(W288_SURVEY, selected)) throw new RangeError('Unknown W288 site ' + selected);
const repeat = selected ? 64 : 24, pairs = selected ? 12 : 8;

await withArchivedRevision('5d739c8', 'pt-w294-', async revision => {
  const baseline = await import(new URL('client/landmarks/centro/index.js', revision));
  const variants = [baseline, centro];
  for (const [id, site] of Object.entries(W288_SURVEY)) {
    if (selected && id !== selected) continue;
    const record = centro.LANDMARKS.find(row => row.id === id);
    const [e, n] = site.origin;
    const anchor = tileOf(0, e, n).join('/');
    const owners = new Set([anchor, ...site.parts.map(part => tileOf(0, e + part.at[0], n - part.at[1]).join('/'))]);
    for (const address of owners) {
      const key = '0/0/' + address;
      const bytes = gunzipSync(readFileSync('data/tiles-v10/' + key + '.bin.gz'));
      async function build(tile, models) {
        const request = { ...tile, key, quality: 'high', baseOnly: true, landmarkIds: [id] };
        const payload = await buildTilePayload(request, tile, modules);
        if (address !== anchor) return;
        const model = models.createLandmark(id, { ...context, e, n, groundZ: site.groundM });
        model.position.set(e - tile.originX, site.groundM, tile.originY - n);
        model.rotation.y = -record.rotationDeg * Math.PI / 180;
        const unmount = id === 'torre-de-dornes' && mountOnTerrain(model, key,
          payload.meshes.find(mesh => mesh.key === 'gnd.terrain'));
        if (unmount) unmount();
        models.disposeLandmark(model);
      }

      const cpu = [[], []], wall = [[], []];
      for (let pair = -3; pair < pairs; pair++) {
        for (const variant of pair % 2 ? [1, 0] : [0, 1]) {
          const tiles = Array.from({ length: repeat }, () => withClaims(decodeTile(bytes), id));
          const cpuStart = process.threadCpuUsage(), wallStart = performance.now();
          for (const tile of tiles) await build(tile, variants[variant]);
          const elapsed = process.threadCpuUsage(cpuStart);
          if (pair < 0) continue;
          cpu[variant].push((elapsed.user + elapsed.system) / (1000 * repeat));
          wall[variant].push((performance.now() - wallStart) / repeat);
        }
      }
      const summary = samples => samples.map(series => [percentile(series, .5), percentile(series, .95)]
        .map(n => +n.toFixed(3)));
      const ratio = ([before, after]) => +percentile(after.map((n, i) => n / before[i]), .5).toFixed(3);
      console.log(JSON.stringify({ id, key, buildsPerVariant: repeat * pairs,
        cpuMs: summary(cpu), wallMs: summary(wall), cpuRatio: ratio(cpu), wallRatio: ratio(wall) }));
    }
  }
});
