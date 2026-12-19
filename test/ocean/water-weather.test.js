import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { aerialPerspectiveGLSL, fogGLSL } from '../../client/sky/chunks.js';
import { createWeather } from '../../client/sky/weather.js';
import { stormSeaOptics } from '../../client/ocean/storm-sea.js';
import { marineSkyTerms, waterAtmosphereGLSL, waterFresnel, waterOpticsGLSL } from '../../client/ocean/water-optics.js';
import { opticsVertex } from '../../client/ocean/tools/small-water-probe.mjs';

const angle = join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
const harness = fileURLToPath(new URL('../../client/ocean/tools/AngleOcean.cs', import.meta.url));
const supported = process.platform === 'win32' && existsSync(join(angle, 'libGLESv2.dll')) &&
  existsSync(join(angle, 'libEGL.dll'));

// Exercise the shipping tile transfer on a known sky and horizontal water.
// Each row has an independent reference, with a second draw for determinism.
function fragment() {
  const front = createWeather({ initial: 'atlantic_front' }).getState();
  const mist = createWeather({ initial: 'morning_mist_douro' }).getState();
  const { deck, chop } = stormSeaOptics(front.cloudCover, front.wind);
  const air = waterAtmosphereGLSL.replace('uniform vec2 oStormOptics;', 'vec2 oStormOptics;')
    .replace('uniform float oWaterFogBase, oRain;', 'float oWaterFogBase, oRain;');
  return `#version 300 es
precision highp float;
#define O_SKY_CHUNKS
#define texture2D texture
out vec4 outputColor;
uniform sampler2D aerialMap;
const vec3 uSkyAmbient = vec3(0.32, 0.46, 0.61), uFogColor = vec3(0.70, 0.76, 0.80);
const float uTime = 13.0;
vec2 vWaterMetres;
${waterOpticsGLSL}
${aerialPerspectiveGLSL}
${fogGLSL}
${air}
void main() {
  vWaterMetres = gl_FragCoord.xy;
  float x = gl_FragCoord.x / 1024.0;
  bool wet = gl_FragCoord.y < 256.0;
  bool foggy = gl_FragCoord.y >= 512.0;
  oRain = wet ? ${front.rain} : 0.0;
  oStormOptics = wet ? vec2(${deck.toFixed(5)}, ${chop}) : vec2(0.0);
  oWaterFogBase = foggy ? 125.0 : 0.0;
  float d = foggy ? x * 6000.0 : 0.0;
  vec3 ray = vec3(0.0, 0.0, 1.0), eye = vec3(0.0, 125.0, 0.0);
  vec3 color = waterAtmosphere(vec3(0.02, 0.08, 0.35), ray, d, eye + ray*d, eye,
    vec3(0.0, 1.0, 0.0), vec3(0.01), foggy ? ${mist.fog} : 0.0, aerialMap, 0.0, ${mist.ceiling}.0);
  outputColor = vec4(color, 1.0);
}`;
}

test('rain tracks marine radiance, elevated mist follows terrain and clear water is unchanged', {
  skip: supported ? false : 'needs local Windows ANGLE DLLs',
}, () => {
  const dir = mkdtempSync(fileURLToPath(new URL('./.w338-optics-', import.meta.url)));
  try {
    const paths = ['a', 'b'].map(id => join(dir, 'small-water-optics-' + id));
    for (const path of paths) {
      writeFileSync(path + '.vert.glsl', '#version 300 es\n' + opticsVertex);
      writeFileSync(path + '.frag.glsl', fragment());
    }
    const quote = value => "'" + value.replaceAll("'", "''") + "'";
    const result = spawnSync('powershell.exe', ['-NoProfile', '-Command',
      `$ErrorActionPreference = 'Stop'; Add-Type -Path ${quote(harness)}; [AngleOcean]::Run(${quote(angle)}, ${quote(dir)}, $false)`,
    ], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    const [a, b] = paths.map(path => readFileSync(path + '.rgba'));
    assert.ok(a.equals(b), 'repeated draws must be identical');
    const pixel = (x, y) => Array.from(a.subarray((1024*y+x)*4, (1024*y+x)*4+3));
    const near = (rgb, expected) => rgb.forEach((value, i) =>
      assert.ok(Math.abs(value - 255*expected[i]) <= 1, JSON.stringify({ rgb, expected })));
    near(pixel(0, 400), [0.02, 0.08, 0.35]);
    // Independent open-ocean envelope at grazing incidence. Fetch varies
    // from a sheltered tidal core to full exposure at the same wind speed.
    const front = createWeather({ initial: 'atlantic_front' }).getState();
    const { chop } = stormSeaOptics(front.cloudCover, front.wind);
    const ambient = [0.32, 0.46, 0.61];
    const luminance = ([r, g, b]) => 0.2126*r + 0.7152*g + 0.0722*b;
    const chroma = rgb => 1 - Math.min(...rgb)/Math.max(...rgb);
    const sea = [0, chop].map(roughness => {
      const blur = 0.004 + 0.55*(0.32*roughness + 0.14*front.rain);
      const t = blur / Math.hypot(2, blur) / 0.72;
      const horizon = 0.40*luminance([0.70, 0.76, 0.80]);
      const fill = horizon + (0.83*luminance(ambient) - horizon)*t*t*(3 - 2*t);
      const { reflection } = marineSkyTerms([0.96*fill, fill, 1.02*fill], ambient);
      const f = 1 + (waterFresnel(Math.sqrt(0.10)) - 1)*0.72*roughness;
      return reflection.map((c, i) => f*c + (1-f)*[0.12, 0.21, 0.18][i]*luminance(ambient));
    });
    const rgb = pixel(0, 100);
    for (const [metric, epsilon] of [[luminance, 1/255], [chroma, 0.025]]) {
      const range = sea.map(metric);
      const actual = metric(rgb.map(c => c/255));
      assert.ok(actual >= Math.min(...range) - epsilon && actual <= Math.max(...range) + epsilon,
        JSON.stringify({ actual, range }));
    }
    for (const x of [0, 50, 100, 250, 500, 1023]) {
      const t = Math.exp(-0.00155 * 6000 * (x + 0.5)/1024);
      near(pixel(x, 800), [0.70, 0.76, 0.80].map((c, i) => c*(1-t) + [0.02, 0.08, 0.35][i]*t));
    }
  } finally {
    for (const file of readdirSync(dir)) unlinkSync(join(dir, file));
    rmdirSync(dir);
  }
});
