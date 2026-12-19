import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/ilhas/index.js';
import islandPlugin from '../../client/landmarks/ilhas/plugin.js';
import { layouts } from '../../client/landmarks/ilhas/survey-layouts.js';
import { insideRing } from '../../client/landmarks/ilhas/mesh.js';
import { tileReader } from '../../client/landmarks/ilhas/w248-survey.mjs';
import { sampleTerrain } from '../../client/engine/collision.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import * as ground from '../../client/ground/build.js';
import * as buildings from '../../client/buildings/build.js';
import { build as decor } from '../../client/decor/build.js';
import { meshRay } from '../../client/ground/audit-pavement.mjs';
import { project } from '../../shared/geo.js';
import { partsFor } from '../landmarks/elevations.mjs';
import { ctx, frame, hit, trianglesOf } from './w289-fixture.mjs';

const id = 'pico-do-arieiro';
const entry = LANDMARKS.find(row => row.id === id);
const cameraFile = new URL('../../tools/qa/cameras/tour-w41.json', import.meta.url);
const key = '1/0/-24/-25';
const cameras = JSON.parse(readFileSync(cameraFile, 'utf8')).cameras;
const { e, n, local } = frame(entry);
const [radar, viewpoint, terrace] = layouts[id].parts;
const fmt = value => value.toFixed(3);

function cameraRay(tile, pose, pixelX, pixelY, base) {
  const [east, north] = project(entry.zone, pose.lon, pose.lat);
  const [x, z] = local(east, north);
  const floor = sampleTerrain(tile.terrain, tile.size, east - tile.originX, north - tile.originY);
  const from = [x, floor + pose.eye - base, z];
  const scale = Math.tan(67 * Math.PI / 360) / 360;
  const right = (pixelX - 640) * scale, up = (360 - pixelY) * scale;
  const c = Math.cos(pose.yaw), s = Math.sin(pose.yaw);
  const p = Math.cos(pose.pitch), q = Math.sin(pose.pitch);
  const ahead = p + up * q;
  const direction = [right * c - ahead * s, up * p + q, -right * s - ahead * c];
  return [from, from.map((value, i) => value + 150 * direction[i])];
}

function firstHit(parts, from, to) {
  let first = Infinity, owner;
  for (const part of parts) {
    for (const triangle of part.triangles) {
      const t = hit(from, to, triangle);
      if (t >= first) continue;
      first = t;
      owner = part.name || part.material;
    }
  }
  return { owner, point: from.map((value, i) => value + first * (to[i] - value)) };
}

function checkFooting(part, surface, top, contact = .5) {
  const edges = new Map();
  for (const [x, y, z] of part.points) {
    const key = x + '/' + z;
    const edge = edges.get(key) ?? { x, z, bottom: y, top: y };
    edge.bottom = Math.min(edge.bottom, y);
    edge.top = Math.max(edge.top, y);
    edges.set(key, edge);
  }
  let worst = -Infinity, deepest = 0;
  for (const edge of edges.values()) {
    const floor = surface(edge.x, edge.z);
    const gap = edge.bottom - floor;
    assert.ok(Math.abs(edge.top - top) < .001, part.name + ' upper join');
    assert.ok(gap <= 0.001, part.name + ' unsupported toe');
    if (edge.top >= floor) {
      assert.ok(gap >= -contact, part.name + ' toe penetrates hillside by ' + fmt(-gap));
      worst = Math.max(worst, gap);
      deepest = Math.max(deepest, edge.top - floor);
    }
  }
  const stations = [...edges.values()];
  for (const [i, a] of stations.entries()) {
    const b = stations[(i + 1) % stations.length];
    const floor = surface((a.x + b.x) / 2, (a.z + b.z) / 2);
    assert.ok((a.bottom + b.bottom) / 2 <= floor + .001, part.name + ' gap between stations');
  }
  return { worst, deepest, edges: edges.size };
}

