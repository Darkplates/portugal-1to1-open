import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { AREA, LC, ZONE } from '../../shared/enums.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { buildTerrain, terrainSampler } from '../../client/ground/terrain.js';
import { buildCliffPatch } from '../../client/landscape/cliffs.js';
import { build } from '../../client/landscape/build.js';
import { readCliffTiles } from '../../client/landscape/lithology-audit.mjs';
import { volcanicCoverMask } from '../../client/landscape/volcanic-cover.js';
import { auditThree, describeProgram, materialAPIs, programAudit } from '../../client/render/program-audit.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { coverAt, marineScars, upAtGrade, volcanicWeights } from './volcanic-reference.js';

test('Fogo steep lake fringe has no dark basalt island on unclassified cells', t => {
  const tile = readCliffTiles(8, 37.7618, -25.4856, 0).find(tile => tile.x === -15 && tile.y === 45);
  if (!tile) return t.skip('The v8 Lagoa do Fogo fixture is unavailable');
  assert.ok(!tile.landcover.cls.includes(LC.ROCK));
  assert.ok(tile.areas.every(area => area.cls !== AREA.ROCK));
  assert.equal(buildCliffPatch(buildTerrain(tile).meshes[0], tile), undefined);
  const mask = volcanicCoverMask(tile.landcover, tile), sample = terrainSampler(tile);
  const gradient = [];
  const basaltAt = (x, y, legacy = false) => {
    const height = sample(x, y, gradient), up = upAtGrade(Math.hypot(...gradient));
    return volcanicWeights(up, height, up, coverAt(mask, tile, x, y), { legacy }).basalt;
  };
  let maxBefore = 0, maxAfter = 0, heavyBefore = 0, heavyAfter = 0, edgeBefore = 0, edgeAfter = 0;
  for (let y = 438; y <= 477; y += 0.5) for (let x = 95; x <= 127; x += 0.5) {
    const before = basaltAt(x, y, true), after = basaltAt(x, y);
    maxBefore = Math.max(maxBefore, before);
    maxAfter = Math.max(maxAfter, after);
    heavyBefore += Number(before > 0.5);
    heavyAfter += Number(after > 0.5);
    edgeBefore = Math.max(edgeBefore, Math.abs(basaltAt(x + 0.5, y, true) - before),
      Math.abs(basaltAt(x, y + 0.5, true) - before));
    edgeAfter = Math.max(edgeAfter, Math.abs(basaltAt(x + 0.5, y) - after),
      Math.abs(basaltAt(x, y + 0.5) - after));
  }
  t.diagnostic(`Peak basalt ${maxBefore.toFixed(3)} → ${maxAfter.toFixed(3)}, mostly basalt ${heavyBefore} → ${heavyAfter}; maximum adjacent 0.5 m change ${edgeBefore.toFixed(3)} → ${edgeAfter.toFixed(3)}`);
  assert.ok(heavyBefore > 150 && heavyAfter === 0);
  assert.ok(maxAfter < 0.35 && edgeAfter < Math.min(edgeBefore * 0.6, 0.15));
});

test('north Madeira gains intermittent basalt on steep sea cliffs at L0 and L1', t => {
  for (const level of [0, 1]) {
    const tiles = readCliffTiles(8, 32.819, -17.112, level);
    if (!tiles.length) return t.skip(`The v8 north Madeira L${level} fixture is unavailable`);
    let total = 0, before = 0, after = 0, newBands = 0, coastWeight = 0;
    for (const tile of tiles) {
      const mask = volcanicCoverMask(tile.landcover, tile), sample = terrainSampler(tile), gradient = [];
      const { n, cls } = tile.landcover;
      if (level === 1) assert.deepEqual(build(tile).data?.volcanicCover, mask);
      for (let i = 0; i < cls.length; i++) {
        const x = (i % n + 0.5) * tile.size / n, y = (Math.floor(i / n) + 0.5) * tile.size / n;
        const h = sample(x, y, gradient), grade = Math.hypot(...gradient), up = upAtGrade(grade);
        if (h < 12 || h > 475 || grade < 1.22) continue;
        const cover = coverAt(mask, tile, x, y);
        if (cover[3] > 0.80 || cover[2] > 0.10 || cover[0] < 0.55) continue;
        const legacy = volcanicWeights(up, h, up, cover, { legacy: true }).basalt;
        const next = volcanicWeights(up, h, up, cover, { marine: true, scars: marineScars(tile, x, y, h) }).basalt;
        total++;
        before += Number(legacy >= 0.5);
        after += Number(next >= 0.5);
        newBands += Number(next - legacy >= 0.12);
        coastWeight += Math.max(0, next - legacy);
      }
    }
    t.diagnostic(`L${level}: ${total} near-shore steep vegetated samples, ${before} → ${after} mostly basalt, ${newBands} gain ≥0.12, shoreline mean gain ${(coastWeight / total).toFixed(3)}`);
    assert.ok(total > 30 && after > 0 && after < total && newBands > total * 0.07);
  }
});

