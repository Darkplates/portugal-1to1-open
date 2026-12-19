import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { ARCH, MAT, STYLE } from '../../shared/enums.js';
import { PROFILES } from '../../client/buildings/appearance.js';
import { fineRepeat } from '../../client/buildings/pattern-filter.js';
import { PARTY_WALL_SHIFT, PARTY_WALL_STEPS, PORTO_BLOCK_FINISH, PORTO_WALL } from '../../client/buildings/porto.js';
import { writeFacadeMaps } from './facade-map-fixture.mjs';

test('facade repeat cutoffs preserve area coverage for wide slats and narrow bars', () => {
  for (const [halfWidth, limit] of [[.215, .32], [.077, .21], [.025, .20]]) {
    for (const footprint of [.02, .72 * limit, .89 * limit, limit, 2 * limit]) {
      const count = 2048;
      let sum = 0;
      for (let i = 0; i < count; i++) {
        const coverage = fineRepeat(-17 + (i + .5) / count, halfWidth, footprint, limit);
        assert.ok(coverage >= 0 && coverage <= 1);
        sum += coverage;
      }
      assert.ok(Math.abs(sum / count - 2 * halfWidth) < 1e-6);
      assert.equal(fineRepeat(.112, halfWidth, limit, limit), 2 * halfWidth);
    }
  }
});

const angle = join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
const needsAngle = (process.platform !== 'win32' || !existsSync(join(angle, 'libEGL.dll'))) &&
  'Installed Windows ANGLE DLLs required';
const width = 256, height = 128;
const distances = [8, 15, 30, 60, 120];
const here = fileURLToPath(new URL('.', import.meta.url));
const focalPixels = 540 / Math.tan(67 * Math.PI / 360);
const phases = [0, .35, .7];
const prefix = '#version 300 es\nprecision highp float;\nprecision highp int;\n';

async function materialsForFixture(accurateColors = false) {
  const baseline = process.env.PT1TO1_TEST_FACADE_REFERENCE;
  const color = accurateColors ? `
    constructor(hex) {
      const channel = shift => {
        const c = ((hex >> shift) & 255) / 255;
        return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
      };
      this.r = channel(16); this.g = channel(8); this.b = channel(0);
    }` : 'r = .5; g = .5; b = .5;';
  const mock = `
    export class MeshStandardMaterial { constructor(options) { Object.assign(this, options); } }
    export class Color { ${color} multiplyScalar() { return this; } }
    export class DataTexture { constructor(data, width) { this.image = { data, width }; } }
    export class DataArrayTexture extends DataTexture {}
  `;
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === 'three') return { url: 'data:text/javascript,' + encodeURIComponent(mock), shortCircuit: true };
      if (baseline && context.parentURL?.endsWith('?reference') && specifier === './pattern-filter.js') {
        return next(specifier + '?reference', context);
      }
      return next(specifier, context);
    },
    load(url, context, next) {
      if (!url.endsWith('?reference')) return next(url, context);
      const path = new URL(url).pathname.split('/').at(-1);
      const source = execFileSync('git', ['show', `${baseline}:client/buildings/${path}`], {
        cwd: new URL('../../', import.meta.url), encoding: 'utf8',
      });
      return { format: 'module', shortCircuit: true, source };
    },
  });
  try {
    const { createBuildingMaterials } = await import(baseline ?
      '../../client/buildings/materials.js?reference' : accurateColors ?
        '../../client/buildings/materials.js?wave21' : '../../client/buildings/materials.js');
    return createBuildingMaterials({});
  } finally {
    hooks.deregister();
  }
}

