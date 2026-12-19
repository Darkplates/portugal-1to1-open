import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/ilhas/index.js';
import { layouts } from '../../client/landmarks/ilhas/survey-layouts.js';
import { boundsAround, features } from '../../client/landmarks/ilhas/survey.mjs';
import { collectSurvey, ids, zoneFrame } from '../../client/landmarks/ilhas/w221-survey.mjs';
import { openTerrainStore } from '../../pipeline/dem/terrain-store.js';
import { ownerOfBuilding } from '../../pipeline/bake/features.js';
import { bounds } from '../../pipeline/bake/geometry.js';
import { measurePairedRound, percentile } from '../shared/paired-timing.mjs';

const islandDirectory = new URL('../../client/landmarks/ilhas/', import.meta.url);
const featureDirectory = new URL('../../data/features-v4/', import.meta.url);
const out = 'test/landmarks/evidence/w221';

async function baselineFactory() {
  const source = execFileSync('git', ['show', '04c706d:client/landmarks/ilhas/index.js'], { encoding: 'utf8' });
  const code = source.replace(/from '(\.\.?\/.+?)'/g,
    (_, path) => `from '${new URL(path, islandDirectory).href}'`);
  return (await import('data:text/javascript,' + encodeURIComponent(code))).createLandmark;
}

export function heightOn(parts, x, z) {
  let height = -Infinity;
  for (const { triangles } of parts) {
    for (const [a, b, c] of triangles ?? []) {
      const ux = b[0] - a[0], uz = b[2] - a[2], vx = c[0] - a[0], vz = c[2] - a[2];
      const determinant = ux * vz - uz * vx;
      if (Math.abs(determinant) < 1e-8) continue;
      const dx = x - a[0], dz = z - a[2];
      const u = (dx * vz - dz * vx) / determinant, v = (ux * dz - uz * dx) / determinant;
      if (u >= -1e-5 && v >= -1e-5 && u + v <= 1 + 1e-5) {
        height = Math.max(height, a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]));
      }
    }
  }
  return height;
}

export function islandMetrics(id, parts, data, { bounds3, measurePlan }, sourceRings) {
  const { parts: [main, stair] } = layouts[id];
  const named = prefix => parts.filter(part => part.name.startsWith(prefix));
  const body = named('body:');
  const west = id === ids[0];
  const axis = west ? 1.5 : (data.frontM[0][0] + data.frontM.at(-1)[0]) / 2;
  const face = named(stair ? 'adro: walk' : 'front sill');
  const frontSill = data.frontM.map(([x, z, ground]) => {
    const height = face.length ? heightOn(face, x, z) : -.45;
    return { x, z, groundM: ground, deltaM: Number.isFinite(height) ? height + data.anchorM - ground : null };
  });
  const towers = named('tower: shaft').map(part => bounds3([part]));
  const targetAxis = west ? undefined : axis;
  const towerAxis = towers.length === 2 ? (towers[0].x + towers[1].x) / 2 : null;
  const plans = { body: measurePlan(body.length ? body : parts.slice(0, 2),
    (sourceRings ?? main.rings).map(ring => ring.map(([x, z]) => [x, -z]))) };
  if (stair && named('stair: walk').length) {
    const path = data.stair;
    const walk = named('stair: walk');
    const adro = named('adro: walk');
    const sample = ([x, z, h]) => ({ x, z, groundM: data.anchorM + h,
      deltaM: heightOn(walk, x, z) - h });
    const foot = path[0], head = path.at(-1);
    plans.stair = {
      foot: sample(foot), head: sample(head),
      adroToStairDeltaM: heightOn(adro, head[0], head[1]) - heightOn(walk, head[0], head[1]),
      traceCoverage: path.filter(([x, z]) => Number.isFinite(heightOn(walk, x, z))).length / path.length,
    };
  } else if (stair) {
    plans.stair = Object.fromEntries([['foot', 0], ['head', stair.path.length - 1]].map(([label, index]) =>
      [label, { deltaM: stair.path[index][2] - data.stair[index][2] }]));
  }
  const gable = named('facade: gable');
  const gableBox = gable.length ? bounds3(gable) : null;
  const roof = partName => body.filter(part => part.name === 'body: ' + partName && part.material.endsWith('.tile'));
  const roofs = Object.fromEntries(['nave', 'chancel', 'east aisle', 'west aisle', 'west rear block']
    .filter(partName => roof(partName).length).map(partName => [partName, bounds3(roof(partName)).top]));
  return {
    plans, frontSill, towers, roofs,
    facadeAxisOffsetM: gableBox ? Math.abs((west ? gableBox.z : gableBox.x) - axis) : null,
    towerAxisOffsetM: towerAxis === null ? null : Math.abs(towerAxis - targetAxis),
    maxFrontSillErrorM: frontSill.some(p => p.deltaM === null) ? null :
      Math.max(...frontSill.map(p => Math.abs(p.deltaM))),
  };
}

async function sourceParts(record, origin) {
  const wanted = new Set(record.sourceRefs.map(([type, id]) => type + ':' + id));
  const result = {};
  for await (const feature of features(record.zone, boundsAround(...origin, 100), featureDirectory)) {
    if (!wanted.delete(feature.t + ':' + feature.id)) continue;
    if (feature.t === 'b') result.body = feature;
    if (feature.t === 'l') result.stair = feature;
    if (!wanted.size) break;
  }
  if (wanted.size) throw new RangeError('Missing source features for ' + record.id + ': ' + [...wanted]);
  return result;
}

