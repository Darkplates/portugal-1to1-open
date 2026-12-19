import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { selectTiles, tileLeaves } from '../engine/lod.js';
import { propDetail, showStaticProp, staticPropKind } from '../engine/prop-lod.js';
import { terrainSampler } from '../ground/terrain.js';
import { build as buildLandscape } from '../landscape/build.js';
import { forestPropFilter } from '../landscape/plugin.js';
import { project, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { buildProps } from './build.js';
import { TREE_MODELS } from './catalog.js';
import { FIELD_MODELS, MAX_WALL_WIDTH, MIN_PITTOSPORUM_HEIGHT } from './field-layout.js';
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
const legacyTrees = new Set(Object.values(TREE_MODELS));
const fieldModels = new Set(Object.values(FIELD_MODELS));
const counters = () => ({ draws: 0, triangles: 0, instances: 0, bytes: 0 });

function visitVisibleCentres(camera, { e, n, tile }, matrices, visit) {
  const c = Math.cos(camera.yaw), s = Math.sin(camera.yaw);
  const pc = Math.cos(camera.pitch), ps = Math.sin(camera.pitch);
  const focal = 360 / Math.tan(67 * Math.PI / 360);
  for (let i = 0; i < matrices.length; i += 16) {
    const dx = tile.originX + matrices[i + 12] - e, dy = tile.originY - matrices[i + 14] - n;
    const eye = matrices[i + 13] + matrices[i + 5] / 2 - camera.h;
    const forward = -dx * s + dy * c;
    const side = dx * c + dy * s;
    const depth = forward * pc + eye * ps, rise = eye * pc - forward * ps;
    if (depth <= 0 || Math.abs(rise * focal) > 360 * depth || Math.abs(side * focal) > 640 * depth) continue;
    const width = Math.hypot(matrices[i + 8], matrices[i + 10]);
    visit(depth, width, matrices[i + 5], width * focal / depth);
  }
}

function timeBuilder(builder, tile) {
  for (let i = 0; i < 10; i++) builder(tile, { quality: 'high' });
  const times = Array.from({ length: 31 }, () => {
    const start = performance.now();
    builder(tile, { quality: 'high' });
    return performance.now() - start;
  }).sort((a, b) => a - b);
  return { median: +times[15].toFixed(2), p90: +times[27].toFixed(2) };
}

export function measureFieldCamera(camera, tilesDir, baseline, builder = buildProps) {
  const zone = zoneForLonLat(camera.lon, camera.lat), [e, n] = project(zone, camera.lon, camera.lat);
  const levels = Array.from({ length: 3 }, () => ({ tiles: 0, existing: counters(), fields: counters() }));
  const inFrame = [0, 0, 0], byModel = {}, widths = [];
  let centre;
  for (const { key, level, distance } of tileLeaves(selectTiles(zone, e, n, 'high'))) {
    if (level > 2) continue;
    let bytes;
    try { bytes = readFileSync(join(tilesDir, key + '.bin.gz')); }
    catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    const tile = decodeTile(gunzipSync(bytes));
    const stats = levels[level];
    stats.tiles++;
    const local = { existing: counters(), fields: counters() };
    const far = level === 0 && propDetail('high', distance).far;
    const filter = forestPropFilter(buildLandscape(tile, { quality: 'high' }).data);
    for (const batch of builder(tile, { quality: 'high' }).instances) {
      const { model, matrices, colors } = batch;
      const active = models[model];
      if (!active) continue;
      const proxy = level === 0 ? models[model + '@far'] : undefined;
      const hasLod = proxy?.material === active.material;
      if (hasLod && !showStaticProp('high', staticPropKind(model, Boolean(colors)), distance)) continue;
      const geometry = hasLod && far ? proxy.geometry : active.geometry;
      const base = model.replace(/@far$/, ''), isField = fieldModels.has(base);
      const visible = legacyTrees.has(base) && filter ? filter(matrices) : matrices;
      if (!visible.length) continue;
      const count = visible.length / 16;
      const target = isField ? 'fields' : 'existing';
      for (const totals of [stats[target], local[target]]) {
        totals.draws++;
        totals.triangles += (geometry.index?.count ?? geometry.attributes.position.count) * count / 3;
        totals.instances += count;
        totals.bytes += matrices.byteLength + (colors?.byteLength ?? 0);
      }
      if (isField) visitVisibleCentres(camera, { e, n, tile }, visible, (depth, width, height, pixels) => {
        inFrame[level]++;
        const kind = base === FIELD_MODELS.WIND_BREAK ? 'cryptomeria' : width <= MAX_WALL_WIDTH
          ? 'basalt' : height < MIN_PITTOSPORUM_HEIGHT ? 'hydrangea' : 'pittosporum';
        byModel[kind] = (byModel[kind] ?? 0) + 1;
        if (depth > 600 && base !== FIELD_MODELS.WIND_BREAK) widths.push(pixels);
      });
    }
    if (level === 0 && distance === 0) {
      const ground = terrainSampler(tile)(e - tile.originX, n - tile.originY);
      centre = { key, clearance: +(camera.h - ground).toFixed(2), ...local };
      centre.ms = { ...(baseline && { before: timeBuilder(baseline, tile) }), after: timeBuilder(builder, tile) };
    }
  }
  widths.sort((a, b) => a - b);
  return { centre, levels, inFrame, byModel, medianProjectedWidthBeyond600m: +(widths[widths.length >> 1]?.toFixed(2) ?? 0) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , tilesDir = 'data/tiles-v8', baselineFile] = process.argv;
  const baseline = baselineFile && (await import(pathToFileURL(baselineFile))).buildProps;
  const tour = JSON.parse(readFileSync('tools/qa/cameras/tour-national.json'));
  const focus = JSON.parse(readFileSync('tools/qa/cameras/wave19-W134.json'));
  const wave20 = JSON.parse(readFileSync('tools/qa/cameras/wave20-W138.json'));
  const controls = tour.filter(p => ['rossio-eye', 'sete-cidades', 'pico', 'flores', 'corvo', 'lagoa-do-fogo', 'horta'].includes(p.name));
  for (const camera of [...controls, ...focus, ...wave20]) {
    console.log(JSON.stringify({ camera: camera.name, ...measureFieldCamera(camera, tilesDir, baseline) }));
  }
}
