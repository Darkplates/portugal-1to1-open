import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { buildAreas, buildRoads, buildTerrain, buildWater } from '../../client/ground/build.js';
import { adjustLakeTerrain, prepare } from '../../client/ocean/build.js';
import { damKerbIndices, damSection, damWaterIndices, damWorld, fitDamSurface, fitDamWater } from '../../client/landmarks/norte/dam-sites.js';
import { DAM_SITES } from '../../client/landmarks/norte/dam-sites.js';
import { tileReader } from '../../client/landmarks/norte/w236-survey.mjs';
import { project, unproject } from '../../shared/geo.js';
import { damScene, surfaceHeight } from './w274-scene.mjs';
import { relativeDamPose } from './w286-dam-cameras.mjs';

const closeups = {
  'barragem-de-crestuma-lever': [75, 265, 4.7],
  'barragem-do-carrapatelo': [-65, 217, 17.7],
  'barragem-da-regua': [22, 211, 47.8],
  'barragem-da-valeira': [16, 215, 77.0],
  'barragem-do-pocinho': [-26, 201, 107.0],
  'barragem-do-alto-lindoso': [26, 144, 272],
  'barragem-da-canicada': [7, 126, 91],
  'barragem-do-alto-rabagao': [12, 144, 824],
};
const downstream = {
  'barragem-de-crestuma-lever': [75, 385],
  'barragem-do-carrapatelo': [-55, 345, 30],
  'barragem-da-regua': [0, 378, 30],
  'barragem-da-valeira': [-16, 348],
  'barragem-do-pocinho': [0, 360],
  'barragem-do-alto-lindoso': [18, 332],
  'barragem-da-canicada': [76, 325, 30],
  'barragem-do-alto-rabagao': [11, 345],
};

function average(items) {
  return items.reduce((sum, item) => sum + item, 0) / items.length;
}

function camera(site, suffix, [x, h, z], [tx, th, tz]) {
  const [e, n] = damWorld(site, x, z), [te, tn] = damWorld(site, tx, tz);
  const [lon, lat] = unproject(0, e, n).map(value => +value.toFixed(8));
  const distance = Math.hypot(e - te, n - tn);
  return {
    name: `${site.id}-${suffix}`, lat, lon, h: +h.toFixed(2),
    yaw: +Math.atan2(e - te, tn - n).toFixed(5), pitch: +Math.atan2(th - h, distance).toFixed(5),
    time: 15, wait: 35, mode: 'fly', date: '2026-06-21', weather: 'clear_nortada',
  };
}

function framing(site) {
  const focus = site.gates ? average(site.gates) : site.valley;
  const { x, z, nx, nz } = damSection(site, focus);
  const at = (u, h, v) => [x + nz * u + nx * v, h, z - nx * u + nz * v];
  const lockBias = site.lock ? (site.lock.x - x) * .28 : 0;
  const target = at(lockBias, site.tail + (site.crest - site.tail) * .55, 1.5);
  return { focus, at, target };
}

// Keep the low structural probes used to check individual gates and locks.
export function closeCamera(site) {
  const { at, target } = framing(site);
  const [side, run, h] = closeups[site.id];
  return camera(site, 'close-probe', at(side, h, run), target);
}

