import { writeFileSync } from 'node:fs';
import { ROAD } from '../../shared/enums.js';
import { project, unproject } from '../../shared/geo.js';
import { createCoastAtlas } from '../../client/ocean/atlas.js';
import { lowerSeaFloor, seatLegacyMarineWater } from '../../client/ocean/build.js';
import { visualTide } from '../../client/ocean/waves.js';
import { laneSurface } from '../../client/life/lane-surface.js';
import { coastForTile, prepareCoast } from '../../client/ground/coast-source.js';
import { COAST_SEA } from '../../client/ground/coastline.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld } from '../../tools/qa/pose/world.mjs';
import { bakeReader } from '../bake.mjs';
import { clientReader } from './w354-r10-client.mjs';
import { nearbySegments, surroundingTiles } from './promenade-r25-survey.mjs';

// Way order starts at the principal promenade and continues through adjacent
// pavements and surveyed beach stairs. Bearing is the open-water direction.
export const walks = [
  ['foz-do-douro', 0, -8.673766, 41.147497, 2.2, [519418949, 659410847, 447051744]],
  ['matosinhos', 0, -8.69058, 41.175512, 1.57, [107827993, 483319995, 955116716, 483319989]],
  ['povoa-de-varzim', 0, -8.772116, 41.385526, 1.57, [697575051, 399138354, 1368803890, 886954122]],
  ['espinho', 0, -8.646004, 41.008378, 1.57, [759968507, 1095650636, 1095650635, 1095650637]],
  ['figueira-da-foz', 0, -8.86839550, 40.15653863, 1.57, [760854615, 253788342, 1511628235, 1305746290, 177663119]],
  ['nazare', 0, -9.073222, 39.600319, 1.57, [461257855, 1033991381, 1070278816, 243993768]],
  ['cascais-estoril', 0, -9.40115, 38.703199, 3.02, [1138379604, 451689175, 495845273, 369437270, 172505070]],
  ['costa-da-caparica', 0, -9.238648, 38.642368, 1.04, [490148435, 493052372, 221882171, 490148449]],
  ['sesimbra', 0, -9.09855, 38.44259, Math.PI, [1056407311, 163654497, 450561794, 1557504741, 450561793, 450561798]],
  ['albufeira', 0, -8.25055, 37.086871, 3.02, [1580608833, 1580608860, 1580608793, 1580608826, 132219793]],
  ['praia-da-rocha', 0, -8.537711, 37.117736, Math.PI, [837470448, 130911393, 1182209293, 1182209278]],
  ['funchal-lido', 1, -16.934277, 32.636064, Math.PI, [165784094, 1483980786, 1470235852, 1483980787, 1470235851]],
  ['ponta-delgada', 4, -25.663301, 37.739502, Math.PI, [184624028, 184620725, 184619881, 184618366, 169827928]],
];

const date = '2026-07-19', time = 9.5;
const tide = visualTide(new Date(Date.parse(date + 'T00:00:00Z') + time * 3_600_000));
const pavement = new Set(['gnd.asphalt', 'gnd.calcada', 'gnd.sett', 'gnd.wood', 'gnd.concrete']);
const r = number => Math.round(number * 1000) / 1000;
const waterKeys = new Set(['gnd.water', 'ocean.lake']);
class Texture { addLayerUpdate() {} dispose() {} }

