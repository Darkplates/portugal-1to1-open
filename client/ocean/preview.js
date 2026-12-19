import * as THREE from 'three';
import { LC, TILE_SIZE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { FloatingOrigin } from '../engine/origin.js';
import { solarPosition } from '../engine/solar.js';
import { buildTerrain } from '../ground/build.js';
import { PassTimers } from '../render/timers.js';
import { createWeather } from '../sky/weather.js';
import { COAST_SITES } from './sites.js';

const query = new URLSearchParams(location.search);
const baseline = query.get('baseline') === '1' ? '../ocean-pre-wave5/' : './';
const $ = id => document.getElementById(id);
const status = $('status');
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

function coastE(n) {
  return 19 + 10 * Math.sin(n * 0.027) + 10 * Math.sin(n * 0.0105);
}
function makeCoastTile(x, y) {
  const size = TILE_SIZE[0], originX = x * size, originY = y * size;
  const n = 128, cls = new Uint8Array(n ** 2), heights = new Float32Array((n + 1) ** 2);
  const rough = (e, north) => Math.sin(e * 0.19 + north * 0.078) * Math.sin(north * 0.31 + e * 0.025);
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const east = originX + i * 4, north = originY + j * 4, d = east - coastE(north);
    const cliff = clamp((north - 24) / 58, 0, 1);
    heights[j * (n + 1) + i] = d <= 0 ? Math.max(-65, d * (0.082 + cliff * 0.64)) :
      0.2 + d * 0.046 + cliff * (35 + rough(east, north) * 7) * (1 - Math.exp(-d / 10)) +
      clamp((d - 27) / 70, 0, 1) * (5 + 2.8 * Math.cos(north * 0.052));
    if (i < n && j < n) {
      const centre = east + 2 - coastE(north + 2);
      cls[j * n + i] = centre < 0 ? LC.SEA : cliff > 0.55 && centre < 25 ? LC.ROCK :
        centre < 42 ? LC.SAND : LC.GRASS;
    }
  }
  return { zone: 0, level: 0, x, y, size, originX, originY,
    landcover: { n, cls }, terrain: { n: n + 1, heights }, areas: [] };
}

function mount(tile, scene, origin, material, plugin, build) {
  const group = new THREE.Group();
  group.position.set(...origin.local(tile.originX, tile.originY));
  const meshes = buildTerrain(tile).meshes;
  for (const buffer of meshes) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(buffer.positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(buffer.normals, 3));
    geometry.setIndex(new THREE.BufferAttribute(buffer.indices, 1));
    const count = buffer.positions.length / 3, colors = new Float32Array(count * 3);
    const sand = new THREE.Color(0xb7a586), stone = new THREE.Color(0x615e55);
    const scrub = new THREE.Color(0x697252), mud = new THREE.Color(0x4e5e55);
    const color = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const [x, h, z] = buffer.positions.subarray(i * 3, i * 3 + 3);
      const cell = value => Math.min(tile.landcover.n - 1, Math.max(0, Math.floor(value * tile.landcover.n / tile.size)));
      const cls = tile.landcover.cls[cell(x) + cell(-z) * tile.landcover.n];
      if (cls === LC.SEA || cls === LC.WATER || h < 0) color.copy(mud);
      else if (cls === LC.SAND) color.copy(sand);
      else if (cls === LC.GRASS || cls === LC.SCRUB || cls === LC.PARK) color.copy(scrub);
      else color.copy(stone);
      if (h >= 0) color.lerp(stone, (1 - clamp(buffer.normals[i * 3 + 1], 0, 1)) * 0.65);
      color.multiplyScalar(0.92 + 0.08 * Math.cos(x * 0.8 - z * 0.2) * Math.sin(h * 1.15 + z * 0.4));
      color.toArray(colors, i * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    group.add(new THREE.Mesh(geometry, material));
  }
  const { data } = build(tile);
  plugin.onTileAdded(`${tile.zone}/${tile.level}/${tile.x}/${tile.y}`, group, { ...tile, meshes, plugins: { ocean: data } });
  scene.add(group);
}

