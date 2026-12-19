import assert from 'node:assert/strict';
import test from 'node:test';
import { ARCH, BF, ROOF, STYLE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { ROOF_SURFACE } from '../../client/buildings/appearance.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { roofHSV, roofPaint } from '../../client/buildings/paint.js';
import { COURSE_SPACING, roofCourseVisibility, roofSlopeCode, roofTrimFade, roofWeatherCode,
  weatheredRoofColor } from '../../client/buildings/roofscape.js';
import { building } from './fixture.js';

test('trim filters by projected size beyond the close range, with a continuous transition', () => {
  for (const width of [.08, .11, .18, .20]) {
    assert.equal(roofTrimFade(28, width, width), 0);
    assert.ok(roofTrimFade(56, width * .4, width) < 1e-12);
    assert.equal(roofTrimFade(56, width, width), 1);
    const fractions = [0, .4, .55, .7, .85, .95, 1].map(f => roofTrimFade(90, width * f, width));
    assert.deepEqual(fractions, fractions.toSorted((a, b) => a - b));
    assert.ok(roofTrimFade(41, width, width) > 0 && roofTrimFade(41, width, width) < 1);
  }
  assert.equal(roofTrimFade(100, 1, 0), 0);
});

test('four-decimetre courses reach their mean by the Nyquist limit along the slope', () => {
  assert.equal(COURSE_SPACING, .40);
  assert.equal(roofCourseVisibility(.1), 1);
  assert.ok(roofCourseVisibility(.17) < 1 && roofCourseVisibility(.17) > 0);
  assert.equal(roofCourseVisibility(.20), 0);
  assert.equal(roofCourseVisibility(1), 0);
});

test('aging keeps the building seed across pitches and excludes protected roof types', () => {
  const c = 0xb15b3e;
  const code = (id, style, slate = false, flags = 0) => roofWeatherCode(id, 1, style, c, slate, flags);
  const lisboa = code(12, STYLE.LISBOA_BAIXA_CHIADO);
  const porto = code(12, STYLE.PORTO_HISTORIC);
  assert.equal(lisboa, porto);
  assert.notEqual(lisboa, code(13, STYLE.LISBOA_BAIXA_CHIADO));
  assert.equal(lisboa, roofWeatherCode(12, 900, STYLE.LISBOA_BAIXA_CHIADO, c, false));
  assert.equal(lisboa & 3, 1);
  assert.equal(code(12, STYLE.ALGARVE) & 3, 2);
  assert.equal(code(12, STYLE.DEFAULT, false, BF.HISTORIC) & 3, 3);
  for (const style of [STYLE.MINHO_GRANITE, STYLE.TRAS_OS_MONTES]) assert.equal(code(12, style), 0);
  assert.equal(code(12, STYLE.DEFAULT, true), 0);
  assert.equal(roofWeatherCode(12, 1, STYLE.DEFAULT, 0x686b78, false), 0);
  assert.equal(roofSlopeCode(lisboa, 0, -.5) >>> 4, lisboa >>> 4);
  assert.notEqual(roofSlopeCode(lisboa, 0, -.5), roofSlopeCode(lisboa, 0, .5));
  assert.equal(roofSlopeCode(lisboa, 0, -.5), roofSlopeCode(lisboa, 1e-8, -.50000001));
});

const linear = c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
const srgb = c => c <= .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055;
const fromRGB = c => [16, 8, 0].map(shift => linear(((c >> shift) & 255) / 255));
const toRGB = channels => channels.reduce((rgb, c) => (rgb << 8) | Math.round(255 * srgb(c)), 0);

test('weathered roof albedo keeps the guarded saturation range and darkens with simulated age', () => {
  const colors = [0xff0000, 0xff00ff, 0xf56f42, 0xb65129, 0xb06043, 0xdea276, 0x915a33, 0x22334b, 0x808080];
  for (let r = 80; r <= 255; r += 15) for (let g = 35; g < r; g += 13) {
    for (let b = 18; b < g; b += 17) colors.push((r << 16) | (g << 8) | b);
  }
  for (const input of colors) {
    const guarded = roofPaint(input, { pitched: true, style: STYLE.LISBOA_BAIXA_CHIADO, seed: input });
    if (!roofWeatherCode(input, 0, STYLE.LISBOA_BAIXA_CHIADO, guarded, false)) continue;
    const base = fromRGB(guarded);
    assert.deepEqual(weatheredRoofColor(base, 0, 1, 1, 0, .7), base);
    const old = weatheredRoofColor(base, 1, 1, .2, 0);
    const fresh = weatheredRoofColor(base, 1, 0, .2, 0);
    assert.ok(Math.max(...old) < Math.max(...fresh));
    for (const age of [0, .25, .6, 1]) for (const amount of [.1, .5, 1]) {
      for (const [soot, lichen] of [[0, 0], [.35, 0], [1, 0], [0, 1]]) {
        const { s, v } = roofHSV(toRGB(weatheredRoofColor(base, amount, age, soot, lichen, -.27)));
        assert.ok(s <= .75 || v <= .60, input.toString(16));
      }
    }
  }
});

test('warm fallback decks get weathering and only the thin parapet cap is marked as trim', () => {
  const record = building({ holes: [Float32Array.of(5, 3, 5, 7, 11, 7, 11, 3)] });
  const meshes = buildBuildings({ buildings: [record] }, { detail: 1 });
  const flat = meshes.find(mesh => mesh.key === 'bld.roof.flat');
  const finish = flat.attrs.aRoofFinish.array;
  assert.ok(finish.includes(20));
  assert.ok(finish.some(word => word >= 256));
  for (let i = 0; i < flat.indices.length; i += 3) {
    const word = finish[flat.indices[i]];
    assert.equal(finish[flat.indices[i + 1]], word);
    assert.equal(finish[flat.indices[i + 2]], word);
    if (word === 20) assert.equal(flat.normals[3 * flat.indices[i] + 1], 127);
  }
});

test('Pombaline roof accents use the existing roof draw and retain the wall geometry', () => {
  const id = Array.from({ length: 30 }, (_, i) => i + 1).find(n => {
    const seed = hash32(n);
    return hash32(seed, 0x646f726d) / 4294967296 < .45 && hash32(seed, 0x6368696d) / 4294967296 < .55;
  });
  assert.ok(id);
  const record = building({ id, archetype: ARCH.POMBALINE_BLOCK, roofShape: ROOF.HIPPED,
    ring: Float32Array.of(0, 0, 23, 0, 23, 12, 0, 12), levels: 4, height: 17 });
  const opts = { detail: 1 };
  const build = flags => buildBuildings({ buildings: [{ ...record, flags }] }, opts);
  const full = build(record.flags), part = build(record.flags | BF.PART);
  assert.deepEqual(full.map(mesh => mesh.key), part.map(mesh => mesh.key));
  const [wholeRoof, partRoof] = [full, part].map(meshes => meshes.find(mesh => mesh.key === 'bld.roof.tile'));
  assert.ok(wholeRoof.indices.length > partRoof.indices.length);
  assert.ok(wholeRoof.attrs.aRoofDetail.array.includes(ROOF_SURFACE.stack));
  assert.ok(partRoof.attrs.aRoofDetail.array.every(word => (word & ROOF_SURFACE.stack) === 0));
  const shortRoof = buildBuildings({ buildings: [{ ...record, levels: 3 }] }, opts)
    .find(mesh => mesh.key === 'bld.roof.tile');
  assert.ok(shortRoof.attrs.aRoofDetail.array.every(word => (word & ROOF_SURFACE.stack) === 0));
  assert.deepEqual(full[0].positions, part[0].positions);
  assert.deepEqual(full[0].indices, part[0].indices);
});
