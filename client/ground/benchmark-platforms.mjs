import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { gunzipSync } from 'node:zlib';
import { decodeTile } from '../../shared/tilecodec.js';
import { buildTerrain } from './terrain.js';
import { rasterGroundColors } from './texture.js';
import { PLATFORM_KEY } from './platforms.js';

const [tilesDir = 'data/tiles-v8', revision = 'cc5a579'] = process.argv.slice(2);
const root = new URL('../../', import.meta.url), client = new URL('client/', root).href;
const flag = '?platformBaseline';
const owned = url => url.startsWith(client + 'ground/') || url.startsWith(client + 'ocean/');
const hooks = registerHooks({
  resolve(specifier, context, next) {
    const result = next(specifier, context);
    if (context.parentURL?.endsWith(flag) && owned(result.url) && !result.url.includes('?')) result.url += flag;
    return result;
  },
  load(url, context, next) {
    if (!url.endsWith(flag) || !owned(url)) return next(url, context);
    const path = `client/${url.slice(client.length, -flag.length)}`;
    const source = execFileSync('git', ['show', `${revision}:${path}`], { cwd: root, maxBuffer: 8 * 1024 ** 2 });
    return { format: 'module', source, shortCircuit: true };
  },
});
let terrainBefore, bitmapBefore;
try {
  ({ buildTerrain: terrainBefore } = await import('./terrain.js' + flag));
  ({ rasterGroundColors: bitmapBefore } = await import('./texture.js' + flag));
} finally {
  hooks.deregister();
}

const sites = [['Espichel', '0/0/-186/-271'], ['Peniche', '0/0/-215/-66'], ['Arrábida', '0/0/-146/-260'],
  ['São Miguel', '4/0/23/67'], ['Ribeira', '0/0/-79/319']];
const stats = values => [0.5, 0.95].map(p => +values.toSorted((a, b) => a - b)[Math.ceil(p * values.length) - 1].toFixed(2));
for (const [site, key] of sites) {
  const tile = decodeTile(gunzipSync(readFileSync(`${tilesDir}/${key}.bin.gz`)));
  const versions = [{ name: revision, terrain: terrainBefore, bitmap: bitmapBefore, g: [], b: [] },
    { name: 'workspace', terrain: buildTerrain, bitmap: rasterGroundColors, g: [], b: [] }];
  for (let i = 0; i < 36; i++) for (const version of i % 2 ? versions.toReversed() : versions) {
    const start = performance.now();
    const output = version.terrain(tile);
    const painted = performance.now();
    version.bitmap(tile, 512);
    const end = performance.now();
    if (i === 0) {
      version.platform = output.meshes.find(mesh => mesh.key === PLATFORM_KEY);
      version.triangles = (version.platform?.indices.length ?? 0) / 3;
    }
    if (i >= 8) { version.g.push(painted - start); version.b.push(end - painted); }
  }
  console.log(site, key, JSON.stringify(versions.map(({ name, g, b, triangles, platform }) => ({ name,
    terrainP50P95: stats(g), bitmapP50P95: stats(b), triangles,
    bytes: platform ? platform.positions.byteLength + platform.normals.byteLength + platform.indices.byteLength +
      Object.values(platform.attrs).reduce((sum, { array }) => sum + array.byteLength, platform.uvs?.byteLength ?? 0) : 0,
  }))));
}
