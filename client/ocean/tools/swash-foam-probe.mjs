import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { decodeTile } from '../../../shared/tilecodec.js';
import { terrainFacetSampler } from '../../ground/terrain.js';
import { fitRochaBeach } from '../../landmarks/sul/rocha-beach.js';
import { localTimeToUtc } from '../../engine/solar.js';
import { foamPattern } from '../pattern.js';
import { coastalEffects, patchCoastalShader } from '../swash.js';
import { SURF_PERIOD, visualTide } from '../waves.js';
import { harbourWeatherSites } from './harbour-weather-probe.mjs';
import { oceanModules } from './benchmark-fixture.mjs';
import { w295Sites } from './w295-probe.mjs';

const baseline = 'b450b9a';
const side = 1024;
const date = '2026-06-21';
const time = localTimeToUtc(date, 15, 'Europe/Lisbon');
const tide = visualTide(new Date(time));
const readCameras = path => JSON.parse(readFileSync(new URL(`../../../tools/qa/cameras/${path}.json`, import.meta.url)));
const tileURL = new URL('../../../data/tiles-v10/0/0/-44/-558.bin.gz', import.meta.url);
const round = value => Number(value.toFixed(5));

function rochaHeights() {
  if (!existsSync(tileURL)) {
    console.log('SKIP: Rocha v10 tile absent; using the recorded 1.158 m sand levels');
    return [1.158, 1.158];
  }
  const tile = decodeTile(gunzipSync(readFileSync(tileURL)));
  const sample = terrainFacetSampler(tile);
  const gradient = [0, 0];
  const coordinates = [[-22519.23, -285421.69], [-22520.48, -285420.82]];
  const positions = Float32Array.from(coordinates.flatMap(([e, n]) => {
    const x = e - tile.originX, y = n - tile.originY;
    return [x, sample(x, y, gradient), -y];
  }));
  const fitted = fitRochaBeach(tile, 'gnd.sand', positions);
  const heights = [fitted[1], fitted[4]];
  for (const height of heights) assert.ok(Math.abs(height - 1.158) < 0.002, `Rocha sample ${height}`);
  return heights;
}

const fullscreen = `void main() {
  vec2 uv = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}`;

function sandMask(patch) {
  const shader = { uniforms: {}, vertexShader: '', fragmentShader: '#include <common>\nvoid main() {\n' +
    'vec4 diffuseColor = vec4(1.0); float foamProbe = 0.0;\n#include <roughnessmap_fragment>\n' +
    'gl_FragColor = vec4(swashWet, foamProbe, diffuseColor.r, 1.0);\n}' };
  patch(shader, coastalEffects());
  // Eight elevation rows, each sampled over 32 m perpendicular to shore.
  // The straight, exposed beach fixes atlas inputs and the crest phase.
  const heights = [...rochaHeights(), tide + 0.51, tide + 0.15, tide + 0.01, tide - 0.10, tide - 0.22, tide + 0.51];
  const band = `int(floor(gl_FragCoord.y / 128.0))`;
  return shader.fragmentShader
    .replace('varying vec3 vSwashPosition;', `const float testHeights[8] = float[8](${heights.map(v => v.toFixed(6)).join(', ')});
    #define vSwashPosition vec3(gl_FragCoord.x / 32.0, testHeights[${band}], gl_FragCoord.y / 19.0)`)
    .replace('uniform float oSwashEnabled, oSeabedEnabled;', 'const float oSwashEnabled = 1.0, oSeabedEnabled = 0.0;')
    .replace('uniform float oTime, oTide, oSwell, oFocus, oZone, oPreset;', `const float oTime = ${(SURF_PERIOD * 0.41).toFixed(6)},
      oTide = ${tide.toFixed(6)}, oFocus = 0.0, oZone = 0.0, oPreset = 0.0;
      #define oSwell (${band} == 7 ? 8.5 : 0.65)`)
    .replace('vec4 coast = terrainCoast(p, washSand, tile, raster, bank);',
      'vec4 coast = washSand && p.x < SWASH_REACH ? vec4(-p.x, 0.06, 1.0, 0.0) : vec4(0.0);')
    .replace('diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.68, 0.76, 0.73), foam * 0.87);', 'foamProbe = foam;');
}

