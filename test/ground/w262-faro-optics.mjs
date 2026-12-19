import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unproject } from '../../shared/geo.js';
import { localTimeToUtc, timeZoneFor } from '../../client/engine/solar.js';
import { aerialPerspectiveGLSL, cloudShadowGLSL, fogGLSL } from '../../client/sky/chunks.js';
import { QUALITY } from '../../client/ocean/grid.js';
import { oceanModules, writeFixtures } from '../../client/ocean/tools/benchmark-fixture.mjs';
import { shoreLightFragment } from '../../client/ocean/tools/shore-light-probe.mjs';

const root = new URL('../../', import.meta.url);
const angle = process.env.ANGLE_DIR ?? join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
if (process.platform !== 'win32' || !existsSync(join(angle, 'libEGL.dll'))) {
  console.log('SKIP: ANGLE_DIR must contain the installed ANGLE DLLs');
  process.exit(0);
}
const camera = [17465, -294570];
const [lon, lat] = unproject(0, ...camera);
const site = { name: 'faro-marina-ria-matched-distance', lat, lon, h: 100, yaw: 0, pitch: -0.85,
  date: '2026-06-21', time: 15 };
const ocean = await oceanModules(false);
const skyChunks = { aerialPerspectiveGLSL, fogGLSL, cloudShadowGLSL };
const atmosphere = Object.values(skyChunks).join('\n');
const defines = `#define O_WAVE_COUNT ${QUALITY.high.waves}
#define O_DETAIL ${QUALITY.high.detail}
#define O_PLANAR 1
#define O_SKY_CHUNKS
`;
const header = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
const vertex = header + '#define varying out\n#define attribute in\n' +
  'in vec3 position, normal; in vec2 uv; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform vec3 cameraPosition;\n';
const fragment = header + '#define varying in\n#define texture2D texture\n' +
  'out vec4 smokeOutput;\n#define gl_FragColor smokeOutput\nuniform mat4 viewMatrix; uniform vec3 cameraPosition;\n';
const clean = code => code.replace(/#include <\w+>/g, '');
const lab = ([r, g, b]) => {
  const f = x => x > 216 / 24389 ? Math.cbrt(x) : (24389 / 27 * x + 16) / 116;
  const x = f((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047);
  const y = f(0.2126729 * r + 0.7151522 * g + 0.0721750 * b);
  const z = f((0.0193339 * r + 0.1191920 * g + 0.9503041 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
};

const directory = mkdtempSync(join(tmpdir(), 'portugal-w262-faro-'));
try {
  const files = [];
  function pair(name, vert, frag) {
    writeFileSync(join(directory, name + '.vert.glsl'), vertex + defines + clean(vert));
    writeFileSync(join(directory, name + '.frag.glsl'), fragment + defines + clean(frag));
  }
  // Match samples by actual surface distance, using the ocean shader's
  // distance from the optical camera and its discrete atlas profile.
  const probe = shoreLightFragment(ocean.surfaceFragment, true).replace(
    'float(inWaterSample(en, oProbeWaterA)), float(inWaterSample(en, oProbeWaterB)), rasterOccupancy',
    'min(1.0, dist / 255.0), 0.0, rasterOccupancy');
  const water = ocean.surfaceFragment.replace('/* OCEAN_SKY_CHUNKS */', atmosphere);
  const scene = { faro: { ...site, zone: 0, height: site.h,
    date: localTimeToUtc(site.date, site.time, timeZoneFor(0)), weather: 'clear_nortada',
    stormProbe: true, shoreLightProbe: true,
    duskWaterBounds: [[0, 0, 0, 0], [0, 0, 0, 0]],
  } };
  for (const variant of ['before', 'after']) {
    pair('bench-surface-' + variant, ocean.surfaceVertex, water);
    pair('bench-shore-light-' + variant, ocean.surfaceVertex, probe.replace('/* OCEAN_SKY_CHUNKS */', atmosphere));
    pair('bench-spray-' + variant, ocean.sprayVertex, ocean.sprayFragment);
    writeFixtures(directory, { ...ocean, skyChunks }, variant, files, scene, 'data/tiles-v10');
  }
  const q = value => "'" + value.replaceAll("'", "''") + "'";
  const source = fileURLToPath(new URL('client/ocean/tools/AngleOcean.cs', root));
  execFileSync('powershell.exe', ['-NoProfile', '-Command', `$ErrorActionPreference = 'Stop'
Add-Type -Path ${q(source)}
[AngleOcean]::Run(${q(angle)}, ${q(directory)}, $true)`], { stdio: 'inherit' });
  const rgb = readFileSync(join(directory, 'faro-after.bin.0.rgba'));
  const mask = readFileSync(join(directory, 'faro-after.bin.20.rgba'));
  const bins = new Map();
  for (let k = 0; k < mask.length; k += 4) {
    const [range, , code, alpha] = mask.subarray(k, k + 4);
    if (!alpha || (code !== 240 && code !== 248) || range < 94 || range > 225) continue;
    const distance = Math.floor(range / 5) * 5;
    if (!bins.has(distance)) bins.set(distance, [[0, 0, 0, 0], [0, 0, 0, 0]]);
    const sum = bins.get(distance)[code === 240 ? 0 : 1];
    for (let i = 0; i < 3; i++) sum[i] += rgb[k + i] / 255;
    sum[3]++;
  }
  const rows = [...bins].sort(([a], [b]) => a - b).flatMap(([distance, sums]) => {
    const counts = sums.map(sum => sum[3]);
    if (counts.some(count => count < 50)) return [];
    const [a, b] = sums.map((sum, i) => lab(sum.slice(0, 3).map(value => value / counts[i])));
    return [{ distance, counts, deltaE76: Math.hypot(...a.map((value, i) => value - b[i])) }];
  });
  console.log(JSON.stringify({ camera: site, projected: camera, rows }, null, 2));
  assert.ok(rows.length >= 3);
  assert.ok(rows.every(row => row.deltaE76 < 10), 'Faro shelter and ria should match within ΔE76 10');
} finally {
  for (const file of readdirSync(directory)) unlinkSync(join(directory, file));
  rmdirSync(directory);
}
