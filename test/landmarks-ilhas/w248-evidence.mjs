import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/ilhas/index.js';
import { layouts as sites } from '../../client/landmarks/ilhas/w248-layouts.js';
import { layouts as legacy } from '../../client/landmarks/ilhas/survey-layouts.js';
import { tileReader } from '../../client/landmarks/ilhas/w248-survey.mjs';
import { sampleTerrain, inPolygon } from '../../client/engine/collision.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { buildTerrain, terrainSampler } from '../../client/ground/terrain.js';
import { project, unproject } from '../../shared/geo.js';
import { LC } from '../../shared/enums.js';
import { bounds } from '../../pipeline/bake/geometry.js';
import { adapter, draw, partsFor } from '../landmarks/elevations.mjs';
import { THREE as islandFixture } from './three-fixture.mjs';
import { baselineIslands } from './w248-timing.mjs';

const THREE = { ...adapter, ShaderMaterial: islandFixture.ShaderMaterial };
const out = new URL('./evidence/w248/', import.meta.url);
const readTile = tileReader();
const catalogue = new Map(LANDMARKS.map(row => [row.id, row]));
const village = 'caldeiras-das-furnas';
const cases = {
  [village]: { rings: legacy[village].parts[0].rings, view: 'south' },
  'caldeiras-da-lagoa-das-furnas': { roles: ['field', 'walk'], view: 'south' },
  'piscinas-naturais-dos-biscoitos': { roles: ['precinct', 'eastDeck', 'southDeck', 'westDeck', 'walkway'], view: 'north' },
  'baia-de-machico': { roles: ['beach', 'groyne', 'breakwater'], view: 'south' },
  'capela-dos-milagres-machico': { roles: ['chapel'], view: 'west' },
  'forte-de-nossa-senhora-do-amparo': { roles: ['fort'], view: 'west' },
  'monte-palace': { roles: ['palace', 'lake', 'bridge', 'northBridge', 'eastBridge'], view: 'south' },
  'fabrica-de-cha-gorreana': { roles: ['factory', 'westField', 'smallField', 'eastField'], view: 'south' },
};

const views = {
  plan: ([x, y, z]) => [x, -z, y],
  south: ([x, y, z]) => [x, y, z],
  north: ([x, y, z]) => [-x, y, -z],
  west: ([x, y, z]) => [z, y, -x],
};

function frame(entry) {
  const [e, n] = project(entry.zone, entry.lon, entry.lat);
  const yaw = entry.rotationDeg * Math.PI / 180, c = Math.cos(yaw), s = Math.sin(yaw);
  const local = (x, y) => [c * (x - e) - s * (y - n), -s * (x - e) - c * (y - n)];
  const world = (x, z) => [e + c * x - s * z, n - s * x - c * z];
  return { e, n, local, world };
}

function asTriangles(mesh, convert) {
  const { indices, positions } = mesh;
  const point = i => convert(positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]);
  return Array.from({ length: (indices?.length ?? positions.length / 3) / 3 }, (_, i) =>
    [0, 1, 2].map(j => point(indices?.[3 * i + j] ?? 3 * i + j)));
}

async function baseBuilding(entry, transform, ground) {
  if (!entry.osmIds.length) return [];
  const tile = await readTile(entry.zone, transform.e, transform.n);
  const meshes = buildBuildings({ ...tile, buildings: tile.buildings.filter(row => entry.osmIds.includes(row.id)) },
    { detail: 1, level: 0, infillPlan: [] });
  return meshes.map(mesh => {
    const triangles = asTriangles(mesh, (x, y, z) => {
      const [u, v] = transform.local(tile.originX + x, tile.originY - z);
      return [u, y - ground, v];
    });
    return { triangles, color: mesh.key.includes('roof') ? [136, 91, 67] : [188, 180, 161] };
  });
}

function modelParts(factory, entry, tier) {
  const model = factory(entry.id, { THREE, settings: { quality: 'high' } }, tier);
  const steam = [];
  try {
    model.traverse(mesh => { if (mesh.userData.furnasSteam) steam.push(mesh); });
    // Billboard position buffers collapse to the emitter centre. Draw their
    // geometry-free animation only through the browser's real shader.
    for (const mesh of steam) mesh.visible = false;
    return partsFor(model);
  } finally {
    disposeLandmark(model);
  }
}

