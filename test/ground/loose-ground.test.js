import assert from 'node:assert/strict';
import test from 'node:test';
import { AREA, LC, ROAD, SURF } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { buildAreas, buildRoads } from '../../client/ground/build.js';
import { createGroundMaterials, createTerrainMaterial } from '../../client/ground/materials.js';
import { SETTLED_MASK_SIDE, settledSurface } from '../../client/ground/settled-surface.js';
import { auditThree, standardShader } from '../../client/render/program-audit.mjs';

const ring = (x, y) => [Float32Array.of(x, y, x + 24, y, x + 24, y + 24, x, y + 24)];

test('gravel, dirt, inland sand lots and beaches retain their distinct detail inputs', () => {
  const tile = emptyTile(0, 0, 0, 0);
  tile.landcover.cls.fill(LC.RESIDENTIAL);
  for (const [i, surface] of [SURF.DIRT, SURF.GRAVEL, SURF.SAND].entries()) {
    const y = 16 + 32 * i;
    tile.roads.push({ id: i + 1, cls: ROAD.TRACK, surface, pts: [10, y, 35, y], z: [0, 0], width: 3 });
  }
  tile.areas.push({ id: 4, cls: AREA.SAND, rings: ring(64, 64) }, { id: 5, cls: AREA.BEACH, rings: ring(112, 64) });
  const [dirt, sandRoad] = buildRoads(tile);
  assert.equal(dirt.key, 'gnd.dirt');
  // Three-metre ribbons encode the edges 24 units either side of the
  // dirt and gravel centres. The original aggregate distinction survives.
  assert.deepEqual(new Set(dirt.attrs.aGroundStyle.array), new Set([40, 88, 168, 216]));
  for (const [i, style] of dirt.attrs.aGroundStyle.array.entries()) {
    assert.equal(style > 128, -dirt.positions[i*3+2] > 30);
  }
  assert.equal(sandRoad.key, 'gnd.sand');
  assert.ok(sandRoad.attrs.aGroundStyle.array.every(style => style === 1));
  const sand = buildAreas(tile).find(mesh => mesh.key === 'gnd.sand');
  for (const [i, style] of sand.attrs.aGroundStyle.array.entries()) {
    assert.equal(style, sand.positions[i * 3] < 100 ? 1 : 0);
  }
});

test('exposed settled ground has a detail weight while mapped pavement and gardens are protected', () => {
  const tile = emptyTile(0, 0, 0, 0);
  tile.landcover.cls.fill(LC.RESIDENTIAL);
  tile.areas.push({ cls: AREA.PLAZA, rings: ring(0, 16) }, { cls: AREA.GARDEN, rings: ring(48, 16) });
  const mask = settledSurface(tile, tile.landcover, tile.size).exposed;
  const at = (x, y) => mask[((SETTLED_MASK_SIDE - 1 - y) * SETTLED_MASK_SIDE + x) * 4];
  assert.equal(at(1, 3), 0);
  assert.equal(at(7, 3), 0);
  assert.equal(at(5, 3), 255);
  const coarse = emptyTile(0, 1, 0, 0);
  coarse.landcover.cls.fill(LC.RESIDENTIAL);
  assert.equal(settledSurface(coarse, coarse.landcover, coarse.size).exposed, undefined);
});

test('loose surfaces use slope-aware grain with a 10 to 30 m fade in their existing programs', () => {
  const ctx = { THREE: auditThree };
  const materials = createGroundMaterials(ctx);
  const source = material => {
    const shader = standardShader();
    material.onBeforeCompile(shader);
    return shader.fragmentShader;
  };
  for (const material of [materials['gnd.dirt'], materials['gnd.sand'],
    createTerrainMaterial(ctx, { width: 256, height: 336 })]) {
    const fragment = source(material);
    assert.match(fragment, /smoothstep\(100\.0, 900\.0, dot\(vViewPosition, vViewPosition\)\)/);
    assert.match(fragment, material.name === 'gnd.sand' ? /float ripple = sin/ : /dot\(d, d\) \+ rise \* rise/);
    assert.match(fragment, /max\(length\(dx\), length\(dy\)\)/);
  }
  assert.doesNotMatch(source(materials['gnd.calcada']), /groundLooseGrain/);
  assert.doesNotMatch(source(createTerrainMaterial(ctx, { width: 256, height: 256 })), /groundLooseGrain/);
});
