import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { buildBuildings } from '../../client/buildings/build.js';
import * as groundBuilders from '../../client/ground/build.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/centro/index.js';
import { rossioMuralMipmaps } from '../../client/landmarks/centro/w265-mural.js';
import { linearToSrgb, srgbToLinear } from '../../client/landmarks/stone-texture.js';
import { W265_SURVEY } from '../../client/landmarks/centro/w265-data.js';
import { tileSurvey } from '../../client/landmarks/centro/w237-survey.mjs';
import { build as landscape } from '../../client/landscape/build.js';
import { build as ocean } from '../../client/ocean/build.js';
import * as props from '../../client/props/build.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { bounds } from '../../pipeline/bake/geometry.js';
import { BF } from '../../shared/enums.js';
import { decodePng, encodePng } from '../../tools/qa/png.mjs';
import { adapter as THREE, draw, partsFor, meshStats } from '../landmarks/elevations.mjs';
import { HEADLESS_THREE } from '../landmarks/headless-three.js';
import { percentile } from '../shared/paired-timing.mjs';
import { cameraProbes, zonePoint } from './w265-cameras.mjs';

const baseline = 'd05ab85';
const folder = new URL('../../client/landmarks/centro/', import.meta.url);
const paths = ['index.js', 'registry.js', 'materials.js', 'wave4-sites.js', 'wave4-architecture.js', 'wave4-water.js'];
const source = new Map(paths.map(name => [new URL(name, folder).href,
  execFileSync('git', ['show', `${baseline}:client/landmarks/centro/${name}`], { encoding: 'utf8' })]));
const tag = '?w265-before';
const hooks = registerHooks({
  resolve(specifier, context, next) {
    const result = next(specifier, context);
    return context.parentURL?.endsWith(tag) && source.has(result.url)
      ? { ...result, url: result.url + tag, shortCircuit: true } : result;
  },
  load(url, context, next) {
    return url.endsWith(tag) ? { source: source.get(url.slice(0, -tag.length)), format: 'module', shortCircuit: true }
      : next(url, context);
  },
});
let before;
try { before = await import(new URL('index.js' + tag, folder)); }
finally { hooks.deregister(); }

const out = new URL('./evidence/w265/', import.meta.url);
const { tileAt, ground } = tileSurvey();
const sites = ['pacos-do-concelho-viseu', 'painel-de-azulejos-do-rossio-viseu',
  'balcoes-da-praca-rodrigues-lobo', 'praca-da-republica-tomar', 'igreja-sao-joao-baptista-tomar',
  'cais-dos-moliceiros-aveiro'];

