import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { project, tileOf, unproject } from '../../shared/geo.js';
import { BF } from '../../shared/enums.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { build as buildHeritage } from '../../client/heritage/build.js';
import * as ground from '../../client/ground/build.js';
import * as buildings from '../../client/buildings/build.js';
import * as props from '../../client/props/build.js';
import { buildCliffPatch } from '../../client/landscape/cliffs.js';
import { build as buildLandscape } from '../../client/landscape/build.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/sul/index.js';
import { ModelBuilder } from '../../client/landmarks/geometry.js';
import { coastalPalette } from '../../client/landmarks/sul/geology.js';
import { regionalMaterials } from '../../client/landmarks/sul/materials.js';
import { entries, layouts } from '../../client/landmarks/sul/w234-plans.js';
import { groundAt } from '../../client/landmarks/sul/w234-survey.mjs';
import { tileReader } from '../../client/landmarks/sul/wave7-survey.mjs';
import { decodePng, encodePng } from '../../tools/qa/png.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { adapter, bounds3, draw, partsFor } from '../landmarks/elevations.mjs';
import { beachEye } from './w234-beach-eyes.mjs';

const directory = new URL('./evidence/w234/', import.meta.url);
const readTile = tileReader(new URL('../../data/tiles-v10/', import.meta.url));
const ctx = { THREE: adapter, settings: { quality: 'high' } };
const opts = { quality: 'high', detail: 1, level: 0 };

function w234Entries() {
  return entries.filter(row => !process.argv[3] || row.id === process.argv[3]);
}

function tileFaces({ positions, indices }, tile, anchor, datum, color, bounds) {
  if (!positions?.length) return [];
  const [e, n] = anchor;
  const convert = i => [positions[i * 3] + tile.originX - e, positions[i * 3 + 1] - datum,
    positions[i * 3 + 2] + n - tile.originY];
  const result = [];
  for (let i = 0, end = indices?.length ?? positions.length / 3; i < end; i += 3) {
    const face = [0, 1, 2].map(j => convert(indices?.[i + j] ?? i + j));
    if (face.every(([x]) => x < bounds.minX) || face.every(([x]) => x > bounds.maxX) ||
        face.every(([, , z]) => z < bounds.minY) || face.every(([, , z]) => z > bounds.maxY)) continue;
    result.push(face);
  }
  return result.length ? [{ color, points: [], triangles: result }] : [];
}

function baselines(row, layout, anchor, bounds) {
  const [e, n] = anchor;
  const [minX, minY] = tileOf(0, e + bounds.minX, n - bounds.maxY);
  const [maxX, maxY] = tileOf(0, e + bounds.maxX, n - bounds.minY);
  const common = [], prior = [];
  function add(mesh, tile, color, target = common) {
    target.push(...tileFaces(mesh, tile, anchor, row.groundM, color, bounds));
  }
  for (let x = minX; x <= maxX; x++) for (let y = minY; y <= maxY; y++) {
    const tile = readTile(0, x, y);
    if (!tile) continue;
    const terrain = ground.buildTerrain(tile, opts).meshes.find(mesh => mesh.key === 'gnd.terrain');
    const coast = layout.kind === 'rocks' || layout.kind === 'cliff';
    const patch = coast && buildCliffPatch(terrain, tile, 'high');
    add(patch?.ground ?? terrain, tile, coast ? [180, 161, 122] : [166, 160, 122]);
    for (const face of patch?.faces ?? []) add(face, tile, [192, 139, 88]);
    if (row.lineIds.length) {
      const roads = tile.roads.filter(road => row.lineIds.includes(road.id));
      for (const mesh of buildHeritage({ ...tile, roads, buildings: [], points: [] }, opts).meshes ?? []) {
        add(mesh, tile, [170, 144, 106], prior);
      }
    }
    if (row.osmIds.length) {
      const replacement = tile.buildings.filter(building => row.osmIds.includes(building.id));
      for (const mesh of buildings.buildBuildings({ ...tile, buildings: replacement }, { ...opts, infillPlan: [] })) {
        add(mesh, tile, [208, 192, 171], prior);
      }
    }
  }
  return { common, prior };
}

function compose(planPng, elevationPng) {
  const plan = decodePng(planPng), elevation = decodePng(elevationPng);
  const separator = 8;
  const width = Math.max(plan.width, elevation.width), height = plan.height + elevation.height + separator;
  const rgba = new Uint8Array(width * height * 4).fill(255);
  for (const [image, offset] of [[plan, 0], [elevation, plan.height + separator]]) {
    for (let row = 0; row < image.height; row++) {
      rgba.set(image.rgba.subarray(row * image.width * 4, (row + 1) * image.width * 4), (row + offset) * width * 4);
    }
  }
  return encodePng({ width, height, rgba });
}

