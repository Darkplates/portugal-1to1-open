import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { project, unproject } from '../../../shared/geo.js';
import { BF } from '../../../shared/enums.js';
import { pointInPolygon } from '../../../pipeline/bake/geometry.js';
import { ModelBuilder } from '../geometry.js';
import { makeMaterials } from '../materials.js';
import { build as buildHeritage } from '../../heritage/build.js';
import { adapter, bounds3, draw, meshStats, partsFor } from '../../../test/landmarks/elevations.mjs';
import { flushSurfaces, prism } from './geometry.js';
import { createLandmark, disposeLandmark, LANDMARKS } from './index.js';
import { norteMaterials } from './materials.js';
import { PLACEMENTS } from './placements.js';
import { lello as oldLello } from './porto.js';
import { W236_PLANS } from './w236-plans.js';
import { tileReader } from './w236-survey.mjs';

const output = new URL('./evidence/w236/', import.meta.url);
const write = (name, value) => writeFileSync(new URL(name, output),
  typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value, null, 2) + '\n');

export function surveyFrame(site) {
  const [e, n] = project(0, site.lon, site.lat);
  const theta = site.rotationDeg * Math.PI / 180;
  const c = Math.cos(theta), s = Math.sin(theta);
  return {
    local: (x, y) => [c * (x - e) - s * (y - n), -s * (x - e) - c * (y - n)],
    world: (x, z) => [e + c * x - s * z, n - s * x - c * z],
  };
}

export function legacyBookshop(THREE = adapter) {
  const id = 'livraria-lello';
  const record = LANDMARKS.find(row => row.id === id);
  const builder = new ModelBuilder(THREE, norteMaterials(THREE, ['lioz', 'tile', 'dark', 'granite'], {}, record, 2), record.name);
  builder.detail = 2;
  builder.surfaces = new Map();
  oldLello(builder, PLACEMENTS[id], { heightM: 16 });
  flushSurfaces(builder);
  const root = builder.finish();
  root.rotation.y = (record.rotationDeg - PLACEMENTS[id].rotationDeg) * Math.PI / 180;
  return root;
}

function baseline(id, site, tiles) {
  if (id === 'livraria-lello') return partsFor(legacyBookshop());
  const { local, world } = surveyFrame(site);
  const controls = Object.values(site.parts);
  const buildings = controls.filter(p => p.type === 'b').map(p => p.id);
  const lines = controls.filter(p => p.type === 'l').map(p => p.id);
  const points = controls.flatMap(p => p.rings?.flat() ?? p.profile ?? [p.at]);
  const unique = new Set(points.map(([x, z]) => tiles.tile(...world(x, z))));
  const g = new ModelBuilder(adapter, makeMaterials(adapter, ['granite']), 'Baked buildings and heritage walls');
  g.surfaces = new Map();
  const heritage = [];
  for (const tile of unique) {
    const toLocal = (x, n) => local(tile.originX + x, tile.originY + n);
    for (const building of tile.buildings) {
      if (!buildings.includes(building.id) || building.flags & BF.LANDMARK) continue;
      const rings = [building.ring, ...building.holes].map(ring => Array.from({ length: ring.length / 2 },
        (_, i) => toLocal(ring[i * 2], ring[i * 2 + 1])));
      prism(g, 'granite', rings, building.baseZ - .5 - site.groundM, building.groundZ + building.height - site.groundM);
    }
    const selected = tile.roads.filter(line => lines.includes(line.id));
    for (const mesh of buildHeritage({ ...tile, roads: selected, buildings: [], points: [] }, { quality: 'high' }).meshes ?? []) {
      const vertex = i => {
        const [x, z] = toLocal(mesh.positions[i * 3], -mesh.positions[i * 3 + 2]);
        return [x, mesh.positions[i * 3 + 1] - site.groundM, z];
      };
      heritage.push({ color: [135, 125, 111],
        triangles: Array.from({ length: mesh.indices.length / 3 }, (_, i) =>
          [0, 1, 2].map(j => vertex(mesh.indices[i * 3 + j]))) });
    }
  }
  flushSurfaces(g);
  return [...partsFor(g.finish()), ...heritage];
}

const cameras = {
  'castelo-de-santa-maria-da-feira': [[80, -58, 61, 8, 8, 0], [67.91, -23.58, 1.7, 5, 6, 0]],
  'estadio-municipal-de-braga': [[132, -116, 72, -4, 17, 7], [71.47, -103.97, 1.7, 77, 20, -8]],
  'citania-de-briteiros': [[105, 72, 70, 38, 0, 7], [19.18, 31.12, 1.7, 25, 2.2, 34]],
  'livraria-lello': [[-16, 44, 49, 0, 6, 10], [0, 21.8, 1.7, -.27, 4.7, 12]],
};

