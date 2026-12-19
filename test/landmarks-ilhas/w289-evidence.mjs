import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { createLandmark, disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { entries } from '../../client/landmarks/ilhas/w289-registry.js';
import { layouts } from '../../client/landmarks/ilhas/w289-layouts.js';
import { tileReader } from '../../client/landmarks/ilhas/w248-survey.mjs';
import { buildBuildings } from '../../client/buildings/build.js';
import { buildTerrain } from '../../client/ground/terrain.js';
import { sampleTerrain, inPolygon } from '../../client/engine/collision.js';
import { buildProps } from '../../client/props/build.js';
import { TREE_MODELS } from '../../client/props/catalog.js';
import { build as buildLandscape, CROWN_MODELS, MODEL, STRIDE } from '../../client/landscape/build.js';
import { LC, AREA } from '../../shared/enums.js';
import { unproject } from '../../shared/geo.js';
import { draw, partsFor } from '../landmarks/elevations.mjs';
import { ctx, frame, hit, trianglesOf, unclaimedTile } from './w289-fixture.mjs';

const out = new URL('./evidence/w289/', import.meta.url);
const at = tileReader();
const opts = { detail: 1, level: 0, infillPlan: [], quality: 'high' };
const claims = new Set(entries.flatMap(entry => entry.osmIds));
const propsTrees = new Set(Object.values(TREE_MODELS));
const views = { plan: ([x, y, z]) => [x, -z, y], elevation: ([x, y, z]) => [x, y, z] };
const round = (n, d = 5) => Number(n.toFixed(d));

const settings = [
  { name: 'furnas-vitorias', eye: [9, 23], air: [44, -15], focus: [.2, 7.7, 9.0], time: 11 },
  { name: 'ribeira-grande-pacos', eye: [-4, 25], air: [-39, 68], focus: [1, 6.9, 6.65], time: 13 },
  { name: 'ribeira-grande-matriz', eye: [3, 54], air: [8, 92], focus: [3, 8.7, 22.0], time: 15 },
  { name: 'ribeira-grande-misericordia', eye: [1, 19.5], air: [3, 49], focus: [4, 4.7, 7.3], time: 15 },
];

function render(parts, box, view, rings) {
  const [minX, minY, maxX, maxY] = box;
  return draw(parts, rings, view, { minX, minY, maxX, maxY }, { shaded: true });
}

function extent(positions, project) {
  const points = positions.map(project);
  return [Math.min(...points.map(p => p[0])) - 4, Math.min(...points.map(p => p[1])) - 4,
    Math.max(...points.map(p => p[0])) + 4, Math.max(...points.map(p => p[1])) + 4];
}

const sceneCache = new Map();
function staticScene(tile) {
  if (!sceneCache.has(tile)) {
    const world = (x, y, z) => [tile.originX + x, y, tile.originY - z];
    const terrain = buildTerrain(tile, opts).meshes.find(mesh => mesh.key === 'gnd.terrain');
    const groundTriangles = trianglesOf(terrain, world);
    const buildings = tile.buildings.filter(row => !claims.has(row.id));
    const buildingTriangles = buildBuildings({ ...tile, buildings }, opts).flatMap(mesh => trianglesOf(mesh, world));
    const crowns = [];
    for (const { model, matrices } of buildProps(tile, opts).instances) {
      if (!propsTrees.has(model)) continue;
      for (let i = 0; i < matrices.length; i += 16) {
        const scale = matrices[i + 5];
        crowns.push([world(matrices[i + 12], matrices[i + 13] + 7 * scale, matrices[i + 14]), 4.8 * scale, 6.6 * scale]);
      }
    }
    for (const { model, values } of buildLandscape(tile, opts).data?.groups ?? []) {
      if (!CROWN_MODELS.has(model) && model !== MODEL.OAK && model !== MODEL.ORCHARD) continue;
      for (let i = 0; i < values.length; i += STRIDE) {
        const [x, y, z, , sx, sy, sz] = values.subarray(i, i + 7);
        crowns.push([world(x, y + sy * .72, z), Math.max(sx, sz) * .63, sy * .53]);
      }
    }
    sceneCache.set(tile, { groundTriangles, buildingTriangles, crowns });
  }
  return sceneCache.get(tile);
}

function crownDistance([e, h, n], [[x, y, z], radius, half]) {
  return Math.hypot((e - x) / radius, (n - z) / radius, (h - y) / half);
}

function blocks(from, to, triangles) {
  return triangles.some(tri => hit(from, to, tri) < .99);
}

async function pose(entry, transform, candidate, name, station, focus, eye, time, water = false) {
  const { zone } = entry, [e, n] = transform.world(...station), [te, tn] = transform.world(focus[0], focus[2]);
  const target = [te, entry.groundM + focus[1], tn];
  const tile = await at(zone, e, n), x = e - tile.originX, y = n - tile.originY;
  const lc = tile.landcover.cls[Math.floor(y / 4) * tile.landcover.n + Math.floor(x / 4)];
  const [waterArea] = tile.areas.filter(area => area.cls === AREA.WATER &&
    inPolygon(area.rings[0], area.rings.slice(1), x, y));
  assert.ok(water ? waterArea || lc === LC.WATER : lc !== LC.WATER && lc !== LC.SEA, name + ' land/water classification');
  const ground = sampleTerrain(tile.terrain, tile.size, x, y);
  const { groundTriangles } = staticScene(tile);
  const down = [e, ground + 35, n], deep = [e, ground - 35, n];
  let first = Infinity;
  for (const tri of groundTriangles) first = Math.min(first, hit(down, deep, tri));
  const surface = Math.min(ground + 35 - first * 70, ground + 10);
  assert.ok(Number.isFinite(surface), `${name}: missing rendered terrain`);
  const bottom = water ? Math.max(surface, ground, waterArea?.z ?? 0) : Math.max(surface, ground);
  const h = bottom + eye;
  const position = [e, h, n];
  const sampled = new Set();
  const distance = Math.hypot(te - e, tn - n);
  for (let i = 0; i <= Math.ceil(distance / 25); i++) {
    const u = Math.min(1, i / (distance / 25));
    sampled.add(await at(zone, e + (te - e) * u, n + (tn - n) * u));
  }
  for (const dx of [-12, 12]) for (const dy of [-12, 12]) sampled.add(await at(zone, e + dx, n + dy));
  let canopy = Infinity;
  for (const neighbour of sampled) {
    const { crowns, groundTriangles: terrain, buildingTriangles } = staticScene(neighbour);
    for (const crown of crowns) canopy = Math.min(canopy, crownDistance(position, crown));
    assert.ok(!neighbour.buildings.some(row => h <= row.groundZ + row.height &&
      inPolygon(row.ring, row.holes, e - neighbour.originX, n - neighbour.originY)),
    `${name}: inside a baked footprint below its roof`);
    assert.ok(!blocks(position, target, terrain), `${name}: ground blocks the centre ray`);
    assert.ok(!blocks(position, target, buildingTriangles), `${name}: building blocks the centre ray`);
  }
  assert.ok(canopy > 1, `${name}: camera sits inside a crown proxy (${canopy.toFixed(2)})`);
  assert.ok(!water || candidate.some(tri => hit(position, target, tri) < Infinity),
    `${name}: the across-lake ray misses the chapel`);
  const closest = Math.min(...candidate.map(tri => hit([e, h + 30, n], [e, h - 30, n], tri)));
  assert.ok(!Number.isFinite(closest) || Math.abs(closest - .5) > .02, `${name}: camera intersects the landmark`);
  const [lon, lat] = unproject(zone, e, n);
  console.log(`${name}: ${round(surface, 3)} m terrain, ${round(h, 3)} m camera, crown residual ${round(canopy, 2)}`);
  return { name, lat: round(lat, 9), lon: round(lon, 9), ...(water ? {} : { eye, clear: 1, clearMargin: eye }),
    h: round(h, 3), yaw: round(Math.atan2(e - te, tn - n)), pitch: round(Math.atan2(target[1] - h, distance)),
    time, wait: 32, mode: 'fly', date: '2026-06-21', weather: 'clear_nortada' };
}

await mkdir(out, { recursive: true });
const cameras = [];
for (const [i, entry] of entries.entries()) {
  const { id, zone, groundM, osmIds } = entry, transform = frame(entry), data = settings[i];
  const { e, n, local, world } = transform;
  const tile = unclaimedTile(await at(zone, e, n));
  const root = createLandmark(id, ctx, 0);
  let after;
  try { after = partsFor(root); } finally { disposeLandmark(root); }
  const before = buildBuildings({ ...tile, buildings: tile.buildings.filter(row => osmIds.includes(row.id)) }, opts).map(mesh => {
    const triangles = trianglesOf(mesh, (x, y, z) => {
      const [u, v] = local(tile.originX + x, tile.originY - z);
      return [u, y - groundM, v];
    });
    return { triangles, points: triangles.flat(), color: mesh.key.includes('roof') ? [138, 82, 61] : [196, 181, 154] };
  });
  assert.ok(before.length, `${id}: missing generic v10 baseline`);
  for (const [label, view] of Object.entries(views)) {
    const bounds = extent([...before, ...after].flatMap(part => part.points), view);
    const rings = label === 'plan' ? layouts[id].rings.map(ring => ring.map(([x, z]) => [x, -z])) : [];
    for (const [variant, parts] of [['before', before], ['after', after]]) {
      await writeFile(new URL(`${data.name}-${label}-${variant}.png`, out), render(parts, bounds, view, rings));
    }
  }
  const candidate = after.flatMap(part => part.triangles ?? []).map(tri => tri.map(([x, y, z]) => {
    const [e, n] = world(x, z);
    return [e, groundM + y, n];
  }));
  const airFocus = [0, entry.heightM * .36, 0];
  cameras.push(await pose(entry, transform, candidate, data.name + '-eye', data.eye, data.focus, 1.7, data.time));
  cameras.push(await pose(entry, transform, candidate, data.name + '-aerial', data.air, airFocus, 62, data.time));
  if (i === 0) cameras.push(await pose(entry, transform, candidate, data.name + '-across-lagoon', local(6430, 22685),
    [.12, 14.5, 9.0], 5.5, data.time, true));
}
await writeFile(new URL('./w289-cameras.json', import.meta.url),
  '[\n' + cameras.map(camera => '  ' + JSON.stringify(camera)).join(',\n') + '\n]\n');
