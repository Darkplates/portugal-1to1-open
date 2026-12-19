import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { project } from '../../../shared/geo.js';
import { localTimeToUtc, solarPosition } from '../../engine/solar.js';
import { createLisbonLut } from '../../render/grade.js';
import { goldenExposure, twilightExposure } from '../../render/pipeline.js';
import { PRESETS } from '../../render/settings.js';
import { BLOOM_DOWN, BLOOM_UP, DISPLAY, EXPOSURE, FULLSCREEN_VERTEX, METER, METER_REDUCE } from '../../render/shaders.js';
import { diffuseSkyLight, solarLightAt } from '../atmosphere.js';
import { DEG, equatorialToGrid, equatorialVector, gridConvergence, lunarPosition, rotateToGrid, transformDirection } from '../astronomy.js';
import { SCREEN_VERTEX } from '../clouds.js';
import { LEGACY_STARS_FRAGMENT, LEGACY_STARS_VERTEX, SKY_FRAGMENT, STARS_FRAGMENT, STARS_VERTEX } from '../display.js';
import { createLegacyStarField } from '../legacy-stars.js';
import * as night from '../night.js';
import { coastalHumidity, createWeather } from '../weather.js';
import { weatherLight } from '../weather-light.js';

const width = 1280, height = 720;
const luma = [0.2126, 0.7152, 0.0722];
const fovY = Math.tan(67 * DEG / 2);
const fovX = fovY * width / height;
const dot = (a, b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const normalize = v => v.map(x => x / Math.hypot(...v));
const clamp = (x, min = 0, max = 1) => Math.min(max, Math.max(min, x));
const smooth = (lo, hi, x) => {
  const t = clamp((x-lo)/(hi-lo));
  return t*t*(3-2*t);
};
const identity = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
const transpose = m => m.map((_, i) => m[i % 4 * 4 + Math.floor(i / 4)]);

const constellations = {
  Orion: [[78.634,-8.202], [88.793,7.407], [81.283,6.350], [86.939,-9.670],
    [84.053,-1.202], [85.190,-1.943], [83.002,-0.299]],
  Cassiopeia: [[2.295,59.150], [10.127,56.537], [14.177,60.717], [21.454,60.235], [28.599,63.670]],
  'Summer Triangle': [[279.235,38.784], [297.696,8.868], [310.358,45.280]],
  Plough: [[165.932,61.751], [165.460,56.382], [178.457,53.695], [183.856,57.033],
    [193.507,55.960], [200.981,54.926], [206.885,49.313]],
};
const round = (n, decimals = 2) => +n.toFixed(decimals);

function smaaInputs(directory) {
  const shader = readFileSync(join(directory, 'shaders', 'SMAAShader.js'), 'utf8');
  const pass = readFileSync(join(directory, 'postprocessing', 'SMAAPass.js'), 'utf8');
  const pairs = {};
  for (const stage of ['Edges', 'Weights', 'Blend']) {
    const source = shader.split('const SMAA' + stage + 'Shader = ')[1]?.split(/^};/m)[0];
    const shaders = [...(source ?? '').matchAll(/(?:vertexShader|fragmentShader):\s*(?:\/\* glsl \*\/)?\s*`([\s\S]*?)`/g)];
    if (shaders.length !== 2) throw new Error('Expected the Three.js SMAA ' + stage + ' shader');
    const defines = [...source.split('uniforms:')[0].matchAll(/['"]?(SMAA_\w+)['"]?:\s*['"]([^'"]+)['"]/g)]
      .map(([,name,value]) => '#define ' + name + ' ' + (name === 'SMAA_MAX_SEARCH_STEPS' ? PRESETS.high.smaaSteps : value)).join('\n');
    pairs['nightSmaa' + stage] = shaders.map(match => defines + '\n' + match[1]);
  }
  const images = [...pass.matchAll(/data:image\/png;base64,([A-Za-z0-9+/=]+)/g)]
    .map(([,base64]) => Buffer.from(base64, 'base64'));
  if (images.length !== 2 || images[0].readUInt32BE(16) !== 160 || images[0].readUInt32BE(20) !== 560) {
    throw new Error('Expected the Three.js SMAA area and search textures');
  }
  return { pairs, images };
}

export function darkSkyPairs(baseline, threeFile, smaaDirectory) {
  if (!threeFile || !smaaDirectory) {
    throw new Error('--dark-sky needs --three=<Three r170 module or build> and --smaa=<Three examples/jsm>');
  }
  const source = readFileSync(threeFile, 'utf8');
  const chunk = source.match(/tonemapping_pars_fragment:\s*("(?:[^"\\]|\\.)*")/)?.[1] ??
    source.match(/(?:var|const) tonemapping_pars_fragment\s*=\s*("(?:[^"\\]|\\.)*")/)?.[1];
  if (!chunk || !/\bREVISION\s*=\s*['"]170['"]|\w+="170"/.test(source)) {
    throw new Error('Expected the r170 Three.js build with its embedded tone mapping chunk');
  }
  const { pairs, images } = smaaInputs(smaaDirectory);
  return { images, pairs: {
    ...pairs,
    nightDisplayBefore: [SCREEN_VERTEX, baseline.SKY_FRAGMENT],
    nightDisplayAfter: [SCREEN_VERTEX, SKY_FRAGMENT],
    nightStarsBefore: [baseline.STARS_VERTEX, baseline.STARS_FRAGMENT],
    nightStarsAfter: [STARS_VERTEX, STARS_FRAGMENT],
    nightStarsAfterLegacy: [LEGACY_STARS_VERTEX, LEGACY_STARS_FRAGMENT],
    nightMeter: [FULLSCREEN_VERTEX, METER],
    nightReduce: [FULLSCREEN_VERTEX, METER_REDUCE],
    nightExposure: [FULLSCREEN_VERTEX, EXPOSURE],
    nightBloomDown: [FULLSCREEN_VERTEX, BLOOM_DOWN],
    nightBloomUp: [FULLSCREEN_VERTEX, BLOOM_UP],
    nightPost: [FULLSCREEN_VERTEX, DISPLAY.replace('#include <tonemapping_pars_fragment>', JSON.parse(chunk))],
  } };
}

function view(yaw, pitch) {
  const s = Math.sin(yaw), c = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
  const camera = [c,0,-s,0, s*sp,cp,c*sp,0, s*cp,-sp,c*cp,0, 0,0,0,1];
  return {
    skyCameraMatrix: camera,
    viewMatrix: transpose(camera),
    skyProjectionInverse: [fovX,0,0,0, 0,fovY,0,0, 0,0,1,-1, 0,0,-1,1],
    projectionMatrix: [1/fovX,0,0,0, 0,1/fovY,0,0, 0,0,-1,-1, 0,0,-1,0],
  };
}

function viewAt([x,y,z]) {
  return view(Math.atan2(-x,-z), Math.asin(y));
}

function projectRay(ray, camera, edge = 5) {
  const z = -dot(ray, camera.slice(8,11));
  if (z <= 0) return null;
  const x = (0.5 + dot(ray,camera)/(2*z*fovX))*width;
  const y = (0.5 + dot(ray,camera.slice(4,7))/(2*z*fovY))*height;
  return x < edge || y < edge || x >= width-edge || y >= height-edge ? null : [x,y];
}

function fixture(camera) {
  const { lat, lon, name, h: altitude = camera.eye ?? 40, yaw, pitch, constellation, focus } = camera;
  const date = localTimeToUtc(camera.date, camera.time, 'Europe/Lisbon');
  const convergence = gridConvergence(0, lon, lat);
  const rows = equatorialToGrid(lat, lon, date, convergence);
  const grid = vector => transformDirection(rows, vector);
  const sun = solarPosition(lat, lon, date);
  const moon = lunarPosition(lat, lon, date, altitude, convergence);
  const moonDir = camera.fullMoon ? [0, Math.sin(40 * DEG), -Math.cos(40 * DEG)] : moon.direction;
  const illuminated = camera.fullMoon ? 1 : moon.illuminated;
  const pole = grid(night.GALACTIC_POLE), centre = grid(night.GALACTIC_CENTRE);
  const [e, n] = project(0, lon, lat);
  const sources = night.cityLights(0, e, n);
  const weather = createWeather({ initial: camera.weather ?? 'clear_nortada' });
  weather.setPreset(camera.weather ?? 'clear_nortada', { seconds: 0 });
  const elapsed = 13 + 8/30;
  const preset = weather.update(elapsed, {});
  const air = { ...preset, haze: preset.haze * (0.90 + 0.32 * coastalHumidity(0, lat, lon)) };
  const lighting = weatherLight(air, sun.elevation, altitude);
  const skyNight = 1 - smooth(-13, -3, sun.elevation);
  const lunarFill = illuminated * smooth(0, 0.4, moonDir[1]) * skyNight;
  const fill = diffuseSkyLight(sun.elevation, air.cloudCover, air.storm, lunarFill, true);
  const beam = solarLightAt(altitude, sun.geometricElevation, sun.elevation, air.haze, air.cloudCover);
  const scale = (v, k) => v.map(x => x*k);
  const targets = focus ? [focus] : constellations[constellation];
  const matrices = targets ? viewAt(normalize(targets.reduce((sum, coordinates) => {
    return sum.map((x,i) => x + grid(equatorialVector(...coordinates))[i]);
  }, [0,0,0]))) : view(yaw,pitch);
  const forward = matrices.skyCameraMatrix.slice(8,11).map(x => -x);
  const pan = view(Math.atan2(-forward[0],-forward[2])+0.2*DEG, Math.asin(forward[1]));
  const sunDir = rotateToGrid(sun.direction, convergence);
  const city = sources.reduce((sum, { strength }) => sum + strength, 0);
  const visibility = night.starVisibility(sunDir[1], city, illuminated, moonDir[1]);
  return {
    name, grid, pole, centre, pan, constellation, control: camera.control,
    uniforms: {
      ...matrices,
      uSunDir: sunDir, uMoonDir: moonDir, skyMoonIlluminated: illuminated,
      skyMoonLight: camera.fullMoon ? moonDir.map(x => -x) : moon.lightDirection,
      skyMoonRadius: moon.angularRadius, skyCelestialPole: grid([0, 0, 1]),
      skyGalaxyPole: pole, skyGalaxyCentre: centre,
      skyCities: sources.map(({ east, south, strength, distance }) => [east, south, strength, distance / 1000]),
      skyGalaxyCityGlow: city, skyCloudSpill: night.localCloudGlow(sources),
      skyDarkSite: visibility.rural, skyUrbanStars: visibility.urban,
      skyNight, skyCloudsEnabled: 1, skyObserver: Math.max(5,altitude) / 1000,
      skyCameraAltitude: Math.max(5,altitude) / 1000,
      skyHaze: air.haze, skyDeckDarkening: 1 - lighting.diffuse,
      skySolarTransmission: scale(beam.transmission, lighting.beam),
      uFogColor: scale(fill.fogColor, 0.35 + 0.65 * lighting.diffuse),
      uFogDensity: air.fog, uSkyFogHeight: air.ceiling,
      skyLayerCover: [air.stratocumulus, air.cumulus+fill.fairCumulus, air.altostratus, air.cirrus],
      uCloudCover: air.cloudCover, skyWeatherRain: air.rain,
      skyCloudAnchor: [e / 1000, -n / 1000], skyCloudWind: scale(air.windOffset, 0.001), skyCloudTime: elapsed,
      skyCloudAmbient: scale(fill.cloudAmbient, lighting.diffuse),
      skyWindDir: air.windDir, skyTime: elapsed, skyHeat: air.heat*smooth(10,48,sun.elevation),
      skyStarDistance: 100_000, skyPixelRatio: 1, skyStarViewport: [0,0,width,height],
      skyEquatorial: [0,1,2].flatMap(col => rows.map(row => row[col])),
      uNight: 1 - smooth(-8, 3, sun.elevation),
      uTwilight: twilightExposure(sunDir[1], air.cloudCover), uGolden: goldenExposure(sunDir[1], air.cloudCover),
      nightBloomLevels: PRESETS.high.bloomLevels, nightMeterSize: PRESETS.high.meterSize,
      nightSharpen: PRESETS.high.sharpen,
    },
  };
}

function fixtures() {
  const cameras = JSON.parse(readFileSync(new URL('../../../tools/qa/cameras/wave30-night-sky.json', import.meta.url)));
  const [douro, , orion] = cameras;
  // Supplement the capture framing for members near or beyond the screen edge.
  const centred = Object.keys(constellations).map(constellation => ({
    ...(['Orion','Plough'].includes(constellation) ? orion : douro),
    name: constellation, constellation,
    ...(constellation === 'Plough' && { time: 23.8 }),
  }));
  return [...cameras.map((camera,i) => ({ ...camera, control: i >= 3 })),
    { ...orion, name: 'Alqueva full Moon', yaw: 0, pitch: 0.6, fullMoon: true, control: true }, ...centred,
    { ...orion, name: 'Arcturus', date: '2026-04-17', time: 23.8, focus: [213.918,19.187] }].map(fixture);
}

export function writeDarkSkyInputs(directory, paths, baseline, images, measureTime) {
  const cases = fixtures();
  const write = (file, data) => {
    const path = join(directory, file);
    paths.push(path);
    writeFileSync(path, data);
  };
  const uniforms = entries => Object.entries(entries).flatMap(([name, value]) => name === 'skyCities'
    ? value.map((light, i) => `skyCities[${i}] ${light.join(' ')}`)
    : `${name} ${[].concat(value).join(' ')}`).join('\n');
  write('night-count.txt', String(cases.length));
  if (measureTime) write('night-time.txt', '1');
  write('night-lut.rgba', createLisbonLut().data);
  for (const [i, image] of images.entries()) write(`night-lut-${i}.png`, image);
  write('starsBefore.vertices', baseline.createStarField());
  write('starsAfter.vertices', night.createDarkStarPoints());
  write('starsAfterLegacy.vertices', createLegacyStarField());
  for (const [index, sample] of cases.entries()) {
    write(`night-${index}.txt`, uniforms({ ...sample.uniforms, modelViewMatrix: identity }));
    if (!sample.control) write(`night-${index}-pan.txt`, uniforms(sample.pan));
    for (const suffix of ['Before','After']) for (const pose of sample.control ? ['pose'] : ['pose','pan']) {
      const prefix = join(directory, `night-${index}-${pose}${suffix}`);
      for (const label of ['-background.rgba','-stars.rgba','-ev.bin']) paths.push(prefix + label);
    }
  }
}

function lumas(frame) {
  const values = new Float32Array(frame.length / 4);
  for (let i=0; i<values.length; i++) {
    values[i] = luma[0]*frame[i*4] + luma[1]*frame[i*4+1] + luma[2]*frame[i*4+2];
  }
  return values;
}

function haloRadius(frame, background, centre, peakPixel) {
  const [x,y] = centre;
  const visited = new Set([peakPixel]);
  const pending = [peakPixel];
  let radius = 0;
  for (const at of pending) {
    const distance = Math.hypot(at%width+0.5-x, Math.floor(at/width)+0.5-y);
    radius = Math.max(radius,distance);
    if (distance > 8) continue;
    for (const next of [at-1,at+1,at-width,at+width]) {
      if (visited.has(next) || frame[next]-background[next] < 20) continue;
      visited.add(next);
      pending.push(next);
    }
  }
  return radius;
}

function measureStars(field, fixture, camera, frame, background) {
  const samples = [];
  for (let i=0; i<field.length; i+=5) {
    const direction = field.subarray(i,i+3);
    const ray = fixture.grid(direction);
    const position = ray[1] > 0 && projectRay(ray,camera);
    if (!position) continue;
    const [x,y] = position;
    const magnitude = field[i+3];
    let peak = 0, lift = 0, peakPixel = -1;
    for (let dy=-2; dy<=2; dy++) for (let dx=-2; dx<=2; dx++) {
      const px = Math.floor(x)+dx, py = Math.floor(y)+dy;
      const radius = Math.hypot(px+0.5-x,py+0.5-y);
      const at = py*width+px;
      const contrast = frame[at]-background[at];
      if (radius <= 1.65 && contrast > lift) { peak = frame[at]; lift = contrast; peakPixel = at; }
    }
    const halo = magnitude <= 0.5 && lift >= 20 ? haloRadius(frame, background, position, peakPixel) : 0;
    samples.push({ index: i/5, direction, magnitude, peak, lift, halo, peakPixel, ray, position });
  }
  return samples;
}

function bandMetrics(fixture, background) {
  const { pole, centre } = fixture;
  const east = normalize(cross(pole, centre)), origin = cross(east,pole);
  const camera = fixture.uniforms.skyCameraMatrix;
  const galactic = (lon,b) => origin.map((x,i) =>
    (x*Math.cos(lon*DEG) + east[i]*Math.sin(lon*DEG))*Math.cos(b*DEG) + pole[i]*Math.sin(b*DEG));
  const away = ray => {
    const yaw = Math.atan2(-ray[0],-ray[2]);
    const y = ray[1], horizontal = Math.sqrt(1-y*y);
    const angle = Math.acos(clamp((Math.cos(30*DEG)-y*y)/(1-y*y),-1,1));
    const options = [yaw-angle,yaw+angle].map(a => [-horizontal*Math.sin(a),y,-horizontal*Math.cos(a)])
      .filter(v => projectRay(v,camera));
    return options.sort((a,b) => Math.abs(dot(b,pole))-Math.abs(dot(a,pole)))[0];
  };
  const value = ray => {
    const p = ray && projectRay(ray,camera);
    return p && background[Math.floor(p[1])*width+Math.floor(p[0])];
  };
  const samples = { core: [], off: [], lane: [], shoulders: [] };
  for (let lon=4; lon<=31; lon+=0.25) for (let b=-6; b<=-2.5; b+=0.25) {
    const ray = galactic(lon,b), onBand = value(ray), offBand = value(away(ray));
    if (onBand && offBand) { samples.core.push(onBand); samples.off.push(offBand); }
  }
  for (let lon=24; lon<=39; lon+=0.25) for (let b=-0.5; b<=0.5; b+=0.25) {
    const lane = value(galactic(lon,b));
    const south = value(galactic(lon,b-3.5)), north = value(galactic(lon,b+3.5));
    if (lane && south && north) { samples.lane.push(lane); samples.shoulders.push((south+north)*0.5); }
  }
  const means = Object.fromEntries(Object.entries(samples).map(([name,s]) => [name,s.reduce((sum,x)=>sum+x,0)/s.length]));
  return { ...Object.fromEntries(Object.entries(means).map(([k,v])=>[k,round(v)])),
    contrast: round(means.core/means.off,3), dipPercent: round(100*(1-means.lane/means.shoulders)),
    pairedSamples: samples.core.length, riftSamples: samples.lane.length };
}

const nearest = (a, samples, degrees = 0.08) =>
  samples.find(b => dot(a,b.direction) > Math.cos(degrees*DEG));
const raOf = s => (Math.atan2(s.direction[1],s.direction[0])/DEG + 360) % 360;
const requirements = [235,190,130,80];

export function reportDarkSky(directory, baseline) {
  const cases = fixtures();
  const headField = baseline.createStarField(), darkField = night.createDarkStarPoints(), legacyField = createLegacyStarField();
  const legacy = [];
  const failures = [];
  const check = (condition, name, metric) => { if (!condition) failures.push(name + ' — ' + metric); };
  console.log(`Rendered catalogue: ${headField.length/5} HEAD, ${darkField.length/5} rural, ${legacyField.length/5} urban/lunar/twilight`);
  for (const [i, sample] of cases.entries()) {
    console.log('\n' + sample.name);
    for (const [version,suffix] of ['Before','After'].entries()) {
      const read = (file, pose = 'pose') => readFileSync(join(directory, `night-${i}-${pose}${suffix}-${file}`));
      const bytes = read('stars.rgba'), frame = lumas(bytes), background = lumas(read('background.rgba'));
      const field = version === 0 ? headField : sample.uniforms.skyDarkSite > 0 ? darkField : legacyField;
      const stars = measureStars(field, sample, sample.uniforms.skyCameraMatrix, frame, background);
      if (!version) legacy[i] = { stars, bytes };
      const unique = new Set(stars.filter(s => s.lift >= 20).map(s => s.peakPixel));
      const data = { exposureEV: read('ev.bin').readFloatLE(), count20: unique.size,
        countUnder20: stars.filter(s => s.lift > 0 && s.lift < 20).length,
        meanSky: round(background.reduce((sum,v)=>sum+v,0)/background.length) };
      if (!sample.control) {
        data.hero = requirements.map((target, bin) => {
          const values = stars.filter(({ magnitude }) => magnitude <= bin+1 && (bin === 0 || magnitude > bin));
          const matches = version ? values.map(s => [s,nearest(s.direction,legacy[i].stars)]).filter(([,old])=>old) : [];
          return { min: Math.min(...values.map(s => round(s.peak,1))), total: values.length,
            pass: values.filter(s => s.peak >= target).length,
            ...(version && { lowerThanHead: matches.filter(([s,old])=>s.peak+0.01 < old.peak)
              .map(([s,old])=>[round(raOf(s),3), round(s.peak,1),round(old.peak,1)]), matched: matches.length }) };
        });
        data.halo = stars.filter(s => s.magnitude<=0.5).map(s => [round(raOf(s),3), round(s.peak,1), round(s.halo,2)]);
        const rotated = measureStars(field, sample, sample.pan.skyCameraMatrix,
          lumas(read('stars.rgba','pan')), lumas(read('background.rgba','pan')));
        const byIndex = new Map(rotated.map(s => [s.index,s]));
        const changes = stars.filter(s => s.magnitude<=3 && byIndex.has(s.index))
          .map(s => 100*Math.abs(byIndex.get(s.index).peak-s.peak)/Math.max(s.peak,1)).sort((a,b)=>a-b);
        data.pan = { total: changes.length, pass: changes.filter(x=>x<10).length,
          p95: round(changes[Math.ceil(changes.length*0.95)-1] ?? 0), max: round(changes.at(-1) ?? 0) };
        if (version && process.argv.includes('--details')) {
          data.pan.failures = stars.filter(s => s.magnitude<=3 && byIndex.has(s.index) &&
            Math.abs(byIndex.get(s.index).peak-s.peak) >= 0.1*s.peak).map(s =>
              [round(raOf(s),3),round(s.magnitude),round(s.peak,1),round(byIndex.get(s.index).peak,1),
                round(s.ray[1]),s.position.map(x=>round(x%1)),byIndex.get(s.index).position.map(x=>round(x%1))]);
        }
      } else if (version) {
        data.changedPixels = frame.reduce((n,_,j)=>n+Number(bytes[j*4]!==legacy[i].bytes[j*4] ||
          bytes[j*4+1]!==legacy[i].bytes[j*4+1] || bytes[j*4+2]!==legacy[i].bytes[j*4+2]),0);
      }
      if (sample.name === 'douro-south-sagittarius') data.band = bandMetrics(sample,background);
      if (sample.constellation) {
        const members = constellations[sample.constellation];
        const matches = members.map(coordinates => nearest(equatorialVector(...coordinates),stars));
        const indices = new Set(matches.filter(Boolean).map(s => s.index));
        data.ranks = matches.map((own,i) => {
          const [ra] = members[i];
          if (!own) return [ra,null];
          const stronger = stars.filter(s => !indices.has(s.index) && s.lift >= 20 && s.peak > own.peak &&
            dot(s.direction,own.direction) > Math.cos(10*DEG));
          return [ra, stronger.length+1, round(own.peak,1), ...(version && process.argv.includes('--details')
            ? stronger.map(s=>[round(raOf(s),3),round(s.magnitude),round(s.peak,1)]) : [])];
        });
      }
      console.log(suffix === 'Before' ? 'HEAD' : 'working', JSON.stringify(data));
      if (!version) {
        legacy[i].count20 = data.count20;
        continue;
      }
      if (sample.name.startsWith('douro-')) check(data.count20 >= 3*legacy[i].count20, sample.name, 'readable star count');
      if (data.hero) {
        check(data.hero.every(bin => bin.pass === bin.total && bin.lowerThanHead.length === 0), sample.name, 'hero peaks');
        check(data.halo.every(([, , halo]) => halo >= 2 && halo <= 3), sample.name, 'hero halo radius');
        check(data.pan.total > 0 && data.pan.pass === data.pan.total, sample.name, 'peak variation');
      }
      if (data.band) check(data.band.contrast >= 1.8 && data.band.dipPercent >= 15, sample.name, 'galactic core and dust lane');
      if (data.ranks) check(data.ranks.every(([, rank]) => rank === 1), sample.name, 'constellation ranks');
      if (sample.name === 'lisboa-night-city') check(data.count20 > 0 && data.count20 <= 10, sample.name, 'urban washout');
      else if (sample.control) check(data.changedPixels === 0, sample.name, 'control pixels');
    }
  }
  if (!process.argv.includes('--measure-only')) assert.deepEqual(failures, [], 'Postprocessed sky targets');
}