function compare(beforePng, afterPng) {
  const before = decodePng(beforePng), after = decodePng(afterPng);
  const width = before.width + after.width + 8, height = Math.max(before.height, after.height);
  const rgba = new Uint8Array(width * height * 4).fill(255);
  for (const [image, offset] of [[before, 0], [after, before.width + 8]]) {
    for (let row = 0; row < image.height; row++) {
      rgba.set(image.rgba.subarray(row * image.width * 4, (row + 1) * image.width * 4), (row * width + offset) * 4);
    }
  }
  return encodePng({ width, height, rgba });
}

function paintedParts(root, parts) {
  const colored = new Map(root.children.filter(mesh => mesh.geometry?.attributes.color)
    .map(mesh => [mesh.name, mesh.geometry]));
  return parts.flatMap(part => {
    const mesh = colored.get(part.name);
    if (!mesh) return part;
    const colors = mesh.attributes.color.array, indices = mesh.index?.array;
    return part.triangles.map((triangle, face) => ({
      triangles: [triangle],
      color: part.color.map((value, channel) => {
        const tint = [0, 1, 2].reduce((sum, j) => {
          const i = face * 3 + j;
          return sum + colors[(indices?.[i] ?? i) * 3 + channel];
        }, 0) / 3;
        return Math.min(255, Math.round(value * tint ** .45));
      }),
    }));
  });
}

async function roundTwo() {
  const revision = 'da67de2';
  const modulePath = 'client/landmarks/sul/w234-coast.js';
  const baseline = new URL('../../' + modulePath + '?round=1', import.meta.url);
  const source = execFileSync('git', ['show', revision + ':' + modulePath], {
    cwd: new URL('../../', import.meta.url), encoding: 'utf8',
  });
  const hook = registerHooks({
    load(url, context, next) {
      return url === baseline.href ? { format: 'module', source, shortCircuit: true } : next(url, context);
    },
  });
  let oldRocks;
  try { ({ coastalRocks: oldRocks } = await import(baseline)); } finally { hook.deregister(); }

  const output = new URL('./evidence/w234-round-2/', import.meta.url);
  await mkdir(output, { recursive: true });
  const cameras = [];
  for (const row of w234Entries()) {
    const layout = layouts[row.id];
    const pose = beachEye(row, layout);
    if (pose) {
      cameras.push(pose.camera);
      console.log(pose.camera.name, {
        tile: '0/0/' + pose.tile.join('/'), ground: rounded(pose.ground),
        standoff: rounded(pose.standoff), frameHeight: rounded(pose.frameHeight),
      });
    }
    if (layout.rockProfile !== 'faceted') continue;
    const builder = new ModelBuilder(adapter, regionalMaterials(ctx, coastalPalette), row.name);
    builder.detail = 2;
    oldRocks(builder, layout, 0);
    const previous = builder.finish();
    const current = createLandmark(row.id, ctx, 0);
    try {
      const before = partsFor(previous), after = partsFor(current);
      const tinted = [paintedParts(previous, before), paintedParts(current, after)];
      const plan = ([x, y, z]) => [x, -z, y];
      const south = ([x, y, z]) => [x, y, z];
      const west = ([x, y, z]) => [z, y, -x];
      const controls = Object.keys(layout.rocks).map(role => layout.parts[role]);
      function pair(models, views, rings) {
        const images = views.map(view => {
          const points = models.flatMap(parts => parts.flatMap(part => part.triangles.flatMap(face => face.map(view))));
          const lines = rings.map(ring => [...ring, ring[0]].map(([x, z, y]) => view([x, y, z])));
          points.push(...lines.flat());
          const box = {
            minX: points.reduce((min, p) => Math.min(min, p[0]), Infinity) - 6,
            maxX: points.reduce((max, p) => Math.max(max, p[0]), -Infinity) + 6,
            minY: points.reduce((min, p) => Math.min(min, p[1]), Infinity) - 4,
            maxY: points.reduce((max, p) => Math.max(max, p[1]), -Infinity) + 4,
          };
          return models.map(parts => draw(parts, [], view, box, { lines, shaded: true }));
        });
        return compare(compose(images[0][0], images[1][0]), compose(images[0][1], images[1][1]));
      }
      const elevation = layout.parts.spur ? west : south;
      const image = pair(tinted, [plan, elevation], controls.map(part => part.rings[0]));
      await writeFile(new URL(row.id + '.png', output), image);
      if (layout.rocks.arch) {
        const arch = layout.parts.arch;
        const angle = arch.yaw * Math.PI / 180;
        const along = ([x, y, z]) => [x * Math.cos(angle) + z * Math.sin(angle), y,
          z * Math.cos(angle) - x * Math.sin(angle)];
        const onlyArch = [before, after].map(parts => parts.filter(part => part.name === 'Surveyed arch ' + arch.osm[1]));
        await writeFile(new URL('tres-irmaos-arch-detail.png', output), pair([
          paintedParts(previous, onlyArch[0]), paintedParts(current, onlyArch[1]),
        ], [plan, along], arch.rings));
      }
    } finally {
      disposeLandmark(previous);
      disposeLandmark(current);
    }
  }
  if (cameras.length) {
    await writeFile(new URL('cameras.json', output), JSON.stringify(validateCameras(cameras, { complete: true }), null, 2) + '\n');
  }
}