test('granite and both volcanic shore paths retain one audited terrain program', async () => {
  const apis = await materialAPIs();
  const audit = programAudit(apis), ctx = { THREE: auditThree };
  const land = apis.landscape.createLandscapeMaterial(ctx, { value: 2 });
  const baseline = describeProgram(apis.ground.createTerrainMaterial(ctx, {})).signature;
  for (const [zone, originX, originY, lc] of [
    [ZONE.MAINLAND, 86528, 41472, LC.ROCK], [ZONE.MADEIRA, -29000, -4000, LC.GRASS],
    [ZONE.AZORES_E, -7680, 23040, LC.SCRUB],
  ]) {
    const tile = emptyTile(zone, 0, 0, 0);
    Object.assign(tile, { originX, originY });
    tile.landcover.cls.fill(lc);
    const data = build(tile).data;
    const material = apis.ground.createTerrainMaterial(ctx, {});
    const release = land.apply(material, data);
    const cover = { texture: {}, side: 64 };
    if (zone !== ZONE.MAINLAND) apis.volcanic.applyVolcanicTerrainFinish(material, tile, cover);
    const { signature, shader } = describeProgram(material);
    assert.equal(signature, baseline);
    assert.equal(shader.uniforms.lsGraniteSide.value, zone === ZONE.MAINLAND ? 64 : 0);
    assert.equal(shader.uniforms.lsVolcanicMarine.value, Number(zone === ZONE.MADEIRA));
    const payload = { ...tile, bitmap: {}, plugins: { ocean: { marine: zone === ZONE.MADEIRA } },
      meshes: [{ key: 'gnd.terrain' }] };
    audit.tile(payload, 'base');
    audit.tile(payload, 'full', data, cover);
    release();
    assert.equal(shader.uniforms.lsGraniteSide.value, 0);
    assert.equal(shader.uniforms.lsGraniteCover.value, null);
  }
  assert.equal(audit.summary()['gnd.terrain'].count, 1);
});

test('W151 replay preserves four national poses and places the close camera at eye height', t => {
  const url = name => new URL(`../../tools/qa/cameras/${name}.json`, import.meta.url);
  const shots = validateCameras(JSON.parse(readFileSync(url('wave23-W151'), 'utf8')), { complete: true });
  const national = JSON.parse(readFileSync(url('tour-national'), 'utf8'));
  assert.equal(shots.length, 6);
  for (const shot of shots.slice(0, 5).filter(shot => shot.name !== 'monsanto-tors-eye')) {
    const { weather, ...pose } = shot;
    assert.deepEqual(pose, national.find(camera => camera.name === shot.name));
  }
  const { lat, lon, h } = shots.find(pose => pose.name === 'monsanto-tors-eye');
  const zone = zoneForLonLat(lon, lat), [e, n] = project(zone, lon, lat), [x, y] = tileOf(0, e, n);
  const tile = readCliffTiles(8, lat, lon, 0).find(tile => tile.x === x && tile.y === y);
  if (!tile) return t.skip('The v8 Monsanto eye-height fixture is unavailable');
  const clearance = h - terrainSampler(tile)(e - tile.originX, n - tile.originY);
  assert.ok(Math.abs(clearance - 1.75) < 0.05);
});