function harbour(scene) {
  const stone = new THREE.MeshStandardMaterial({ color: 0x616664, roughness: 0.94 });
  const cap = new THREE.MeshStandardMaterial({ color: 0xb7ab95, roughness: 0.83 });
  const cream = new THREE.MeshStandardMaterial({ color: 0xe7d9bb, roughness: 0.7 });
  const paint = new THREE.MeshStandardMaterial({ color: 0x43746d, roughness: 0.55 });
  function box(x, y, z, w, h, d, material) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    scene.add(mesh);
    return mesh;
  }
  box(-13, 1.2, 60, 74, 7.5, 6.8, stone);
  box(-13, 5.1, 60, 75, 0.65, 7.2, cap);
  box(-44, 1.2, 47, 8, 7.8, 26, stone);
  box(-44, 5.4, 47, 9.0, 0.8, 26, cap);
  for (let i = 0; i < 32; i++) {
    const x = -50 + i * 2.3;
    const rock = box(x, 0.18 + Math.sin(i * 2.0) * 0.75, 64 + Math.cos(i * 3.9) * 1.1, 2.5, 2.3, 2.85, stone);
    rock.rotation.set(i * 0.74, i * 3.05, i * 0.32);
  }
  for (const [radius, height, y, material] of [[1.0, 5.0, 8.3, cream], [1.32, 0.45, 10.96, paint],
    [0.85, 1.1, 11.6, paint], [1.03, 0.23, 12.26, cream]]) {
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.9, radius, height, 12), material);
    beacon.position.set(-44, y, 37);
    scene.add(beacon);
  }
}

async function coastalTiles(zone, e, n) {
  const centre = tileOf(0, e, n);
  const coords = Array.from({ length: 25 }, (_, i) => [centre[0] + i % 5 - 2, centre[1] + Math.floor(i / 5) - 2]);
  return Promise.all(coords.map(async ([x, y]) => {
    const key = `${zone}/0/${x}/${y}`;
    const response = await fetch(`/tiles/${key}.bin`);
    if (response.status === 404) return { zone, level: 0, x, y, sea: true };
    if (!response.ok) throw new Error(`Coastal tile request returned ${response.status}`);
    return decodeTile(await response.arrayBuffer());
  }));
}

