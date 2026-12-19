import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { decodeTile } from '../../../shared/tilecodec.js';
import { project, zoneForLonLat } from '../../../shared/geo.js';
import { TILE_SIZE } from '../../../shared/enums.js';
import { selectTiles, tileLeaves } from '../../engine/lod.js';
import { localTimeToUtc, timeZoneFor } from '../../engine/solar.js';
import { packedColliders } from '../../workers/tile-worker.js';
import { buildProps } from '../../props/build.js';
import { build, prepare } from '../build.js';
import { createCoastAtlas } from '../atlas.js';
import { createMarinaLights } from '../marina-lights.js';
import { visualTide } from '../waves.js';
import { marinaSites } from './marina-probe.mjs';
import { fixtureGroup } from './marina-eye-probe.mjs';

const cameras = name => JSON.parse(readFileSync(new URL(`../../../tools/qa/cameras/${name}.json`, import.meta.url), 'utf8'));

// Small, bright sources in a dark mirror texture exercise the distant-bank
// path independently of near fixture LOD and of the browser scene capture.
export function shoreReflectionFixture({ eye, right, up, back, projection, tide }) {
  const mirrorEye = [eye[0], 2 * tide - eye[1], eye[2]];
  const r = [-right[0], right[1], -right[2]], u = [up[0], -up[1], up[2]], b = [back[0], -back[1], back[2]];
  const dot = (a, v) => a[0] * v[0] + a[1] * v[1] + a[2] * v[2];
  const view = [r[0], u[0], b[0], 0, r[1], u[1], b[1], 0, r[2], u[2], b[2], 0,
    -dot(r, mirrorEye), -dot(u, mirrorEye), -dot(b, mirrorEye), 1];
  const matrix = view.map((_, i) => {
    const column = i & ~3, row = i % 4;
    return projection[row] * view[column] + projection[row + 4] * view[column + 1] +
      projection[row + 8] * view[column + 2] + projection[row + 12] * view[column + 3];
  });
  const width = 960, height = 600;
  const texture = Buffer.alloc(width * height * 4);
  const horizon = 0.5 + 0.5 * projection[5] * dot(u, [-back[0], 0, -back[2]]) / (back[0] ** 2 + back[2] ** 2);
  for (let k = 0; k < 18; k++) {
    const x = 56 + k * 49 + (k * 7) % 17;
    const y = Math.floor(height * horizon) - 2 - (k * 7) % 9;
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
      texture.set([235, 143, 57, 255], ((y + dy) * width + x + dx) * 4);
    }
  }
  return { texture, matrix };
}

export function w295Sites() {
  const name = 'lisboa-belem-torre-night-eye';
  const belem = cameras('night-w39').find(shot => shot.name === name);
  const position = cameras('wave29-W280').find(shot => shot.name === 'lisboa-belem-torre-eye');
  const jorge = cameras('wave29-W282').find(shot => shot.name === 'sao-jorge-faja-santo-cristo-low');
  const poses = [{ ...belem, lat: position.lat, lon: position.lon, h: position.h },
    { ...belem, lat: position.lat, lon: position.lon, h: 95, pitch: -0.22, name: 'belem-night-aerial' }, jorge, position];
  return {
    ...Object.fromEntries(poses.map(shot => {
      const zone = zoneForLonLat(shot.lon, shot.lat);
      return [shot.name, { ...shot, zone, height: shot.h,
        date: localTimeToUtc(shot.date, shot.time, timeZoneFor(zone)), weather: 'clear_nortada',
        stormProbe: true, preciseCoast: true, shoreLightProbe: true, marinaProbe: shot !== jorge && shot !== position,
        marinaEyeProbe: shot === poses[0], cliffProbe: shot === jorge,
        quayProbe: shot === position, shoreReflectionFixture: shot === jorge || shot === position ? undefined : shoreReflectionFixture }];
    })),
    'ponta-delgada-harbour-night': marinaSites()['ponta-delgada-harbour-night'],
  };
}

