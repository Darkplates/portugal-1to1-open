import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { project, zoneForLonLat } from '../../../shared/geo.js';
import { decodeTile } from '../../../shared/tilecodec.js';
import { prepareSync } from '../../../shared/regional-data.js';
import { buildingColliders, inPolygon, sampleTerrain } from '../../engine/collision.js';
import { selectTiles, tileLeaves } from '../../engine/lod.js';
import { distanceToTileBounds, propDetail } from '../../engine/prop-lod.js';
import { localTimeToUtc, timeZoneFor } from '../../engine/solar.js';
import { COAST_MARGIN } from '../../ground/coast-source.js';
import { buildProps } from '../../props/build.js';
import { FURNITURE } from '../../props/furniture.js';
import { Mesh } from '../../props/mesh.js';
import { cullStreetFixtures } from '../../render/night-lighting.js';
import { streetRainLamps } from '../../sky/rain-streaks.js';
import { createCoastAtlas } from '../atlas.js';
import { build } from '../build.js';
import { marinaLightColumn, marinaLightFootprint, MAX_MARINA_LIGHTS } from '../marina-lights.js';
import { visualTide } from '../waves.js';
import { streaks } from './marina-probe.mjs';

const root = new URL('../../../', import.meta.url);
export const tilesAvailable = existsSync(new URL('data/tiles-v10/manifest.json', root));
const focal = 360 / Math.tan(67 * Math.PI / 360);
const bounds = new Map();
const lampName = model => model.replace(/^prop\./, '').replace(/@far$/, '');
const lensMask = { getAttribute: name => name === 'aLampGlass' };
const terrainGrid = 512;

function modelBounds(name) {
  if (!bounds.has(name)) {
    const mesh = new Mesh();
    FURNITURE[name](mesh, false);
    FURNITURE[name](mesh, true);
    const box = Array.from({ length: 3 }, (_, axis) => {
      const positions = mesh.positions.filter((_, i) => i % 3 === axis);
      return [Math.min(...positions), Math.max(...positions)];
    });
    bounds.set(name, box);
  }
  return bounds.get(name);
}

function instanceBounds(matrices, name) {
  const [x, y, z] = modelBounds(name);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < matrices.length; i += 16) {
    for (const a of x) for (const b of y) for (const c of z) {
      for (let axis = 0; axis < 3; axis++) {
        const value = matrices[i + axis] * a + matrices[i + 4 + axis] * b +
          matrices[i + 8 + axis] * c + matrices[i + 12 + axis];
        min[axis] = Math.min(min[axis], value);
        max[axis] = Math.max(max[axis], value);
      }
    }
  }
  return { distanceToPoint: ({ x, y, z }) => Math.hypot(
    ...[x, y, z].map((p, i) => Math.max(min[i] - p, p - max[i], 0))) };
}

/** Reproduce the tile adapter's merged-model bounds and Render's fixture cull. */
export function fixtureGroup(tile, instances, east, north, height) {
  const children = instances.filter(batch => ['lamp-wall', 'lamp-ornate', 'lamp-modern'].includes(lampName(batch.model)))
    .map(batch => {
      const name = lampName(batch.model);
      return { isInstancedMesh: true, instanceMatrix: { array: batch.matrices }, visible: true,
        userData: { meshKey: 'prop.' + name }, material: { visible: true }, layers: { mask: 1 },
        geometry: lensMask, boundingBox: instanceBounds(batch.matrices, name) };
    });
  const vector = (x, y, z) => ({ x, y, z, copy(other) { Object.assign(this, other); return this; } });
  const group = { visible: true, children, traverse: visit => children.forEach(visit),
    worldToLocal(eye) { eye.x -= tile.originX; eye.z += tile.originY; return eye; } };
  const view = { getWorldPosition: target => target.copy(vector(east, height, -north)) };
  cullStreetFixtures(new Map([[0, { group, fixtures: children }]]), view, 'high', vector(), vector());
  return group;
}

export function eyeMarinaSites() {
  const cameras = JSON.parse(readFileSync(new URL('tools/qa/cameras/wave29-W281.json', root), 'utf8'));
  return Object.fromEntries(cameras.slice(0, 2).map(camera => {
    const zone = zoneForLonLat(camera.lon, camera.lat);
    return [camera.name, { ...camera, zone, height: camera.h, marinaProbe: true, marinaEyeProbe: true, shoreLightProbe: true,
      preciseCoast: true, stormProbe: true, date: localTimeToUtc(camera.date, camera.time, timeZoneFor(zone)) }];
  }));
}

