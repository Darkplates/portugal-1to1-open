import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { TOR_FRAGMENT } from '../../client/landscape/tor-material.js';

const angle = process.env.ANGLE_DIR ?? join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
const quote = value => "'" + value.replaceAll("'", "''") + "'";
const root = new URL('../../', import.meta.url);
const luma = (r, g, b) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

test('Monsanto tor shader gives darker and varied linear albedo at eye and aerial footprints', {
  skip: (process.platform !== 'win32' || !existsSync(join(angle, 'libEGL.dll'))) && 'Installed Windows ANGLE DLLs are unavailable',
}, t => {
  const dir = mkdtempSync(join(tmpdir(), 'portugal-tor-albedo-'));
  try {
    writeFileSync(join(dir, 'tor-albedo.vert.glsl'), `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(2.0 * p - 1.0, 0.0, 1.0);
}`);
    writeFileSync(join(dir, 'tor-albedo.frag.glsl'), `#version 300 es
precision highp float;
uniform float footprint;
uniform bool baseline;
out vec4 pigment;
${TOR_FRAGMENT}
void main() {
  vec2 uv = gl_FragCoord.xy / 16.0;
  float seed = fract(uv.x * 17.0 + uv.y * 11.0);
  vec3 p = vec3((uv.x - 0.5) * 9.0, uv.y * 8.0, 2.8);
  vec4 finish = baseline ? lsTorFinish(p, uv.y, seed, footprint, true, 1.0) :
    lsMonsantoTorFinish(p, uv.y, seed, footprint, 0.0, 1.0);
  pigment = vec4(finish.rgb, 1.0);
}`);
    const sources = ['client/sky/tools/AngleSmoke.cs', 'client/sky/tools/AngleDaylight.cs',
      'client/render/AngleOcclusion.cs', 'test/landscape/AngleTorAlbedo.cs']
      .map(path => quote(fileURLToPath(new URL(path, root))));
    const command = "$ErrorActionPreference = 'Stop'\nAdd-Type -Path @(" + sources.join(', ') + ')\n' +
      `[SkyAngleSmoke]::RunTorAlbedo(${quote(angle)}, ${quote(dir)})`;
    execFileSync('powershell.exe', ['-NoProfile', '-Command', command], { encoding: 'utf8' });
    for (const pose of ['eye', 'air']) {
      const stats = [1, 0].map(baseline => {
        const rgba = readFileSync(join(dir, `${pose}${baseline}.rgba`));
        assert.equal(rgba.length, 256 * 4);
        assert.ok(rgba.subarray(3).every((value, i) => i % 4 !== 0 || value === 255));
        const samples = Array.from({ length: 256 }, (_, i) => luma(...rgba.subarray(i * 4, i * 4 + 3)));
        const mean = samples.reduce((sum, value) => sum + value, 0) / samples.length;
        const deviation = Math.sqrt(samples.reduce((sum, value) => sum + (value - mean) ** 2, 0) / samples.length);
        return { mean, deviation };
      });
      t.diagnostic(`${pose}: mean luma ${stats.map(({ mean }) => mean.toFixed(3)).join(' → ')}, standard deviation ${stats[1].deviation.toFixed(3)}`);
      assert.ok(stats[1].mean < stats[0].mean * 0.85);
      assert.ok(stats[1].deviation > 0.025);
    }
  } finally {
    for (const file of readdirSync(dir)) unlinkSync(join(dir, file));
    rmdirSync(dir);
  }
});