export async function auditBelemLights(createBaseline) {
  class Texture { addLayerUpdate() {} dispose() {} }
  const atlas = createCoastAtlas({ DataTexture: Texture, DataArrayTexture: Texture, Vector2: class { set() {} } });
  const lights = createMarinaLights(atlas), baseline = createBaseline?.(atlas);
  const variants = baseline ? [baseline, lights] : [lights];
  const shot = w295Sites()['lisboa-belem-torre-night-eye'];
  const [east, north] = project(0, shot.lon, shot.lat), tide = visualTide(shot.date);
  const { h, yaw, pitch } = shot;
  const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
  const f = 1 / Math.tan(67 * Math.PI / 360);
  const camera = { position: { x: 0, y: h, z: 0 }, projectionMatrix: { elements: [f * 9 / 16, 0, 0, 0, 0, f] },
    matrixWorld: { elements: [cy, 0, -sy, 0, sy * sp, cp, cy * sp, 0, sy * cp, -sp, cy * cp, 0] } };
  let attached = 0;
  for (const node of tileLeaves(selectTiles(0, east, north, 'high'))) {
    const url = new URL(`../../../data/tiles-v10/${node.key}.bin.gz`, import.meta.url);
    const size = TILE_SIZE[node.level];
    if (Math.hypot((node.x + 0.5) * size - east, (node.y + 0.5) * size - north) > 1600 + size) continue;
    const tile = existsSync(url) ? decodeTile(gunzipSync(readFileSync(url))) :
      { ...node, size, originX: node.x * size, originY: node.y * size, sea: true };
    if (node.level < 2) await prepare(tile);
    const payload = { ...tile, plugins: { ocean: build(tile).data } };
    atlas.set(node.key, payload);
    if (tile.sea || tile.level !== 0) continue;
    payload.instances = buildProps(tile, { detail: 1, yards: false, quality: 'high' }).instances;
    payload.colliders = packedColliders(tile);
    const group = fixtureGroup(tile, payload.instances, east, north, h);
    for (const selector of variants) selector.set(node.key, payload, group);
    attached++;
  }
  atlas.update(0, east, north);
  const read = ({ uniforms: { oMarinaLightCount, oMarinaLightLobes, oMarinaLightAxes } }) => ({
    lobes: Array.from(oMarinaLightLobes.value.slice(0, oMarinaLightCount.value * 4)),
    axes: Array.from(oMarinaLightAxes.value.slice(0, oMarinaLightCount.value * 4)),
  });
  const update = (selector, night = 1) => selector.update(0, east, north, camera, tide, night);
  update(lights);
  const eye = read(lights);
  update(lights, 0);
  const day = read(lights);
  camera.position.y = 95;
  for (const selector of variants) update(selector);
  const aerial = variants.map(read);
  camera.position.y = h;
  // Alternate half-metre offsets around the settled camera to defeat the
  // static-pose memo and exercise the terrain/footprint sight tests.
  const timed = variants.map(() => []);
  const counts = [];
  for (let i = 0; i < 2400; i++) {
    camera.position.x = 0.5 * Math.sin(i * 1.7);
    camera.position.z = 0.5 * Math.cos(i * 1.7);
    for (let j = 0; j < variants.length; j++) {
      const k = (i + j) % variants.length;
      const t = performance.now();
      update(variants[k]);
      if (i >= 400) timed[k].push(performance.now() - t);
    }
    if (i >= 400) counts.push(lights.uniforms.oMarinaLightCount.value);
  }
  const summarize = samples => {
    samples.sort((a, b) => a - b);
    return { mean: samples.reduce((a, b) => a + b, 0) / samples.length, p95: samples[Math.floor(samples.length * 0.95)] };
  };
  assert.ok(counts.some(count => count > 0), 'The timed replay must select lights');
  for (const selector of variants) selector.clear();
  atlas.dispose();
  return { attached, eye, day, aerial, means: timed.map(summarize), counts: summarize(counts) };
}