async function timing() {
  const grouped = new Map(), claims = new Map();
  for (const id of sites) {
    const record = LANDMARKS.find(record => record.id === id);
    const start = zonePoint(record, 0, 0), tile = await tileAt(start);
    const h = record.heightRef === 'sea' ? 0 : await ground(start);
    if (!grouped.has(tile)) grouped.set(tile, []);
    grouped.get(tile).push({ record, start, h });
    for (const part of W265_SURVEY[id]?.parts ?? []) {
      const box = bounds(part.rings[0].map(point => zonePoint(record, ...point)));
      const owner = await tileAt([(box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2]);
      if (!grouped.has(owner)) grouped.set(owner, []);
      for (const osmId of record.osmIds) claims.set(osmId, id);
    }
  }
  const modules = { ground: groundBuilders, buildings: { buildBuildings }, props, plugins: { landscape, ocean } };
  for (const [tile, mounted] of grouped) {
    const key = `0/0/${tile.x}/${tile.y}`;
    const claimed = { ...tile, buildings: tile.buildings.map(b => claims.has(b.id)
      ? { ...b, landmark: claims.get(b.id), flags: b.flags | BF.LANDMARK } : b) };
    const old = before.LANDMARKS.map(row => row.id);
    const current = LANDMARKS.map(row => row.id);
    const series = [[], []];
    for (let pair = -2; pair < 6; pair++) for (const variant of pair % 2 ? [1, 0] : [0, 1]) {
      const input = variant ? claimed : tile;
      const request = { ...tile, key, quality: 'high', baseOnly: true, landmarkIds: variant ? current : old };
      const usage = process.threadCpuUsage();
      const count = 8;
      for (let i = 0; i < count; i++) {
        await buildTilePayload(request, { ...input }, modules);
        for (const { record, start, h } of mounted) {
          if (!variant && !old.includes(record.id)) continue;
          const model = (variant ? createLandmark : before.createLandmark)(record.id,
            { THREE: HEADLESS_THREE, settings: { quality: 'high' }, groundZ: h, e: start[0], n: start[1] });
          model.position.set(start[0] - tile.originX, h, tile.originY - start[1]);
          model.rotation.y = -record.rotationDeg * Math.PI / 180;
          const resources = new Set();
          model.traverse(child => {
            if (child.geometry) resources.add(child.geometry);
            if (child.material) resources.add(child.material);
          });
          disposeLandmark(model);
        }
      }
      const elapsed = process.threadCpuUsage(usage);
      if (pair >= 0) series[variant].push((elapsed.user + elapsed.system) / (1000 * count));
    }
    console.log(JSON.stringify({ tile: key, baseline,
      threadCpuP50: series.map(samples => +percentile(samples, .50).toFixed(3)),
      threadCpuP95: series.map(samples => +percentile(samples, .95).toFixed(3)),
    }));
  }
}

async function bakedModels(site, position, datum) {
  const set = new Map();
  for (const part of W265_SURVEY[site.id]?.parts ?? []) {
    const box = bounds(part.rings[0].map(point => zonePoint(site, ...point)));
    const tile = await tileAt([(box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2]);
    const building = tile.buildings.find(b => b.id === Number(part.ref.slice(2)));
    if (!building) continue;
    if (!set.has(tile)) set.set(tile, []);
    set.get(tile).push(building);
  }
  return [...set].flatMap(([tile, buildings]) =>
    buildBuildings({ ...tile, buildings }, { detail: 1, infillPlan: [] }).map(mesh => {
      const { positions, indices, key } = mesh;
      const points = Array.from({ length: positions.length / 3 }, (_, i) =>
        [tile.originX - position[0] + positions[3 * i], positions[3 * i + 1] - datum,
          position[1] - tile.originY + positions[3 * i + 2]]);
      const triangles = Array.from({ length: indices.length / 3 }, (_, i) => [
        points[indices[i * 3]], points[indices[i * 3 + 1]], points[indices[i * 3 + 2]],
      ]);
      return { points, triangles, color: key.includes('roof') ? [155, 94, 65] : [192, 182, 160] };
    }));
}

function montage(views) {
  const w = Math.max(...views.map(row => row[0].width)), gap = 8;
  const width = w * 2 + gap, height = views.reduce((sum, row) => sum + row[0].height, gap);
  const rgba = new Uint8Array(width * height * 4).fill(255);
  let base = 0;
  for (const row of views) {
    for (const [i, image] of row.entries()) for (let y = 0; y < image.height; y++) {
      const stride = image.width * 4;
      rgba.set(image.rgba.subarray(y * stride, (y + 1) * stride), ((base + y) * width + i * (w + gap)) * 4);
    }
    base += row[0].height + gap;
  }
  return encodePng({ width, height, rgba });
}

function composedParts(model) {
  const parts = partsFor(model);
  const tints = new Map();
  model.traverseVisible(mesh => {
    if (!mesh.isInstancedMesh && mesh.material?.vertexColors && mesh.geometry.attributes.color) {
      if (!tints.has(mesh.material.name)) tints.set(mesh.material.name, []);
      tints.get(mesh.material.name).push(mesh.geometry.attributes.color.array);
    }
  });
  return parts.flatMap(part => {
    if (part.instance !== undefined) return [part];
    const colors = tints.get(part.material)?.shift();
    if (!colors) return [part];
    const base = part.color.map(srgbToLinear), groups = new Map();
    for (const [i, triangle] of part.triangles.entries()) {
      const color = base.map((value, j) => Math.round(linearToSrgb(value * colors[i * 9 + j])));
      const key = color.join(',');
      if (!groups.has(key)) groups.set(key, { color, points: [], triangles: [] });
      const group = groups.get(key);
      group.points.push(...triangle);
      group.triangles.push(triangle);
    }
    return [...groups.values()];
  });
}

async function renderEvidence() {
  await mkdir(out, { recursive: true });
  const probes = await cameraProbes(), stats = {};
  for (const [i, id] of sites.entries()) {
    const site = LANDMARKS.find(record => record.id === id);
    const position = zonePoint(site, 0, 0);
    const datum = site.heightRef === 'sea' ? 0 : await ground(position);
    const context = { THREE, settings: { quality: 'high' }, groundZ: datum };
    const old = before.LANDMARKS.some(record => record.id === id) ? before.createLandmark(id, context) : undefined;
    const model = createLandmark(id, context, 0);
    const a = -site.rotationDeg * Math.PI / 180;
    model.rotation.y = a;
    if (old) old.rotation.y = a;
    const previous = old ? partsFor(old) : await bakedModels(site, position, datum);
    const current = composedParts(model);
    const { yaw } = probes[[0, 1, 2, 3, 5, 6][i]].camera;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const plan = ([x, y, z]) => [x, -z, y];
    const elevation = ([x, y, z]) => [c * x - s * z, y, s * x + c * z];
    const views = [plan, elevation].map(view => {
      const bbox = bounds([...previous, ...current].flatMap(part => part.points.map(view)));
      const box = { minX: bbox.minX - 2, maxX: bbox.maxX + 2, minY: bbox.minY - 2, maxY: bbox.maxY + 2 };
      return [previous, current].map(parts => decodePng(draw(parts, [], view, box, { shaded: true })));
    });
    await writeFile(new URL(id + '.png', out), montage(views));
    stats[id] = { before: old ? meshStats(old) : id === sites[1] ? 'no mural' : 'baked building geometry',
      near: meshStats(model) };
    if (old) before.disposeLandmark(old);
    disposeLandmark(model);
  }
  const { data, width, height } = rossioMuralMipmaps()[0];
  const rgba = new Uint8Array(data.length);
  for (let y = 0; y < height; y++) {
    const stride = width * 4;
    rgba.set(data.subarray((height - 1 - y) * stride, (height - y) * stride), y * stride);
  }
  await writeFile(new URL('rossio-mural-texture.png', out), encodePng({ width, height, rgba }));
  console.log(JSON.stringify(stats, null, 2));
}

if (process.argv.includes('--timing')) await timing();
else await renderEvidence();
