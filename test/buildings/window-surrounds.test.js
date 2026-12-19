import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildBuildings } from '../../client/buildings/build.js';
import { RELIEF_SHADED } from '../../client/buildings/facade-relief.js';
import { WINDOW_SURROUND_BUDGET, windowSurroundBudget } from '../../client/buildings/window-surrounds.js';
import { ARCH, BF, ROOF, STYLE } from '../../shared/enums.js';
import { building, sizes } from './fixture.js';

const options = { detail:2, streamedFacadeRelief:true, nearWindowReveals:true, detailCenter:[50,0] };
const street = () => ({ zone:0, level:0, x:0, y:0, size:512, buildings:[
  building({ id:7, ring:Float32Array.of(10,10,34,10,34,22,10,22), levels:4, height:15 }),
  building({ id:8, ring:Float32Array.of(40,10,58,10,58,21,40,21), style:STYLE.PORTO_HISTORIC, levels:4, height:14 }),
  building({ id:9, ring:Float32Array.of(64,10,80,10,80,22,64,22), archetype:ARCH.MODERN_APARTMENT,
    style:STYLE.SUBURBAN_GENERIC, flags:0, roofShape:ROOF.FLAT, roofHeight:0, levels:5, height:16 }),
  building({ id:10, ring:Float32Array.of(86,10,100,10,100,20,86,20), style:STYLE.ALENTEJO_WHITE,
    archetype:ARCH.TERRACED_HOUSE, flags:BF.HISTORIC, levels:2, height:7 }),
] });

function build(quality) {
  const built = [];
  const meshes = buildBuildings(street(), { ...options, quality,
    onWindowSurround(b, wall, opening, result) { built.push({ b, wall, opening, result }); } });
  return { meshes, built, size:sizes(meshes) };
}

test('window surrounds are a High and Ultra purchase only', () => {
  assert.equal(windowSurroundBudget('low'), 0);
  assert.equal(windowSurroundBudget('medium'), 0);
  assert.equal(windowSurroundBudget('high'), 2*WINDOW_SURROUND_BUDGET.high);
  assert.equal(windowSurroundBudget('ultra'), 4*WINDOW_SURROUND_BUDGET.high);
  for (const quality of ['low', 'medium']) assert.equal(build(quality).built.length, 0, quality);
});

test('rich tiers build stone surrounds around cut windows, deterministically', () => {
  // Without mapped streets only Ultra cuts every front, so the synthetic block uses it.
  const first = build('ultra'), second = build('ultra');
  assert.ok(first.built.length > 0);
  assert.deepEqual(second.size, first.size);
  assert.equal(second.built.length, first.built.length);
  for (const { opening, result } of first.built) {
    assert.equal(opening.kind, 'window');
    assert.ok(result.crown > opening.z1);
  }
  const styles = new Set(first.built.map(({ b }) => b.style));
  assert.ok(styles.size >= 3, 'several styles receive their own kit');
});

test('surround pieces are shaded relief with unit normals', () => {
  const { meshes } = build('ultra');
  let pieces = 0;
  for (const mesh of meshes) {
    const words = mesh.attrs?.aAppearance?.array;
    if (!words) continue;
    for (let i = 0; i < words.length/4; i++) {
      if (words[i*4] !== RELIEF_SHADED) continue;
      pieces++;
      const length = Math.hypot(...mesh.normals.subarray(i*3, i*3+3));
      assert.ok(Math.abs(length-1) < 1e-3);
    }
  }
  assert.ok(pieces > 0);
});

test('tiles without a load eye keep their painted surrounds', () => {
  const built = [];
  buildBuildings(street(), { detail:2, streamedFacadeRelief:true, nearWindowReveals:true, quality:'ultra',
    onWindowSurround() { built.push(1); } });
  assert.equal(built.length, 0);
});
