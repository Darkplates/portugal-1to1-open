import { BF } from '../../shared/enums.js';
import { unproject } from '../../shared/geo.js';
import { buildAreas, buildRoads, buildTerrain } from '../../client/ground/build.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { buildProps } from '../../client/props/build.js';
import { TREES } from '../../client/props/trees.js';
import { Mesh } from '../../client/props/mesh.js';
import { build as buildLandscape, CROWN_MODELS, STRIDE } from '../../client/landscape/build.js';
import { createLandmark, disposeLandmark } from '../../client/landmarks/centro/index.js';
import { W288_SURVEY } from '../../client/landmarks/centro/w288-data.js';
import { tileSurvey } from '../../client/landmarks/centro/w237-survey.mjs';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { meshHeight } from '../ground/lane-fixtures.mjs';
import { traceCamera } from './w273-rays.mjs';

const poses = {
  'torre-de-centum-cellas': [
    ['eye', [0, -41], [0, 0, 6.0], 1.7],
    ['aerial', [49, -63], [16, -8, 3.2], 59],
  ],
  'castelo-de-pinhel': [
    ['eye', [8, 19], [3.45, 3.2, 10.1], 1.7],
    ['aerial', [69, 98], [-35, 44, -3.2], 72],
    ['clock-eye', [-91, 147], [-76.4, 140.8, -9.1], 1.7],
  ],
  'torre-de-dornes': [
    ['eye', [7.3, -23], [2, 4.5, 7.1], 1.7],
    ['aerial', [41, 46], [4, 8, 5.3], 63],
  ],
  'castelo-mendo': [
    ['eye', [54, -222], [42.7, -209.6, -13.1], 1.7],
    ['aerial', [138, -110], [15, -45, -2.0], 76],
    ['pillory-eye', [0, -100], [6.01, -98.17, -4.25], 1.7],
  ],
};

const zone = ({ origin }, [x, z]) => [origin[0] + x, origin[1] - z];
const round = (n, digits = 3) => +n.toFixed(digits);
const opts = { detail: 1, level: 0, quality: 'high' };

export function withClaims(tile, id) {
  const ids = new Set(W288_SURVEY[id].parts.map(part => part.ref));
  return { ...tile, buildings: tile.buildings.map(b => ids.has(b.id)
    ? { ...b, landmark: id, flags: b.flags | BF.LANDMARK } : b) };
}

function modelBuffers(site, parts) {
  const positions = Float32Array.from(parts.flatMap(part => part.triangles.flatMap(triangle =>
    triangle.flatMap(([x, y, z]) => [x, y + site.groundM, z]))));
  return { positions, indices: Uint32Array.from({ length: positions.length / 3 }, (_, i) => i),
    originX: site.origin[0], originY: site.origin[1], kind: 2 };
}

const crownRadii = new Map();
function crownEnvelope(tile, landscape) {
  const crowns = [];
  for (const { model, matrices } of buildProps(tile, opts).instances) {
    const name = model.replace(/@far$/, ''), build = TREES[name];
    if (!build) continue;
    if (!crownRadii.has(model)) {
      const mesh = new Mesh();
      build(mesh, model.endsWith('@far'));
      let r = 0, y = 0;
      for (let i = 0; i < mesh.positions.length; i += 3) {
        r = Math.max(r, Math.hypot(mesh.positions[i], mesh.positions[i + 2]));
        y = Math.max(y, mesh.positions[i + 1]);
      }
      crownRadii.set(model, [r, y]);
    }
    const [r, y] = crownRadii.get(model);
    for (let i = 0; i < matrices.length; i += 16) {
      crowns.push([matrices[i + 12], matrices[i + 14],
        r * Math.hypot(matrices[i], matrices[i + 2]), matrices[i + 13] + y * matrices[i + 5]]);
    }
  }
  for (const { model, values } of landscape?.groups ?? []) if (CROWN_MODELS.has(model)) {
    for (let i = 0; i < values.length; i += STRIDE) {
      const [x, y, z, , sx, sy, sz] = values.subarray(i, i + STRIDE);
      crowns.push([x, z, Math.max(sx, sz) * .85, y + sy * 1.25]);
    }
  }
  return crowns;
}