function breakerMask(source, before, variant = 'breaker') {
  const first = source.indexOf('float foamMask('), last = source.indexOf('void main()', first);
  assert.ok(first > 0 && last > first, 'Surface foam function range');
  const mask = {
    breaker: before ? 'foamMask(p, dx, dy, 0.80, 0.0)' : 'foamStrands(p, dx, dy, axis, 0.80, 0.0)',
    beach: 'surfPattern(p, dx, dy, axis, 0.80, 0.0, 0., 0., 0., 0.8, 0., 1., 0.)',
    storm: 'surfPattern(p, dx, dy, axis, 0.80, 0.0, 0., 0., 0., 0., 0.9, 1., 0.)',
    rock: 'surfPattern(p, dx, dy, axis, 0.80, 0.0, 0., 0., 0., 0., 0., 7., 0.)',
    later: 'surfPattern(p - axis * 0.34, dx, dy, axis, 0.80, 0.0, 0., 0., 0., 0., 0., 7., 1.)',
    toe: 'surfPattern(p, dx, dy, axis, 0.80, 0.0, 0., 0., 0., 0., 0., 1., 0.)',
  }[variant];
  return `uniform sampler2D oFoamPattern;
${source.slice(first, last)}
void main() {
  vec2 p = gl_FragCoord.xy * (24.0 / ${side}.0);
  vec2 dx = dFdx(p), dy = dFdy(p);
  vec2 axis = vec2(1.0, 0.0);
  float foam = ${mask};
  gl_FragColor = vec4(vec3(foam), 1.0);
}`;
}

export async function writeFoamMasks(pair, directory, files) {
  const versions = [await oceanModules(true, baseline, false, ['swash']), await oceanModules(false, baseline, false, ['swash'])];
  for (const [i, version] of versions.entries()) {
    const label = i === 0 ? 'before' : 'after';
    for (const [tag, fragment] of [
      ['sand', sandMask(version.patchCoastalShader)], ['breaker', breakerMask(version.surfaceFragment, i === 0)],
      ...(i ? ['beach', 'storm', 'rock', 'later', 'toe'].map(tag => [tag, breakerMask(version.surfaceFragment, false, tag)]) : []),
    ]) {
      const name = `w315-mask-${tag}-${label}`;
      pair(name, fullscreen, fragment, '#define O_DETAIL 3\n');
      const path = join(directory, name + '.foam');
      writeFileSync(path, foamPattern());
      files.push(path);
    }
  }
}

// Measure fully enclosed dark holes in the dense foreground foam field.
// Ignore pinholes below 0.015 m² and gaps that touch the fixture boundary.
function foamField(pixels) {
  const mask = Uint8Array.from({ length: side * side }, (_, i) => Number(pixels[4 * i] >= 128));
  const coverage = mask.reduce((sum, bit) => sum + bit, 0) / mask.length;
  const lag = Math.round(side / 24);
  let along = 0, across = 0, anchors = 0;
  for (let y = 0; y < side - lag; y++) for (let x = 0; x < side - lag; x++) {
    const i = y * side + x;
    if (!mask[i]) continue;
    anchors++;
    along += mask[i + lag];
    across += mask[i + lag * side];
  }
  const pending = new Int32Array(mask.length);
  let holes = 0;
  for (let cell = 0; cell < mask.length; cell++) {
    if (mask[cell]) continue;
    mask[cell] = 1;
    pending[0] = cell;
    let length = 1, touchesEdge = false;
    function push(next) {
      if (mask[next]) return;
      mask[next] = 1;
      pending[length++] = next;
    }
    for (let i = 0; i < length; i++) {
      const next = pending[i], x = next % side, y = Math.floor(next / side);
      if (x > 0) push(next - 1); else touchesEdge = true;
      if (x < side - 1) push(next + 1); else touchesEdge = true;
      if (y > 0) push(next - side); else touchesEdge = true;
      if (y < side - 1) push(next + side); else touchesEdge = true;
    }
    if (!touchesEdge && length >= 28) holes++;
  }
  return { coverage: round(coverage), holes, along1m: round(along / anchors), across1m: round(across / anchors) };
}