test('Arieiro replay seats the viewpoint, radar and terrace on the rendered tile', {
  skip: !existsSync('data/tiles-v10/' + key + '.bin.gz') && 'The v10 Arieiro tile is unavailable',
}, async t => {
  const tile = await tileReader()(entry.zone, e, n);
  const { size, originX, originY, zone, level, x, y } = tile;
  const offsetX = e - originX, offsetZ = originY - n;
  const base = sampleTerrain(tile.terrain, size, offsetX, -offsetZ);
  const payload = await buildTilePayload({
    key, zone, level, x, y, quality: 'high', landmarkIds: [id], pluginIds: ['decor', islandPlugin.id],
  }, tile, { ground, buildings, plugins: { decor } });
  const terrain = payload.meshes.find(mesh => mesh.key === 'gnd.terrain');
  const renderGround = meshRay([terrain], size);
  const surface = (x, z) => renderGround(offsetX + x, -offsetZ - z) - base;
  const staticParts = payload.meshes.map(mesh => ({
    name: mesh.key, triangles: trianglesOf(mesh, (x, y, z) => [x - offsetX, y - base, z - offsetZ]),
  }));
  const model = createLandmark(id, ctx);
  const group = new ctx.THREE.Group();
  const terrainGeometry = new ctx.THREE.BufferGeometry();
  terrainGeometry.setAttribute('position', new ctx.THREE.Float32BufferAttribute(terrain.positions, 3));
  // Only terrain positions and indices are needed by the plugin.
  terrainGeometry.index = { array: terrain.indices };
  const terrainMesh = new ctx.THREE.Mesh(terrainGeometry);
  terrainMesh.userData.meshKey = terrain.key;
  group.add(terrainMesh);
  model.position.set(offsetX, base, offsetZ);
  group.add(model);
  islandPlugin.init({ ...ctx, services: {} });
  try {
    islandPlugin.onTileAdded(key, group, payload);
    // Read the same model in the survey frame used by the CPU raycast.
    model.position.set(0, 0, 0);
    const parts = partsFor(model);
    const bottom = (part) => Math.min(...part.points.map(([, y]) => y));
    const top = (part) => Math.max(...part.points.map(([, y]) => y));
    const slab = parts.find(part => part.material.endsWith('.basalt') && part.instance !== undefined);
    // Coloured bands share buffers now. Recover the physical stages by
    // triangle height so a point on a seam cannot mask a disconnected face.
    const stage = (key,lo,hi) => {
      const points=parts.filter(p=>p.instance===undefined && p.material.endsWith(key))
        .flatMap(p=>p.triangles.filter(tri=>tri.every(([,y])=>y>=lo-.001 && y<=hi+.001)).flat());
      assert.ok(points.length);
      return {points};
    };
    const mainWall=stage('.white',radar.y-.5,3.1);
    assert.ok(slab && mainWall);
    const radarFoot = checkFooting(parts.find(part => part.name === 'Radar footing'), surface, bottom(mainWall));
    const viewpointFoot = checkFooting(parts.find(part => part.name === 'Viewpoint retaining wall'), surface, bottom(slab));
    assert.ok(radarFoot.deepest > 3 && viewpointFoot.deepest > 2);
    const plinth=stage('.white',3.1,8.3);
    const collar=stage('.iron',8.3,8.81);
    const radome=stage('.white',8.81,entry.heightM);
    assert.ok(Math.abs(bottom(plinth) - top(mainWall)) < .001);
    assert.ok(Math.abs(bottom(collar) - top(plinth)) < .001);
    assert.ok(Math.abs(bottom(radome) - top(collar)) < .001);
    assert.ok(Math.abs(top(radome) - entry.heightM) < .001);
    const platform = model.levels[0].object.children.find(part => part.name === 'Summit viewpoint');
    assert.ok(Math.abs(top(slab) - surface(viewpoint.x + 3.2, viewpoint.z)) <= .5);
    const guards = partsFor(platform).filter(part => part.material.endsWith('.iron'));
    assert.ok(guards.length > 10 && Math.min(...guards.map(bottom)) >= top(slab) - .001);

    const paving = parts.find(part => part.name === 'Summit terrace');
    assert.ok(paving.points.length > 200 && paving.triangles.length > 50);
    let minLift = Infinity, maxLift = -Infinity;
    for (const triangle of paving.triangles) {
      const centre = triangle[0].map((_, i) => triangle.reduce((sum, p) => sum + p[i], 0) / 3);
      for (const [x, h, z] of [...triangle, centre]) {
        const lift = h - surface(x, z);
        minLift = Math.min(minLift, lift);
        maxLift = Math.max(maxLift, lift);
        assert.ok(lift >= 0.01 && lift <= 0.03, 'Terrace separation ' + fmt(lift));
      }
    }
    assert.ok(insideRing(terrace.x, terrace.z, terrace.rings[0]));
    const buildingGaps = [];
    for (const id of [490907708, 490901563, 1496099403, 1496099404]) {
      const building = tile.buildings.find(row => row.id === id);
      assert.ok(building && !building.landmark && building.minHeight === 0);
      const gaps = [];
      for (let i = 0; i < building.ring.length; i += 2) {
        const [x, z] = local(originX + building.ring[i], originY + building.ring[i + 1]);
        gaps.push(building.baseZ - .5 - base - surface(x, z));
      }
      assert.ok(Math.max(...gaps) < 0);
      buildingGaps.push(Math.max(...gaps));
    }
    assert.equal(tile.buildings.find(building => building.id === entry.osmIds[0]).landmark, id);

    const pose = cameras.find(row => row.name === 'arieiro-disc');
    const landed = firstHit([...parts, ...staticParts], ...cameraRay(tile, pose, 861, 256, base));
    assert.equal(landed.owner, undefined, 'The old disc pixel should see the sky');
    const fixedSlabY = top(slab);
    const verticalStart = [viewpoint.x, fixedSlabY + 1, viewpoint.z];
    const verticalEnd = [viewpoint.x, surface(viewpoint.x, viewpoint.z) - 1, viewpoint.z];
    const found = firstHit([...parts, ...staticParts], verticalStart, verticalEnd);
    assert.equal(found.owner, slab.material);
    assert.ok(Math.abs(found.point[1] - fixedSlabY) < .001);
    t.diagnostic(`tile ${key}, radar anchor ${fmt(base)} m ASL, radar wall exposure ${fmt(radarFoot.deepest)} m (${radarFoot.edges} stations)`);
    t.diagnostic(`viewpoint deck ${fmt(base + fixedSlabY)} m ASL; retaining wall exposure ${fmt(viewpointFoot.deepest)} m (${viewpointFoot.edges} stations)`);
    t.diagnostic(`terrace ${paving.triangles.length} triangles, lift ${fmt(minLift)}–${fmt(maxLift)} m; nearby building base gaps ${buildingGaps.map(fmt).join(', ')} m`);
  } finally {
    islandPlugin.dispose();
    disposeLandmark(model);
    terrainGeometry.dispose();
  }
});