async function render() {
  for (const row of w234Entries()) {
    const layout = layouts[row.id];
    const root = createLandmark(row.id, ctx, 0);
    let parts, painted;
    try {
      parts = partsFor(root);
      if (layout.gullies) painted = paintedParts(root, parts);
    } finally { disposeLandmark(root); }
    const bounds = bounds3(parts);
    const padding = Math.max(12, Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY) * .075);
    const frame = {
      minX: bounds.minX - padding, maxX: bounds.maxX + padding,
      minY: bounds.minY - padding, maxY: bounds.maxY + padding,
    };
    const anchor = project(0, row.lon, row.lat);
    const { common, prior } = baselines(row, layout, anchor, frame);
    const scale = Math.min(1, 260 / (frame.maxX - frame.minX), 210 / (frame.maxY - frame.minY));
    const controls = Object.entries(layout.parts).filter(([role]) => role === 'trace' || layout.rocks?.[role]);
    const lines = [...controls.flatMap(([role, part]) => part.rings.map(ring =>
      role === 'trace' ? ring : [...ring, ring[0]])), ...(layout.gullies ?? [])];
    const plan = ([x, y, z]) => [x * scale, -z * scale, y * scale];
    const south = ([x, y, z]) => [x * scale, y * scale, z * scale];
    const planBox = { minX: frame.minX * scale, maxX: frame.maxX * scale,
      minY: -frame.maxY * scale, maxY: -frame.minY * scale };
    const elevationBox = { ...planBox, minY: (bounds.bottom - 3) * scale, maxY: (bounds.top + 6) * scale };
    for (const [phase, models] of [['before', prior], ['after', painted ?? parts]]) {
      const scene = [...common, ...models];
      const image = compose(
        draw(scene, [], plan, planBox, { shaded: true, lines: lines.map(path =>
          path.map(([x, z, y]) => plan([x, y, z]).slice(0, 2))) }),
        draw(scene, [], south, elevationBox, { shaded: true, lines: lines.map(path =>
          path.map(([x, z, y]) => south([x, y, z]).slice(0, 2))) }),
      );
      await writeFile(new URL(row.id + '-' + phase + '.png', directory), image);
    }
    console.log(row.id, 'baseline triangles', common.concat(prior).reduce((sum, item) => sum + item.triangles.length, 0));
  }
}

async function measure(run, count, synchronous = false) {
  const cpu = process.threadCpuUsage(), wall = performance.now();
  for (let i = 0; i < count; i++) {
    if (synchronous) run();
    else await run();
  }
  const elapsed = performance.now() - wall;
  const { user, system } = process.threadCpuUsage(cpu);
  return { cpu: (user + system) / 1000 / count, wall: elapsed / count };
}

const median = values => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];
const rounded = value => +value.toFixed(3);