export async function renderIslands(phase, id, THREE, { partsFor, bounds3, views, draw, measurePlan, meshStats, timeBuild }) {
  const before = phase === 'before';
  const create = before ? await baselineFactory() : createLandmark;
  const survey = collectSurvey();
  const terrain = openTerrainStore(fileURLToPath(new URL('../../../data/terrain-v7/', import.meta.url)));
  await mkdir(out, { recursive: true });
  const metrics = {};
  for (const name of id ? [id] : ids) {
    const record = LANDMARKS.find(entry => entry.id === name);
    const data = survey[name], toZone = zoneFrame(record);
    const [e, n] = toZone([0, 0]);
    const source = await sourceParts(record, [e, n]);
    const yaw = record.rotationDeg * Math.PI / 180;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const toModel = ([x, y]) => [(x - e) * c - (y - n) * s, -(x - e) * s - (y - n) * c];
    const sourceRings = source.body.rings.map(ring => ring.map(toModel));
    const sourceStair = source.stair?.pts.map(toModel);
    const ctx = { THREE, settings: { quality: 'high' } };
    const make = tier => create(name, ctx, tier);
    const root = make();
    const modelLevels = root.levels?.map(({ object }) => object) ?? [root];
    const levels = modelLevels.map((level, tier) => ({ ...meshStats(level),
      p50BuildMs: timeBuild(() => make(root.isLOD ? tier : undefined)) }));
    const localParts = partsFor(root);
    const controls = islandMetrics(name, localParts, data, { bounds3, measurePlan }, sourceRings);
    const sourceOwners = Object.fromEntries(record.osmIds.map(osmId =>
      [osmId, [record.zone, ...ownerOfBuilding({ box: bounds(source.body.rings[0]) }, 2)].join('/')]));

    root.rotation.y = -yaw;
    const toWorld = ([x, y, z]) => [x * c - z * s, y, x * s + z * c];
    const parts = partsFor(root);
    const frame = [...sourceRings.flat(), ...(sourceStair ?? [])].flatMap(([x, z]) =>
      [sourceStair ? -20 : -6, record.heightM + 2].map(y => toWorld([x, y, z])));
    metrics[name] = { rotationDeg: record.rotationDeg, levels, sourceOwners, ...controls };
    for (const [viewName, projectView] of Object.entries(views)) {
      const view = (viewName === 'west' || viewName === 'east')
        ? point => { const [x, y, depth] = projectView(point); return [-x, y, depth]; }
        : projectView;
      const { minX, maxX, minY, maxY } = bounds(frame.map(view));
      const box = { minX: minX - 10, maxX: maxX + 10, minY: minY - 5, maxY: maxY + 5 };
      const projectPoint = ([x, z, y = 0]) => view(toWorld([x, y, z])).slice(0, 2);
      const rings = viewName === 'plan' ? sourceRings.map(ring => ring.map(projectPoint)) : [];
      const lines = viewName === 'plan' ? (sourceStair ? [sourceStair.map(projectPoint)] : []) :
        [data.frontM.map(([x, z, h]) => projectPoint([x, z, h - data.anchorM]))];
      if (sourceStair && viewName !== 'plan') {
        const path = [...data.stair].reverse();
        lines.push(path.slice(1).flatMap((b, i) => {
          const a = path[i], count = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]));
          return Array.from({ length: count + 1 }, (_, step) => {
            const x = a[0] + (b[0] - a[0]) * step / count;
            const z = a[1] + (b[1] - a[1]) * step / count;
            return projectPoint([x, z, terrain.sample(record.zone, ...toZone([x, z])) - data.anchorM]);
          });
        }));
      }
      await writeFile(join(out, `${name}-${viewName}-${phase}.png`), draw(parts, rings, view, box, { lines, shaded: true }));
    }
    disposeLandmark(root);
  }
  const output = JSON.stringify(metrics, null, 2) + '\n';
  await writeFile(join(out, `metrics-${phase}${id ? '-' + id : ''}.json`), output);
  console.log(output);
}

export async function timeIslands(THREE) {
  const baseline = await baselineFactory();
  const ctx = { THREE, settings: { quality: 'high' } };
  const settings = { batchSize: 64, pairCount: 12 };
  const result = {};
  for (const id of ids) {
    const variants = [baseline, createLandmark].map(make => ({
      freshTile: () => undefined,
      run: () => disposeLandmark(make(id, ctx)),
    }));
    const buffers = () => variants.map(() => ({ wall: [], cpu: [] }));
    const samples = buffers();
    await measurePairedRound(variants, buffers(), { ...settings, pairCount: 3 });
    await measurePairedRound(variants, samples, settings);
    const [before, after] = samples.map(timings => Object.fromEntries(Object.entries(timings)
      .map(([name, data]) => [name, percentile(data, .50)])));
    result[id] = { ...settings, before, after, candidateToBaseline:
      Object.fromEntries(Object.keys(before).map(name => [name, before[name] ? after[name] / before[name] : null])) };
  }
  const output = JSON.stringify(result, null, 2) + '\n';
  await writeFile(join(out, 'timing.json'), output);
  console.log(output);
}