const aerialCounts = {
  'horta-marina-night': 24, 'angra-harbour-night': 17, 'funchal-harbour-night': 20,
  'ponta-delgada-harbour-night': 18, 'cascais-harbour-night': 9, 'lagos-marina-night': 14,
  'vilamoura-marina-night': 18, 'alcantara-dock-night': 17,
};

export function reportMarinaColumns(directory, sites) {
  for (const [id, site] of Object.entries(sites)) {
    const frame = variant => readFileSync(join(directory, `${id}-${variant}.bin.17.rgba`));
    const before = frame('before'), after = frame('after');
    let active = 0, peak = 0;
    for (let i = 0; i < after.length; i += 4) {
      peak = Math.max(peak, after[i]);
      if (after[i] >= 16) active++;
    }
    console.log(id, JSON.stringify({
      identical: before.equals(after), before: streaks(before).length, after: streaks(after).length,
      w254: aerialCounts[id], peak, active, strongest: streaks(after).slice(0, 5),
    }));
    if (!site.marinaEyeProbe && !before.equals(after)) throw new Error(id + ' changed the aerial lamp term');
    if (site.marinaEyeProbe && !(peak > 0 && peak <= 123)) throw new Error(id + ' column output is empty or overbright');
  }
}

function cameraFor(site) {
  const { h, yaw, pitch } = site;
  const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
  const basis = [cy, 0, -sy, 0, sy * sp, cp, cy * sp, 0, sy * cp, -sp, cy * cp, 0];
  return { position: { x: 0, y: h, z: 0 }, matrixWorld: { elements: basis },
    projectionMatrix: { elements: [focal / 640, 0, 0, 0, 0, focal / 360] } };
}

function pixel(e, h, s, camera) {
  const m = camera.matrixWorld.elements, y = h - camera.position.y;
  const z = -(e * m[8] + y * m[9] + s * m[10]);
  return [640 + focal * (e * m[0] + y * m[1] + s * m[2]) / z,
    360 - focal * (e * m[4] + y * m[5] + s * m[6]) / z, z];
}

class Texture {
  addLayerUpdate() {}
}
const atlasTypes = { DataTexture: Texture, DataArrayTexture: Texture, Vector2: class { set() {} } };