export async function cameraSet(site, scene = damScene(site)) {
  const { focus, at, target } = framing(site);
  const onCrest = damSection(site, focus + 16);
  const next = damSection(site, focus + 61);
  const aerialRun = site.archRange ? 710 : site.length * .95;
  const [side, run, riverHeadroom = 2.5] = downstream[site.id];
  const downstreamHeight = closeups[site.id][2] + (site.gates ? 3 : 7);
  const poses = [
    ['downstream', at(side, downstreamHeight, run), target],
    ['crest', [onCrest.x, site.crest + 4.5, onCrest.z], [next.x, site.crest + .6, next.z]],
    ['aerial', at(site.archRange ? 165 : -35, site.crest + (site.archRange ? 570 : 225), aerialRun),
      site.archRange ? [0, site.crest - 5, 0] : target],
  ];
  const cameras = [];
  for (const [suffix, position, aim] of poses) {
    const relative = suffix === 'downstream' && relativeDamPose(site, at, position);
    if (relative) {
      // The sampled h remains available to the legacy capture tool and W274 probes.
      cameras.push({ ...camera(site, suffix, relative.coordinates, aim), ...relative.fields });
      continue;
    }
    const [x, h, z] = position;
    const raised = suffix === 'downstream' && riverHeadroom > 2.5;
    const clearance = await scene.clearance(...damWorld(site, x, z), raised ? 18 : 3);
    if (!Number.isFinite(clearance.terrain)) throw new Error(`${site.id} ${suffix} has no rendered ground`);
    // The three reported downstream views need framing above the riverbank
    // and nearby crowns. Altitude is still based on the exact v10 L0 facets.
    const eye = Math.max(h, clearance.terrain + (raised ? riverHeadroom : 2.5),
      clearance.solid + (raised ? 10 : 3.5));
    cameras.push(camera(site, suffix, [x, eye, z], aim));
  }
  return cameras;
}

export function cameraLocal(site, { lon, lat, h }) {
  const [e, n] = project(0, lon, lat);
  return [(e - site.e) * site.c - (n - site.n) * site.s, h,
    -(e - site.e) * site.s - (n - site.n) * site.c];
}

export function readDamSurfaces(site, edition = 'data/tiles-v10') {
  const { tile } = tileReader(edition);
  const surfaces = new Map(), stats = { lowered: 0, ribbons: 0, kerbs: 0 };
  const opts = { detail: 1, quality: 'high' };
  return {
    stats,
    async at([x, , z], fitted, select) {
      const [e, n] = damWorld(site, x, z);
      const decoded = tile(e, n);
      if (!surfaces.has(decoded)) {
        await prepare(decoded);
        const meshes = [...buildTerrain(decoded, opts).meshes, ...buildRoads(decoded, opts),
          ...buildAreas(decoded, opts), ...buildWater(decoded, opts)];
        adjustLakeTerrain(decoded, meshes);
        surfaces.set(decoded, meshes.map(mesh => {
          const { key, positions, indices } = mesh;
          const kind = /^(gnd\.terrain|fallback\.terrain)$/.test(key) ? 'terrain'
            : key === 'gnd.bank' ? 'bank' : /^gnd\.(asphalt|calcada|sett|dirt)$/.test(key) ? 'road' : null;
          const adjusted = kind ? fitDamSurface(site, decoded, positions, kind)
            : key === 'gnd.water' ? fitDamWater(site, decoded, positions) : positions;
          const retained = key === 'gnd.water' ? damWaterIndices(site, decoded, positions, indices)
            : key === 'gnd.kerb' ? damKerbIndices(site, decoded, positions, indices) : indices;
          if (key === 'gnd.terrain' && adjusted !== positions) {
            for (let i = 1; i < positions.length; i += 3) stats.lowered += Number(adjusted[i] < positions[i]);
          }
          if (key === 'gnd.water') stats.ribbons += (indices.length - retained.length) / 3;
          if (key === 'gnd.kerb') stats.kerbs += (indices.length - retained.length) / 3;
          return { key, original: mesh, adjusted: { positions: adjusted, indices: retained } };
        }));
      }
      return Math.max(...surfaces.get(decoded).filter(({ key }) => !select || select(key))
        .map(mesh => surfaceHeight(fitted ? mesh.adjusted : mesh.original, e - decoded.originX, decoded.originY - n)));
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cameras = [];
  for (const site of Object.values(DAM_SITES)) cameras.push(...await cameraSet(site));
  writeFileSync(new URL('./w274-cameras.json', import.meta.url), JSON.stringify(cameras, null, 2) + '\n');
}
