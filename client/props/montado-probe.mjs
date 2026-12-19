import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { selectTiles, tileLeaves } from '../engine/lod.js';
import { propDetail } from '../engine/prop-lod.js';
import { build as buildLandscape, MODEL } from '../landscape/build.js';
import { forestPropFilter } from '../landscape/plugin.js';
import { LC, PT, enumName } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { buildProps } from './build.js';
import { TREE_MODELS } from './catalog.js';
import { MONTADO_FAR, MONTADO_MODELS } from './montado.js';
import { createPropModels } from './models.js';

class BufferGeometry {
  setIndex(indices) { this.index = { count: indices.length }; }
  attributes = {};
  setAttribute(name, attribute) { this.attributes[name] = attribute; }
  computeBoundingBox() {}
  computeBoundingSphere() {}
}
class Float32BufferAttribute {
  constructor(values, itemSize) { this.count = values.length / itemSize; }
}
class MeshStandardMaterial {}

const models = createPropModels({ THREE: { BufferGeometry, Float32BufferAttribute, MeshStandardMaterial } });
const legacyNames = new Set(Object.values(TREE_MODELS));
const montadoNames = new Set([...MONTADO_MODELS, MONTADO_FAR]);
const emptyCounts = () => ({ tiles: 0, trees: 0, draws: 0, triangles: 0, bytes: 0, montado: 0 });

export function measurePropCamera(camera, tilesDir, builder = buildProps) {
  const [e, n] = project(0, camera.lon, camera.lat);
  const levels = Array.from({ length: 3 }, emptyCounts);
  const nearby = [], visibleBands = {};
  let centre;
  for (const { key, level, x, y, distance } of tileLeaves(selectTiles(0, e, n, 'high'))) {
    if (level > 2) continue;
    let bytes;
    try { bytes = readFileSync(join(tilesDir, key + '.bin.gz')); }
    catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    const tile = decodeTile(gunzipSync(bytes));
    const counts = emptyCounts();
    counts.tiles++;
    const stats = levels[level];
    const landscape = buildLandscape(tile, { quality: 'high' }).data;
    const filter = forestPropFilter(landscape);
    const far = level === 0 && propDetail('high', distance).far;
    const groups = {};
    for (const { model, matrices } of builder(tile).instances) {
      const base = model.replace(/@far$/, '');
      const legacy = legacyNames.has(base), montado = montadoNames.has(base);
      if (!legacy && !montado) continue;
      const visible = legacy && filter ? filter(matrices) : matrices;
      const count = visible.length / 16;
      if (!count) continue;
      counts.draws++;
      counts.trees += count;
      counts.bytes += matrices.byteLength;
      const geometry = models[far ? model + '@far' : model].geometry;
      counts.triangles += count * (geometry.index?.count ?? geometry.attributes.position.count) / 3;
      groups[model] = count;
      if (montado) counts.montado += count;
      for (let i = 12; i < visible.length; i += 16) {
        const dx = tile.originX + visible[i] - e, dy = tile.originY - visible[i + 2] - n;
        const forward = -dx * Math.sin(camera.yaw) + dy * Math.cos(camera.yaw);
        const side = dx * Math.cos(camera.yaw) + dy * Math.sin(camera.yaw);
        const up = visible[i + 1] + 4 - camera.h;
        const depth = forward * Math.cos(camera.pitch) + up * Math.sin(camera.pitch);
        const rise = up * Math.cos(camera.pitch) - forward * Math.sin(camera.pitch);
        // 67-degree vertical FOV, 16:9. Point centres only, with no terrain occlusion.
        if (depth <= 0 || Math.abs(rise) > depth * 0.662 || Math.abs(side) > depth * 1.177) continue;
        const band = Math.floor(Math.hypot(dx, dy) / 1000);
        const tally = visibleBands[band] ??= { trees: 0, montado: 0 };
        tally.trees++;
        if (montado) tally.montado++;
      }
    }
    for (const name of Object.keys(stats)) stats[name] += counts[name];
    if (level === 0 && Math.max(Math.abs(x - Math.floor(e / 512)), Math.abs(y - Math.floor(n / 512))) <= 1) {
      const cover = {};
      for (const lc of tile.landcover.cls) {
        const name = enumName(LC, lc);
        cover[name] = (cover[name] ?? 0) + 1;
      }
      const landscapeOaks = landscape?.groups.filter(group => group.model === MODEL.OAK)
        .reduce((sum, group) => sum + group.values.length / 10, 0) ?? 0;
      const row = { key, cover, groups, landscapeOaks, mapped: tile.points.filter(p => p.kind === PT.TREE).length };
      nearby.push(row);
      if (distance === 0) centre = { ...row, ...counts };
    }
  }
  return { centre, levels, nearby, visibleBands };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , tilesDir = 'data/tiles-v8', builderFile] = process.argv;
  const cameras = JSON.parse(readFileSync('tools/qa/cameras/tour-national.json'));
  const builder = builderFile && (await import(pathToFileURL(builderFile))).buildProps;
  for (const name of ['evora-montado', 'rossio-eye']) {
    const stats = measurePropCamera(cameras.find(camera => camera.name === name), tilesDir, builder || buildProps);
    console.log(JSON.stringify({ camera: name, ...stats }));
  }
}