function prepareShaders(directory, materials) {
  writeFileSync(join(directory, 'flat.vert'), prefix + 'void main() { gl_Position = vec4(0.0); }');
  writeFileSync(join(directory, 'flat.frag'), prefix + 'out vec4 color; void main() { color = vec4(1.0); }');
  for (const [name, key] of [['facade', 'bld.facade'], ['glass', 'bld.glass']]) {
    const shader = {
      uniforms: {},
      vertexShader: `
in vec2 clip, uv;
void main() {
  #include <begin_vertex>
  gl_Position = vec4(clip, 0.0, 1.0);
  #include <project_vertex>
}`,
      fragmentShader: `
out vec4 color;
void main() {
  vec4 diffuseColor = vec4(1.0);
  #include <color_fragment>
  color = diffuseColor;
}`,
    };
    materials[key].onBeforeCompile(shader);
    if (key === 'bld.facade') writeFacadeMaps(directory, shader.uniforms);
    const { data, width: profileWidth } = shader.uniforms.uBldProfiles.value.image;
    writeFileSync(join(directory, 'profile.bin'), Buffer.from(data.buffer));
    writeFileSync(join(directory, 'width.txt'), String(profileWidth));
    const fragment = 'const mat4 viewMatrix = mat4(1.0);\n' + shader.fragmentShader;
    const strip = expression => {
      const match = fragment.match(expression);
      assert.ok(match, `Missing facade strip expression ${expression}`);
      return match[1];
    };
    // Sample the live shader's fine masks in isolation so that window outlines
    // and walls cannot hide residual slat energy in the image.
    const slats = strip(/slattedColor \*= ([^;]+);/);
    const grille = strip(/float grille = [^;]*?\*\s+(bldFineRepeat\(u \/ 0\.17[^)]+\))/);
    const joint = strip(/(bld(?:FineRepeat|PeriodicLine)\(cell\.x, 0\.025, px\.x[^)]*\))/);
    const seam = strip(/if \(entry && aperture > 0\.0\) muntin = 0\.28 \* ([^;]+);/);
    const probe = name === 'facade' ? `
  float u = vBldMetres.x, v = vBldMetres.y;
  vec2 footprint = fwidth(vBldMetres);
  vec2 cell = vBldMetres / 0.16, px = footprint / 0.16;
  float slats = (1.0 - (${slats})) / 0.17;
  vec2 center = vBldMetres / vec2(2.15, 3.2);
  vec2 openingSpan = vec2(0.45, 0.70);
  vec2 bayPx = footprint / vec2(2.15, 3.2);
  float seam = ${seam.replace('px.x', 'bayPx.x')};
  if (gl_FragCoord.x < ${width - 1}.0) {
    color = vec4(gl_FragCoord.y < 8.0 ? seam : slats, ${grille}, ${joint}, 1.0);
  }` : '';
    writeFileSync(join(directory, name + '.vert'), prefix + '#define varying out\n#define attribute in\n' +
      shader.vertexShader.replaceAll(/^\s*#include <[^>]+>\s*$/gm, ''));
    writeFileSync(join(directory, name + '.frag'), prefix + '#define varying in\n' +
      fragment.replace('#include <color_fragment>', '').replace('color = diffuseColor;', 'color = diffuseColor;' + probe));
  }
  writeFileSync(join(directory, 'layouts.txt'), '2clip\n2clip 2uv\n2clip 2uv');
}

function writeStrip(path, step, phase) {
  const bounds = [[-1, -1], [1, -1], [-1, 1], [-1, 1], [1, -1], [1, 1]];
  const buffer = Buffer.alloc(12 + bounds.length * 16);
  buffer.writeInt32LE(1, 0);
  buffer.writeInt32LE(1, 4);
  buffer.writeInt32LE(bounds.length, 8);
  for (const [i, [x, y]] of bounds.entries()) {
    const offset = 12 + i * 16;
    const values = [x, y, (x * width / 2 + phase) * step, (y * height / 2 + phase) * step];
    for (const [j, value] of values.entries()) buffer.writeFloatLE(value, offset + 4 * j);
  }
  writeFileSync(path, buffer);
}

function samples(pixels, channel, vertical, row = 28) {
  return Array.from({ length: vertical ? height - 12 : width - 2 }, (_, i) => {
    const pixel = vertical ? (i + 10) * width + 60 : row * width + i;
    return pixels[pixel * 4 + channel] / 255;
  });
}

function contrast(values) {
  return Math.max(...values) - Math.min(...values);
}

function energy(values) {
  return values.slice(1, -1).reduce((sum, value, i) => sum + (values[i] - 2 * value + values[i + 2]) ** 2, 0) /
    (values.length - 2);
}

