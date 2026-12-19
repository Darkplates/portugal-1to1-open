import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { project } from '../../shared/geo.js';
import { bridgeForLandmark, bridgeStation } from '../../client/landmarks/bridge-decks.js';
import { bridgeTrafficProfile } from '../../client/landmarks/bridge-line-profile.js';
import * as norte from '../../client/landmarks/norte/index.js';
import { build as buildNorte } from '../../client/landmarks/norte/build.js';
import { createCorridorMask, isCorridorSurface } from '../../client/landmarks/norte/w286-corridors.js';
import * as sul from '../../client/landmarks/sul/index.js';
import { profiledBridgeRoad } from '../../client/ground/bridge-roads.js';
import { ROAD_LIFT } from '../../client/ground/roads.js';
import { roadWidth } from '../../client/ground/styles.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { encodePng } from '../../tools/qa/png.mjs';
import { measureBridgeMeshes, bridgeRays } from '../ground/bridge-contact-mesh.mjs';
import { readBridgeTile, screenBridges } from '../ground/bridge-contact-screen.mjs';
import { auditLandmarkMeshes } from '../ground/bridge-contact-landmarks.mjs';
import { makeCoastalReader, renderCoastalView } from '../ground/coastal-visibility.mjs';
import { adapter, meshStats, partsFor } from './elevations.mjs';

const tiles = 'data/tiles-v10';
// Slim extract of the W354 inventory to select v10 tiles. Contributors'
// OpenStreetMap way geometries, ODbL. Elevations come from the v10 fragments.
const inventory = new URL('./bridge-contact-r26-ways.json', import.meta.url);
const cameraFile = 'tools/qa/cameras/polish-w341-r26.json';
export const caseIds = new Map([
  [34509032, 'barragem-do-pocinho'], [447493944, 'barragem-de-crestuma-lever'],
  [813680468, 'ponte-516-arouca'], [127631419, 'barragem-da-regua'],
  [37614814, 'ponte-eiffel-viana'], [421326648, 'ponte-eiffel-viana'],
  [150016241, 'ponte-sao-goncalo'], [171894084, 'ponte-antiga-de-tavira'],
  [183404427, 'barragem-da-canicada'], [1346335316, 'ponte-rodoviaria-da-regua'],
  [93750325, 'ponte-metalica-da-regua'],
]);

const rail = 421326648;
const arouca = 813680468;
const registeredNorteTiers = new Set([
  'barragem-do-pocinho', 'barragem-de-crestuma-lever', 'barragem-da-regua',
  'barragem-da-canicada', 'ponte-516-arouca',
]);
const THREE = { ...adapter, InstancedBufferGeometry: adapter.BufferGeometry,
  InstancedBufferAttribute: adapter.Float32BufferAttribute,
  ShaderMaterial: class { constructor(options) { Object.assign(this, options); } dispose() {} } };

export function selectedScreen() {
  const selected = JSON.parse(readFileSync(inventory, 'utf8'));
  // The W354 inventory excludes this active rail OSM way. The model's
  // surveyed axis intersects the same two tiles as its v10 fragments.
  const { axis: { e, n, de, dn }, range } = bridgeTrafficProfile(0, rail);
  const pts = range.map(x => [e + x * de, n + x * dn]);
  selected.push({ zone: 0, id: rail, name: 'Ponte Eiffel', railway: 'rail', pts, length: range[1] - range[0] });
  const scan = screenBridges({ ways: selected }, tiles, () => {}, true);
  assert.equal(scan.rows.length, caseIds.size);
  return scan;
}

function mountedModel(id, tier) {
  const api = id === 'ponte-antiga-de-tavira' ? sul : norte;
  const record = api.LANDMARKS.find(record => record.id === id);
  const [e, n] = project(0, record.lon, record.lat);
  const root = api.createLandmark(id, { THREE, settings: { quality: 'high' },
    uniforms: { uNight: { value: 0 } }, groundZ: 0 }, api === sul || registeredNorteTiers.has(id) ? tier : undefined);
  root.rotation.y = -record.rotationDeg * Math.PI / 180;
  return { e, n, root, dispose: () => api.disposeLandmark(root) };
}

function upwardTriangles(root) {
  const points = [];
  for (const { triangles } of partsFor(root)) for (const [a, b, c] of triangles ?? []) {
    if ((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) > 1e-6) points.push(...a, ...b, ...c);
  }
  return { key: 'gnd.asphalt', positions: Float32Array.from(points),
    indices: Uint32Array.from({ length: points.length / 3 }, (_, i) => i) };
}

