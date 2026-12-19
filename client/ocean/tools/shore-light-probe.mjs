import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { openTerrainStore } from '../../../pipeline/dem/terrain-store.js';
import { project, zoneForLonLat } from '../../../shared/geo.js';
import { localTimeToUtc, timeZoneFor } from '../../engine/solar.js';
import { DEEP_WATER } from '../depth.js';

export function shoreLightSites() {
  const shots = file => JSON.parse(readFileSync(
    new URL(`../../../tools/qa/cameras/${file}.json`, import.meta.url), 'utf8'));
  const oldDefects = shots('wave30-old-defects');
  const winter = shots('wave30-winter');
  const foz = oldDefects.find(shot => shot.name === 'd07-foz-dusk');
  const nazareStorm = winter.find(shot => shot.name === 'nazare-praia-norte-storm');
  const terrain = openTerrainStore('data/terrain-v7');
  const sites = [
    { ...foz, name: 'foz-noon', time: 13 },
    { ...foz, name: 'foz-dusk' },
    { ...foz, name: 'foz-night', time: 21 },
    shots('tour-national').find(shot => shot.name === 'marinha'),
    nazareStorm,
    { ...nazareStorm, name: 'nazare-storm-dusk', time: 17.5 },
    winter.find(shot => shot.name === 'nazare-praia-norte-clear'),
    oldDefects.find(shot => shot.name === 'd18-belem-sunset'),
  ];
  return Object.fromEntries(sites.map(shot => {
    const zone = zoneForLonLat(shot.lon, shot.lat);
    return [shot.name, {
      ...shot, zone, height: shot.h ?? terrain.sample(zone, ...project(zone, shot.lon, shot.lat)) + shot.eye,
      date: localTimeToUtc(shot.date, shot.time, timeZoneFor(zone)),
      weather: shot.weather ?? 'clear_nortada', stormProbe: true, sprayProbe: true, shoreLightProbe: true,
    }];
  }));
}

export function duskWaterSites() {
  const controls = shoreLightSites();
  const tour = JSON.parse(readFileSync(new URL('../../../tools/qa/cameras/tour-national.json', import.meta.url), 'utf8'));
  const find = name => tour.find(site => site.name === name);
  const sections = {
    faro: [[-7.942, 37.0165, -7.9377, 37.023], [-7.9371, 37.0141, -7.9358, 37.01615]],
    horta: [[-28.6261, 38.527, -28.618, 38.535]],
  };
  const cases = [
    ['faro', 'noon', 13], ['faro', 'sunset', 20 + 50 / 60], ['faro', 'dusk', 21.25], ['faro', 'night', 22],
    ['horta', 'noon', 13], ['horta', 'dusk', 21.7], ['ria-formosa', 'noon', 12.5],
  ];
  for (const [site, suffix, time] of cases) {
    const shot = find(site);
    const zone = zoneForLonLat(shot.lon, shot.lat);
    const duskWaterBounds = (sections[site] ?? []).map(([west, south, east, north]) =>
      [...project(zone, west, south), ...project(zone, east, north)]);
    const name = `${site}-${suffix}`;
    controls[name] = {
      ...shot, name, zone, height: shot.h, time, duskWaterBounds,
      date: localTimeToUtc(shot.date, time, timeZoneFor(zone)),
      weather: 'clear_nortada', stormProbe: true, sprayProbe: true, shoreLightProbe: true,
    };
  }
  return controls;
}

export function shoreLightFragment(shader, duskWater = false) {
  const output = 'gl_FragColor = vec4(color, 1.0);';
  if (!shader.includes(output)) throw new Error('Missing ocean colour output');
  // The blue channel reserves its top two codes for backfaces and tidal water.
  const header = duskWater ? `
uniform vec4 oProbeWaterA, oProbeWaterB;
bool inWaterSample(vec2 point, vec4 bounds) {
  return all(greaterThan(point, bounds.xy)) && all(lessThan(point, bounds.zw));
}
` : '';
  return 'uniform int oProbeTerm;\n' + header + shader.replace(output, `${output}
  if (oProbeTerm == 16) gl_FragColor.rgb = vec3(
    opticalDepth / DEEP_WATER, foam,
    below ? 254.0 / 255.0 : tidal.y >= 0.1 ? 1.0 : min(dist / 1200.0, 253.0 / 255.0));` + (duskWater ? `
  if (oProbeTerm == 19) gl_FragColor.rgb = sqrt(clamp(body, vec3(0.0), vec3(1.0)));
  if (oProbeTerm == 20) gl_FragColor.rgb = vec3(
    float(inWaterSample(en, oProbeWaterA)), float(inWaterSample(en, oProbeWaterB)), rasterOccupancy);
` : ''));
}