export function w295Fragment(shader) {
  const diagnostic = shader.replace('vec3 marinaGlitter = vec3(0.0);', 'vec3 marinaGlitter = vec3(0.0), farLights = vec3(0.0);')
    .replace('marinaGlitter += estuaryShoreGlitter', 'farLights = estuaryShoreGlitter');
  return `uniform int oProbeTerm;
uniform float oW295Cliff;
${diagnostic.replace('gl_FragColor = vec4(color, 1.0);', `
  if (oW295Cliff > 0.0) gl_FragColor = vec4(surfLace, surge, float(cliffRange), 1.0);
  else gl_FragColor = vec4(min(vec3(1.0), (oProbeTerm == 17 ? marinaGlitter : farLights) * 4.0), 1.0);`)}`;
}

export function reportW295(directory, sites) {
  for (const id of Object.keys(sites)) {
    const read = (variant, term) => readFileSync(join(directory, `${id}-${variant}.bin.${term}.rgba`));
    if (id.startsWith('sao-jorge')) {
      const before = read('before', 16), after = read('after', 16);
      let toePixels = 0, beforeFoam = 0, afterFoam = 0, surge = 0, outside = 0;
      for (let i = 0; i < after.length; i += 4) {
        if (after[i + 2] === 255) {
          toePixels++;
          beforeFoam += Number(before[i] >= 32);
          afterFoam += Number(after[i] >= 32);
          surge += Number(after[i + 1] >= 32);
        } else if (after[i] !== before[i]) outside++;
      }
      console.log(id, JSON.stringify({ toePixels, beforeFoam, afterFoam, surge, outside }));
      assert.ok(surge >= 50 && afterFoam > beforeFoam);
      assert.equal(outside, 0);
      continue;
    }
    const before = read('before', 0), after = read('after', 0);
    if (sites[id].quayProbe) {
      let restored = 0;
      for (let y = 598; y < 670; y++) for (let x = 714; x < 954; x++) {
        const i = ((719 - y) * 1280 + x) * 4 + 3;
        restored += Number(before[i] === 0 && after[i] === 255);
      }
      console.log(id, JSON.stringify({ restored }));
      assert.ok(restored > 5000);
      continue;
    }
    if (id !== 'lisboa-belem-torre-night-eye') {
      assert.ok(before.equals(after), `${id} aerial control changed`);
      assert.ok(read('before', 17).equals(read('after', 17)), `${id} aerial lamps changed`);
      console.log(id, 'byte-identical 1280 × 720 RGB8 and lamp buffers');
      continue;
    }
    const lights = read('after', 17);
    const farLights = read('after', 18);
    let reflectionPixels = 0, rows = new Set(), crestGaps = 0;
    let farPixels = 0;
    const top = new Int16Array(1280).fill(720), bottom = new Int16Array(1280);
    for (let i = 0; i < lights.length; i += 4) if (lights[i] >= 20) {
      reflectionPixels++;
      const x = (i / 4) % 1280, y = Math.floor(i / 5120);
      rows.add(y);
      top[x] = Math.min(top[x], y);
      bottom[x] = Math.max(bottom[x], y);
    }
    for (let x = 0; x < 1280; x++) for (let y = top[x] + 1; y < bottom[x]; y++) {
      crestGaps += Number(lights[(y * 1280 + x) * 4] < 20);
    }
    for (let i = 0; i < farLights.length; i += 4) farPixels += Number(farLights[i] >= 20);
    console.log(id, JSON.stringify({ reflectionPixels, farPixels, rows: rows.size, crestGaps }));
    assert.ok(!before.equals(after) && reflectionPixels >= 100 && farPixels >= 30 && rows.size >= 18 && crestGaps >= 20);
  }
}