async function timing() {
  const rows = [];
  const before = LANDMARKS.filter(row => !layouts[row.id]).map(row => row.id);
  const after = LANDMARKS.map(row => row.id);
  for (const row of w234Entries()) {
    const [x, y] = tileOf(0, ...project(0, row.lon, row.lat));
    const tile = readTile(0, x, y);
    const request = { zone: 0, level: 0, x, y, key: '0/0/' + x + '/' + y, time: 14, quality: 'high' };
    const modules = { ground, buildings, props, plugins: { heritage: buildHeritage, landscape: buildLandscape } };
    const newModules = { ...modules, plugins: { ...modules.plugins,
      heritage: (base, options) => buildHeritage(base, { ...options, landmarkWallIds: row.lineIds }) } };
    const republished = tile && row.osmIds.length ? { ...tile, buildings: tile.buildings.map(building =>
      row.osmIds.includes(building.id) ? { ...building, landmark: row.id, flags: building.flags | BF.LANDMARK } : building) } : tile;
    const baseline = () => buildTilePayload({ ...request, landmarkIds: before }, tile, modules);
    const current = () => buildTilePayload({ ...request, landmarkIds: after }, tile, modules);
    const integrated = () => buildTilePayload({ ...request, landmarkIds: after }, republished, newModules);
    const mount = () => disposeLandmark(createLandmark(row.id, ctx));
    const hasClaims = row.lineIds.length || row.osmIds.length;
    for (let i = 0; i < 3; i++) {
      await baseline();
      await current();
      if (hasClaims) await integrated();
      mount();
    }
    const values = { baseline: [], current: [], integrated: [], mount: [] };
    const count = tile?.buildings.length < 20 ? 24 : 12;
    for (let i = 0; i < 9; i++) {
      const runs = Object.entries({ baseline, current, ...(hasClaims && { integrated }) });
      for (const [key, run] of i % 2 ? runs.reverse() : runs) values[key].push(await measure(run, count));
      values.mount.push(await measure(mount, 72, true));
    }
    if (!hasClaims) values.integrated = values.current;
    const p50 = {};
    for (const [name, samples] of Object.entries(values)) {
      p50[name] = { cpu: rounded(median(samples.map(sample => sample.cpu))),
        wall: rounded(median(samples.map(sample => sample.wall))) };
    }
    const paired = values.baseline.map(({ cpu }, i) => values.current[i].cpu / cpu);
    const active = values.baseline.map(({ cpu }, i) => (values.current[i].cpu + values.mount[i].cpu) / cpu);
    const total = values.baseline.map(({ cpu }, i) => (values.integrated[i].cpu + values.mount[i].cpu) / cpu);
    const result = { id: row.id, tile: request.key, p50, workerRatio: rounded(median(paired)),
      currentWithMountRatio: rounded(median(active)), integratedWithMountRatio: rounded(median(total)), samples: values };
    rows.push(result);
    console.log(row.id, p50, result.workerRatio, result.currentWithMountRatio, result.integratedWithMountRatio);
  }
  await writeFile(new URL('timing.json', directory), JSON.stringify(rows, null, 2) + '\n');
}

function poses() {
  const offsets = {
    'muralhas-seiscentistas-de-elvas': [[-340, -440, 300], [-567, -64, 1.7]],
    'fortaleza-de-santa-catarina': [[-105, -94, 72], [-68, -58, 1.7]],
    'rochedos-da-praia-da-rocha': [[150, -107, 80], null],
    'rochedos-dos-tres-irmaos': [[98, -148, 65], [-12, 28, 1.7]],
    'arribas-das-belharucas': [[20, -188, 70], [-16, 25, 1.7]],
    'arribas-da-falesia-acoteias': [[0, -199, 72], null],
    'arribas-da-praia-da-falesia': [[-57, -196, 60], [-17, 14, 1.7]],
    'rochedos-da-dona-ana': [[156, -114, 55], [0, 0, 1.7]],
    'leixoes-dos-arrifes': [[17, -120, 61], [-4, 3, 1.7]],
  };
  const cameras = [];
  for (const row of w234Entries()) {
    const [e, n] = project(0, row.lon, row.lat);
    const layout = layouts[row.id];
    const defaultTarget = layout.gullies
      ? layout.gullies.reduce((a, [b]) => Math.hypot(a[0], a[1]) < Math.hypot(b[0], b[1]) ? a : b)
      : layout.rocks ? layout.parts[Object.keys(layout.rocks)[0]].center : [0, 0, 0];
    for (const [i, offset] of offsets[row.id].entries()) {
      if (!offset) {
        cameras.push(beachEye(row, layout).camera);
        continue;
      }
      const [dx, dn, height] = offset;
      const [lon, lat] = unproject(0, e + dx, n + dn);
      const h = (i ? groundAt(e + dx, n + dn) : row.groundM) + height;
      const target = row.id === 'muralhas-seiscentistas-de-elvas' && i ? layout.parts.esqGate.center : defaultTarget;
      const de = target[0] - dx, dN = -target[1] - dn;
      const targetH = row.groundM + target[2] + (layout.gullies ? -9 : layout.rocks ? 7 : 3);
      cameras.push({ name: row.id + (i ? '-eye' : '-aerial'), lat: +lat.toFixed(8), lon: +lon.toFixed(8),
        h: +h.toFixed(2), yaw: +Math.atan2(-de, dN).toFixed(4),
        pitch: +Math.atan2(targetH - h, Math.hypot(de, dN)).toFixed(4),
        time: 14, date: '2026-06-21', weather: 'clear_nortada', mode: 'fly', wait: 32 });
    }
  }
  console.log(JSON.stringify(validateCameras(cameras, { complete: true }), null, 2));
}

await mkdir(directory, { recursive: true });
if (process.argv[2] === 'timing') await timing();
else if (process.argv[2] === 'cameras') poses();
else if (process.argv[2] === 'round2') await roundTwo();
else await render();