export function mountedContacts(row, tier = 0, useBaked = false) {
  const id = caseIds.get(row.id);
  const model = mountedModel(id, tier);
  const active = bridgeTrafficProfile(0, row.id);
  const probes = [];
  for (const key of row.tiles) {
    const tile = readBridgeTile(tiles, key);
    for (const source of tile.roads.filter(road => road.id === row.id)) {
      const { pts, z } = useBaked ? source : row.id === arouca
        ? buildNorte(tile).data.decks.find(deck => deck.pts === source.pts)
        : profiledBridgeRoad(tile, source)?.road ?? source;
      const lift = row.id === rail || !useBaked && row.id === arouca ? 0 : ROAD_LIFT;
      const half = row.id === rail ? .835 : roadWidth(source, 'road') * .29;
      for (let i = 1; i < z.length; i++) {
        const de = pts[2 * i] - pts[2 * i - 2], dn = pts[2 * i + 1] - pts[2 * i - 1];
        const dist = Math.hypot(de, dn);
        if (dist < .02) continue;
        const count = Math.ceil(dist / 4);
        for (let j = 0; j < count; j++) {
          const t = (j + .5) / count;
          const e = tile.originX + pts[2 * i - 2] + t * de;
          const n = tile.originY + pts[2 * i - 1] + t * dn;
          if (active) {
            const station = bridgeStation(active.axis, e, n);
            if (station < active.range[0] || station > active.range[1]) continue;
          }
          const expected = z[i - 1] + (z[i] - z[i - 1]) * t + lift;
          for (const offset of [-half, 0, half]) {
            probes.push({ x: e - model.e - dn / dist * offset, y: n - model.n + de / dist * offset,
              offset, expected, rail: false });
          }
        }
      }
    }
  }
  const mesh = upwardTriangles(model.root), cost = meshStats(model.root);
  bridgeRays([mesh], probes, 32);
  model.dispose();
  const center = probes.filter(probe => probe.offset === 0);
  const summarize = samples => ({
    probes: samples.length,
    missing: samples.filter(probe => !Number.isFinite(probe.error) || probe.error > 2).length,
    max: Math.max(0, ...samples.filter(probe => Number.isFinite(probe.error)).map(probe => probe.error)),
    surface: [Math.min(...samples.map(probe => probe.expected)), Math.max(...samples.map(probe => probe.expected))],
  });
  return { center: summarize(center), full: summarize(probes), cost };
}

function report() {
  const scan = selectedScreen();
  const { rows } = measureBridgeMeshes(scan, tiles);
  const legacyModelAudit = auditLandmarkMeshes(scan, tiles);
  for (const row of scan.rows) {
    const { id, step, spike, sink } = row;
    const physical = rows.find(candidate => candidate.id === id)?.mesh;
    const legacy = legacyModelAudit.find(candidate => candidate.id === id);
    const mounted = [0, 1, 2].map(tier => mountedContacts(row, tier));
    console.log(JSON.stringify({ id, site: caseIds.get(id), step: step.m, spike: spike.m, sink: sink.m,
      ground: physical && { probes: physical.tested, missing: physical.unsupported, max: physical.max.m },
      legacy: legacy && { probes: legacy.samples, missing: legacy.uncovered, max: legacy.max.m, datum: legacy.datum.m },
      baked: mountedContacts(row, 0, true), mounted }));
  }
}

async function proofs() {
  const poses = validateCameras(JSON.parse(readFileSync(cameraFile)), { complete: true });
  const out = 'test/landmarks/r26/';
  mkdirSync(out, { recursive: true });
  const ids = [...new Set(caseIds.values())];
  for (const pose of poses) {
    const id = ids.find(candidate => pose.name.startsWith(candidate + '-'));
    const [e, n] = project(0, pose.lon, pose.lat);
    const model = mountedModel(id, 0);
    model.root.position.set(model.e - e, 0, n - model.n);
    const meshes = partsFor(model.root).map(({ color, triangles }) => ({
      key: 'bld.bridge', proofOwner: id, proofColour: color,
      positions: Float32Array.from((triangles ?? []).flat(2)),
    }));
    model.dispose();
    const mask = bridgeForLandmark(id)?.attribute;
    const overlay = { payload: { originX: e, originY: n, size: 512, plugins: {} }, meshes };
    const readTile = makeCoastalReader();
    async function read(...coordinates) {
      const entry = await readTile(...coordinates);
      if (id !== 'ponte-516-arouca') return entry;
      const corridors = entry.payload.plugins?.['landmarks-norte']?.corridors;
      if (!corridors?.length) return entry;
      const cut = createCorridorMask(corridors);
      return { ...entry, meshes: entry.meshes.map(mesh => !mesh.indices || !isCorridorSurface(mesh.key) ? mesh : {
        ...mesh, indices: cut(mesh.key, mesh.positions, mesh.indices, undefined, mesh.attrs?.aGroundStyle?.array),
      }) };
    }
    const options = { width: 640, height: 360, overlays: [overlay], hideMesh: mesh => Boolean(mask && mesh.attrs?.[mask]) };
    const image = await renderCoastalView(pose, read, options);
    const hidden = await renderCoastalView(pose, read, { ...options, overlays: [] });
    let visible = 0;
    for (let i = 0; i < image.rgba.length; i += 4) {
      if ([0, 1, 2].some(k => Math.abs(image.rgba[i + k] - hidden.rgba[i + k]) >= 5)) visible++;
    }
    assert.ok(visible >= 120, pose.name + ': ' + visible + ' visible target pixels');
    writeFileSync(out + pose.name + '.png', encodePng(image));
    console.log(pose.name, visible, 'visible model pixels');
  }
}

if (import.meta.main) {
  if (process.argv.includes('--proofs')) await proofs();
  else report();
}
