import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { openSeaDetailGLSL } from '../../client/ocean/open-sea-detail.js';
import { smooth } from '../../client/ocean/regions.js';

const root = new URL('../../', import.meta.url);
const angle = join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
const hasAngle = process.platform === 'win32' &&
  ['libEGL.dll', 'libGLESv2.dll'].every(dll => existsSync(join(angle, dll)));
const hasTiles = existsSync(new URL('data/tiles-v10/manifest.json', root));
const saoJorge = 'sao-jorge-faja-santo-cristo-low';
const tool = fileURLToPath(new URL('client/ocean/tools/shader-smoke.mjs', root));

function probeMetric(output, label) {
  const prefix = label + ': ';
  const lines = output.split(/\r?\n/).filter(line => line.startsWith(prefix));
  assert.equal(lines.length, 1, `Expected one ${label} readback\n${output}`);
  return JSON.parse(lines[0].slice(prefix.length));
}

describe('São Jorge open sea in native ANGLE', {
  skip: (!hasAngle && 'Installed Windows ANGLE DLLs are required for native shader readback') ||
    (!hasTiles && 'The v10 tile bake is required for the coastal render'),
}, () => {
  let foam, surface;
  before(() => {
    const output = execFileSync(process.execPath, [tool, angle, `--wave30-w282=${saoJorge}`], {
      cwd: root,
      encoding: 'utf8',
    });
    foam = probeMetric(output, 'Open-sea whitecaps');
    surface = probeMetric(output, `${saoJorge} surface patterns`);
  });

  test('whitecap patch area spans at least threefold across its quartiles', t => {
    const areaRatio = ({ areaQuartiles: [q1, , q3] }) => q3 / q1;
    const baseline = areaRatio(foam.before);
    const candidate = areaRatio(foam.after);
    assert.ok(baseline < 3, `HEAD patch area Q3/Q1 ${baseline} should fail the threshold`);
    assert.ok(candidate >= 3, `Candidate patch area Q3/Q1 ${candidate}`);
    t.diagnostic(`Patch area Q3/Q1 ${baseline.toFixed(3)} → ${candidate.toFixed(3)}`);
  });

  test('the largest shading FFT neighbourhood holds at most 8% of the power', t => {
    const [baseline, candidate] = surface.stripes.map(({ fraction }) => fraction);
    assert.ok(baseline > 0.08, `HEAD FFT share ${baseline} should fail the threshold`);
    assert.ok(candidate <= 0.08, `Candidate FFT share ${candidate}`);
    t.diagnostic(`FFT share ${(baseline * 100).toFixed(2)}% → ${(candidate * 100).toFixed(2)}%`);
  });

  test('secondary glitter autocorrelation stays at or below 0.25', t => {
    const [baseline, candidate] = surface.glitter.map(({ peak }) => peak);
    assert.ok(baseline > 0.25, `HEAD glitter autocorrelation ${baseline} should fail the threshold`);
    assert.ok(candidate <= 0.25, `Candidate glitter autocorrelation ${candidate}`);
    t.diagnostic(`Secondary glitter peak ${baseline.toFixed(3)} → ${candidate.toFixed(3)}`);
  });

  test('the mean clear whitecap mask stays within 20% of HEAD', t => {
    const ratio = foam.after.mean / foam.before.mean;
    assert.ok(Math.abs(ratio - 1) <= 0.20, `Candidate mean whitecap mask is ${ratio} times HEAD`);
    t.diagnostic(`Mean clear mask change ${((ratio - 1) * 100).toFixed(1)}%`);
  });
});

function readExposureGate() {
  const source = openSeaDetailGLSL.match(/\bfloat\s+openSeaDetailWeight\([^)]*\)\s*\{\s*return\s+([^;]+);/);
  assert.ok(source, 'Expected the GLSL openSeaDetailWeight return expression');
  const expression = source[1].replace(/\s+/g, '');
  const steps = /smoothstep\(([\d.]+),([\d.]+),(shore|calm|roughSea)\)/g;
  assert.equal(expression.replace(steps, '$3'), 'shore*(1.0-calm)*(1.0-roughSea)',
    'The CPU gate must use the same expression as GLSL');
  const ranges = Object.fromEntries(Array.from(expression.matchAll(steps),
    ([, start, end, input]) => [input, [Number(start), Number(end)]]));
  return (shore, calm, roughSea) => smooth(...ranges.shore, shore) *
    (1 - smooth(...ranges.calm, calm)) * (1 - smooth(...ranges.roughSea, roughSea));
}

describe('open-sea exposure gate from GLSL', () => {
  let weight;
  before(() => { weight = readExposureGate(); });

  test('open-sea detail is zero through 90 m from the shore', () => {
    for (const shore of [0, 45, 89.99, 90]) assert.equal(weight(shore, 0, 0), 0);
    assert.equal(weight(122.5, 0, 0), 0.5);
  });

  test('open-sea detail is zero at or above 0.40 storm weight', () => {
    for (const storm of [0.40, 0.65, 1]) assert.equal(weight(512, 0, storm), 0);
    assert.ok(weight(512, 0, 0.39) > 0);
  });

  test('open-sea detail is zero at or above 0.30 protected or calm weight', () => {
    for (const calm of [0.30, 0.60, 1]) assert.equal(weight(512, calm, 0), 0);
    assert.ok(weight(512, 0.29, 0) > 0);
  });

  test('offshore clear water receives full open-sea detail', () => {
    assert.equal(weight(155, 0, 0), 1);
    assert.equal(weight(512, 0.06, 0.05), 1);
  });
});