function render(parts, survey, lines, view, comparison) {
  const points = comparison.flatMap(part => part.triangles?.flat().map(view) ??
    part.points.map(view));
  const { minX, minY, maxX, maxY } = bounds([...points, ...survey.flat(), ...lines.flat()]);
  return draw(parts, survey, view, { minX: minX - 6, minY: minY - 5, maxX: maxX + 6, maxY: maxY + 5 },
    { shaded: true, lines });
}

async function groundContext(entry, transform, ground, points) {
  const box = bounds(points.map(([x, , z]) => [x, z]));
  const step = Math.max(3, Math.ceil(Math.max(box.maxX - box.minX, box.maxY - box.minY) / 58));
  const w = Math.ceil((box.maxX - box.minX) / step) + 1;
  const depth = Math.ceil((box.maxY - box.minY) / step) + 1;
  const cells = await Promise.all(Array.from({ length: w * depth }, async (_, i) => {
    const x = box.minX + i % w * step, z = box.minY + Math.floor(i / w) * step;
    const [e, n] = transform.world(x, z);
    try {
      const tile = await readTile(entry.zone, e, n);
      const tx = e - tile.originX, ty = n - tile.originY;
      const raster = tile.landcover.n, k = raster / tile.size;
      const cover = tile.landcover.cls[Math.floor(tx * k) + raster * Math.floor(ty * k)];
      const y = sampleTerrain(tile.terrain, tile.size, tx, ty);
      return { p: [x, y - ground, z], cover };
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return { p: [x, -ground, z], cover: LC.SEA };
    }
  }));
  const colors = {
    [LC.SEA]: [98, 153, 165], [LC.WATER]: [107, 151, 152],
    [LC.ROCK]: [142, 135, 125], [LC.SAND]: [219, 201, 168], [LC.PLAZA]: [193, 184, 169],
    [LC.BUILTUP]: [175, 168, 151], [LC.ROAD_SURFACE]: [162, 162, 152],
  };
  const grouped = new Map();
  for (let z = 0; z < depth - 1; z++) for (let x = 0; x < w - 1; x++) {
    const i = x + w * z;
    const a = cells[i], b = cells[i + 1], c = cells[i + w], d = cells[i + w + 1];
    if (!grouped.has(a.cover)) grouped.set(a.cover, []);
    grouped.get(a.cover).push([a.p, c.p, b.p], [b.p, c.p, d.p]);
  }
  return Array.from(grouped, ([cover, triangles]) => ({ triangles, color: colors[cover] ?? [165, 181, 135] }));
}

const round = (n, decimals = 5) => +n.toFixed(decimals);
const cameraDefs = [
  ['furnas-village', 4, project(4, -25.3044, 37.77304), [8461, 24730], 9],
  ['furnas-lagoon', 4, [6025, 24231], [6037, 24258], 9],
  ['biscoitos', 3, [64511, 17238], [64529, 17262], 13],
  ['machico-bay', 1, [3514, -14577], [3569, -14616], 14],
  ['machico-chapel', 1, [3337, -14526], [3349, -14521], 14],
  ['machico-fort', 1, [3280, -14672], [3293, -14674], 14],
  ['monte-garden', 1, [-9599, -19502], [-9568, -19517], 13],
  ['gorreana', 4, [-228, 29759], [-290, 29775], 15],
];
const aerials = [
  [[8398, 24714], [8478, 24731]], [[6053, 24191], [6030, 24265]],
  [[64468, 17173], [64528, 17262]], [[3519, -14707], [3542, -14578]],
  [[3321, -14567], [3358, -14521]], [[3239, -14726], [3292, -14685]],
  [[-9730, -19578], [-9594, -19513]], [[-305, 29853], [-179, 29668]],
];

function triangleHeight(a, b, c, e, n) {
  const dx = b[0] - a[0], dz = b[2] - a[2], ex = c[0] - a[0], ez = c[2] - a[2];
  const det = dx * ez - dz * ex;
  if (Math.abs(det) < 1e-8) return undefined;
  const t = ((e - a[0]) * ez - (n - a[2]) * ex) / det;
  const u = (dx * (n - a[2]) - dz * (e - a[0])) / det;
  return t < -1e-8 || u < -1e-8 || t + u > 1 + 1e-8 ? undefined :
    a[1] + t * (b[1] - a[1]) + u * (c[1] - a[1]);
}