async function main() {
  const [{ default: plugin }, { build, prepare }] = await Promise.all([
    import(baseline + 'plugin.js'), import(baseline + 'build.js'),
  ]);
  const locationId = query.get('site') ?? (query.get('tiles') === '1' ? 'tagus' : null);
  const site = Object.hasOwn(COAST_SITES, locationId) ? COAST_SITES[locationId] : null;
  if (locationId && !site) throw new Error(`Unknown coastal preview site: ${locationId}`);
  const date = new Date(site?.date ?? '2026-06-14T13:30:00Z');
  const weather = createWeather({ initial: site?.weather });
  const air = weather.getState();
  const renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true });
  renderer.setPixelRatio(Math.min(1.75, devicePixelRatio));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  document.body.prepend(renderer.domElement);
  const scene = new THREE.Scene(), fogColor = new THREE.Color(0xa6bac2);
  scene.background = fogColor;
  scene.fog = new THREE.FogExp2(fogColor, 0.00027);
  const camera = new THREE.PerspectiveCamera(54, 1, 0.12, 118000);
  const sun = new THREE.DirectionalLight(0xffedcf, 2.1);
  sun.position.set(...solarPosition(site?.lat ?? 38.69, site?.lon ?? -9.42, date).direction);
  scene.add(new THREE.HemisphereLight(0xc4e0fa, 0x766c57, 1.65), sun);
  const uniforms = {
    uTime: { value: 0 }, uSunDir: { value: sun.position.clone().normalize() },
    uSunColor: { value: sun.color }, uSunIntensity: { value: 1.8 },
    uSkyAmbient: { value: new THREE.Vector3(0.32, 0.46, 0.61) }, uNight: { value: 0 },
    uFogColor: { value: fogColor }, uFogDensity: { value: 0.00022 },
    uWindSpeed: { value: air.wind }, uWindDir: { value: new THREE.Vector2(...air.windDir) },
    uCloudCover: { value: air.cloudCover }, uWetness: { value: air.wetness },
  };
  const origin = new FloatingOrigin();
  const settings = { quality: 'high', date }, services = { weather };
  const ctx = { THREE, scene, camera, renderer, origin, settings, services, player: { zone: site?.zone ?? 0 },
    uniforms, events: new EventTarget() };
  const errors = [];
  renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
    const reason = [gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(fragment)].filter(Boolean);
    errors.push(reason.join('\n') || 'Unknown shader error');
    console.error('Ocean preview shader error', ...reason);
  };
  await plugin.init(ctx);
  const water = services.ocean;
  const terrain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97 });
  let liveTiles = [], focus, diveSpot;
  if (site) {
    const [e, n] = project(site.zone, site.lon, site.lat);
    origin.rebase(e, n, true);
    const tiles = await coastalTiles(site.zone, e, n);
    await Promise.all(tiles.filter(tile => !tile.sea).map(tile => prepare?.(tile)));
    liveTiles = tiles.filter(tile => !tile.sea);
    if (!liveTiles.length) throw new Error(`No national L0 tiles returned around ${site.name}`);
    for (const tile of tiles) {
      if (tile.sea) plugin.onTileAdded(`${tile.zone}/0/${tile.x}/${tile.y}`, null, tile);
      else mount(tile, scene, origin, terrain, plugin, build);
    }
    focus = new THREE.Vector3(...origin.local(e, n, 4));
    diveSpot = new THREE.Vector3(...origin.local(...project(site.zone, ...site.dive), -5));
  } else {
    for (const x of [-1, 0]) for (const y of [-1, 0]) mount(makeCoastTile(x, y), scene, origin, terrain, plugin, build);
    harbour(scene);
    focus = new THREE.Vector3(8, 8, -8);
    diveSpot = new THREE.Vector3(-37, -2.7, -4);
  }
  const dropSpot = site ? diveSpot : new THREE.Vector3(-55, 0, 10);
  let azimuth = site?.azimuth ?? -1.99, elevation = site?.elevation ?? 0.23, distance = site?.distance ?? 171;
  let diving = false;
  function positionCamera() {
    if (diving) {
      camera.position.copy(diveSpot);
      camera.lookAt(diveSpot.x + 15, diveSpot.y + 0.7, diveSpot.z - 5);
    } else {
      camera.position.set(focus.x + Math.sin(azimuth) * Math.cos(elevation) * distance,
        focus.y + Math.sin(elevation) * distance, focus.z + Math.cos(azimuth) * Math.cos(elevation) * distance);
      camera.lookAt(focus);
    }
  }
  function resize() {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight, false);
  }
  addEventListener('resize', resize);
  resize();
  const canvas = renderer.domElement;
  canvas.addEventListener('pointerdown', event => canvas.setPointerCapture(event.pointerId));
  canvas.addEventListener('pointermove', event => {
    if (!canvas.hasPointerCapture(event.pointerId) || diving) return;
    azimuth -= event.movementX * 0.006;
    elevation = clamp(elevation + event.movementY * 0.005, -0.02, 1.25);
  });
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    distance = clamp(distance * Math.exp(event.deltaY * 0.001), 22, 2400);
  }, { passive: false });
  $('swell').addEventListener('input', () => {
    water.setSwell(Number($('swell').value));
    $('swell-value').value = `${Number($('swell').value).toFixed(1)} m`;
  });
  $('wind').value = air.wind;
  $('wind-value').value = `${air.wind} m/s`;
  $('wind').addEventListener('input', () => {
    uniforms.uWindSpeed.value = Number($('wind').value);
    services.weather = { getState: () => ({ ...air, wind: uniforms.uWindSpeed.value }) };
    $('wind-value').value = `${$('wind').value} m/s`;
  });
  $('preset').addEventListener('change', () => water.setPreset($('preset').value));
  $('quality').addEventListener('change', () => { settings.quality = $('quality').value; });
  $('dive').addEventListener('click', () => {
    diving = !diving;
    $('dive').textContent = diving ? 'Surface' : 'Dive';
    $('dive').setAttribute('aria-pressed', String(diving));
  });
  $('ripple').addEventListener('click', () => {
    water.addRipple(origin.e + dropSpot.x, origin.n - dropSpot.z, 0.42, 0.8);
  });
  status.textContent = liveTiles.length ?
    `${site.name} · ${liveTiles.length} baked tiles · © OpenStreetMap contributors, ODbL · Copernicus DEM GLO-30` :
    'Drag to orbit · Scroll to zoom';

  function draw(dt, timers) {
    uniforms.uTime.value += dt;
    positionCamera();
    const start = performance.now();
    plugin.update(dt, ctx);
    const cpu = performance.now() - start;
    if (timers) timers.measure('frame', () => renderer.render(scene, camera));
    else renderer.render(scene, camera);
    return cpu;
  }
  if (query.get('selftest') === '1') {
    for (const quality of ['low', 'medium', 'high', 'ultra']) {
      settings.quality = quality;
      draw(1 / 60);
    }
    diving = true;
    draw(1 / 60);
    draw(1 / 60);
    const gl = renderer.getContext(), code = gl.getError();
    if (!plugin.selftest() || !water.isUnderwater() || code !== gl.NO_ERROR || errors.length) {
      throw new Error(`Self-test failed: underwater=${water.isUnderwater()}, GL=${code}, shaders=${errors.join('\n')}`);
    }
    console.info('SELFTEST OK');
    status.textContent = 'SELFTEST OK';
    globalThis.__oceanPreview = { selftest: true };
    return;
  }
  if (query.get('benchmark') === '1') {
    const gl = renderer.getContext(), timers = new PassTimers(gl);
    const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));
    const elapsed = [];
    try {
      for (let i = 0; i < 24; i++) { await nextFrame(); draw(1 / 60); }
      for (let i = 0; i < 90; i++) {
        await nextFrame();
        timers.beginFrame();
        elapsed.push(draw(1 / 60, timers));
      }
      for (let i = 0; timers.pending.length && i < 45; i++) {
        await nextFrame();
        timers.beginFrame();
      }
      const code = gl.getError();
      if (!plugin.selftest() || code !== gl.NO_ERROR || errors.length) {
        throw new Error(`Ocean benchmark failed: GL=${code}, shaders=${errors.join('\n')}`);
      }
      const gpu = timers.gpu.get('frame');
      elapsed.sort((a, b) => a - b);
      globalThis.__oceanPreview = { site: site.name, date: site.date, weather: site.weather, quality: settings.quality,
        tiles: liveTiles.length, gpuMs: gpu?.ms ?? null, gpuSamples: gpu?.samples ?? 0,
        updateMedianMs: elapsed[45], updateP95Ms: elapsed[85], draws: renderer.info.render.calls,
        triangles: renderer.info.render.triangles };
      return;
    } finally { timers.dispose(); }
  }
  let previous = NaN;
  renderer.setAnimationLoop(ms => {
    draw(Number.isFinite(previous) ? Math.min((ms - previous) / 1000, 0.05) : 0);
    previous = ms;
  });
}

try {
  await main();
} catch (error) {
  console.error(error);
  status.textContent = error.message;
  globalThis.__oceanPreview = { error: error.message };
}