export async function makeWalkProbe([name, zone, lon, lat], read = clientReader()) {
  const [e, n] = project(zone, lon, lat), limit = name === 'sesimbra' ? 310 : 180, reach = limit + 106;
  const atlas = createCoastAtlas({ DataTexture: Texture, DataArrayTexture: Texture, Vector2: class { set() {} } });
  const grid = new Map(), tiles = surroundingTiles(zone, e, n, reach);
  for (const tile of tiles) {
    const x = tile.originX / 512, y = tile.originY / 512, p = await read(x, y, 0, zone);
    await prepareCoast(tile);
    const data = p.plugins.ocean ?? {};
    atlas.set(p.key, p);
    const meshes = p.meshes.filter(mesh => !mesh.seaSurface).map(mesh => {
      if (mesh.key === 'gnd.terrain' && data.marine) {
        return { ...mesh, positions: lowerSeaFloor(mesh.positions, data, p.size) };
      }
      if (mesh.key === 'gnd.water' && data.marine && mesh.attrs?.aWater) {
        return { ...mesh, positions: seatLegacyMarineWater(mesh.positions, mesh.attrs.aWater) };
      }
      return mesh;
    });
    const meshOnly = { ...p, meshes, terrain: undefined };
    const surface = predicate => laneSurface(meshOnly, null, mesh =>
      predicate(mesh) ? [0, mesh.indices.length] : undefined);
    grid.set(`${x}/${y}`, { tile, meshes, coast: coastForTile(tile, { raw: true }),
      shore: coastForTile(tile), below: surface(m => m.key === 'gnd.terrain'),
      paving: surface(m => pavement.has(m.key)), sand: surface(m => m.key === 'gnd.sand'),
      water: surface(m => waterKeys.has(m.key)), bank: surface(m => m.key === 'gnd.bank' || m.key === 'gnd.kerb') });
  }
  atlas.update(zone, e, n);
  const tileAt = (x, y) => grid.get(`${Math.floor(x / 512)}/${Math.floor(y / 512)}`);
  function sample(x, y) {
    const tx = Math.floor(x / 512) * 512, ty = Math.floor(y / 512) * 512;
    const a = x - tx, b = y - ty, dx = a < 3 ? -4 : a > 509 ? 4 : 0, dy = b < 3 ? -4 : b > 509 ? 4 : 0;
    const entries = [tileAt(x, y)];
    if (dx) entries.push(tileAt(x + dx, y));
    if (dy) entries.push(tileAt(x, y + dy));
    if (dx && dy) entries.push(tileAt(x + dx, y + dy));
    const wet = atlas.sample(x, y, false).wet;
    const get = key => Math.max(...entries.map(p => p?.[key]?.(x, y, -Infinity) ?? -Infinity));
    const solid = get('below'), paving = get('paving'), sand = get('sand'), bank = get('bank');
    const water = Math.max(get('water'), wet ? tide : -Infinity);
    return { solid, paving, sand, water, bank, wet, high: Math.max(solid, paving, sand, bank) };
  }
  return { name, zone, e, n, limit, tiles, sample, tileAt, tide, close: () => atlas.dispose() };
}

function measuredSegments(probe, way) {
  const line = nearbySegments(probe.tiles, probe.e, probe.n, probe.limit, road => road.id === way);
  const points = [];
  for (const s of line) {
    const count = Math.max(1, Math.ceil(s.length / 2.5));
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count, x = s.ax + s.dx * t, y = s.ay + s.dy * t;
      if (Math.hypot(x - probe.e, y - probe.n) > probe.limit) continue;
      const across = s.road.cls === ROAD.STEPS ? [0] : [-0.36, 0, 0.36];
      for (const side of across) {
        const w = s.road.width * side, e = x - w * s.dy / s.length, n = y + w * s.dx / s.length;
        const z = s.lo + (s.hi - s.lo) * t;
        points.push({ e, n, z, side, ...probe.sample(e, n) });
      }
    }
  }
  return { line, points };
}

function maximum(rows, value) {
  let worst = -Infinity, at;
  for (const point of rows) {
    const h = value(point);
    if (Number.isFinite(h) && h > worst) {
      worst = h;
      at = [r(point.e), r(point.n)];
    }
  }
  return at ? { m: r(worst), at } : null;
}

