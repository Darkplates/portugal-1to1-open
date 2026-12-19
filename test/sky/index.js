import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { project } from '../../shared/geo.js';
import { localTimeToUtc, solarPosition } from '../../client/engine/solar.js';
import { DEG, equatorialToGrid, equatorialVector, gridConvergence, lunarPosition, rotateToGrid,
  siderealDegrees, transformDirection } from '../../client/sky/astronomy.js';
import { daylightFill, transmittanceAt } from '../../client/sky/atmosphere.js';
import { collectCities } from '../../client/sky/bake-city-glow.mjs';
import { CITIES } from '../../client/sky/city-data.js';
import { patchMaterial } from '../../client/sky/chunks.js';
import { SKY_QUALITY } from '../../client/sky/clouds.js';
import { RAIN_FRAGMENT, SHAFTS_FRAGMENT, SKY_FRAGMENT } from '../../client/sky/display.js';
import { cityLights, GALACTIC_CENTRE, GALACTIC_POLE } from '../../client/sky/night.js';
import { makeNoiseVolume, makeWeatherMap } from '../../client/sky/noise.js';
import sky, { cloudBufferSize, cloudShadowTransform } from '../../client/sky/plugin.js';
import { automaticWeather, coastalHumidity, createWeather, rainStreakAmount, WEATHER_NAMES, WEATHER_PRESETS,
  weatherProbabilities, weatherRegion } from '../../client/sky/weather.js';

const lon = -9.1440371, lat = 38.7154576;
const dot = (a,b) => a.reduce((sum,value,i) => sum+value*b[i],0);
const near = (a,b,error = 1e-8) => assert.ok(Math.abs(a-b) <= error, `${a} vs ${b}, tolerance ${error}`);
const vectorNear = (actual,expected,error) => actual.forEach((value,i) => near(value,expected[i],error));

test('Belém moonless-night drizzle makes no foreground streaks', () => {
  const instant = Date.UTC(2026, 11, 4, 21, 30), lat = 38.6908, lon = -9.2146;
  const sun = solarPosition(lat, lon, instant);
  const moon = lunarPosition(lat, lon, instant, 15, gridConvergence(0, lon, lat));
  const preset = automaticWeather(instant, weatherRegion(0, lat, lon), 0, 21.5);
  assert.equal(preset, 'fog_sintra');
  assert.ok(sun.direction[1] < -0.025 && moon.direction[1] < 0);
  assert.equal(rainStreakAmount(WEATHER_PRESETS[preset].rain, 1), 0);
  assert.equal(rainStreakAmount(WEATHER_PRESETS[preset].rain, 0), 0.07);
  assert.equal(rainStreakAmount(WEATHER_PRESETS.atlantic_front.rain, 1), 0.63);
  assert.match(RAIN_FRAGMENT, /mix\(daylight, skyCloudAmbient\*0\.80, skyNight\)/);
  for (const shader of [SHAFTS_FRAGMENT, SKY_FRAGMENT]) {
    assert.match(shader, /if \(uSunDir\.y <= -0\.025\) return vec3\(0\.0\)/);
  }
});

test('J2000 sidereal reference and equatorial-to-grid orientation', () => {
  const j2000 = Date.UTC(2000,0,1,12);
  near(siderealDegrees(j2000),280.46061837,1e-8);
  const rows = equatorialToGrid(lat,lon,j2000);
  const localMeridian = siderealDegrees(j2000,lon);
  vectorNear(transformDirection(rows,equatorialVector(localMeridian,lat)),[0,1,0]);
  vectorNear(transformDirection(rows,equatorialVector(localMeridian+90,0)),[1,0,0]);
  vectorNear(transformDirection(rows,[0,0,1]),[0,Math.sin(lat*DEG),-Math.cos(lat*DEG)]);
  const north = transformDirection(equatorialToGrid(lat,lon,j2000,0.07),[0,0,1]);
  vectorNear(north,rotateToGrid(transformDirection(rows,[0,0,1]),0.07));
  assert.ok(Math.abs(dot(GALACTIC_CENTRE,GALACTIC_POLE)) < 0.001);
});

