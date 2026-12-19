import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { REGIONAL_CELL_SIZE } from '../../shared/regional-data.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { COAST_LAND } from './coastline.js';
import { prepareCoast } from './coast-source.js';
import { coastalPlatform } from './platforms.js';
import { terrainSampler } from './terrain.js';
import { rasterGroundColors } from './texture.js';

const root = new URL('../../', import.meta.url);
const [tilesDir = 'data/tiles-v8', baseline = '64abe44'] = process.argv.slice(2);
const source = new URL('client/regional/coast/', root);
const legacy = new Map();
const ground = new URL('./', import.meta.url).href;
const flag = '?padBaseline';
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.endsWith(flag) && specifier.startsWith('.')) {
      const { href } = new URL(specifier, context.parentURL);
      if (href.startsWith(ground) && /\/(texture|platforms|waterfront|waterfront-data)\.js$/.test(href)) {
        return { url: href + flag, shortCircuit: true };
      }
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.startsWith(ground) || !url.endsWith(flag)) return next(url, context);
    const path = `client/ground/${url.slice(ground.length, -flag.length)}`;
    if (!legacy.has(path)) legacy.set(path,
      execFileSync('git', ['show', `${baseline}:${path}`], { cwd: root, maxBuffer: 8 * 1024 ** 2 }));
    return { format: 'module', source: legacy.get(path), shortCircuit: true };
  },
});
const previous = await import('./texture.js' + flag);
hooks.deregister();

const size = 512, reach = 160, res = 128, step = size / res;
const stride = 2 ** 20;
function countPatches(probes) {
  let count = 0;
  for (const first of probes) {
    count++;
    probes.delete(first);
    const stack = [first];
    while (stack.length) {
      const current = stack.pop();
      for (const delta of [-1, 1, -stride, stride]) {
        if (probes.delete(current + delta)) stack.push(current + delta);
      }
    }
  }
  return count;
}

const totals = [];
for (const [zone, cells] of Object.entries(JSON.parse(readFileSync(new URL('index.json', source))).zones)) {
  const keys = new Set();
  for (const cell of Object.keys(cells)) {
    const { chains } = JSON.parse(readFileSync(new URL(`${zone}/${cell}.json`, source)));
    const [cx, cy] = cell.split('_').map(Number);
    for (const deltas of chains) {
      let x = cx * REGIONAL_CELL_SIZE, y = cy * REGIONAL_CELL_SIZE;
      for (let i = 0; i < deltas.length; i += 2) {
        const nx = x + deltas[i] / 100, ny = y + deltas[i + 1] / 100;
        if (i) {
          for (let ty = Math.floor((Math.min(y, ny) - reach) / size); ty <= Math.floor((Math.max(y, ny) + reach) / size); ty++) {
            for (let tx = Math.floor((Math.min(x, nx) - reach) / size); tx <= Math.floor((Math.max(x, nx) + reach) / size); tx++) {
              keys.add(`${tx}/${ty}`);
            }
          }
        }
        x = nx; y = ny;
      }
    }
  }
  const counts = { zone: +zone, tiles: 0, missing: 0, probes: 0, grassBefore: 0, grassAfter: 0,
    sandBefore: 0, sandAfter: 0, tilesBefore: 0, tilesAfter: 0, patchesBefore: 0, patchesAfter: 0 };
  const affected = { Before: new Set(), After: new Set() };
  for (const key of keys) {
    const file = new URL(`${tilesDir}/${zone}/0/${key}.bin.gz`, root);
    let tile;
    try { tile = decodeTile(gunzipSync(readFileSync(file))); }
    catch (error) {
      if (error.code !== 'ENOENT') throw new Error(fileURLToPath(file), { cause: error });
      counts.missing++;
      continue;
    }
    counts.tiles++;
    if (!tile.terrain.heights.some(h => h <= 1.5 && h >= -0.02)) continue;
    await prepareCoast(tile);
    const coast = coastalPlatform(tile, size);
    if (!coast) continue;
    const sample = terrainSampler(tile), sides = coast.raster(res), probes = [];
    for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) {
      const x = (i + 0.5) * step, y = (j + 0.5) * step, h = sample(x, y);
      if (h < 0 || !coast.rockPad(x, y, h, (typeof sides === 'number' ? sides : sides[j * res + i]) === COAST_LAND)) continue;
      probes.push(4 * ((res - 1 - j) * res + i));
    }
    if (!probes.length) continue;
    counts.probes += probes.length;
    const before = previous.rasterGroundColors(tile, res), after = rasterGroundColors(tile, res);
    for (const [name, bitmap] of [['Before', before], ['After', after]]) {
      let pads = 0;
      for (const i of probes) {
        const r = bitmap[i], g = bitmap[i + 1], b = bitmap[i + 2];
        const grass = g > r && r > b;
        const sand = r >= 192 && g >= 155 && b >= 105 && r - g >= 18;
        counts[`grass${name}`] += Number(grass);
        counts[`sand${name}`] += Number(sand);
        if (grass || sand) {
          pads++;
          const x = tile.originX / step + (i / 4) % res;
          const y = tile.originY / step + res - 1 - Math.floor(i / (4 * res));
          affected[name].add(x + stride * y);
          if (name === 'After') console.log('Residual', zone, x * step + step / 2, y * step + step / 2, [r, g, b]);
        }
      }
      counts[`tiles${name}`] += Number(pads > 0);
    }
  }
  for (const [name, probes] of Object.entries(affected)) counts[`patches${name}`] = countPatches(probes);
  totals.push(counts);
  console.log(counts);
}
console.log('National total', Object.fromEntries(Object.keys(totals[0]).filter(key => key !== 'zone')
  .map(key => [key, totals.reduce((sum, row) => sum + row[key], 0)])));