function wallCutAt(tile, meshes, e, n, h, reach = 0.13) {
  const x = e - tile.originX, y = n - tile.originY;
  for (const { key, positions: p, indices } of meshes) {
    if (key !== 'gnd.bank') continue;
    for (let i = 0; i < indices.length; i += 3) {
      const a = 3 * indices[i], b = 3 * indices[i + 1], c = 3 * indices[i + 2];
      if (x + reach < Math.min(p[a], p[b], p[c]) || x - reach > Math.max(p[a], p[b], p[c]) ||
          y + reach < -Math.max(p[a + 2], p[b + 2], p[c + 2]) || y - reach > -Math.min(p[a + 2], p[b + 2], p[c + 2])) continue;
      const intersections = [];
      for (const [j, k] of [[a, b], [b, c], [c, a]]) {
        const low = p[j + 1], high = p[k + 1];
        if ((h < low) === (h < high) || low === high) continue;
        const t = (h - low) / (high - low);
        intersections.push([p[j] + t * (p[k] - p[j]), -p[j + 2] - t * (p[k + 2] - p[j + 2])]);
      }
      if (intersections.length !== 2) continue;
      const [[ax, ay], [bx, by]] = intersections, dx = bx - ax, dy = by - ay;
      const span = dx * dx + dy * dy, t = span ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / span)) : 0;
      if (Math.hypot(x - ax - t * dx, y - ay - t * dy) <= reach) return true;
    }
  }
  return false;
}

export function auditCascaisWall(probe) {
  const floor = 2.345, markers = [];
  for (const tile of probe.tiles) for (const area of tile.areas) {
    if (area.id !== 1454967053) continue;
    for (const ring of area.rings) for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const x = ring[j], y = ring[j + 1], dx = ring[i] - x, dy = ring[i + 1] - y, count = Math.ceil(Math.hypot(dx, dy) / 2);
      if (dx === 0 && (x <= 0.001 || x >= 511.999) || dy === 0 && (y <= 0.001 || y >= 511.999)) continue;
      for (let k = 0; k < count; k++) {
        const u = (k + 0.5) / count, e = tile.originX + x + dx * u, n = tile.originY + y + dy * u;
        if (Math.hypot(e - probe.e, n - probe.n) > probe.limit) continue;
        const land = probe.sample(e, n).solid;
        if (!Number.isFinite(land) || floor - land < 0.22) continue;
        const { meshes } = probe.tileAt(e, n);
        const h = Math.min(floor - 0.06, land + 0.55);
        markers.push({ e, n, h, revealM: floor - land, supported: wallCutAt(tile, meshes, e, n, h) });
      }
    }
  }
  return { probes: markers.length, faces: markers.filter(p => p.supported).length,
    maxRevealM: maximum(markers, p => p.revealM), firstGap: markers.find(p => !p.supported) };
}

export function auditWalk(probe, ways) {
  return ways.map(id => {
    const { line, points } = measuredSegments(probe, id);
    const on = points.filter(p => Number.isFinite(p.paving));
    return { id, name: line[0]?.road.name, cls: line[0]?.road.cls, surface: line[0]?.road.surface,
      samples: points.length,
      paveHits: on.length,
      wetHits: on.filter(p => p.water > p.paving + 0.02).length,
      sandHits: on.filter(p => p.sand > p.paving + 0.02).length,
      minPavingM: on.length ? r(Math.min(...on.map(p => p.paving))) : null,
      centreMisses: points.filter(p => p.side === 0 && !Number.isFinite(p.paving)).length,
      missingExample: points.find(p => !Number.isFinite(p.paving)),
      waterAbove: maximum(on, p => p.water - p.paving),
      sandAbove: maximum(on, p => p.sand - p.paving),
      terrainAbove: maximum(on, p => p.solid - p.paving),
      supportedAbove: maximum(on, p => p.paving - p.solid),
    };
  });
}

const cameraWorld = createWorld(bakeReader());