function renderPixels(t, directory) {
  const quote = value => "'" + value.replaceAll("'", "''") + "'";
  // Cold ANGLE compilation of a full facade shader can take over 30 s
  // before the readback starts. Keep the image assertions independent
  // of shader compiler startup time.
  const run = spawnSync('powershell.exe', ['-NoProfile', '-Command', `
    $ErrorActionPreference = 'Stop'
    Add-Type -Path ${quote(join(here, 'FacadeCapture.cs'))} -ReferencedAssemblies System.Drawing
    [FacadeCapture]::RunPixels(${quote(angle)}, ${quote(directory)}, ${quote(directory)}, ${width}, ${height})
  `], { encoding: 'utf8', timeout: 120_000 });
  assert.ifError(run.error);
  assert.equal(run.status, 0, run.stdout + run.stderr);
  t.diagnostic(run.stdout.trim());
}

test('GLES facade strips suppress fine-pattern energy while preserving resolved detail', {
  skip: needsAngle, timeout: 140_000,
}, async t => {
  const directory = mkdtempSync(join(here, '.wave15-angle-'));
  try {
    prepareShaders(directory, await materialsForFixture());
    for (const distance of distances) {
      for (const phase of phases) {
        writeStrip(join(directory, `strip-${distance}-${phase}.triangles`), distance / focalPixels, phase);
      }
    }
    renderPixels(t, directory);
    const rows = distances.map(distance => {
      const values = phases.map(phase => {
        const pixels = readFileSync(join(directory, `strip-${distance}-${phase}.rgba`));
        return [samples(pixels, 0, true), samples(pixels, 1, false), samples(pixels, 2, false), samples(pixels, 0, false, 4)];
      });
      return {
        distance,
        energy: [0, 1, 2, 3].map(i => Math.max(...values.map(row => energy(row[i])))),
        contrast: [0, 1, 2, 3].map(i => Math.min(...values.map(row => contrast(row[i])))),
        seam: Math.max(...values.map(row => contrast(row[3]))),
        mean: [0, 1, 2].map(i => values[0][i].reduce((sum, v) => sum + v, 0) / values[0][i].length),
      };
    });
    t.diagnostic(JSON.stringify(rows));
    for (const row of rows.filter(row => row.distance >= 30)) {
      assert.ok(row.energy.every(value => value < 0.001), `${row.distance} m strip energy: ${row.energy}`);
      const expected = [.43, .154, .05];
      assert.ok(row.mean.every((value, i) => Math.abs(value - expected[i]) < .01), `Wrong far-strip mean at ${row.distance} m`);
      assert.ok(row.seam < .01, `${row.distance} m door seam contrast: ${row.seam}`);
    }
    assert.ok(rows[0].contrast.every((value, i) => value > [.80, .75, .40, .80][i]), '8 m strips retain near-detail contrast');
    assert.ok(rows[1].contrast[0] > .50, '15 m shutter slats remain visible');
  } finally {
    for (const name of readdirSync(directory)) unlinkSync(join(directory, name));
    rmdirSync(directory);
  }
});

