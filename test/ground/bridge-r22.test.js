import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { tileOf } from '../../shared/geo.js';
import { corridorRepairs } from '../../client/ground/bridge-abutment-r22-data.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { bridgeHit } from './bridge-contact-cameras.mjs';
import { sourceLines } from './bridge-abutment-plan.mjs';
import { pathLength } from './bridge-contact-inventory.mjs';
import { measureBridgeMeshes } from './bridge-contact-mesh.mjs';
import { readBridgeTile, screenBridges } from './bridge-contact-screen.mjs';
import { gradeStats, isRail, makeCorridorProbe } from './bridge-r22-evidence.mjs';
import audit from './bridge-abutment-r22-results.json' with { type: 'json' };
import views from '../../tools/qa/cameras/polish-w354-r22.json' with { type: 'json' };

const root = 'data/tiles-v10';
const requireBake = { skip: !existsSync(`${root}/manifest.json`) && 'The v10 bake is unavailable' };
const spans = corridorRepairs.filter(record => !record.approachProfile);

test('each visible bridge correction has a camera with an absolute altitude', () => {
  validateCameras(views);
  assert.deepEqual(views.map(view => view.name), spans.map(({ zone, id }) => `w354-r22-bridge-${zone}-${id}`));
  assert.ok(views.every(view => view.eye === undefined && view.h > view.target.h));
});

test('the 25 decisions and the ten service contracts cover disjoint cases', () => {
  assert.equal(audit.cases.length, 25);
  assert.equal(audit.railway.cases.length, 10);
  assert.equal(new Set([...audit.cases, ...audit.railway.cases].map(row => row.id)).size, 35);
  assert.ok(Math.abs(audit.railway.railheadLiftM - audit.railway.currentTrainSubmissionLiftM -
    audit.railway.targetPoseOffsetM) < 1e-9);
  for (const { id, terminals, paths, profiles } of audit.railway.cases) {
    assert.ok(!corridorRepairs.some(record => record.id === id));
    assert.equal(terminals.length, 2);
    assert.ok(paths.length && paths.every(p => p.terminalStations.every(t => t.offsetM < 0.05)));
    for (const { points } of profiles ?? []) for (let i = 1; i < points.length; i++) {
      const [x, y, z] = points[i - 1], [ex, ny, end] = points[i];
      assert.ok(Math.abs(end - z) / Math.hypot(ex - x, ny - y) < 0.046);
    }
  }
});

test('the modified bridge junctions agree with their continuations and preserve running surface clearance', requireBake, async t => {
  const source = sourceLines('data/features-v4');
  const ways = spans.map(({ zone, id, points }) => {
    const pts = source(zone, id, ...points[0]);
    assert.ok(pts?.length >= 2, `Source line for ${id}`);
    return { zone, id, pts, length: pathLength(pts) };
  });
  const screen = screenBridges({ ways }, root, () => {}, true);
  const rows = new Map(measureBridgeMeshes(screen, root).rows.map(row => [row.id, row]));
  const probe = makeCorridorProbe();
  assert.equal(rows.size, ways.length);
  for (const record of spans) {
    const row = rows.get(record.id);
    const caseRecord = audit.cases.find(item => item.id === record.id);
    assert.ok(row.step.m < 0.02 && row.sink.m < 0.05, String(row.id));
    assert.ok(row.mesh.tested > 0 && !row.mesh.unsupported && row.mesh.max.m < 0.3, String(row.id));
    const mounted = await probe(record, isRail(row.cls), { dense: true, currentSpan: true });
    assert.ok(mounted.rays > 20 && !mounted.missing && mounted.peakClearanceM > 4 &&
      mounted.terrainAboveM <= 0.02 && mounted.waterAboveM <= 0.02, JSON.stringify({ id: row.id, mounted }));
    for (const approach of corridorRepairs.filter(p => caseRecord.approaches.includes(p.id))) {
      const rays = await probe(approach, isRail(row.cls));
      assert.ok(!rays.missing && rays.terrainAboveM <= 0.02 && rays.waterAboveM <= 0.02,
        JSON.stringify({ id: approach.id, rays }));
    }
    for (const [e, n, h] of caseRecord.outerTies) {
      const tile = readBridgeTile(root, `${record.zone}/${tileOf(0, e, n).join('/')}`);
      const hits = [record.id, ...caseRecord.approaches].map(id => bridgeHit(tile, id, e, n)).filter(Boolean);
      assert.ok(hits.some(p => Math.hypot(p.e - e, p.n - n) < 0.015 && Math.abs(p.h - h) < 0.003));
    }
  }
  t.diagnostic(`${rows.size} connected spans with clear pavement in the client terrain payload.`);
});

test('the CREP link keeps the continuous Round 21 grade and its two fixed elevations', requireBake, () => {
  const scan = audit.crep;
  const line = sourceLines('data/features-v4')(0, scan.id, -26833.45, 173068.27);
  const screen = screenBridges({ ways: [{ zone: 0, id: scan.id, pts: line, length: pathLength(line) }] }, root, () => {}, true);
  assert.ok(screen.rows[0].step.m < 0.01);
  assert.deepEqual(gradeStats(screen.rows[0].tiles, scan.id), { baked: scan.baked, mounted: scan.mounted });
  assert.ok(scan.minimumMeanGradePct > 17 && scan.mounted < 18.1 && scan.additionalRunAt14PctM > 24);
});