test('December Milky Way pole agrees with the Gaia position projected with USNO sidereal time', t => {
  // https://gea.esac.esa.int/archive/documentation/GDR3/Data_processing/chap_cu3ast/sec_cu3ast_intro/ssec_cu3ast_intro_tansforms.html
  const ra = 192.85948 * DEG, dec = 27.12825 * DEG;
  const midnight = Date.UTC(2026, 11, 4);
  const days = (midnight - Date.UTC(2000, 0, 1, 12)) / 86_400_000;
  for (const [name, lat, lon, hour] of [['Belém', 38.6908, -9.2146, 21.5], ['Alqueva', 38.32, -7.38, 23]]) {
    // https://aa.usno.navy.mil/faq/GAST
    const centuries = (days + hour / 24) / 36_525;
    const gmst = 6.697375 + 0.065709824279 * days + 1.0027379 * hour + 0.0000258 * centuries ** 2;
    const angle = (15 * gmst + lon) * DEG - ra;
    const phi = lat * DEG;
    const altitude = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(angle));
    const azimuth = Math.atan2(-Math.cos(dec) * Math.sin(angle),
      Math.cos(phi) * Math.sin(dec) - Math.sin(phi) * Math.cos(dec) * Math.cos(angle));
    const expected = [Math.cos(altitude) * Math.sin(azimuth), Math.sin(altitude), -Math.cos(altitude) * Math.cos(azimuth)];
    const convergence = gridConvergence(0, lon, lat);
    const instant = midnight + hour * 3_600_000;
    const gridPole = transformDirection(equatorialToGrid(lat, lon, instant, convergence), GALACTIC_POLE);
    const truePole = rotateToGrid(gridPole, -convergence);
    const separation = 2 * Math.asin(Math.hypot(...truePole.map((value, i) => value - expected[i])) / 2) / DEG;
    assert.ok(separation < 2, `${name} separation ${separation}° exceeds 2°`);
    t.diagnostic(`${name} true azimuth ${((azimuth / DEG + 360) % 360).toFixed(3)}°, altitude ${(altitude / DEG).toFixed(3)}°, separation ${separation.toExponential(3)}°`);
  }
});

test('lunar phase agrees with four published USNO phase times', () => {
  const dates = ['2024-06-06T12:38Z','2024-06-14T05:18Z','2024-06-22T01:08Z','2024-06-28T21:53Z'];
  const expected = [0,0.5,1,0.5];
  dates.forEach((date,i) => {
    const instant = Date.parse(date);
    const moon = lunarPosition(lat,lon,instant,82);
    near(moon.illuminated,expected[i],0.003);
    near(Math.hypot(...moon.direction),1);
    near(Math.hypot(...moon.lightDirection),1);
    assert.ok(moon.distanceKm > 350_000 && moon.distanceKm < 420_000);
    assert.ok(moon.angularRadius > 0.0040 && moon.angularRadius < 0.0051);
    const solar = solarPosition(lat,lon,instant);
    near(dot(solar.direction,moon.direction),1-2*expected[i],0.04);
    if (i===1 || i===3) assert.equal(moon.waxing,i===1);
  });
});

test('projection convergence, lunar parallax and world direction remain finite in all zones', () => {
  const instant = Date.UTC(2026,5,21,21);
  const sites = [[0,lon,lat],[1,-16.91,32.65],[2,-31.15,39.55],[3,-28.63,38.53],[4,-25.67,37.74]];
  for (const [zone,longitude,latitude] of sites) {
    const north = gridConvergence(zone,longitude,latitude);
    assert.ok(Math.abs(north) < 0.04);
    const moon = lunarPosition(latitude,longitude,instant,200,north);
    vectorNear(moon.direction,rotateToGrid(lunarPosition(latitude,longitude,instant,200).direction,north));
    const high = lunarPosition(latitude,longitude,instant,100_000,north);
    assert.ok(Math.abs(high.distanceKm-moon.distanceKm)>0.1);
  }
});

test('air transmits less at the horizon, with ozone/Mie extinction and physical ground occlusion', () => {
  const zenith = transmittanceAt(82,1,1);
  const horizon = transmittanceAt(82,0,1);
  for (let i=0; i<3; i++) assert.ok(horizon[i] > 0 && horizon[i] < zenith[i] && zenith[i] < 1);
  assert.ok(horizon[0]>horizon[1]*8 && horizon[1]>horizon[2]*50);
  assert.deepEqual(transmittanceAt(82,-0.05,1),[0,0,0]);
  assert.deepEqual(transmittanceAt(NaN,1),[0,0,0]);
  const dry = transmittanceAt(82,0.2,0.7);
  const humid = transmittanceAt(82,0.2,1.5);
  dry.forEach((value,i) => assert.ok(value > humid[i]));
  zenith.forEach((value,i) => assert.ok(value < transmittanceAt(14_000,1,1)[i]));
});