function prepareRollerShaders(directory, materials) {
  // Use the entire facade hook, with a perspective-correct UV and its real
  // grid, opaque panel, trim, jamb and sash composition.
  const shader = {
    uniforms: {},
    vertexShader: `
in vec4 clip;
in vec2 uv;
void main() {
  #include <begin_vertex>
  gl_Position = clip;
  #include <project_vertex>
}`,
    fragmentShader: `
out vec4 color;
void main() {
  vec4 diffuseColor = vec4(1.0);
  #include <color_fragment>
  color = diffuseColor;
}`,
  };
  materials['bld.facade'].onBeforeCompile(shader);
  writeFacadeMaps(directory, shader.uniforms);
  const profileTexture = shader.uniforms.uBldProfiles.value.image;
  writeFileSync(join(directory, 'profile.bin'), Buffer.from(profileTexture.data.buffer));
  writeFileSync(join(directory, 'width.txt'), String(profileTexture.width));
  writeFileSync(join(directory, 'flat.vert'), prefix + 'void main() { gl_Position = vec4(0.0); }');
  writeFileSync(join(directory, 'flat.frag'), prefix + 'out vec4 color; void main() { color = vec4(1.0); }');
  const vertex = shader.vertexShader.replaceAll(/^\s*#include <[^>]+>\s*$/gm, '');
  const fragment = 'const mat4 viewMatrix = mat4(1.0);\n' +
    shader.fragmentShader.replace('#include <color_fragment>', '');
  writeFileSync(join(directory, 'facade.vert'), prefix + '#define varying out\n#define attribute in\n' + vertex);
  writeFileSync(join(directory, 'facade.frag'), prefix + '#define varying in\n' + fragment);
  // The three full-facade fixtures only draw kind 1. ANGLE eagerly links
  // the other slots too, so leave the unused kind 2 slot as a tiny program.
  writeFileSync(join(directory, 'glass.vert'), prefix + 'void main() { gl_Position = vec4(0.0); }');
  writeFileSync(join(directory, 'glass.frag'), prefix + 'out vec4 color; void main() { color = vec4(1.0); }');
  writeFileSync(join(directory, 'layouts.txt'),
    '1clip\n4clip 2uv 1aStyle 1aArch 3aSeedGrade 1aFloorH 1aGroundFloorH 1aBayW 3aColor 1aWallW 1aFinish 1aRoofline 4aAppearance\n1clip');
}

const rollerRow = PROFILES.findIndex(profile => profile.label === 'Post-war apartment block');
const openingU = 5.175;
const openingV = 3.25 + .55 * 2.85;

function writeRollerStrip(path, distance, degrees, phase) {
  const angle = degrees * Math.PI / 180;
  const corners = [[-1.6, -1.15], [1.6, -1.15], [-1.6, 1.15], [-1.6, 1.15], [1.6, -1.15], [1.6, 1.15]];
  const vertices = new Float32Array(corners.flatMap(([u, v]) => {
    const depth = distance + u * Math.sin(angle);
    const clipX = (u * Math.cos(angle) * focalPixels + phase * depth) / (width / 2);
    const clipY = (v * focalPixels + phase * depth) / (height / 2);
    // At this seed and wall width, the centre bay on the first upper floor has a closed roller.
    return [clipX, clipY, 0, depth, openingU + u, openingV + v,
      STYLE.PORTO_MODERN, ARCH.MODERN_APARTMENT, 58000, 32768, 32768, 2.85, 3.25, 3.45,
      200, 190, 180, 10.35, MAT.PLASTER, 16384 + 500, rollerRow, 128, 0, 0];
  }));
  const header = Buffer.alloc(12);
  header.writeInt32LE(1, 0);
  header.writeInt32LE(1, 4);
  header.writeInt32LE(corners.length, 8);
  writeFileSync(path, Buffer.concat([header, Buffer.from(vertices.buffer)]));
}

test('GLES historic Porto shader resolves granite arches, tall windows and blind party walls', {
  skip: needsAngle || Boolean(process.env.PT1TO1_TEST_FACADE_REFERENCE), timeout: 140_000,
}, async t => {
  const directory = mkdtempSync(join(here, '.wave19-angle-'));
  try {
    prepareRollerShaders(directory, await materialsForFixture());
    const swatch = PROFILES.findIndex(profile => profile.decoration.includes('porto-street-house'));
    const wall = PORTO_WALL.house | PORTO_WALL.frontage | PORTO_WALL.arcade;
    const corners = [[0, 0], [1, 0], [0, 1], [0, 1], [1, 0], [1, 1]];
    const header = Buffer.alloc(12);
    header.writeInt32LE(1, 0);
    header.writeInt32LE(1, 4);
    header.writeInt32LE(corners.length, 8);
    const variants = [
      ['porto', ARCH.HISTORIC_TOWNHOUSE, 0, wall],
      ['block', ARCH.CIVIC, PORTO_BLOCK_FINISH, PORTO_WALL.house | PORTO_WALL.frontage],
      ['party', ARCH.CIVIC, PORTO_BLOCK_FINISH, PORTO_WALL.house],
      ['upper', ARCH.HISTORIC_TOWNHOUSE, 0, wall | (Math.ceil(4 * PARTY_WALL_STEPS / 10.14) << PARTY_WALL_SHIFT)],
    ];
    for (const [name, arch, finish, placement] of variants) {
      const vertices = new Float32Array(corners.flatMap(([u, v]) => [
        2 * u - 1, 2 * v - 1, 0, 1, 6.1 * u, -.15 + v * 7.3,
        STYLE.PORTO_HISTORIC, arch, 52000, 32768, 32768, 3.2, 3.75, 2.45,
        146, 115, 91, 6.1, MAT.PLASTER, 16384 + 507, swatch, finish, 0, placement,
      ]));
      writeFileSync(join(directory, name + '.triangles'), Buffer.concat([header, Buffer.from(vertices.buffer)]));
    }
    renderPixels(t, directory);
    const sample = name => {
      const pixels = readFileSync(join(directory, name + '.rgba'));
      return (u, v) => {
        const x = Math.floor(u / 6.1 * width), y = Math.floor((v + .15) / 7.3 * height);
        const i = (y * width + x) * 4;
        return (pixels[i] * .2126 + pixels[i + 1] * .7152 + pixels[i + 2] * .0722) / 255;
      };
    };
    const luminance = sample('porto');
    const archCentre = luminance(1.81, 3.24), springOuter = luminance(2.36, 1.64);
    const crownOuter = luminance(2.48, 3.25);
    const frenchLow = luminance(1.80, 4.30), frenchHigh = luminance(1.80, 6.25);
    const upperPier = luminance(2.75, 5.25);
    t.diagnostic(JSON.stringify({ archCentre, springOuter, crownOuter, frenchLow, frenchHigh, upperPier }));
    assert.ok(crownOuter > Math.max(archCentre, springOuter) + .11);
    assert.ok(upperPier > Math.max(frenchLow, frenchHigh) + .18);
    const block = sample('block'), party = sample('party');
    const blockOpening = block(1.8, 5.2), blockPier = block(2.75, 5.2), partyAtOpening = party(1.8, 5.2);
    t.diagnostic(JSON.stringify({ blockOpening, blockPier, partyAtOpening }));
    assert.ok(blockPier > blockOpening + .15 && partyAtOpening > blockOpening + .15);
    const upper = sample('upper');
    const screenedArch = upper(1.81, 3.24), exposedUpper = upper(1.80, 5.25);
    t.diagnostic(JSON.stringify({ screenedArch, exposedUpper }));
    assert.ok(screenedArch > archCentre + .20 && upper(2.75, 5.25) > exposedUpper + .18);
  } finally {
    for (const name of readdirSync(directory)) unlinkSync(join(directory, name));
    rmdirSync(directory);
  }
});

test('GLES Évora facade renders ochre barras, square arcades and filtered iron grilles', {
  skip: needsAngle || Boolean(process.env.PT1TO1_TEST_FACADE_REFERENCE), timeout: 140_000,
}, async t => {
  const directory = mkdtempSync(join(here, '.wave21-angle-'));
  try {
    prepareRollerShaders(directory, await materialsForFixture(true));
    const row = PROFILES.findIndex(profile => profile.label === 'Évora intramuros frontage');
    const corners = [[0, 0], [1, 0], [0, 1], [0, 1], [1, 0], [1, 1]];
    const header = Buffer.alloc(12);
    header.writeInt32LE(1, 0);
    header.writeInt32LE(1, 4);
    header.writeInt32LE(corners.length, 8);
    for (const [name, wall] of [['town', 0], ['arcade', PORTO_WALL.arcade]]) {
      const vertices = new Float32Array(corners.flatMap(([u, v]) => [
        2 * u - 1, 2 * v - 1, 0, 1, 4.1 * u, v * 6.0,
        STYLE.EVORA_HISTORIC, ARCH.HISTORIC_TOWNHOUSE, 29600, 32768, 32768, 2.8, 3, 2.76,
        224, 214, 194, 8.28, MAT.PLASTER, 16384 + 290, row, 0, 0, wall,
      ]));
      writeFileSync(join(directory, name + '.triangles'), Buffer.concat([header, Buffer.from(vertices.buffer)]));
    }
    renderPixels(t, directory);
    const sampler = name => {
      const pixels = readFileSync(join(directory, name + '.rgba'));
      return (u, v) => {
        const i = (Math.floor(v / 6 * height) * width + Math.floor(u / 4.1 * width)) * 4;
        return [...pixels.subarray(i, i + 3)];
      };
    };
    const town = sampler('town');
    const barra = town(2.1, .34), lime = town(2.1, 2.8), corner = town(.10, 2.8);
    const grille = Array.from({ length: 30 }, (_, i) => town(1.10 + i * .016, 1.53)[0]);
    const contrast = Math.max(...grille) - Math.min(...grille);
    const arcade = sampler('arcade');
    const arch = arcade(1.38, 2.10), pier = arcade(2.76, 2.10);
    t.diagnostic(JSON.stringify({ barra, lime, corner, grille, contrast, arch, pier }));
    assert.ok(barra[0] - barra[2] > 72 && corner[0] - corner[2] > 72 && lime[2] > barra[2] + 85);
    assert.ok(contrast >= 4 && Math.max(...grille) < 24);
    assert.ok(pier[0] > arch[0] + 65);
  } finally {
    for (const name of readdirSync(directory)) unlinkSync(join(directory, name));
    rmdirSync(directory);
  }
});

function rollerMetrics(pixels, distance, degrees, phase) {
  const angle = degrees * Math.PI / 180;
  // Measure the inside of the panel including the site of both sash bars.
  // Window silhouettes and neighbouring bays are outside this crop.
  const interior = (x, y) => {
    const screenX = x + .5 - width / 2 - phase;
    const u = distance * screenX / (focalPixels * Math.cos(angle) - screenX * Math.sin(angle));
    const v = (y + .5 - height / 2 - phase) * (distance + u * Math.sin(angle)) / focalPixels;
    return Math.abs(u) < .68 && Math.abs(v) < .59;
  };
  const sample = (x, y) => pixels[(y * width + x) * 4] / 255;
  let sum = 0, energySum = 0, count = 0, differences = 0, low = 1, high = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      if (!interior(x, y)) continue;
      const value = sample(x, y);
      sum += value;
      count++;
      low = Math.min(low, value);
      high = Math.max(high, value);
      for (const [dx, dy] of [[1, 0], [0, 1]]) {
        if (!interior(x - dx, y - dy) || !interior(x + dx, y + dy)) continue;
        energySum += (sample(x - dx, y - dy) - 2 * value + sample(x + dx, y + dy)) ** 2;
        differences++;
      }
    }
  }
  assert.ok(differences >= 10, `${distance} m / ${degrees}° interior has only ${differences} differences`);
  return { energy: energySum / differences, contrast: high - low, mean: sum / count };
}

