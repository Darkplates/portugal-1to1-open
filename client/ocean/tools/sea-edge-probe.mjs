import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { project, tileOf, zoneForLonLat } from '../../../shared/geo.js';
import { localTimeToUtc, timeZoneFor } from '../../engine/solar.js';
import { coastForTile } from '../../ground/coast-source.js';
import { seaHorizon } from '../horizon.js';
import { visualTide } from '../waves.js';
import { COAST_FIXTURE_FOV } from './benchmark-fixture.mjs';
import { shoreLightSites } from './shore-light-probe.mjs';

const WIDTH = 2560, HEIGHT = 1440;
const TAN_HALF_FOV = Math.tan(COAST_FIXTURE_FOV * Math.PI / 360);
const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

export function seaEdgeSites() {
  const shots = JSON.parse(readFileSync(
    new URL('../../../tools/qa/cameras/wave30-old-defects.json', import.meta.url), 'utf8'));
  const sites = ['d26-d32-sagres', 'd32-fanal', 'd52-espichel'].map(name => {
    const shot = shots.find(shot => shot.name === name);
    const zone = zoneForLonLat(shot.lon, shot.lat);
    return [name, {
      ...shot, zone, height: shot.h, date: localTimeToUtc(shot.date, shot.time, timeZoneFor(zone)),
      weather: 'clear_nortada', stormProbe: true, sprayProbe: true, preciseCoast: true,
      horizonProbe: name !== 'd52-espichel', shoreLightProbe: name === 'd52-espichel',
    }];
  });
  const controls = shoreLightSites();
  for (const name of ['foz-noon', 'foz-dusk', 'marinha', 'nazare-praia-norte-clear', 'nazare-praia-norte-storm']) {
    sites.push([name, { ...controls[name], shoreLightProbe: false }]);
  }
  return Object.fromEntries(sites);
}

export function seaEdgeFoamFragment(shader) {
  const output = 'gl_FragColor = vec4(color, 1.0);';
  if (!shader.includes(output)) throw new Error('Missing ocean colour output');
  return 'uniform int oProbeTerm;\n' + shader
    .replace(output, 'gl_FragColor = vec4(surfLace, foamAtSea, shore / 160.0, 1.0);')
    .replace('foam = max(foam, surfLace);', 'float foamAtSea = foam;')
    .replace('  float coverage = (breaker *', `  if (oProbeTerm == 17) breaker = 0.0;
  if (oProbeTerm == 18) { rock = 0.0; impact = 0.0; }
  float coverage = (breaker *`);
}

// Compress both passes identically for RGB8 readback. A linear framebuffer
// clips the bright daytime sky at Fanal and makes the saturation meaningless.
export const seaEdgeReadback = shader => shader.replace('#include <tonemapping_fragment>', `
  gl_FragColor.rgb /= 1.0 + dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));`);

function frame(dir, site, version, suffix = '.surface') {
  return readFileSync(join(dir, `${site}-${version}.bin${suffix}.rgba`));
}

function horizonStats(ocean, sky, site) {
  const dip = seaHorizon(site.height - visualTide(site.date)).sinDip;
  const cos = Math.cos(site.pitch), sin = Math.sin(site.pitch), rows = Math.round(HEIGHT * 0.02);
  const above = { luma: 0, saturation: 0, count: 0 }, below = { ...above },
    nearSea = { ...above }, nearSky = { ...above };
  function add(acc, buffer, i) {
    const r = buffer[i], g = buffer[i + 1], b = buffer[i + 2], high = Math.max(r, g, b);
    acc.luma += luma(r, g, b) / 255;
    acc.saturation += high ? (high - Math.min(r, g, b)) / high : 0;
    acc.count++;
  }
  for (let x = WIDTH / 4; x < WIDTH * 3 / 4; x++) {
    const across = (2 * x + 1 - WIDTH) / HEIGHT * TAN_HALF_FOV;
    const isSea = y => {
      const vertical = (2 * y + 1 - HEIGHT) / HEIGHT * TAN_HALF_FOV;
      return (sin + cos * vertical) / Math.hypot(1, across, vertical) < dip;
    };
    let rim = Math.round(HEIGHT * (1 + Math.tan(Math.asin(dip) - site.pitch) / TAN_HALF_FOV) / 2);
    while (isSea(rim)) rim++;
    while (!isSea(rim - 1)) rim--;
    for (let row = rim - rows; row < rim + rows; row++) {
      const i = (row * WIDTH + x) * 4;
      if (row >= rim) {
        add(above, sky, i);
        if (row < rim + 3) add(nearSky, sky, i);
      } else if (ocean[i] !== 8 || ocean[i + 1] !== 8 || ocean[i + 2] !== 8) {
        add(below, ocean, i);
        if (row >= rim - 3) add(nearSea, ocean, i);
      }
    }
  }
  const mean = ({ luma, saturation, count }) => ({ luma: luma / count, saturation: saturation / count, count });
  return { above: mean(above), below: mean(below), nearSea: mean(nearSea), nearSky: mean(nearSky) };
}

