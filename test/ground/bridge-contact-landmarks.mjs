import { readFileSync, writeFileSync } from 'node:fs';
import { project } from '../../shared/geo.js';
import { bridgeDeckHeight, bridgeForLine, bridgeStation } from '../../client/landmarks/bridge-decks.js';
import { bridgeTrafficProfile } from '../../client/landmarks/bridge-line-profile.js';
import * as nation from '../../client/landmarks/models.js';
import { LANDMARKS } from '../../client/landmarks/registry.js';
import * as norte from '../../client/landmarks/norte/index.js';
import * as centro from '../../client/landmarks/centro/index.js';
import * as sul from '../../client/landmarks/sul/index.js';
import * as ilhas from '../../client/landmarks/ilhas/index.js';
import { PLACEMENTS as NORTE } from '../../client/landmarks/norte/placements.js';
import { W274_PLANS } from '../../client/landmarks/norte/w274-plans.js';
import { waterfrontDecks } from '../../client/ground/decks.js';
import { profiledBridgeRoad } from '../../client/ground/bridge-roads.js';
import { ROAD_LIFT } from '../../client/ground/roads.js';
import { roadKind } from '../../client/ground/styles.js';
import { adapter, partsFor } from '../landmarks/elevations.mjs';
import { bridgeRays } from './bridge-contact-mesh.mjs';
import { readBridgeTile } from './bridge-contact-screen.mjs';

const THREE = { ...adapter, InstancedBufferGeometry: adapter.BufferGeometry,
  InstancedBufferAttribute: adapter.Float32BufferAttribute,
  ShaderMaterial: class { constructor(options) { Object.assign(this, options); } dispose() {} } };
const sites = new Map(), aliases = new Map();
for (const api of [{ ...nation, LANDMARKS }, norte, centro, sul, ilhas]) {
  for (const record of api.LANDMARKS) {
    sites.set(record.id, { api, record });
    if (/^ponte[-s]|^viaduto|^barragem/.test(record.id)) for (const id of record.osmIds ?? []) aliases.set(id, record.id);
  }
}
for (const [id, plan] of Object.entries(W274_PLANS)) for (const way of plan.road ?? []) aliases.set(way, id);

function modelFor(zone, id) {
  const { api, record } = sites.get(id) ?? {};
  if (!api) return;
  const placement = W274_PLANS[id] ?? NORTE[id] ?? record;
  const [e, n] = project(zone, placement.lon, placement.lat);
  const groundZ = placement.datumM ?? placement.groundM ?? 0;
  const context = { THREE, settings: { quality: 'high' }, uniforms: { uNight: { value: 0 } }, groundZ };
  const root = api.createLandmark(id, context);
  root.rotation.y = -placement.rotationDeg * Math.PI / 180;
  root.position.set(0, groundZ, 0);
  const points = [];
  for (const { triangles } of partsFor(root)) for (const [a, b, c] of triangles ?? []) {
    const determinant = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    if (determinant > 1e-6) points.push(...a, ...b, ...c);
  }
  api.disposeLandmark?.(root);
  const mesh = { key: 'gnd.asphalt', positions: Float32Array.from(points),
    indices: Uint32Array.from({ length: points.length / 3 }, (_, i) => i) };
  return { e, n, mesh };
}

function modelDatum(profile, legacy, e, n) {
  const value = profile ?? legacy;
  if (value?.height !== undefined) return value.height;
  if (value?.profile && value.axis) return bridgeDeckHeight(value.profile, bridgeStation(value.axis, e, n));
}

export function auditLandmarkMeshes(screen, tiles, log = () => {}) {
  const models = new Map(), rows = [];
  for (const raw of screen.rows) {
    const { id, zone, lengthOnDisk } = raw;
    const old = bridgeForLine(zone, id), active = bridgeTrafficProfile(zone, id);
    const landmark = old?.bridge.landmark ?? aliases.get(id);
    if (!landmark || lengthOnDisk <= 60) continue;
    if (!models.has(landmark)) {
      try { models.set(landmark, modelFor(zone, landmark)); }
      catch (error) { models.set(landmark, { error: error.message }); }
    }
    const model = models.get(landmark);
    const stats = { id, zone, landmark, modelSurface: old?.modelSurface ?? !old,
      triangles: (model?.mesh?.indices.length ?? 0) / 3, samples: 0, uncovered: 0, max: { m: 0 },
      datum: { m: 0 }, error: model?.error };
    rows.push(stats);
    if (!model?.mesh) continue;
    const range = active?.range ?? old?.range ?? old?.boarding;
    const axis = active?.axis ?? old?.axis;
    const probes = [];
    for (const key of raw.tiles) {
      const tile = readBridgeTile(tiles, key);
      for (const source of tile.roads.filter(road => road.id === id)) {
        const road = waterfrontDecks(tile).roads.get(source) ?? profiledBridgeRoad(tile, source)?.road ?? source;
        const lift = roadKind(road) === 'rail' ? 0.175 : ROAD_LIFT;
        const { pts, z } = road;
        for (let i = 1; i < z.length; i++) {
          const e = tile.originX + (pts[2 * i - 2] + pts[2 * i]) * 0.5;
          const n = tile.originY + (pts[2 * i - 1] + pts[2 * i + 1]) * 0.5;
          if (range && axis) {
            const s = bridgeStation(axis, e, n);
            if (s < range[0] || s > range[1]) continue;
          }
          const contact = (z[i - 1] + z[i]) * 0.5 + lift;
          const expected = modelDatum(active, old, e, n) ?? W274_PLANS[landmark]?.crest ?? contact;
          probes.push({ x: e - model.e, y: n - model.n, rail: false, contact, expected, e, n, key, lift });
        }
      }
    }
    bridgeRays([model.mesh], probes, 15);
    for (const { e, n, contact, expected, h, key, lift } of probes) {
      stats.samples++;
      if (Number.isFinite(h)) {
        const m = Math.abs(contact - h);
        if (m > stats.max.m) stats.max = { m, e, n, key, h, contact };
      } else stats.uncovered++;
      if (expected !== contact) {
        const m = Math.abs(contact - expected - (stats.modelSurface ? 0 : lift));
        if (m > stats.datum.m) stats.datum = { m, e, n, key, expected, contact };
      }
    }
    log(stats);
  }
  return rows;
}

if (import.meta.main) {
  const [input, output, root = 'data/tiles-v10'] = process.argv.slice(2);
  const screen = JSON.parse(readFileSync(input, 'utf8'));
  const rows = auditLandmarkMeshes(screen, root, row => console.log(JSON.stringify(row)));
  writeFileSync(output, JSON.stringify(rows, null, 2));
}