function viewOfSea(probe, e, n, h, yaw) {
  const index = probe.tileAt(e, n)?.coast?.index;
  const surfaceH = tide + 0.06;
  for (const distance of [30, 50, 80, 120, 180, 280, 420, 600, 850]) {
    for (const offset of [0, 0.25, -0.25, 0.48, -0.48, 0.72, -0.72]) {
      const direction = yaw + offset, dx = -distance * Math.sin(direction), dy = distance * Math.cos(direction);
      if (index?.side(e + dx, n + dy) !== COAST_SEA) continue;
      const target = probe.sample(e + dx, n + dy);
      if (target.high > surfaceH + 0.025 || cameraWorld.ground(probe.zone, e + dx, n + dy).h > surfaceH + 0.025) continue;
      if (cameraWorld.blocked(probe.zone, e, n, h, dx, dy, surfaceH - h, false, true)) continue;
      let blocked = false;
      for (let d = 2; d < distance - 1; d += 2) {
        const t = d / distance, x = e + dx * t, y = n + dy * t, p = probe.sample(x, y);
        const surface = Number.isFinite(p.high) ? p.high : cameraWorld.ground(probe.zone, x, y).h;
        if (surface >= h + (surfaceH - h) * t) { blocked = true; break; }
      }
      if (!blocked) {
        const [lon, lat] = unproject(probe.zone, e + dx, n + dy);
        return { lon, lat, h: surfaceH, distanceM: distance };
      }
    }
  }
}

function cameraFor(probe, way, bearing) {
  const { line } = measuredSegments(probe, way);
  const seaE = -Math.sin(bearing), seaN = Math.cos(bearing);
  for (const s of line) {
    if (Math.abs((s.dx * seaE + s.dy * seaN) / s.length) > 0.82) continue;
    for (const t of [s.t, 0.5, 0.25, 0.75]) {
      const e = s.ax + s.dx * t, n = s.ay + s.dy * t, under = probe.sample(e, n);
      if (!Number.isFinite(under.paving) || under.high > under.paving + 0.32 || under.water > under.paving) continue;
      const alongE = s.dx / s.length, alongN = s.dy / s.length;
      const [lon, lat] = unproject(probe.zone, e, n);
      for (const turn of [0.65, 0.91]) for (const direction of [1, -1]) {
        const dE = direction * alongE + turn * seaE, dN = direction * alongN + turn * seaN;
        const camera = { name: `w354-r25-${probe.name}`, lon, lat, h: under.paving + 1.65,
          yaw: Math.atan2(-dE, dN), pitch: -0.075, date, time, wait: 50, mode: 'fly',
          weather: 'clear_nortada', promenade: { way, eyeAbovePavingM: 1.65 } };
        if (checkPose(cameraWorld, camera).after.bad) continue;
        const sea = viewOfSea(probe, e, n, camera.h, camera.yaw);
        if (sea) {
          camera.promenade.seaWitness = sea;
          return camera;
        }
      }
    }
  }
}

if (import.meta.main) {
  const [output, cameraFile, filter] = process.argv.slice(2), cases = [], cameras = [];
  for (const site of walks) {
    if (filter && !site[0].includes(filter)) continue;
    const p = await makeWalkProbe(site), ways = auditWalk(p, site[5]);
    const wall = site[0] === 'cascais-estoril' ? auditCascaisWall(p) : undefined;
    cases.push({ name: site[0], zone: p.zone, tideM: tide, ways, wall });
    for (const way of ways) console.log(site[0], JSON.stringify(way));
    if (cameraFile) {
      let found;
      for (const id of site[5]) {
        found = cameraFor(p, id, site[4]);
        if (found) break;
      }
      if (!found) throw new Error(`No walking pose for ${p.name}`);
      cameras.push(found);
    }
    p.close();
  }
  if (output) writeFileSync(output, JSON.stringify(cases, null, 2) + '\n');
  if (cameraFile) writeFileSync(cameraFile, JSON.stringify(cameras, null, 2) + '\n');
}