export async function replayCameras() {
  const { tileAt, ground } = tileSurvey(), results = [];
  for (const [id, frames] of Object.entries(poses)) {
    const site = W288_SURVEY[id], tiles = new Map();
    const model = createLandmark(id, { THREE, settings: { quality: 'high' } }, 0);
    const landmark = modelBuffers(site, partsFor(model));
    disposeLandmark(model);
    async function scene(point) {
      const tile = await tileAt(point);
      if (!tiles.has(tile)) {
        const source = withClaims(tile, id);
        const ground = [...buildTerrain(source, opts).meshes, ...buildRoads(source, opts), ...buildAreas(source, opts)];
        const owned = new Set(site.parts.map(p => p.ref));
        const buildings = buildBuildings({ ...tile, buildings: tile.buildings.filter(b => !owned.has(b.id)) }, opts);
        const meshes = [...ground, ...buildings].map(mesh =>
          ({ ...mesh, originX: tile.originX, originY: tile.originY, kind: 1 }));
        tiles.set(tile, { meshes, ground, buildings, crowns: crownEnvelope(source, buildLandscape(source, opts).data) });
      }
      return tiles.get(tile);
    }
    for (const [name, position, [x, z, y], eye] of frames) {
      const point = zone(site, position), [e, n] = point;
      const tile = await tileAt(point), localX = e - tile.originX, localY = n - tile.originY;
      const base = await ground(point), here = await scene(point);
      const surface = meshHeight(here.ground, localX, localY);
      const clear = eye < 2 ? .4 : 4;
      const clearMargin = eye < 2 ? 1.7 : 6;
      let highest = base;
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4;
        highest = Math.max(highest, await ground([e + Math.cos(a) * clear, n + Math.sin(a) * clear]));
      }
      const h = Math.max(base + eye, highest + clearMargin, surface + eye);
      const [lon, lat] = unproject(0, e, n).map(n => round(n, 9));
      const [te, tn] = zone(site, [x, z]);
      const camera = { name: id + '-' + name, lat, lon, h: round(h), eye, clear, clearMargin,
        yaw: round(Math.atan2(e - te, tn - n), 5),
        pitch: round(Math.atan2(site.groundM + y - h, Math.hypot(e - te, n - tn)), 5),
        mode: 'fly', time: 15, wait: 50, date: '2026-06-21', weather: 'clear_nortada' };
      for (const neighbour of [zone(site, [x, z]), zone(site, [(x + position[0]) / 2, (z + position[1]) / 2])]) {
        await scene(neighbour);
      }
      const { hits } = traceCamera(camera, [...[...tiles.values()].flatMap(area => area.meshes), landmark]);
      const buildingTop = meshHeight(here.buildings, localX, localY);
      const landmarkTop = meshHeight([landmark], position[0], -position[1]);
      const crownGap = Math.min(Infinity, ...here.crowns.filter(crown => crown[3] >= h)
        .map(([x, z, radius]) => Math.hypot(x - localX, z + localY) - radius));
      const centralHits = hits.slice(76 * 320, 104 * 320).reduce((sum, hit, i) =>
        sum + Number(hit === 2 && i % 320 >= 136 && i % 320 < 184), 0);
      results.push({ camera, surface: round(surface), base: round(base),
        geometryGap: round(h - Math.max(surface, buildingTop, landmarkTop)),
        crownGap: Number.isFinite(crownGap) ? round(crownGap) : null,
        landmarkPixels: hits.reduce((n, hit) => n + (hit === 2), 0), centralHits });
    }
  }
  return results;
}