test('real Lisbon solstice sunsets reach opposite sides of due west', () => {
  const summer = solarPosition(lat,lon,Date.parse('2026-06-21T20:00Z'));
  const winter = solarPosition(lat,lon,Date.parse('2026-12-21T17:15Z'));
  assert.ok(summer.elevation > 0 && summer.elevation < 1 && summer.azimuth > 297 && summer.azimuth < 305);
  assert.ok(winter.elevation > 0 && winter.elevation < 1 && winter.azimuth > 235 && winter.azimuth < 242);
  assert.ok(summer.direction[0]<0 && winter.direction[0]<0 && summer.direction[2]<0 && winter.direction[2]>0);
});

test('the opening Camões golden hour stays fair until the player changes conditions', () => {
  const lat = 38.7107, lon = -9.1432, hour = 16 + 41/60;
  const instant = localTimeToUtc('2026-12-04',hour,'Europe/Lisbon');
  const { elevation } = solarPosition(lat,lon,instant);
  const inputs = { instant, zone: 0, lat, lon, hour, elevation };
  near(elevation,5.007,0.001);
  const normal = createWeather();
  const opening = createWeather({ fairGoldenHourStart: true });
  const old = normal.update(30,inputs);
  const fair = opening.update(30,inputs);
  assert.equal(old.preset,'fog_sintra');
  assert.equal(fair.preset,'clear_nortada');
  assert.equal(fair.mode,'auto');
  const fogTransmittance = weather => Math.exp(-weather.fog*2_000*Math.exp(-82/weather.ceiling));
  assert.ok(fogTransmittance(old) < 0.02);
  assert.ok(fogTransmittance(fair) > 0.96);
  assert.equal(opening.update(30,{ ...inputs, hour: 17, instant: instant+1_140_000 }).preset,'clear_nortada');
  opening.setAuto();
  assert.equal(opening.update(30,inputs).preset,'fog_sintra');

  const saved = createWeather({ fairGoldenHourStart: true });
  saved.setPreset('storm',{ seconds:0 });
  assert.equal(saved.update(0,inputs).preset,'storm');
  const night = { ...inputs, hour:22, elevation:-54.69, instant:localTimeToUtc('2026-12-04',22,'Europe/Lisbon') };
  const nightStart = createWeather({ fairGoldenHourStart: true });
  assert.equal(nightStart.update(30,night).preset,normal.update(30,night).preset);
});

test('near-horizon sunlight is warm and daylight calibration has exact night endpoints', t => {
  const haze = 0.53*(0.90+0.32*coastalHumidity(0,38.7107,-9.1432));
  const [r,g,b] = transmittanceAt(82,Math.sin(5*DEG),haze);
  const X = 0.4124564*r+0.3575761*g+0.1804375*b;
  const Y = 0.2126729*r+0.7151522*g+0.0721750*b;
  const Z = 0.0193339*r+0.1191920*g+0.9503041*b;
  const n = (X/(X+Y+Z)-0.3320)/(0.1858-Y/(X+Y+Z));
  const temperature = 449*n**3+3525*n**2+6823.3*n+5520.33;
  assert.ok(temperature > 2_800 && temperature < 3_000);
  const golden = daylightFill(5,0.16);
  near(golden.hemisphereScale,0.39);
  near(golden.environmentIntensity,0.1465625);
  assert.ok(daylightFill(5,0.85).environmentIntensity > golden.environmentIntensity);
  near(daylightFill(70,0.16).environmentIntensity,3.35/16);
  for (const elevation of [-80,-12,-6,0]) {
    assert.deepEqual(daylightFill(elevation,0.16),{ hemisphereScale:1, environmentIntensity:0.42 });
  }
  t.diagnostic(`5° Lisbon solar transmission ${[r,g,b].map(x => x.toFixed(3)).join('/')}, approximate CCT ${Math.round(temperature)} K`);
});

