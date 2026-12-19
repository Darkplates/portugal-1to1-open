import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { selectTiles, tileLeaves } from '../../client/engine/lod.js';
import { buildTerrain } from '../../client/ground/terrain.js';
import { BIOME, COVER } from '../../client/landscape/biomes.js';
import { build, MODEL } from '../../client/landscape/build.js';
import { createScatterMaterial, landscapeTerrainUniforms, patchLandscapeTerrain } from '../../client/landscape/materials.js';
import { modelData } from '../../client/landscape/models.js';
import { auditThree, materialAPIs } from '../../client/render/program-audit.mjs';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { LC, TILE_SIZE, ZONE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { decodeTile, emptyTile } from '../../shared/tilecodec.js';

// These budgets and readbacks pin the terrain shader without the open-country finish.
globalThis.PORTUGAL_WILD_GROUND = 0;

const root = new URL('../../', import.meta.url);
const baseline = '354ca37';
const angle = join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
const native = process.platform === 'win32' && existsSync(join(angle, 'libEGL.dll'));
const hasBaseline = native && spawnSync('git', ['cat-file', '-e', `${baseline}:client/landscape/materials.js`],
  { cwd: root, stdio: 'ignore' }).status === 0;
const quote = value => "'" + value.replaceAll("'", "''") + "'";
const season = ['04-15', '09-25', '11-05', '12-21', '02-10', '06-21', '10-20']
  .map(date => (Date.parse(`2026-${date}T12:00Z`) - Date.UTC(2026, 0, 1)) / (365 * 86_400_000));
const cameras = JSON.parse(readFileSync(new URL('crop-season-cameras.json', import.meta.url)));
const aerial = cameras.find(shot => shot.name === 'pinhao-sep');
const road = cameras.find(shot => shot.name === 'douro-road-nov');
const viewport = { width: 1280, height: 720 };
const regions = { near: [950, 330, 1250, 450], far: [700, 190, 1100, 260] };
const coverNames = Object.fromEntries(Object.entries(COVER).map(([name, value]) => [value, name]));
const lcNames = Object.fromEntries(Object.entries(LC).map(([name, value]) => [value, name]));
const isVineyard = kind => kind === COVER.TERRACE || kind === COVER.VINE;
// Paired game RGB and native albedo from the architect's two September captures.
// Apply that local response to changes from the most recent capture at each date.
const firstSeptember = { display: [111, 106, 93], albedo: [.22457, .18841, .09812] };
const previousPose = {
  display: [[117, 117, 95], [79, 125, 77], [148, 104, 78], [114, 104, 93], [116, 107, 95]],
  albedo: [[.23828, .22802, .10283], [.10391, .32926, .05418], [.51819, .23421, .05758],
    [.24554, .18894, .10689], [.24733, .19071, .10902]],
};

function shaderFixture() {
  return {
    uniforms: {},
    vertexShader: `
      in vec3 position;
      in vec2 uv;
      uniform float testSlope, testSide;
      out vec2 testUV;
      void main() {
        gl_Position = vec4(position, 1.0);
        testUV = uv;
        vec3 normal = normalize(vec3(0.0, 1.0, testSlope));
        vec3 position = vec3(uv.x * testSide, 172.0 + uv.y * testSide * testSlope, -uv.y * testSide);
        #include <begin_vertex>
      }
    `,
    fragmentShader: `
      in vec2 testUV;
      out vec4 colour;
      void main() {
        vec3 vViewPosition = vec3(testUV.x * 450.0, 170.0, 550.0 + testUV.y * 150.0);
        mat4 viewMatrix = mat4(1.0);
        vec4 diffuseColor = vec4(0.21, 0.25, 0.12, 1.0);
        #include <color_fragment>
        colour = diffuseColor;
      }
    `,
  };
}

function writeProgram(directory, name, shader) {
  const prefix = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
  writeFileSync(join(directory, name + '.vert.glsl'),
    prefix + '#define varying out\n' + shader.vertexShader.replace(/#include <\w+>/g, ''));
  writeFileSync(join(directory, name + '.frag.glsl'),
    prefix + '#define varying in\n#define texture2D texture\n' + shader.fragmentShader.replace(/#include <\w+>/g, ''));
}

function preparedFixture(patch, uniforms) {
  const shader = shaderFixture();
  patch(shader, uniforms());
  return shader;
}

function poseProgram(terrain, pose, maskOnly = false) {
  const { width, height } = viewport;
  const halfFov = Math.tan(67 * Math.PI / 360);
  const canopy = terrain.fragmentShader.includes('vec4 vineCanopy');
  return {
    vertexShader: terrain.vertexShader.slice(0, terrain.vertexShader.indexOf('in vec3 position;')) + `
      in vec3 position, normal;
      uniform vec3 testTileOffset;
      out vec3 testView;
      void main() {
        testView = position + testTileOffset;
        float c = ${Math.cos(pose.pitch)}, s = ${Math.sin(pose.pitch)};
        float yawCos = ${Math.cos(pose.yaw).toFixed(12)}, yawSin = ${Math.sin(pose.yaw).toFixed(12)};
        float east = yawCos * testView.x - yawSin * testView.z;
        float south = yawSin * testView.x + yawCos * testView.z;
        float depth = s * testView.y - c * south;
        float vertical = c * testView.y + s * south;
        gl_Position = vec4(east / ${halfFov * width / height}, vertical / ${halfFov}, depth - 0.2, depth);
        ${terrain.vertexShader.slice(terrain.vertexShader.indexOf('lsGround ='), terrain.vertexShader.lastIndexOf('}'))}
      }`,
    fragmentShader: maskOnly
      ? terrain.fragmentShader.slice(0, terrain.fragmentShader.indexOf('in vec2 testUV;')) + `
        in vec3 testView;
        out vec4 colour;
        void main() {
          vec4 mask = texture2D(lsMask, clamp(lsGround.xy / lsTile.z, 0.0, 1.0));
          colour = vec4(round(mask.rg * 255.0), lsTile.w, length(testView));
        }`
      : terrain.fragmentShader.replace('in vec2 testUV;', 'in vec3 testView;')
        .replace('vec3 vViewPosition = vec3(testUV.x * 450.0, 170.0, 550.0 + testUV.y * 150.0);',
          'vec3 vViewPosition = -testView;')
        .replace('void lsShadeTerrain(', 'float testCanopy = 0.0;\nvoid lsShadeTerrain(')
        .replace('color = mix(color, vineCanopy.rgb, vineCanopy.a);', '$&\n  testCanopy = vineCanopy.a;')
        .replace('colour = diffuseColor;', `colour = vec4(diffuseColor.rgb, ${canopy ? 'testCanopy' : 'length(testView)'});`),
  };
}

async function writePoseTiles(directory, pose, name) {
  const zone = ZONE.MAINLAND;
  const [e, n] = project(zone, pose.lon, pose.lat);
  const rows = [];
  let terraces = 0, tagged = 0;
  for (const tile of tileLeaves(selectTiles(zone, e, n, 'high'))) {
    const { level, x, y, key } = tile;
    const size = TILE_SIZE[level];
    const east = x * size - e, north = y * size - n;
    // The aerial probes face north-east. The road probe needs every nearby leaf.
    if (name === 'aerial' && (east + size < 0 || north + size < 0 || north > 45_000 ||
        east > (north + size) * 1.15)) continue;
    if (name === 'road' && Math.hypot(Math.max(east, -east - size, 0), Math.max(north, -north - size, 0)) > 500) continue;
    const path = new URL(`data/tiles-v10/${key}.bin.gz`, root);
    if (!existsSync(path)) continue;
    const raw = decodeTile(gunzipSync(readFileSync(path)));
    const id = `${name}-${level}-${x}-${y}`;
    const { meshes, plugins: { landscape } } = await buildTilePayload({ ...tile, quality: 'high' }, raw, {
      ground: { buildTerrain: (tile, opts) => buildTerrain(tile, opts).meshes[0] },
      plugins: level < 3 ? { landscape: build } : {},
    });
    const mesh = meshes.find(mesh => mesh.key === 'gnd.terrain');
    const vertices = new Float32Array(mesh.positions.length * 2);
    for (let i = 0; i < mesh.positions.length; i += 3) {
      vertices.set(mesh.positions.subarray(i, i + 3), 2 * i);
      vertices.set(mesh.normals.subarray(i, i + 3), 2 * i + 3);
    }
    writeFileSync(join(directory, id + '.vertices'), vertices);
    writeFileSync(join(directory, id + '.indices'), Uint32Array.from(mesh.indices));
    writeFileSync(join(directory, id + '.rgba'), landscape?.mask ?? Uint8Array.of(0, 0, 0, 0));
    if (landscape?.biome === BIOME.DOURO) for (let i = 0; i < landscape.mask.length; i += 4) {
      if (landscape.mask[i + 1] !== COVER.TERRACE) continue;
      terraces++;
      tagged += Number(landscape.mask[i] === LC.VINEYARD);
    }
    rows.push([id, landscape?.side ?? 1, x * size, y * size, size, landscape?.biome ?? 0,
      east, -pose.h, -north]);
  }
  if (rows.length) writeFileSync(join(directory, `${name}.tsv`), rows.map(row => row.join('\t')).join('\n'));
  return { tiles: rows.length, terraces, tagged };
}

function poseSamples(buffer, [left, top, right, bottom]) {
  const { width, height } = viewport;
  const samples = [];
  for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) {
    const offset = ((height - 1 - y) * width + x) * 16;
    samples.push([0, 4, 8, 12].map(channel => buffer.readFloatLE(offset + channel)));
  }
  return samples;
}

function describeMask(samples) {
  const counts = {}, terraces = {};
  for (const [lc, kind, biome, distance] of samples) {
    const name = distance ? coverNames[kind] : 'NO_TERRAIN';
    counts[name] = (counts[name] ?? 0) + 1;
    if (kind === COVER.TERRACE || kind === COVER.SCHIST_TERRACE || kind === COVER.POIO) {
      const source = `${name}/${lcNames[lc]}/${biome}`;
      terraces[source] = (terraces[source] ?? 0) + 1;
    }
  }
  return { counts, terraces };
}

function average(samples, channel) {
  return samples.reduce((sum, pixel) => sum + pixel[channel], 0) / samples.length;
}

function percentile(samples, fraction) {
  const sorted = samples.toSorted((a, b) => a - b);
  return sorted[Math.floor(fraction * (sorted.length - 1))];
}

function estimateDisplay(day, albedo) {
  const linear = byte => ((byte / 255 + 0.055) / 1.055) ** 2.4;
  return previousPose.display[day].map((byte, i) => {
    const response = (linear(previousPose.display[1][i]) - linear(firstSeptember.display[i])) /
      (previousPose.albedo[1][i] - firstSeptember.albedo[i]);
    const adjusted = linear(byte) + response * (albedo[i] - previousPose.albedo[day][i]);
    return 255 * (1.055 * Math.max(0, adjusted) ** (1 / 2.4) - 0.055);
  });
}

const mean = values => values.reduce((sum, v) => sum + v, 0) / values.length;
function variance(values) {
  const middle = mean(values);
  return mean(values.map(value => (value - middle) ** 2));
}

function terraceContrast(mask, pixels, width) {
  let total = 0, count = 0;
  for (let x = 0; x < width; x++) {
    let profile = [];
    for (let i = x; i <= mask.length + x; i += width) {
      if (mask[i]?.[1] === COVER.TERRACE) {
        const [r, g, b] = pixels[i];
        profile.push(0.2126 * r + 0.7152 * g + 0.0722 * b);
      } else if (profile.length) {
        if (profile.length >= 8) {
          total += variance(profile) * profile.length;
          count += profile.length;
        }
        profile = [];
      }
    }
  }
  assert.ok(count > 5000, 'vertical terrace profiles must cover a substantial part of the near region');
  return Math.sqrt(total / count);
}

function verifyPose(t, directory, { tiles, terraces, tagged }) {
  if (!tiles) {
    t.diagnostic('Pinhão camera regression unavailable without the local v10 tile bake');
    return;
  }
  assert.ok(terraces > 1000);
  t.diagnostic(`Douro terrace cells in replay tiles: ${terraces}; original LC.VINEYARD: ${tagged}`);
  const mask = readFileSync(join(directory, 'aerial-mask.bin'));
  const frames = Array.from({ length: 5 }, (_, day) => readFileSync(join(directory, `aerial-${day}-1.bin`)));
  const base = readFileSync(join(directory, 'aerial-2-0.bin'));
  for (const [region, rect] of Object.entries(regions)) {
    const samples = poseSamples(mask, rect);
    const distribution = describeMask(samples);
    const vines = samples.flatMap(([, kind], i) => isVineyard(kind) ? [i] : []);
    assert.ok(vines.length / samples.length > (region === 'near' ? 0.85 : 0.60), region);
    assert.ok(distribution.terraces['TERRACE/VINEYARD/1'] > 0, region);
    t.diagnostic(`Pinhão ${region}: ${JSON.stringify(distribution)}`);
    const distances = vines.map(i => samples[i][3]);
    t.diagnostic(`Pinhão ${region} vineyard distance p10/p50/p90: ${[0.1, 0.5, 0.9].map(p =>
      Math.round(percentile(distances, p))).join('/')}`);

    const images = frames.map(frame => poseSamples(frame, rect));
    const canopies = images.map(pixels => average(vines.map(i => pixels[i]), 3));
    const albedos = images.map(pixels => [0, 1, 2].map(channel => average(pixels, channel)));
    const estimate = region === 'near' ? albedos.map((rgb, day) => estimateDisplay(day, rgb)) : null;
    for (let day = 0; day < frames.length; day++) {
      t.diagnostic(`Pinhão ${region} ${['Apr', 'Sep', 'Nov', 'Dec', 'Feb'][day]}: canopy ${canopies[day].toFixed(3)}, ` +
        `linear ${albedos[day].map(v => v.toFixed(5)).join('/')}` +
        (estimate ? `, estimated display RGB ${estimate[day].map(v => v.toFixed(1)).join('/')}` : ''));
    }
    for (const pixels of images) assert.ok(pixels.every(pixel => pixel[3] <= 0.62 + 1e-6), region);
    assert.ok(canopies[0] > 0.08 && canopies[0] < 0.25, region);
    assert.ok(canopies[3] < 0.001 && canopies[4] < 0.001, region);

    if (region === 'near') {
      const [spring, september, november, december, february] = estimate;
      const greenness = rgb => rgb[1] - rgb[0];
      const chroma = rgb => Math.max(...rgb) - Math.min(...rgb);
      const width = rect[2] - rect[0];
      const baselineContrast = terraceContrast(samples, poseSamples(base, rect), width);
      const contrast = [1, 2].map(day => terraceContrast(samples, images[day], width) / baselineContrast);
      t.diagnostic(`Pinhão terrace profile σ vs pre-W195 (Sep/Nov): ${contrast.map(v => v.toFixed(3)).join('/')}`);
      assert.ok(contrast.every(value => value >= 2 / 3), 'terrace stripe contrast');
      assert.ok(greenness(september) >= 8 && greenness(september) <= 20, 'September green minus red');
      assert.ok(chroma(september) <= 40, 'September chroma');
      assert.ok(-greenness(november) >= 15 && -greenness(november) <= 35, 'November red minus green');
      assert.ok(chroma(november) <= 70, 'November chroma');
      assert.ok(greenness(spring) > greenness(february) + 3);
      assert.ok(difference(december, previousPose.display[3]) < 2);
      assert.ok(difference(february, previousPose.display[4]) < 2);
      assert.ok(december[0] > december[1] && february[0] > february[1]);
    }
  }
}

function verifyRoad(t, directory, { tiles }) {
  if (!tiles) {
    t.diagnostic('Douro road camera regression unavailable without the local v10 tile bake');
    return;
  }
  const read = name => readFileSync(join(directory, `road-${name}.bin`));
  const mask = read('mask'), base = read('2-0'), result = read('2-1');
  const counts = { total: 0, vine: 0, terrace: 0, leftClose: 0, changed: 0 };
  let totalDelta = 0, flatDelta = 0, leftCloseDelta = 0;
  for (let i = 0; i < mask.length; i += 16) {
    const kind = mask.readFloatLE(i + 4), biome = mask.readFloatLE(i + 8), distance = mask.readFloatLE(i + 12);
    if (distance <= 0 || distance > 300 || biome !== BIOME.DOURO) continue;
    const delta = difference(means(base, i / 16, 1), means(result, i / 16, 1));
    counts.total++;
    counts.changed += Number(delta > 1e-6);
    totalDelta += delta;
    if (kind === COVER.TERRACE) counts.terrace++;
    if (kind === COVER.VINE) {
      counts.vine++;
      flatDelta = Math.max(flatDelta, delta);
    }
    if (distance < 40 && i / 16 % viewport.width < viewport.width / 2) {
      counts.leftClose++;
      leftCloseDelta = Math.max(leftCloseDelta, delta);
    }
    assert.equal(result.readFloatLE(i + 12), 0, 'near Douro terrain canopy');
  }
  const meanDelta = totalDelta / counts.total;
  t.diagnostic(`Douro road ground up to 300 m at ${road.h.toFixed(2)} m ASL: ${JSON.stringify(counts)}, ` +
    `mean RGB delta ${meanDelta.toExponential(2)}, flat/left max ${flatDelta.toExponential(2)}/${leftCloseDelta.toExponential(2)}`);
  assert.ok(counts.vine > 1000 && counts.terrace > 1000 && counts.leftClose > 1000);
  assert.ok(flatDelta <= 1e-6, 'flat near vineyard ground must match pre-W195');
  // The separately compiled shaders can differ on subpixel terrace edges.
  assert.ok(meanDelta < 1e-4 && counts.changed / counts.total < 0.001, 'the near terrain must match pre-W195');
  assert.ok(leftCloseDelta <= 1e-6, 'the close ground left of the road must match pre-W195');
}

const vineModel = modelData()[MODEL.VINE];
const leafIndex = vineModel.parts.indexOf(1) * 3;
const vineGreen = Array.from(vineModel.colors.slice(leafIndex, leafIndex + 3));

function writeHandoffProgram(directory, terrain) {
  const fixture = { ...terrain };
  fixture.fragmentShader = terrain.fragmentShader.slice(0, terrain.fragmentShader.indexOf('in vec2 testUV;')) + `
    in vec2 testUV;
    out vec4 colour;
    void main() {
      vec2 site = vec2(49254.46 + 245.0 * testUV.x, 169144.80);
      vec3 state = lsVineSeason(lsSeason, site);
      vec3 green = vec3(${vineGreen.join(', ')});
      vec3 leaf = lsVinePigment(green, state, 0.0);
      vec3 soil = vec3(0.24, 0.16, 0.09);
      float phase = testUV.x * 17.0;
      float width = gl_FragCoord.y < 1.0 ? 0.12 : (gl_FragCoord.y < 2.0 ? 0.48 : 1.5);
      vec4 canopy = lsVineCanopy(soil, state, phase, width, 0.22, vec2(0.0));
      vec3 crop = mix(soil, canopy.rgb, canopy.a);
      if (gl_FragCoord.y >= 4.0) crop = leaf;
      else if (gl_FragCoord.y >= 3.0) {
        // At the High cutoff 12% of the vine instances are still eligible.
        // Composite that fraction of shared leaf pigment on the resolved row.
        float cover = 0.22 * step(0.08, state.x);
        crop = mix(crop, leaf, 0.12 * lsCropRows(phase, 0.12, cover));
      }
      if (gl_FragCoord.y >= 5.0) {
        float distance = mix(110.0, 520.0, testUV.x);
        vec2 projected = lsVineProjection(vec3(0.0, 0.25, 0.9682458) * distance, mat3(1.0));
        soil = vec3(0.24, 0.16, 0.09);
        vec3 parcelState = lsVineSeason(lsSeason, lsVineParcel(vec2(127.0, 42.0) / 255.0, false, 0.0, phase), true);
        canopy = lsVineCanopy(soil, parcelState, phase, 1.5, 0.22, vec2(projected.x, 1.0));
        crop = mix(vec3(0.24, 0.16, 0.09), mix(soil, canopy.rgb, min(0.62, canopy.a)), projected.y);
        if (gl_FragCoord.y >= 6.0 && distance < 365.0) {
          float density = 1.0 - 0.88 * clamp((distance - 125.0) / 240.0, 0.0, 1.0);
          crop = mix(crop, leaf, density * lsCropRows(phase, 1.5, 0.22 * state.x));
        }
        if (gl_FragCoord.y >= 7.0) {
          vec2 overhead = lsVineProjection(vec3(0.0, distance, 0.0), mat3(1.0));
          vec4 overheadCanopy = lsVineCanopy(soil, parcelState, phase, 1.5, 0.22, vec2(overhead.x, 1.0));
          crop = vec3(min(0.62, canopy.a) * projected.y, overheadCanopy.a * overhead.y, projected.y);
        }
      }
      if (gl_FragCoord.y >= 8.0) {
        // Mapped parcels remain uniform over different heights and row phases.
        // Unmapped terraces group at wall contours from the same world heights.
        float field = gl_FragCoord.y < 9.0 ? 17.0 + 26.0 * floor(testUV.x * 8.0) : 0.0;
        vec2 key = lsVineParcel(vec2(127.0, field) / 255.0, true, 24.0 * testUV.x, phase);
        state = lsVineSeason(lsSeason, key, true);
        crop = lsVinePigment(green, state, 1.0);
      }
      colour = vec4(crop, state.y);
    }
  `;
  writeProgram(directory, 'handoff', fixture);
}

const surfaces = [
  ['terrace', COVER.TERRACE, LC.VINEYARD, BIOME.DOURO, 0.31],
  ['vine', COVER.VINE, LC.VINEYARD, BIOME.DOURO, 0],
  ['trellis', COVER.TRELLIS, LC.VINEYARD, BIOME.MINHO, 0],
  ['schist', COVER.SCHIST_TERRACE, LC.VINEYARD, BIOME.BEIRAS, 0.30],
  ['poio-vine', COVER.POIO, LC.VINEYARD, BIOME.MADEIRA, 0.27, ZONE.MADEIRA],
  ['poio-field', COVER.POIO, LC.FARMLAND, BIOME.MADEIRA, 0.27, ZONE.MADEIRA],
  ['poio-banana', COVER.BANANA_POIO, LC.ORCHARD, BIOME.MADEIRA, 0.27, ZONE.MADEIRA],
  ['almond', COVER.ALMOND, LC.ORCHARD, BIOME.TRAS_OS_MONTES, 0],
  ['chestnut', COVER.CHESTNUT, LC.ORCHARD, BIOME.TRAS_OS_MONTES, 0],
  ['pear', COVER.PEAR, LC.ORCHARD, BIOME.RIBATEJO, 0],
  ['fig', COVER.FIG, LC.ORCHARD, BIOME.ALGARVE, 0],
  ['olive', COVER.OLIVE, LC.OLIVE_GROVE, BIOME.ALENTEJO, 0],
  ['orange', COVER.ORANGE, LC.ORCHARD, BIOME.ALGARVE, 0],
  ['montado', COVER.MONTADO, LC.CORK_OAK, BIOME.ALENTEJO, 0],
  ['sado', COVER.TIDAL_MARSH, LC.WETLAND, BIOME.RIBATEJO, 0],
  ['geres', COVER.FOREST, LC.FOREST_MIXED, BIOME.MINHO, 0.31],
  ['paul', COVER.SCRUB, LC.SCRUB, BIOME.MADEIRA, 0.1, ZONE.MADEIRA],
  ['sete', COVER.GRASS, LC.GRASS, BIOME.AZORES, 0.12, ZONE.AZORES_E],
];

function writeSurfaces(directory) {
  const rows = surfaces.map(([name, cover, lc, biome, slope, zone = ZONE.MAINLAND]) => {
    writeFileSync(join(directory, name + '.rgba'), Uint8Array.of(lc, cover, 0, 0));
    return [name, 1, 49_152, 168_960, 512, biome, zone, slope];
  });
  const observed = [];
  for (const [level, x, y, slope] of [[0, 96, 331, 0.32], [1, 24, 82, 0.29], [2, 6, 20, 0.25]]) {
    const path = new URL(`data/tiles-v10/0/${level}/${x}/${y}.bin.gz`, root);
    if (!existsSync(path)) continue;
    const { data } = build(decodeTile(gunzipSync(readFileSync(path))));
    const name = `pinhao-l${level}`;
    writeFileSync(join(directory, name + '.rgba'), data.mask);
    rows.push([name, data.side, data.originX, data.originY, data.size, data.biome, data.zone, slope]);
    observed.push({ name, mask: data.mask, side: data.side });
  }
  writeFileSync(join(directory, 'surfaces.tsv'), rows.map(row => row.join('\t')).join('\n'));
  return observed;
}

function means(buffer, start = 0, count = buffer.length / 16) {
  const rgb = [0, 0, 0];
  for (let i = start; i < start + count; i++) {
    for (let k = 0; k < rgb.length; k++) rgb[k] += buffer.readFloatLE(i * 16 + k * 4);
  }
  return rgb.map(value => value / count);
}

function difference(a, b) {
  return Math.max(...a.map((value, i) => Math.abs(value - b[i])));
}

test('all terrain LODs can distinguish vine poios from other terraced crops', () => {
  for (const level of [0, 1, 2, 3]) {
    const tile = emptyTile(ZONE.MADEIRA, level, -10, -5);
    const { n, heights } = tile.terrain;
    for (let y = 0; y < n; y++) heights.fill(200 + y * (tile.size / (n - 1)) * 0.30, y * n, (y + 1) * n);
    const { cls } = tile.landcover;
    cls.fill(LC.VINEYARD, 0, cls.length / 4);
    cls.fill(LC.FARMLAND, cls.length / 4, cls.length / 2);
    const { mask } = build(tile, { biome: 'MADEIRA' }).data;
    assert.deepEqual([...mask.subarray(0, 2)], [LC.VINEYARD, COVER.POIO]);
    assert.deepEqual([...mask.subarray(mask.length / 4, mask.length / 4 + 2)], [LC.FARMLAND, COVER.POIO]);
  }
});

test('scattered vine leaves and terrain use the same pigment and season code', () => {
  const terrain = preparedFixture(patchLandscapeTerrain, landscapeTerrainUniforms);
  const scatter = shaderFixture();
  createScatterMaterial({ THREE: auditThree }).onBeforeCompile(scatter);
  for (const [part, pattern] of [
    ['vertexShader', /vec3 lsVineSeason[\s\S]+?\n}/],
    ['fragmentShader', /vec3 lsVinePigment[\s\S]+?\n}/],
  ]) {
    assert.ok(scatter[part].match(pattern));
    assert.equal(scatter[part].match(pattern)[0], terrain.fragmentShader.match(pattern)[0]);
  }
  assert.match(scatter.vertexShader, /treeSeasonSite\(modelMatrix, TREE_INSTANCE_ROOT\)\.xz/);
  assert.match(scatter.fragmentShader, /lsVinePigment\(pigment, lsVineState, 0\.0\)/);
});

test('High crop readback preserves the Douro parcel pattern, terrace contrast and near handoff', {
  skip: !hasBaseline && 'Native ANGLE or the pre-W195 revision is unavailable',
}, async t => {
  const directory = mkdtempSync(join(tmpdir(), 'portugal-crop-test-'));
  t.after(() => {
    for (const file of readdirSync(directory)) unlinkSync(join(directory, file));
    rmdirSync(directory);
  });
  const before = (await materialAPIs(baseline)).landscape;
  const baselineTerrain = preparedFixture(before.patchLandscapeTerrain, before.landscapeTerrainUniforms);
  writeProgram(directory, 'baseline', baselineTerrain);
  const terrain = preparedFixture(patchLandscapeTerrain, landscapeTerrainUniforms);
  writeProgram(directory, 'crop', terrain);
  writeHandoffProgram(directory, terrain);
  const tiles = writeSurfaces(directory);
  const aerialTiles = await writePoseTiles(directory, aerial, 'aerial');
  const roadTiles = await writePoseTiles(directory, road, 'road');
  for (const [name, camera] of [['aerial', aerial], ['road', road]]) {
    writeProgram(directory, `${name}-mask`, poseProgram(terrain, camera, true));
    writeProgram(directory, `${name}-base`, poseProgram(baselineTerrain, camera));
    writeProgram(directory, `${name}-crop`, poseProgram(terrain, camera));
  }
  const sources = ['client/sky/tools/AngleSmoke.cs', 'client/sky/tools/AngleDaylight.cs',
    'client/render/AngleOcclusion.cs', 'test/landscape/AngleSnow.cs', 'test/landscape/AngleCrops.cs']
    .map(path => quote(fileURLToPath(new URL(path, root))));
  const command = `$ErrorActionPreference = 'Stop'
    Add-Type -Path @(${sources.join(', ')})
    [SkyAngleSmoke]::RunCrops(${quote(angle)}, ${quote(directory)}, [single[]]@(${season.join(', ')}))`;
  t.diagnostic(execFileSync('powershell.exe', ['-NoProfile', '-Command', command], { encoding: 'utf8' }).trim());

  const frame = (name, day, version = 1) => readFileSync(join(directory, `${name}-${day}-${version}.bin`));
  verifyPose(t, directory, aerialTiles);
  verifyRoad(t, directory, roadTiles);
  for (const name of ['poio-field', 'poio-banana', 'sado', 'geres', 'paul']) {
    for (let day = 0; day < season.length; day++) assert.ok(frame(name, day).equals(frame(name, day, 0)), name);
  }
  // W357 resolves evergreen crowns, cistus and grazing patches in these controls.
  // They must change locally without picking up the deciduous autumn palette.
  for (const name of ['olive', 'orange', 'sete', 'montado']) {
    for (let day = 0; day < season.length; day++) {
      const current = frame(name, day), reference = frame(name, day, 0);
      let changed = 0;
      for (let i = 0; i < current.length; i += 16) {
        const green = current.readFloatLE(i + 4);
        assert.ok(Number.isFinite(green) && green >= 0);
        if (Math.abs(green - reference.readFloatLE(i + 4)) > 0.003) changed++;
      }
      assert.ok(changed > current.length / 1600, name + ' lacks local contrast');
      assert.ok(difference(means(current), means(reference)) < 0.10, name + ' mean shift');
    }
  }
  function report(name, before, current) {
    const format = colours => colours.map(rgb => rgb.map(value => value.toFixed(3)).join('/')).join(' ');
    t.diagnostic(`${name} (Apr/Sep/Nov/Dec/Feb/Jun/Oct, linear RGB): ${format(before)} → ${format(current)}`);
  }
  for (const name of ['vine', 'trellis', 'terrace', 'schist', 'poio-vine']) {
    const before = season.map((_, day) => means(frame(name, day, 0)));
    const current = season.map((_, day) => means(frame(name, day)));
    report(name, before, current);
    const [spring, harvest, autumn, winter, february, summer] = current;
    assert.ok(difference(spring, harvest) > 0.008, name);
    assert.ok(autumn[0] > harvest[0] + 0.02 && autumn[0] > autumn[1], name);
    assert.ok(summer[1] - summer[0] > winter[1] - winter[0] + 0.014, name);
    assert.ok(difference(winter, february) < 0.001, name);
  }
  const blossom = means(frame('almond', 4));
  const bare = means(frame('almond', 3));
  t.diagnostic(`Almond bare → February blossom: ${bare.map(x => x.toFixed(3))} → ${blossom.map(x => x.toFixed(3))}`);
  assert.ok(blossom[0] > bare[0] + 0.025 && blossom[2] > bare[2] + 0.02);
  for (const name of ['chestnut', 'pear', 'fig']) {
    const harvest = means(frame(name, 1)), autumn = means(frame(name, 2)), winter = means(frame(name, 3));
    t.diagnostic(`${name} (Sep/Nov/Dec): ${[harvest, autumn, winter].map(rgb => rgb.map(x => x.toFixed(3)).join('/')).join(' ')}`);
    assert.ok(autumn[0] - autumn[2] > winter[0] - winter[2] + 0.006 && autumn[0] > harvest[0] + 0.005, name);
    assert.ok(harvest[1] - harvest[0] > winter[1] - winter[0], name);
  }

  let maxHandoff = 0, maxOverlay = 0, maxRamp = 0, maxCutoff = 0;
  for (let day = 0; day < season.length; day++) {
    const handoff = readFileSync(join(directory, `handoff-${day}.bin`));
    const [resolved, transition, unresolved, withScatter] = [0, 1, 2, 3].map(row => means(handoff, row * 256, 256));
    maxHandoff = Math.max(maxHandoff, difference(resolved, unresolved), difference(transition, unresolved));
    maxOverlay = Math.max(maxOverlay, difference(withScatter, unresolved));
    const terrainRow = 5 * 256, scatterRow = 6 * 256;
    for (let x = 1; x < 256; x++) {
      maxRamp = Math.max(maxRamp, difference(means(handoff, terrainRow + x - 1, 1), means(handoff, terrainRow + x, 1)));
    }
    const firstWithoutScatter = Math.ceil((365 - 110) * 256 / (520 - 110) - 0.5);
    maxCutoff = Math.max(maxCutoff, difference(means(handoff, scatterRow + firstWithoutScatter - 1, 1),
      means(handoff, scatterRow + firstWithoutScatter, 1)));
    if (day === 1) {
      const [oblique, overhead] = means(handoff, 8 * 256 - 1, 1);
      assert.ok(oblique >= 0.55 && oblique <= 0.62 + 1e-6 && overhead < 0.23);
    }
    if (day === 2) {
      for (const [row, name] of [[8, 'mapped vineyards'], [9, 'unmapped terrace blocks']]) {
        const parcels = Array.from({ length: 8 }, (_, parcel) => Array.from({ length: 32 }, (_, x) => {
          const [red, green] = means(handoff, row * 256 + parcel * 32 + x, 1);
          return green / red;
        }));
        const within = mean(parcels.map(variance)), between = variance(parcels.map(mean));
        t.diagnostic(`November ${name} hue variance between/within: ${between.toExponential(3)}/${within.toExponential(3)}`);
        assert.ok(between > 0.004 && between > 10 * within, name);
      }
    }
    if (day === 6) {
      const autumn = Array.from({ length: 256 }, (_, x) => handoff.readFloatLE((8 * 256 + x) * 16 + 12));
      const span = Math.max(...autumn) - Math.min(...autumn);
      t.diagnostic(`20 October autumn window variation: ${span.toFixed(3)}`);
      assert.ok(span > 0.12);
    }
  }
  t.diagnostic(`Largest mean channel gap across row footprints: ${maxHandoff.toFixed(6)}`);
  t.diagnostic(`Largest gap with the remaining High scatter coverage: ${maxOverlay.toFixed(6)}`);
  assert.ok(maxHandoff < 0.003);
  assert.ok(maxOverlay < 0.01);
  t.diagnostic(`Largest distance-ramp step per 1.60 m: ${maxRamp.toFixed(6)}, cutoff with scatter: ${maxCutoff.toFixed(6)}`);
  assert.ok(maxRamp < 0.007);
  assert.ok(maxCutoff < 0.025);
  for (const { name, mask, side } of tiles) {
    const vineyardPixels = [];
    for (let y = 0; y < 128; y++) for (let x = 0; x < 256; x++) {
      const cell = Math.floor((y + 0.5) * side / 128) * side + Math.floor((x + 0.5) * side / 256);
      const kind = mask[4 * cell + 1];
      if (isVineyard(kind)) vineyardPixels.push(y * 256 + x);
    }
    assert.ok(vineyardPixels.length > 1000, name);
    function vineyardMean(buffer) {
      const totals = [0, 0, 0];
      for (const i of vineyardPixels) {
        for (let k = 0; k < totals.length; k++) totals[k] += buffer.readFloatLE(i * 16 + k * 4);
      }
      return totals.map(value => value / vineyardPixels.length);
    }
    const before = season.map((_, day) => vineyardMean(frame(name, day, 0)));
    const current = season.map((_, day) => vineyardMean(frame(name, day)));
    report(`${name} (${vineyardPixels.length} vineyard pixels)`, before, current);
    assert.ok(difference(before[1], before[2]) < 0.00001, name);
    assert.ok(current[2][0] > current[1][0] + 0.025, name);
  }
});