async function pose(name, zone, [e, n], [targetE, targetN], eye, time, triangles) {
  const tile = await readTile(zone, e, n);
  const x = e - tile.originX, y = n - tile.originY;
  const sampler = terrainSampler(tile);
  const source = sampleTerrain(tile.terrain, tile.size, x, y);
  const terrain = buildTerrain(tile, { detail: 1 });
  const mesh = terrain.meshes.find(part => part.key === 'gnd.terrain');
  let surface = -Infinity;
  for (const [a, b, c] of asTriangles(mesh, (e, h, z) => [e, h, z])) {
    const h = triangleHeight(a, b, c, x, -y);
    if (h !== undefined) surface = Math.max(surface, h);
  }
  const h = Math.max(source, surface, sampler(x, y)) + eye;
  for (const dx of [-5, 0, 5]) for (const dn of [-5, 0, 5]) {
    const nearby = await readTile(zone, e + dx, n + dn);
    for (const building of nearby.buildings) {
      if (!inPolygon(building.ring, building.holes, e - nearby.originX, n - nearby.originY)) continue;
      assert.ok(h > building.groundZ + building.height + .25, `${name} into building ${building.id}`);
    }
  }
  for (const [a, b, c] of triangles ?? []) {
    const height = triangleHeight(a, b, c, e, n);
    if (height !== undefined) assert.ok(h > height + .25, `${name} hits candidate geometry`);
  }
  const focusTile = await readTile(zone, targetE, targetN);
  const focus = sampleTerrain(focusTile.terrain, focusTile.size,
    targetE - focusTile.originX, targetN - focusTile.originY) +
    (name.startsWith('machico-chapel') ? 4.2 : name.startsWith('machico-fort') ? 1.8 : 1.2);
  const [lon, lat] = unproject(zone, e, n);
  return { name, lat: round(lat, 8), lon: round(lon, 8), h: round(h, 2),
    yaw: round(Math.atan2(e - targetE, targetN - n)),
    pitch: round(Math.atan2(focus - h, Math.hypot(e - targetE, n - targetN))),
    time, wait: 32, date: time === 9 ? '2026-03-10' : '2026-06-21', weather: 'clear_nortada', mode: 'fly' };
}

await mkdir(out, { recursive: true });
const baseline = await baselineIslands();
const poses = [], metrics = {};
const ids = Object.keys(cases);
for (const [index, [id, settings]] of Object.entries(cases).entries()) {
  const entry = catalogue.get(id), transform = frame(entry), data = sites[id];
  const base = data?.groundM ?? entry.groundM;
  const features = settings.roles?.map(role => data.parts[role]) ?? [];
  const rings = (settings.rings ?? features.flatMap(part => part.rings ?? [])).map(ring => ring.map(([x, z]) => [x, -z]));
  const lines = features.filter(part => part.line).map(part => part.line.map(([x, z]) => [x, -z]));
  const before = baseline.LANDMARKS.some(row => row.id === id)
    ? modelParts(baseline.createLandmark, entry) : await baseBuilding(entry, transform, base);
  const after = modelParts(createLandmark, entry, 0);
  const union = [...before, ...after];
  const terrain = await groundContext(entry, transform, base, union.flatMap(part => part.triangles?.flat() ?? part.points));
  for (const [label, parts] of [['before', before], ['after', after]]) {
    for (const view of ['plan', settings.view]) {
      const context = view === 'plan' ? terrain : [];
      await writeFile(new URL(`${id}-${label}-${view}.png`, out),
        render([...context, ...parts], view === 'plan' ? rings : [], view === 'plan' ? lines : [],
          views[view], [...context, ...union]));
    }
  }
  const modelTriangles = after.flatMap(part => (part.triangles ?? []).map(face => face.map(([x, y, z]) => {
    const [e, n] = transform.world(x, z);
    return [e, y + base, n];
  })));
  const [name, zone, eye, target, time] = cameraDefs[index];
  const [air, airTarget] = aerials[index];
  poses.push(await pose(name + '-eye', zone, eye, target, 1.7, time, modelTriangles));
  poses.push(await pose(name + '-aerial', zone, air, airTarget, 65, time, modelTriangles));
  metrics[ids[index]] = { beforeParts: before.length, afterParts: after.length };
}
await writeFile(new URL('cameras.json', out), JSON.stringify(poses, null, 2) + '\n');
console.log(JSON.stringify({ cases: metrics, checkedPoses: poses.length }));