test('GLES closed rollers stay smooth in the complete facade shader at grazing angles', {
  skip: needsAngle, timeout: 140_000,
}, async t => {
  const directory = mkdtempSync(join(here, '.wave16-angle-'));
  try {
    prepareRollerShaders(directory, await materialsForFixture());
    const views = distances.flatMap(distance => (distance === 8 ? [0] : [0, 60, 75]).map(degrees => ({ distance, degrees })));
    const strip = (distance, degrees, phase) => join(directory, `panel-${distance}-${degrees}-${phase}`);
    for (const { distance, degrees } of views) {
      for (const phase of phases) writeRollerStrip(strip(distance, degrees, phase) + '.triangles', distance, degrees, phase);
    }
    renderPixels(t, directory);
    const rows = views.map(({ distance, degrees }) => {
      const metrics = phases.map(phase =>
        rollerMetrics(readFileSync(strip(distance, degrees, phase) + '.rgba'), distance, degrees, phase));
      return {
        distance, degrees, energy: Math.max(...metrics.map(row => row.energy)),
        contrast: metrics.map(row => row.contrast), mean: metrics.map(row => row.mean),
      };
    });
    t.diagnostic(JSON.stringify(rows));
    for (const row of rows.filter(row => row.distance >= 30 || row.degrees > 0)) {
      assert.ok(row.energy < .00002, `${row.distance} m / ${row.degrees}° panel energy: ${row.energy}`);
      assert.ok(Math.max(...row.contrast) <= 1 / 255 + 1e-6, 'The resolved panel tone varies by at most one byte');
      const expected = .5 * .74 * (1 - .17 * .43);
      assert.ok(row.mean.every(value => Math.abs(value - expected) < .005), 'Minification preserves the roller mean tone');
    }
    assert.ok(Math.min(...rows[0].contrast) > .058, '8 m panel retains the slat contrast');
    assert.ok(Math.min(...rows[1].contrast) > .046, '15 m head-on panel retains the slat contrast');
  } finally {
    for (const name of readdirSync(directory)) unlinkSync(join(directory, name));
    rmdirSync(directory);
  }
});