function foamStraightness(mask, site) {
  const width = 1280, height = 720;
  const [e, n] = project(site.zone, site.lon, site.lat), [x, y] = tileOf(1, e, n);
  const coast = coastForTile({ zone: site.zone, level: 1, originX: x * 2048, originY: y * 2048 });
  assert.ok(coast?.precise, 'Espichel requires the precise regional coastline');
  const edges = coast.index.edges({ minX: e - 700, minY: n - 700, maxX: e + 700, maxY: n + 700 });
  const cos = Math.cos(site.yaw), sin = Math.sin(site.yaw), pitchCos = Math.cos(site.pitch), pitchSin = Math.sin(site.pitch);
  const tide = visualTide(site.date);
  function sample(east, north) {
    const dx = east - e, dz = n - north, dy = tide - site.height;
    const forward = -dx * sin - dz * cos;
    const depth = forward * pitchCos + dy * pitchSin;
    if (depth < 0) return -1;
    const scale = height / (2 * TAN_HALF_FOV * depth);
    const col = Math.floor(width / 2 + (dx * cos - dz * sin) * scale);
    const row = Math.floor(height / 2 + (dy * pitchCos - forward * pitchSin) * scale);
    return col < 0 || col >= width || row < 0 || row >= height ? -1 : (row * width + col) * 4;
  }
  const longest = { shore: 0, wind: 0 };
  const lines = [];
  for (const edge of edges) {
    const length = Math.hypot(edge.bx - edge.x, edge.by - edge.y);
    if (length < 20) continue;
    const east = (edge.bx - edge.x) / length, north = (edge.by - edge.y) / length;
    for (const side of [-1, 1]) for (let offset = 12; offset <= 100; offset += 0.5) {
      let shoreRun = 0, capRun = 0;
      const east0 = edge.x + north * side * offset, north0 = edge.y - east * side * offset;
      for (let t = 0; t <= length; t += 0.5) {
        const i = sample(east0 + east * t, north0 + north * t);
        const offshore = i >= 0 && mask[i + 3] && mask[i + 2] > 15;
        const record = (channel, run, term) => {
          const next = offshore && mask[i + channel] >= 31 ? run + 0.5 : 0;
          if (next > longest[term]) {
            longest[term] = next;
            if (next >= 20) lines.push({ term, offset, next, east: east0 + east * t, north: north0 + north * t });
          }
          return next;
        };
        shoreRun = record(0, shoreRun, 'shore');
        capRun = record(1, capRun, 'wind');
      }
    }
  }
  let toePixels = 0, toeFoam = 0, offshorePeak = 0;
  for (let i = 0; i < mask.length; i += 4) {
    if (!mask[i + 3]) continue;
    if (mask[i + 2] > 1 && mask[i + 2] < 16) {
      toePixels++;
      toeFoam += mask[i] / 255;
    } else if (mask[i + 2] < 220) offshorePeak = Math.max(offshorePeak, mask[i] / 255);
  }
  return { longest, toePixels, toeFoam: toeFoam / toePixels, offshorePeak, lines: lines.slice(-3) };
}

export function reportSeaEdge(directory, sites) {
  const report = {};
  for (const [site, camera] of Object.entries(sites)) {
    const before = frame(directory, site, 'before'), after = frame(directory, site, 'after');
    let maxDelta = 0, sumDelta = 0;
    for (let i = 0; i < before.length; i++) {
      const delta = Math.abs(before[i] - after[i]);
      maxDelta = Math.max(maxDelta, delta);
      sumDelta += delta;
    }
    report[site] = { maxDelta, meanRgbDelta: sumDelta / (before.length * 0.75) };
    if (camera.horizonProbe || camera.shoreLightProbe) {
      for (const [version, ocean] of [['before', before], ['after', after]]) {
        report[site][version] = camera.horizonProbe
          ? horizonStats(ocean, frame(directory, site, version, '.sky'), camera)
          : Object.fromEntries([['all', 16], ['withoutBreaker', 17], ['withoutRockAndImpact', 18]]
            .map(([name, term]) => [name, foamStraightness(frame(directory, site, version, `.${term}`), camera)]));
      }
    }
    console.log(`${site}: ${JSON.stringify(report[site])}`);
  }
  const { before, after } = report['d26-d32-sagres'];
  const gap = (sample, channel) => Math.abs(sample.above[channel] - sample.below[channel]);
  assert.ok(after.below.count > 35_000, 'Sagres band should contain water');
  for (const channel of ['luma', 'saturation']) {
    assert.ok(gap(after, channel) < 0.5 * gap(before, channel), `Sagres horizon ${channel} gap`);
  }
  const foam = report['d52-espichel'];
  assert.ok(foam.before.withoutBreaker.longest.shore >= 20, 'The fixture must reproduce the rock foam run');
  assert.ok(foam.before.withoutRockAndImpact.longest.shore < 20, 'Rock and impact must account for the straight run');
  assert.ok(foam.after.all.longest.shore < 20 && foam.after.all.toeFoam >= 0.98 * foam.before.all.toeFoam,
    'Break up the offshore line and retain foam at the cliff toe');
  for (const site of ['d32-fanal', 'nazare-praia-norte-storm']) assert.equal(report[site].maxDelta, 0, site);
  for (const site of ['foz-noon', 'foz-dusk', 'marinha', 'nazare-praia-norte-clear']) {
    assert.ok(report[site].meanRgbDelta < 0.1, `${site} control drift`);
  }
  return report;
}
