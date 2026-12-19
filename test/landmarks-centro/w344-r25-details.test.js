import assert from 'node:assert/strict';
import test from 'node:test';
import { createLandmark, disposeLandmark } from '../../client/landmarks/centro/index.js';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';

const ctx = { THREE, settings: { quality: 'high' } };

function closeTo(parts, finish, [x, y, z], tolerance = .002) {
  return parts.some(part => part.material === finish && part.points.some(([u, v, w]) =>
    Math.hypot(u-x, v-y, w-z) < tolerance));
}

function read(model) {
  const surfaces = partsFor(model);
  let draws = 0;
  model.traverseVisible(mesh => { if (mesh.isMesh && mesh.geometry.attributes.position.count) draws++; });
  return { surfaces, draws, triangles: surfaces.reduce((sum, part) => sum + part.triangles.length, 0) };
}

function detailLevels(id, baseline, allowance, check) {
  test(`${id} restores its visible detail within the Round 25 budget`, t => {
    const levels = [];
    for (const tier of [0,1,2]) {
      const model = createLandmark(id, ctx, tier);
      try { levels.push(read(model)); }
      finally { disposeLandmark(model); }
    }
    for (const [tier, level] of levels.entries()) {
      assert.ok(level.triangles <= baseline[tier][0] + allowance[tier][0], `tier ${tier}: too many triangles`);
      assert.ok(level.draws <= baseline[tier][1] + allowance[tier][1], `tier ${tier}: too many draws`);
    }
    t.diagnostic(levels.map(({triangles,draws}, tier) => {
      const [oldTriangles,oldDraws] = baseline[tier];
      return `${triangles}/${draws} (${triangles-oldTriangles}/${draws-oldDraws} vs R24)`;
    }).join(', '));
    check(levels.map(level => level.surfaces));
  });
}

detailLevels('castelo-de-belmonte', [[3124,9],[2920,7],[2484,5]], [[440,1],[440,1],[230,0]], levels => {
  const pale = 'landmark.sandstone', west = -22.92, sill = -.24;
  for (const level of levels) {
    assert.ok(closeTo(level,pale,[west,sill+3.55,5.27-1.92],.025), 'The common projecting sill survives distance');
    for (const centre of [4.44,6.10]) {
      assert.ok(closeTo(level,pale,[west,sill+6.45,centre],.04), 'Each trefoil has a high central cusp');
      assert.ok(closeTo(level,pale,[west,sill+5.62+.49*.83,centre+.35*1.38],.035), 'The projected side lobe is present');
    }
  }
  const jamb = [-22.92,3.29,-4.025];
  assert.ok(closeTo(levels[0],pale,jamb,.04));
  assert.ok(closeTo(levels[1],pale,jamb,.04));
  assert.ok(!closeTo(levels[2],pale,jamb,.04), 'Secondary surrounds cull beyond the approach');
});

detailLevels('fortaleza-de-almeida', [[6693,7],[6597,6],[6405,5]], [[430,1],[430,1],[70,0]], levels => {
  // Points on the front of the two guardhouse wings at Santo António.
  // Use the projected faces also aimed at by the existing entrance camera.
  const visible = [[-5.8,2.1,6.73],[-9.34,2.12,4.0],[-13.55,2.12,.73],
    [9.92,1.98,10.92],[13.53,2.04,10.99],[17.27,2.04,11.06]];
  for (const [x,y,z] of visible) {
    const lintel=[x,y+1.6,z];
    assert.ok(closeTo(levels[0],'landmark.dark',lintel,.65), `near embrasure at ${x}, ${z}`);
    assert.ok(closeTo(levels[1],'landmark.dark',lintel,.65), `approach embrasure at ${x}, ${z}`);
    assert.ok(!closeTo(levels[2],'landmark.dark',lintel,.65), 'Subpixel gate details cull for the aerial');
  }
});

detailLevels('se-da-guarda', [[10151,12],[6835,9],[4237,6]], [[750,0],[750,0],[750,0]], levels => {
  for (const level of levels) {
    const trim='landmark.sandstone', granite='landmark.granite';
    for (const x of [-2.135,3.625]) {
      assert.ok(closeTo(level,trim,[x,20.84,25.635],.02),'Square-facing pinnacles retain their tips');
      assert.ok(closeTo(level,granite,[x-.405,.22,25.965],.03),'Each visible buttress reaches the plinth');
    }
    const ridgeTips = level.filter(part => part.material===trim).flatMap(part => part.points)
      .filter(([,y]) => Math.abs(y-20.10)<.002);
    assert.ok(ridgeTips.some(([x]) => x<-10) && ridgeTips.some(([x]) => x>10),
      'Pinnacles rise above both aisle eaves');
  }
});