export function readDuskWater(directory, site) {
  const regions = Object.fromEntries(['before', 'after'].map(variant => {
    const read = term => readFileSync(join(directory, `${site}-${variant}.bin.${term}.rgba`));
    const [frame, body, mask] = [read(0), read(19), read(20)];
    const totals = Array.from({ length: 3 }, () =>
      ({ pixels: 0, atlas: {}, luma: 0, body: 0, greenMinusRed: 0, blueMinusRed: 0 }));
    for (let i = 0; i < mask.length; i += 4) {
      if (mask[i + 3] === 0) continue;
      const sample = mask[i] ? 1 : mask[i + 1] ? 2 : 0;
      for (const total of sample ? [totals[0], totals[sample]] : [totals[0]]) {
        total.pixels++;
        if (sample && total === totals[sample]) {
          const code = mask[i + 2];
          total.atlas[code] = (total.atlas[code] ?? 0) + 1;
        }
        total.luma += luma(frame, i);
        total.body += 0.2126 * (body[i] / 255) ** 2 + 0.7152 * (body[i + 1] / 255) ** 2 +
          0.0722 * (body[i + 2] / 255) ** 2;
        total.greenMinusRed += (frame[i + 1] - frame[i]) / 255;
        total.blueMinusRed += (frame[i + 2] - frame[i]) / 255;
      }
    }
    return [variant, totals.map(total => ({
      ...total, luma: total.luma / total.pixels, body: total.body / total.pixels,
      greenMinusRed: total.greenMinusRed / total.luma, blueMinusRed: total.blueMinusRed / total.luma,
    }))];
  }));
  return { all: [regions.before[0], regions.after[0]], primary: [regions.before[1], regions.after[1]],
    secondary: [regions.before[2], regions.after[2]] };
}

export function checkDuskWater(water, shore) {
  const [, noon] = water['faro-noon'].primary;
  const [beforeDusk, dusk] = water['faro-dusk'].primary;
  const [, night] = water['faro-night'].primary;
  const [beforeHorta, horta] = water['horta-dusk'].primary;
  const [, marina] = water['faro-dusk'].secondary;
  assert.ok(dusk.atlas[248] > 1_000 && marina.atlas[240] > 1_000, 'Faro samples must have classified ocean draws');
  assert.ok(dusk.body / noon.body <= 0.11 && night.body / noon.body <= 0.03, 'Faro body radiance');
  assert.ok(dusk.luma <= beforeDusk.luma / 3 && dusk.greenMinusRed <= 0.25, 'Faro dusk lagoon');
  assert.ok(horta.luma <= beforeHorta.luma / 2, 'Horta dusk harbour');
  for (const [name, result] of Object.entries(shore)) {
    assert.equal(result.maxMaskDelta, 0, name + ' coverage, depth and foam');
  }
  for (const name of ['faro-noon', 'ria-formosa-noon', 'foz-noon', 'marinha']) {
    assert.equal(shore[name].maxRgbDelta, 0, name + ' daylight reference');
  }
  for (const name of ['foz-dusk', 'foz-night']) {
    const { shallow, deep, foam } = shore[name];
    const ratio = shallow.after / deep.after;
    assert.ok(ratio >= 1.2 && ratio <= 1.8, name + ' shallow/deep luma ratio: ' + ratio.toFixed(3));
    assert.ok(foam.after <= foam.before, name + ' foam brightness');
  }
  for (const name of ['nazare-praia-norte-storm', 'nazare-storm-dusk']) {
    const { foam } = shore[name];
    assert.ok(Math.abs(foam.after / foam.before - 1) <= 0.05, name + ' storm foam brightness');
  }
}