function pointInTriangle([x, z], [a, b, c]) {
  const side = (p, q) => (q[0] - p[0]) * (z - p[2]) - (q[2] - p[2]) * (x - p[0]);
  const f = side(a, b), g = side(b, c), h = side(c, a);
  return (f > 1e-6 && g > 1e-6 && h > 1e-6) || (f < -1e-6 && g < -1e-6 && h < -1e-6);
}

export function checkedCameras(tiles = tileReader()) {
  return Object.entries(cameras).flatMap(([id, poses]) => {
    const site = W236_PLANS[id];
    const { world } = surveyFrame(site);
    const root = createLandmark(id, { THREE: adapter }, 0);
    const model = partsFor(root);
    disposeLandmark(root);
    return poses.map(([x, z, aboveGround, targetX, targetY, targetZ], i) => {
      const [e, n] = world(x, z), [te, tn] = world(targetX, targetZ);
      const [lon, lat] = unproject(0, e, n).map(v => +v.toFixed(7));
      const ground = tiles.ground(e, n);
      const h = ground + aboveGround;
      const y = h - site.groundM;
      const tile = tiles.tile(e, n);
      for (const building of tile.buildings) {
        if (h < building.baseZ || h > building.groundZ + building.height) continue;
        const rings = [building.ring, ...building.holes].map(ring => Array.from({ length: ring.length / 2 },
          (_, i) => [ring[i * 2], ring[i * 2 + 1]]));
        if (pointInPolygon(rings, e - tile.originX, n - tile.originY)) {
          throw new Error(`${id} pose ${i} intersects v10 building ${building.id}`);
        }
      }
      if (model.some(part => part.triangles?.some(face =>
        Math.max(...face.map(p => p[1])) > y - .12 && pointInTriangle([x, z], face)))) {
        throw new Error(`${id} pose ${i} intersects landmark bounds above the camera`);
      }
      const distance = Math.hypot(te - e, tn - n);
      return { name: id + (i ? '-eye' : '-aerial'), lat, lon, h: +h.toFixed(3),
        yaw: +Math.atan2(e - te, tn - n).toFixed(4),
        pitch: +Math.atan2(site.groundM + targetY - h, distance).toFixed(4),
        time: id === 'livraria-lello' ? 16 : 14, wait: 35, mode: 'fly',
        date: '2026-06-21', weather: 'clear_nortada' };
    });
  });
}

export function renderEvidence() {
  mkdirSync(output, { recursive: true });
  const tiles = tileReader();
  const results = {};
  for (const [id, site] of Object.entries(W236_PLANS)) {
    const root = createLandmark(id, { THREE: adapter }, 0);
    const after = partsFor(root);
    const before = baseline(id, site, tiles);
    const bounds = bounds3(after);
    const { minX, maxX, minY, maxY, bottom, top } = bounds;
    const references = Object.values(site.parts);
    // Plot the red survey controls in the model's grid frame in both views.
    const ringPlans = references.filter(p => p.rings && ![485203843, 1305558276].includes(p.id))
      .flatMap(p => p.rings.map(ring => ring.map(([x, z]) => [x, -z])));
    const linePlans = references.flatMap(p => p.trace ? [p.trace.map(([x, z]) => [x, -z])] : []);
    const pad = id === 'livraria-lello' ? 4 : 9;
    const planBox = { minX: minX - pad, maxX: maxX + pad, minY: -maxY - pad, maxY: -minY + pad };
    const north = id === 'estadio-municipal-de-braga' || id === 'castelo-de-santa-maria-da-feira';
    const elevation = ([x, y, z]) => north ? [-x, y, -z] : [x, y, z];
    const heightBox = { minX: (north ? -maxX : minX) - pad, maxX: (north ? -minX : maxX) + pad,
      minY: bottom - 2, maxY: top + pad * .65 };
    const grade = references.filter(p => p.profile).map(p => p.profile.map(([x, z, y]) => elevation([x, y, z]).slice(0, 2)));
    const scale = id === 'livraria-lello' ? 4 : 1;
    const scaled = p => p.map(v => v * scale);
    const scaledBox = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v * scale]));
    for (const [phase, parts] of [['before', before], ['after', after]]) {
      write(`${id}-plan-${phase}.png`, draw(parts, ringPlans.map(ring => ring.map(scaled)),
        ([x, y, z]) => scaled([x, -z, y]), scaledBox(planBox),
        { lines: linePlans.map(line => line.map(scaled)), shaded: true }));
      write(`${id}-elevation-${phase}.png`, draw(parts, [], p => scaled(elevation(p)), scaledBox(heightBox),
        { lines: grade.map(line => line.map(scaled)), shaded: true }));
    }
    results[id] = [0, 1, 2].map(tier => {
      const object = tier === 0 ? root : createLandmark(id, { THREE: adapter }, tier);
      const stats = meshStats(object);
      disposeLandmark(object);
      return stats;
    });
  }
  write('metrics.json', results);
  write('cameras.json', checkedCameras(tiles));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) renderEvidence();
