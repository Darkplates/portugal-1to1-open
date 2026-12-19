import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildBuildings } from '../../client/buildings/build.js';
import { heroShellBatch } from '../../client/buildings/hero-shell.js';
import { ARCH, ROOF, STYLE } from '../../shared/enums.js';
import { building, sizes } from './fixture.js';

const near = { detail: 2, streamedFacadeRelief: true, nearWindowReveals: true, wallClutter: false, infillPlan: [] };

// Two Pombaline blocks with hipped roofs sharing a party wall at x = 20.
function block() {
  const a = building({ id: 11, ring: Float32Array.of(0, 0, 20, 0, 20, 14, 0, 14), height: 18, roofHeight: 3.5,
    roofShape: ROOF.HIPPED, levels: 5, archetype: ARCH.POMBALINE_BLOCK, style: STYLE.LISBOA_BAIXA_CHIADO });
  const b = building({ id: 12, ring: Float32Array.of(20, 0, 34, 0, 34, 14, 20, 14), height: 14, roofHeight: 3,
    roofShape: ROOF.HIPPED, levels: 4, archetype: ARCH.POMBALINE_BLOCK, style: STYLE.LISBOA_BAIXA_CHIADO });
  return { level: 0, size: 512, buildings: [a, b] };
}

function build(options) {
  let report;
  const groups = buildBuildings(block(), { ...near, detailCenter: [12, -10], ...options, onWallTrim: r => { report = r; } });
  return { groups, report };
}

test('hero shell emits nothing unless the hero switch is on', () => {
  assert.equal(heroShellBatch({ ...near, quality: 'high' }, { level: 0 }), undefined);
  assert.equal(heroShellBatch({ ...near, quality: 'high', heroDetail: true }, { level: 1 }), undefined);
  assert.equal(heroShellBatch({ ...near, quality: 'medium', heroDetail: true }, { level: 0 }), undefined);
  for (const quality of ['high', 'ultra']) {
    assert.deepEqual(build({ quality, heroDetail: false }).groups, build({ quality }).groups, quality);
  }
});

test('Low and Medium are untouched by the hero switch', () => {
  for (const quality of ['low', 'medium']) {
    assert.deepEqual(build({ quality, heroDetail: true }).groups, build({ quality }).groups, quality);
  }
});

test('hero shell models cornices, courses, stonework, eaves and tiled roofs with fixtures', () => {
  const on = build({ quality: 'high', heroDetail: true });
  const off = build({ quality: 'high' });
  const { counts, roofs } = on.report;
  for (const key of ['cornice', 'eave', 'course', 'rustic', 'voussoir', 'plinth', 'corner']) {
    assert.ok(counts[key] > 0, `${key}: ${JSON.stringify(counts)}`);
  }
  assert.equal(roofs.roofs, 2);
  assert.ok(roofs.tiles > 5000 && roofs.caps > 50 && roofs.dormers > 0 && roofs.chimneys > 0, JSON.stringify(roofs));
  assert.ok(sizes(on.groups).triangles > sizes(off.groups).triangles + 100000);
  // No new material or draw batch.
  assert.deepEqual(on.groups.map(g => g.key), off.groups.map(g => g.key));
});

test('hero shell is deterministic, finite and keeps off the party wall', () => {
  const first = build({ quality: 'ultra', heroDetail: true });
  assert.deepEqual(build({ quality: 'ultra', heroDetail: true }).groups, first.groups);
  const off = build({ quality: 'ultra' });
  let checked = 0;
  for (const group of first.groups) {
    for (const value of group.positions) assert.ok(Number.isFinite(value));
    for (const value of group.normals) assert.ok(Number.isFinite(value));
    const before = off.groups.find(g => g.key === group.key)?.positions.length ?? 0;
    for (let i = before; i < group.positions.length; i += 3) {
      const x = group.positions[i], h = group.positions[i + 1], y = -group.positions[i + 2];
      checked++;
      // The shared wall carries no stonework or eave below the lower building's eave (31 m); its roof may meet it.
      assert.ok(!(Math.abs(x - 20) < .3 && y > .6 && y < 13.4 && h < 30.9), `vertex ${x},${y},${h} on the party wall`);
    }
  }
  assert.ok(checked > 100000);
});