export function readShoreLight(directory, site) {
  const read = (label, term) => readFileSync(join(directory, `${site}-${label}.bin.${term}.rgba`));
  const mask = read('before', 16);
  const newMask = read('after', 16);
  const before = read('before', 0);
  const after = read('after', 0);
  for (const buffer of [mask, newMask, before, after]) assert.equal(buffer.length, 1280 * 720 * 4);
  const categories = Object.fromEntries(['shallow', 'deep', 'foam'].map(name =>
    [name, { pixels: 0, before: 0, after: 0 }]));
  const protectedWater = { river: { pixels: 0, maxRgbDelta: 0 }, openSea: { pixels: 0, maxRgbDelta: 0 } };
  let maxRgbDelta = 0, maxMaskDelta = 0, foamRed = 0, foamBlue = 0;
  for (let i = 0; i < mask.length; i += 4) {
    const rgbDelta = Math.max(Math.abs(before[i] - after[i]), Math.abs(before[i + 1] - after[i + 1]),
      Math.abs(before[i + 2] - after[i + 2]));
    maxRgbDelta = Math.max(maxRgbDelta, rgbDelta);
    for (let j = 0; j < 4; j++) maxMaskDelta = Math.max(maxMaskDelta, Math.abs(mask[i + j] - newMask[i + j]));
    if (mask[i + 3] === 0) continue;
    const depth = mask[i] * DEEP_WATER / 255, foam = mask[i + 1] / 255, range = mask[i + 2];
    const control = range === 255 ? protectedWater.river :
      range < 254 && mask[i] === 255 && foam <= 0.04 ? protectedWater.openSea : null;
    if (control) {
      control.pixels++;
      control.maxRgbDelta = Math.max(control.maxRgbDelta, rgbDelta);
    }
    if (range * 1200 / 255 > 600) continue;
    const category = depth <= 5 && foam >= 0.18 ? categories.foam :
      foam > 0.04 ? null : depth <= 5 ? categories.shallow : depth >= 20 ? categories.deep : null;
    if (!category) continue;
    category.pixels++;
    category.before += luma(before, i);
    category.after += luma(after, i);
    if (category === categories.foam) {
      foamRed += after[i];
      foamBlue += after[i + 2];
    }
  }
  for (const category of Object.values(categories)) {
    category.before = category.pixels ? category.before / category.pixels : null;
    category.after = category.pixels ? category.after / category.pixels : null;
  }
  const foamBlueMinusRed = categories.foam.pixels ? (foamBlue - foamRed) / (255 * categories.foam.pixels) : null;
  return { ...categories, ...protectedWater, foamBlueMinusRed, maxRgbDelta, maxMaskDelta };
}

export function checkShoreLight(readings) {
  const fozDusk = readings['foz-dusk'], fozNight = readings['foz-night'];
  for (const [site, reading] of Object.entries(readings)) {
    assert.ok(reading.maxMaskDelta <= 1, `${site}: water coverage, depth or foam mask changed`);
    assert.ok(reading.openSea.maxRgbDelta <= 1, `${site}: fully deep water must keep its colour`);
  }
  for (const site of ['foz-noon', 'foz-dusk', 'foz-night', 'marinha']) {
    assert.ok(readings[site].openSea.pixels > 1_000, `${site}: insufficient fully deep water coverage`);
    for (const name of ['shallow', 'deep', 'foam']) {
      const { pixels, before, after } = readings[site][name];
      assert.ok(pixels > 1_000, `${site}: insufficient ${name} coverage`);
      if (site === 'foz-noon' || site === 'marinha') {
        assert.ok(Math.abs(after / before - 1) <= 0.03, `${site}: midday ${name} luma changed by over 3%`);
      }
    }
  }
  assert.ok(fozDusk.shallow.after <= 1.6 * fozDusk.deep.after, 'Foz dusk: shallow/deep luma exceeds 1.6');
  assert.ok(fozDusk.foam.after <= 2 * fozDusk.shallow.after, 'Foz dusk: foam/shallow luma exceeds 2');
  assert.ok(fozDusk.foamBlueMinusRed > 0, 'Foz dusk: the coastal foam must retain a blue tint');
  assert.ok(fozNight.foam.after < fozDusk.foam.after && fozNight.shallow.after < fozDusk.shallow.after,
    'Foz night: foam and the seabed must darken further');
  for (const site of ['nazare-praia-norte-clear', 'nazare-praia-norte-storm', 'nazare-storm-dusk']) {
    assert.ok(readings[site].maxRgbDelta <= 1, `${site}: the water colour changed`);
  }
  const belem = readings['d18-belem-sunset'].river;
  assert.ok(belem.pixels > 1_000 && belem.maxRgbDelta <= 1, 'Belém: the Tagus must keep its colour');
}

function luma(pixels, i) {
  return (0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2]) / 255;
}