export function auditMarinaEye(site) {
  const { zone, h } = site;
  const [e, n] = project(zone, site.lon, site.lat), s = -n;
  const tide = visualTide(new Date(site.date)), camera = cameraFor(site);
  const atlas = createCoastAtlas(atlasTypes);
  const tiles = new Map(), lamps = [];
  for (const node of tileLeaves(selectTiles(zone, e, n, 'high'))) {
    const path = new URL('data/tiles-v10/' + node.key + '.bin.gz', root);
    if (node.level > 0) continue;
    if (!existsSync(path)) {
      atlas.set(node.key, { ...node, sea: true });
      continue;
    }
    const tile = decodeTile(gunzipSync(readFileSync(path)));
    const { originX, originY, size } = tile;
    prepareSync('coast', tile.zone, {
      minX: originX - COAST_MARGIN, minY: originY - COAST_MARGIN,
      maxX: originX + size + COAST_MARGIN, maxY: originY + size + COAST_MARGIN,
    });
    atlas.set(node.key, { ...tile, plugins: { ocean: build(tile).data } });
    tiles.set(node.key, { ...tile, colliders: buildingColliders(tile) });
    const instances = buildProps(tile, { detail: 1, yards: false, quality: 'high' }).instances;
    const group = fixtureGroup(tile, instances, e, n, h);
    const lod = propDetail('high', distanceToTileBounds(e, n, tile)).far ? 'far' : 'near';
    for (const object of group.children) {
      const { array: matrices } = object.instanceMatrix;
      const [batch] = instances.filter(instance => instance.matrices === matrices);
      for (const lamp of streetRainLamps([batch], originX, originY)) {
        if (lamp.h > -2 && lamp.h < 21) lamps.push({ ...lamp, lod, tile: node.key,
          model: lampName(batch.model), fixtureDrawn: object.visible });
      }
    }
  }
  atlas.update(zone, e, n);

  const wet = (east, south) => {
    const field = atlas.sample(east, -south, false);
    return field.wet && field.shelter > 0;
  };
  // Baked terrain and extrusion proxy for the browser's scene ray tests.
  function obstruction(a, b) {
    const distance = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const samples = Math.ceil(distance / 0.6);
    for (let i = 1; i < samples; i++) {
      const t = i / samples, [east, y, south] = a.map((v, j) => v + (b[j] - v) * t);
      const tile = tiles.get(`${zone}/0/${Math.floor(east / terrainGrid)}/${Math.floor(-south / terrainGrid)}`);
      if (!tile) continue;
      const x = east - tile.originX, n = -south - tile.originY;
      if (!atlas.sample(east, -south, false).wet && sampleTerrain(tile.terrain, tile.size, x, n) > y + 0.04) {
        return 'terrain';
      }
      if (tile.colliders.some(b => y > b.baseZ && y < b.topZ &&
        x >= b.bounds.minX && x <= b.bounds.maxX && n >= b.bounds.minY && n <= b.bounds.maxY &&
        inPolygon(b.ring, b.holes, x, n))) return 'building';
    }
    return null;
  }

  const before = [], after = [];
  for (const lamp of lamps) {
    const f = marinaLightFootprint(lamp, e, s, h, tide);
    if (!f) continue;
    const mirror = pixel(f.e - e, tide, f.s - s, camera);
    const lens = pixel(lamp.e - e, lamp.h, lamp.s - s, camera);
    const right = pixel(f.e - e - f.z * f.width, tide, f.s - s + f.x * f.width, camera);
    const left = pixel(f.e - e + f.z * f.width, tide, f.s - s - f.x * f.width, camera);
    const sight = mirror[2] > 0.1 && Math.abs(mirror[0] - 640) <= 640 + 48 * focal / mirror[2] &&
      Math.abs(mirror[1] - 360) <= 360 + 48 * focal / mirror[2];
    const middle = wet(f.e, f.s);
    const inset = f.length * 0.55;
    const admittedBefore = sight && (middle ||
      wet(f.e - f.x * inset, f.s - f.z * inset) || wet(f.e + f.x * inset, f.s + f.z * inset));
    const column = marinaLightColumn(lamp, f, e, s, h, tide, camera, 10.5);
    if (!admittedBefore && !(column && middle && lamp.fixtureDrawn)) continue;
    const eye = [e, h, s], source = [lamp.e, lamp.h, lamp.s], point = [f.e, tide, f.s];
    const direct = obstruction(eye, source);
    const mirrorSight = obstruction(eye, point), incident = obstruction(source, point);
    const sample = { lamp, f, lens, mirror, legacyWidth: Math.abs(right[0] - left[0]), middle,
      direct, mirrorSight, incident, column, width: column && 2 * column.width * focal,
      height: column && 2 * column.halfHeight * focal,
      peak: column && column.peak };
    if (admittedBefore) before.push(sample);
    if (column && middle && lamp.fixtureDrawn && !direct && !mirrorSight && !incident) after.push(sample);
  }
  const nearest = rows => rows.sort((a, b) => a.f.range - b.f.range || a.f.e - b.f.e || a.f.s - b.f.s)
    .slice(0, MAX_MARINA_LIGHTS);
  return { e, s, tide, before: nearest(before), after: nearest(after) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const [site, camera] of Object.entries(eyeMarinaSites())) {
    const result = auditMarinaEye(camera);
    console.log(site, 'tide', result.tide, 'legacy', result.before.length, 'columns', result.after.length);
    console.table(result.before.map(({ lamp, f, lens, mirror, legacyWidth, direct, mirrorSight, incident, middle }) => ({
      e: lamp.e.toFixed(2), n: (-lamp.s).toFixed(2), h: lamp.h.toFixed(2), model: lamp.model,
      range: f.range.toFixed(1), width: f.width.toFixed(2), length: f.length.toFixed(1),
      lens: lens.slice(0, 2).map(Math.round).join(', '), mirror: mirror.slice(0, 2).map(Math.round).join(', '),
      pixels: legacyWidth.toFixed(1), lod: lamp.lod, drawn: lamp.fixtureDrawn, middle, direct, mirrorSight, incident,
    })));
    console.table(result.after.map(({ lamp, width, height, peak, mirror }) => ({
      e: lamp.e.toFixed(2), n: (-lamp.s).toFixed(2), width: width.toFixed(2), height: height.toFixed(2),
      peak: peak.toFixed(3), mirror: mirror.slice(0, 2).map(Math.round).join(', '),
    })));
  }
}