export function reportFoamMasks(directory) {
  const read = (tag, label) => readFileSync(join(directory, `w315-mask-${tag}-${label}.rgba`));
  const before = foamField(read('breaker', 'before')), after = foamField(read('breaker', 'after'));
  console.log('W315 breaker masks:', JSON.stringify({ before, after }));
  assert.ok(after.coverage >= 0.08 && after.coverage < 0.35, 'Visible strands with partial coverage');
  assert.ok(before.holes > 100 && after.holes < before.holes * 0.2, 'Dense foam must stop enclosing regular dark cells');
  assert.ok(after.along1m > after.across1m + 0.12, 'Foam must stretch along its driving heading');

  const current = tag => read(tag, 'after');
  for (const tag of ['beach', 'storm']) {
    assert.ok(current(tag).equals(current('breaker')), tag + ' must preserve W315 strands byte for byte');
  }
  const pixels = current('rock'), later = current('later'), toe = current('toe');
  const rock = foamField(pixels);
  let changed = 0, contact = 0, offshore = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    changed += Number(Math.abs(later[i] - pixels[i]) > 31);
    contact += toe[i];
    offshore += pixels[i];
  }
  const motion = round(changed / (side * side));
  console.log('W328 rock wash:', JSON.stringify({ ...rock, motion, contactRatio: round(contact / offshore) }));
  assert.ok(rock.holes < 30 && rock.holes < before.holes * 0.1, 'No regular enclosed cells offshore');
  assert.ok(rock.coverage > 0.08 && rock.coverage < 0.35 && rock.along1m > rock.across1m + 0.12);
  assert.ok(contact > 2 * offshore && motion > 0.05, 'Dense contact and animated backwash');

  const sand = ['before', 'after'].map(label => {
    const bytes = read('sand', label);
    const bands = Array.from({ length: 8 }, () => ({ wet: 0, foam: 0, shade: 0 }));
    for (let i = 0; i < bytes.length; i += 4) {
      const band = bands[Math.floor(i / (4 * side * 128))];
      band.wet = Math.max(band.wet, bytes[i]);
      band.foam = Math.max(band.foam, bytes[i + 1]);
      band.shade = Math.max(band.shade, 255 - bytes[i + 2]);
      if (label === 'after' && (i / 4) % side >= 28 * 32) assert.equal(bytes[i], 0, 'Bounded flat-beach reach');
    }
    return bands;
  });
  console.log('W315 sand mask maxima:', JSON.stringify(sand));
  for (const band of [0, 1, 2, 7]) {
    assert.ok(sand[0][band].shade > 30, 'Baseline must show the excessive wet band');
    assert.deepEqual(sand[1][band], { wet: 0, foam: 0, shade: 0 });
  }
  assert.ok(sand[1][4].wet > sand[1][3].wet && sand[1][3].wet > 0, 'Wet sand fades below the run-up limit');
  assert.ok(sand[1].slice(0, 5).every(band => band.foam === 0), 'Foam requires positive water depth');
  assert.ok(sand[1].slice(5, 7).some(band => band.foam > 8), 'The waterline still has visible swash');
}