test('seasonal weather weights reflect regional regimes and are normalized', () => {
  assert.equal(WEATHER_NAMES.length,7);
  const regions = ['sintra','douro','algarve','alentejo','azores','madeira','north_coast','interior','west_coast'];
  for (const region of regions) {
    for (let month=1; month<=12; month++) {
      const weights = Object.values(weatherProbabilities(month,region,6));
      assert.equal(weights.length,7);
      assert.ok(weights.every(value => value > 0 && value < 1));
      near(weights.reduce((a,b) => a+b),1);
    }
  }
  assert.ok(weatherProbabilities(1,'azores').atlantic_front > weatherProbabilities(7,'azores').atlantic_front);
  assert.ok(weatherProbabilities(7,'alentejo').alentejo_heat > weatherProbabilities(1,'alentejo').alentejo_heat*4);
  assert.ok(weatherProbabilities(7,'algarve').levante > weatherProbabilities(7,'interior').levante*3);
  assert.ok(weatherProbabilities(2,'sintra',5).fog_sintra > weatherProbabilities(2,'sintra',15).fog_sintra);
  assert.ok(weatherProbabilities(10,'douro',6).morning_mist_douro > weatherProbabilities(10,'douro',15).morning_mist_douro);
  assert.equal(weatherRegion(0,38.8,-9.38),'sintra');
  assert.equal(weatherRegion(0,41.19,-7.75),'douro');
  assert.equal(weatherRegion(4,37.7,-25.6),'azores');
  assert.ok(coastalHumidity(0,39.1,-9.35)>coastalHumidity(0,39.1,-7.7));
});

const conditions = { instant: Date.UTC(2026,6,17,17), zone:0, lat, lon, hour:18 };

test('weather evolution is continuous through interrupted transitions and rain dries gradually', () => {
  const events = [];
  const weather = createWeather({ onChange: event => events.push(event) });
  weather.setPreset('storm',{ seconds:10 });
  const during = weather.update(5,conditions);
  near(during.rain,0.5);
  assert.ok(during.wetness > 0 && during.wetness < during.rain);
  weather.setPreset('levante',{ seconds:8 });
  near(weather.getState().rain,during.rain);
  const later = weather.update(8,conditions);
  near(later.rain,0.02);
  assert.equal(later.transition,1);
  assert.ok(later.recentRain > later.rain);
  const dry = weather.update(500,conditions);
  assert.ok(dry.wetness < later.wetness);
  assert.deepEqual(events.map(event => event.preset),['storm','levante']);
  assert.throws(() => weather.setPreset('invalid'),RangeError);
});

test('wind follows the shortest bearing continuously and gives reproducible offsets', () => {
  const a = createWeather(), b = createWeather();
  for (const weather of [a,b]) {
    weather.setPreset('morning_mist_douro',{ seconds:20 });
    const state = weather.update(10,conditions);
    near(state.heading,10);
    assert.ok(state.windDir[0]<0 && state.windDir[1]>0);
    weather.setPreset('morning_mist_douro',{ seconds:0 });
    near(weather.update(1,conditions).heading,35);
    near(weather.getState().transition,1);
  }
  assert.deepEqual(a.getState(),b.getState());
  a.setAuto();
  near(a.update(-3,conditions).windOffset[0],b.getState().windOffset[0]);
  assert.equal(a.getState().preset,automaticWeather(conditions.instant,
    weatherRegion(conditions.zone,lat,lon),conditions.zone,conditions.hour));
  assert.equal(a.getState().mode,'auto');
});

test('noise textures are compact, deterministic and nonconstant', t => {
  const start = performance.now();
  const shape = makeNoiseVolume(40,0x5102), detail = makeNoiseVolume(28,0x1207,true), weather = makeWeatherMap();
  const elapsed = performance.now()-start;
  assert.equal(shape.length,256_000);
  assert.equal(detail.length,87_808);
  assert.equal(weather.length,65_536);
  assert.deepEqual(shape,makeNoiseVolume(40,0x5102));
  assert.deepEqual(weather,makeWeatherMap());
  for (const data of [shape,detail,weather]) assert.ok(new Set(data).size > 70);
  t.diagnostic(`Noise and weather textures generated ${shape.length+detail.length+weather.length} bytes in ${elapsed.toFixed(2)} ms`);
});

test('light-pollution directions use each projected zone and preserve city ranking', () => {
  const lisbon = cityLights(0,...project(0,lon,lat));
  assert.equal(lisbon[0].name,'Lisboa');
  assert.ok(lisbon[0].east>0 && lisbon[0].south>0);
  assert.equal(cityLights(3,...project(3,-28.63,38.5368))[0].name,'Horta');
  assert.equal(cityLights(4,...project(4,-25.67,37.74))[0].name,'Ponta Delgada');
  assert.ok(lisbon.every((source,i) => !i || lisbon[i-1].strength >= source.strength));
  assert.ok(cityLights(0,-800_000,-800_000)[0].strength<1e-7);
  assert.deepEqual(cityLights(0,NaN,0),[]);
});

const places = 'data/features/places.ndjson';
test('the checked-in city table exactly reproduces the local OSM bake', { skip: !existsSync(places) &&
  'National feature index unavailable' }, async () => {
  assert.deepEqual(await collectCities(places),CITIES);
});

test('cloud resolution and cloud shadow matrix retain scale and floating-origin alignment', () => {
  assert.deepEqual(cloudBufferSize(2560,1440,'high'),[960,540]);
  assert.deepEqual(cloudBufferSize(2560,1440,'ultra'),[1280,720]);
  assert.deepEqual(cloudBufferSize(0,0,'high'),[1,1]);
  assert.deepEqual(cloudBufferSize(NaN,1440,'constructor'),[1,540]);
  assert.equal(SKY_QUALITY.medium.temporal,false);
  assert.equal(SKY_QUALITY.high.temporal,true);
  const matrix = { set(...arguments_) { this.values = arguments_; return this; } };
  const centre = [-100_000,120_000];
  for (const [originE,originN] of [[-98_100,-119_200],[-106_040,-107_100]]) {
    cloudShadowTransform(matrix,...centre,originE,originN);
    const sample = world => [
      dot(matrix.values.slice(0,4),world),dot(matrix.values.slice(4,8),world),
    ];
    vectorNear(sample([centre[0]-originE,31,centre[1]+originN,1]),[0.5,0.5]);
    vectorNear(sample([centre[0]-originE+18_000,12,centre[1]+originN-18_000,1]),[1,0]);
  }
});

test('MeshStandard material hook chains prior shaders and shares live uniform references', () => {
  const skyUniforms = { uWetness:{ value:0 }, tAerialPerspective:{ value:null } };
  const material = {
    isMeshStandardMaterial:true, version:3,
    onBeforeCompile(shader) { shader.uniforms.facade = { value:2 }; },
    customProgramCacheKey() { return `facade-${this.version}`; },
  };
  const shader = {
    uniforms:{},
    vertexShader:'#include <common>\n#include <worldpos_vertex>',
    fragmentShader:['common','normal_fragment_maps','lights_fragment_end','opaque_fragment','fog_fragment']
      .map(chunk => `#include <${chunk}>`).join('\n'),
  };
  assert.equal(patchMaterial(material,{ uniforms:skyUniforms }),material);
  const hook = material.onBeforeCompile;
  patchMaterial(material,{ uniforms:skyUniforms });
  assert.equal(hook,material.onBeforeCompile);
  hook.call(material,shader);
  assert.equal(shader.uniforms.facade.value,2);
  assert.equal(shader.uniforms.portugalWet,skyUniforms.uWetness);
  assert.equal(shader.uniforms.portugalAerial,skyUniforms.tAerialPerspective);
  const samplers = [...shader.fragmentShader.matchAll(/\buniform\s+sampler2D\s+([^;]+);/g)]
    .flatMap(([, names]) => names.split(',').map(name => name.trim()));
  assert.deepEqual(samplers,['portugalAerial','portugalShadow']);
  assert.equal(shader.uniforms.portugalCloudEnabled.value,0);
  skyUniforms.uWetness.value = 0.8;
  assert.equal(shader.uniforms.portugalWet.value,0.8);
  assert.match(shader.vertexShader,/instanceMatrix \* portugalPosition/);
  assert.match(shader.fragmentShader,/outgoingLight = outgoingLight \* portugalAir\.a/);
  assert.match(shader.fragmentShader,/if \(portugalSkyEnabled < 0.5\)/);
  assert.equal(material.customProgramCacheKey(),'facade-3|portugal-sky-1');
  material.version = 4;
  assert.equal(material.customProgramCacheKey(),'facade-4|portugal-sky-1');
  const lambert = { isMeshLambertMaterial:true };
  assert.equal(patchMaterial(lambert,{}),lambert);
  assert.equal(lambert.onBeforeCompile,undefined);
  assert.equal(sky.id,'sky');
  assert.equal(sky.order,10);
  assert.equal(sky.selftest().ok,false);
});