export function foamReplaySites(rockWash = false) {
  if (rockWash) {
    const poses = ['algarve-icons-w68', 'tour-w66', 'tour-national', 'wave30-winter'].flatMap(file => {
      const data = readCameras(file);
      return data.cameras ?? data;
    });
    return Object.fromEntries(['k-piedade-arches', 'w-boca-inferno', 'w-ericeira', 'ria-formosa',
      'nazare-praia-norte-storm'].map(name => {
      const shot = poses.find(camera => camera.name === name);
      return [name, { ...shot, zone: 0, height: shot.eye ?? shot.h, weather: shot.weather ?? 'clear_nortada',
        date: localTimeToUtc(shot.date ?? date, shot.time, 'Europe/Lisbon'),
        preciseCoast: true, stormProbe: true, shoreLightProbe: true }];
    }));
  }
  const cascais = harbourWeatherSites('wx-storm-cascais-marina')['wx-storm-cascais-marina'];
  const nazare = readCameras('weather-w51').cameras.find(({ name }) => name === 'wx-storm-nazare');
  const culatra = readCameras('wave29-W280').find(({ name }) => name === 'culatra-village-low');
  const controls = w295Sites();
  return {
    [cascais.name]: { ...cascais, harbourWeatherProbe: false },
    [nazare.name]: { ...cascais, ...nazare, height: 80, harbourWeatherProbe: false, shoreReflectionFixture: undefined },
    [culatra.name]: { ...culatra, zone: 0, height: culatra.h, date: time, stormProbe: true,
      preciseCoast: true, shoreLightProbe: true },
    'lisboa-belem-torre-eye': controls['lisboa-belem-torre-eye'],
    'lisboa-belem-torre-night-eye': controls['lisboa-belem-torre-night-eye'],
    'sao-jorge-faja-santo-cristo-low': controls['sao-jorge-faja-santo-cristo-low'],
  };
}

export function foamReplayFragment(source) {
  const marker = 'gl_FragColor = vec4(color, 1.0);';
  assert.ok(source.includes(marker));
  return 'uniform int oProbeTerm;\n' + source.replace(marker, `${marker}
  if (oProbeTerm == 16) gl_FragColor.rgb = vec3(foam, surfLace, surge);`);
}

export function reportFoamReplay(directory, sites) {
  for (const [site, { weather }] of Object.entries(sites)) {
    const read = (variant, term) => readFileSync(join(directory, `${site}-${variant}.bin.${term}.rgba`));
    const [before, after] = ['before', 'after'].map(label => read(label, 0));
    const masks = ['before', 'after'].map(label => read(label, 16));
    let count = 0, changed = 0, difference = 0, surgeChanged = 0;
    const coverage = [0, 0], foreground = [0, 0];
    let foregroundCount = 0;
    for (let i = 0; i < before.length; i += 4) {
      assert.equal(before[i + 3], after[i + 3], site + ' water occupancy');
      if (!before[i + 3]) continue;
      count++;
      changed += Number(before.readUInt32LE(i) !== after.readUInt32LE(i));
      for (let channel = 0; channel < 3; channel++) difference += Math.abs(before[i + channel] - after[i + channel]);
      for (let j = 0; j < masks.length; j++) coverage[j] += Number(masks[j][i] > 63);
      if (i / (4 * 1280) < 120) {
        foregroundCount++;
        for (let j = 0; j < masks.length; j++) foreground[j] += Number(masks[j][i] > 63);
      }
      surgeChanged += Number(masks[0][i + 2] !== masks[1][i + 2]);
    }
    const mean = difference / (count * 3);
    const beachControl = site === 'ria-formosa' || site === 'nazare-praia-norte-storm';
    const rocky = ['k-piedade-arches', 'w-boca-inferno', 'w-ericeira'].includes(site);
    console.log(site, beachControl || rocky ? 'W328 replay:' : 'W315 replay:', JSON.stringify({ pixels: count, changed, meanAbsoluteRgb: round(mean),
      coverage: coverage.map(value => round(value / count)),
      foreground: foreground.map(value => round(value / Math.max(1, foregroundCount))), surgeChanged }));
    assert.ok(count > 1000 && surgeChanged === 0, site + ' controls water geometry and island surge');
    if (beachControl) {
      assert.equal(changed, 0, site + ' beach colour');
      assert.ok(masks[0].equals(masks[1]), site + ' beach foam');
    }
    if (rocky) assert.ok(changed > 0 && coverage[1] > 0, site + ' must exercise visible rock wash');
    if (weather === 'storm') assert.ok(coverage[1] > 0 && coverage[1] < count * 0.4, site + ' storm foam coverage');
    if (site.includes('belem') || site.includes('culatra')) assert.ok(mean < 0.5, site + ' calm readback delta');
  }
}
