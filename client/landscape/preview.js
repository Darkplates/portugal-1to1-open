import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { LC, TILE_SIZE } from '../../shared/enums.js';
import { tileOf, project } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { buildBuildings } from '../buildings/build.js';
import { createBuildingMaterials } from '../buildings/materials.js';
import { buildTerrain, buildWater, paintGroundTexture } from '../ground/build.js';
import { createTerrainMaterial } from '../ground/materials.js';
import { FloatingOrigin } from '../engine/origin.js';
import { createSnowClimate, snowUniforms, updateSnowUniforms } from '../sky/snow-climate.js';
import { WEATHER_PRESETS } from '../sky/weather.js';
import { build, prepare, styleRuralBuildings } from './build.js';
import { createLandscapePlugin } from './plugin.js';
import { makePreviewTile, PRESETS } from './preview-fixture.js';

const query = new URLSearchParams(location.search);
const selftest = query.get('selftest') === '1', real = query.get('tiles') === '1';
const select = document.querySelector('#biome');
const season = document.querySelector('#season'), date = document.querySelector('#date');
const quality = document.querySelector('#quality'), status = document.querySelector('#status');
const view = document.querySelector('#view');
for (const [value, { label }] of Object.entries(PRESETS)) select.add(new Option(label, value));
if (real) {
  select.add(new Option('Baked L0 tile', 'TILES'));
  select.value = 'TILES';
}

async function main() {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(1.75, devicePixelRatio));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  const shaderErrors = [];
  renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
    shaderErrors.push([gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(fragment)].filter(Boolean).join('\n'));
  };
  view.append(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xacc4cf);
  scene.fog = new THREE.FogExp2(0xacc4cf, 0.00115);
  const camera = new THREE.PerspectiveCamera(54, 1, 0.45, 6000);
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.maxPolarAngle = Math.PI * 0.49;
  orbit.minDistance = 11;
  orbit.maxDistance = 790;
  orbit.enableDamping = true;
  const sun = new THREE.DirectionalLight(0xffe6c1, 2.45);
  sun.position.set(-210, 340, 140);
  scene.add(sun, new THREE.HemisphereLight(0xd1e8ff, 0x7d6a53, 1.35));
  const origin = new FloatingOrigin();
  const player = { zone: 0, e: 0, n: 0, h: 0 };
  const uniforms = { uSeason: { value: 0 }, uNight: { value: 0 }, uWetness: { value: 0 },
    uSunDir: { value: sun.position.clone().normalize() } };
  const snowClimateAt = createSnowClimate(), snowState = snowUniforms(uniforms);
  const settings = { quality: quality.value, date: new Date(), timeScale: 0 };
  const ctx = { THREE, renderer, scene, camera, origin, player, settings, uniforms, services: {}, events: new EventTarget() };
  const landscape = createLandscapePlugin();
  await landscape.init(ctx);
  const houses = createBuildingMaterials(ctx);
  const water = new THREE.MeshStandardMaterial({ color: 0x407279, roughness: 0.37, side: THREE.DoubleSide });
  const formatter = new Intl.DateTimeFormat('en-GB', { month: 'long', day: 'numeric', timeZone: 'UTC' });
  let visible, generation = 0;

  function resize() {
    renderer.setSize(view.clientWidth, view.clientHeight);
    camera.aspect = view.clientWidth / Math.max(1, view.clientHeight);
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);
  resize();
  function setSeason() {
    const day = Number(season.value);
    settings.date = new Date(Date.UTC(2025, 0, day + 1));
    uniforms.uSeason.value = day / 365;
    updateSnowUniforms(snowState, snowClimateAt(settings.date, player.zone, WEATHER_PRESETS.clear_nortada),
      origin.e, origin.n);
    date.value = formatter.format(settings.date);
  }
  season.addEventListener('input', setSeason);
  quality.addEventListener('change', () => { settings.quality = quality.value; });
  setSeason();

  function meshFor(buffers, material) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(buffers.positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(buffers.normals, 3));
    if (buffers.uvs) geometry.setAttribute('uv', new THREE.BufferAttribute(buffers.uvs, 2));
    if (buffers.colors) geometry.setAttribute('color', new THREE.BufferAttribute(buffers.colors, 3, true));
    for (const [name, { array, itemSize }] of Object.entries(buffers.attrs ?? {})) {
      geometry.setAttribute(name, new THREE.BufferAttribute(array, itemSize));
    }
    geometry.setIndex(new THREE.BufferAttribute(buffers.indices, 1));
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = buffers.key;
    mesh.userData.meshKey = buffers.key;
    return mesh;
  }

  async function readTile() {
    const [defaultX, defaultY] = tileOf(0, ...project(0, -9.191, 38.732));
    const zone = query.has('zone') ? Number(query.get('zone')) : 0;
    const x = query.has('x') ? Number(query.get('x')) : defaultX;
    const y = query.has('y') ? Number(query.get('y')) : defaultY;
    if (!Number.isInteger(zone) || zone < 0 || zone > 4 || !Number.isSafeInteger(x) || !Number.isSafeInteger(y)) {
      throw new Error('Use a zone from 0 to 4 and integer L0 tile coordinates');
    }
    const response = await fetch(`/tiles/${zone}/0/${x}/${y}.bin`);
    if (!response.ok) throw new Error(`The baked tile returned HTTP ${response.status}`);
    return decodeTile(await response.arrayBuffer());
  }
  function clear() {
    if (!visible) return;
    const { key, group, terrainMaterial, bitmap } = visible;
    landscape.onTileRemoved(key);
    group.removeFromParent();
    group.traverse(mesh => { if (mesh.isMesh) mesh.geometry.dispose(); });
    terrainMaterial.map?.dispose();
    terrainMaterial.dispose();
    bitmap?.close();
    visible = null;
  }
  async function load(mode, close = false) {
    const id = ++generation;
    const tile = mode === 'TILES' ? await readTile() : makePreviewTile(mode);
    if (mode === 'TILES') await prepare(tile);
    const { data } = build(tile, mode === 'TILES' ? {} : { biome: mode });
    const bitmap = typeof OffscreenCanvas === 'function' ? await paintGroundTexture(tile, 512) : null;
    if (id !== generation) {
      bitmap?.close();
      return;
    }
    clear();
    const terrainMaterial = createTerrainMaterial(ctx, bitmap);
    const { meshes, heightAt } = buildTerrain(tile);
    const group = new THREE.Group();
    group.add(meshFor(meshes[0], terrainMaterial));
    for (const mesh of buildWater(tile)) group.add(meshFor(mesh, water));
    const styled = styleRuralBuildings(tile, data?.biome);
    for (const mesh of buildBuildings(styled, { detail: 1 })) {
      if (houses[mesh.key]) group.add(meshFor(mesh, houses[mesh.key]));
    }
    const key = `${tile.zone}/${tile.level}/${tile.x}/${tile.y}`;
    visible = { key, group, terrainMaterial, bitmap };
    const size = TILE_SIZE[tile.level];
    player.zone = tile.zone;
    origin.rebase(tile.originX, tile.originY, true);
    setSeason();
    scene.add(group);
    await landscape.onTileAdded(key, group, { ...tile, meshes, plugins: { landscape: data } });
    if (id !== generation) return;
    const where = {
      DOURO: [223, 271], MINHO: [226, 198], TRAS_OS_MONTES: [245, 220], BEIRAS: [253, 235],
      RIBATEJO: [249, 203], ALENTEJO: [222, 243], ALGARVE: [237, 191],
      COAST: [238, 198], MADEIRA: [244, 215], AZORES: [228, 213],
    };
    const [x, y] = where[mode] ?? [size / 2, size / 2];
    orbit.target.set(x, heightAt(x, y) + 3, -y);
    camera.position.copy(orbit.target).add(new THREE.Vector3(close ? -87 : -142, close ? 46 : 137, close ? 118 : 226));
    orbit.update();
    document.querySelector('#credits').hidden = mode !== 'TILES';
  }
  function frame() {
    orbit.update();
    [player.e, player.n, player.h] = origin.absolute(camera.position.x, camera.position.y, camera.position.z);
    landscape.update(1 / 60, ctx);
    renderer.render(scene, camera);
    if (shaderErrors.length) throw new Error(shaderErrors.join('\n'));
    const stats = ctx.services.landscape.stats();
    status.textContent = `${stats.count.toLocaleString('en-GB')} instances · ${stats.draws} scatter draws · ${stats.triangles.toLocaleString('en-GB')} triangles`;
    return stats;
  }
  async function show(mode) {
    try { await load(mode); }
    catch (error) {
      if (mode !== 'TILES' || selftest) throw error;
      select.value = 'DOURO';
      await load('DOURO');
      console.warn(error.message);
    }
  }
  if (selftest) {
    const scenes = real ? ['TILES', ...Object.keys(PRESETS)] : Object.keys(PRESETS);
    for (const mode of scenes) {
      await load(mode, true);
      if (mode !== 'TILES' && !build(makePreviewTile(mode), { biome: mode }).data.groups.length) {
        throw new Error(`Fixture emitted no landscape instances: ${mode}`);
      }
      for (const day of [46, 187, 309]) {
        season.value = day;
        setSeason();
        frame();
        landscape.selftest();
        await new Promise(resolve => requestAnimationFrame(resolve));
      }
    }
    if (renderer.getContext().isContextLost()) throw new Error('WebGL context was lost');
    console.log('SELFTEST OK');
  }
  select.addEventListener('change', () => show(select.value).catch(report));
  await show(select.value);
  renderer.setAnimationLoop(() => {
    try { frame(); }
    catch (error) { renderer.setAnimationLoop(null); report(error); }
  });
  addEventListener('pagehide', () => {
    renderer.setAnimationLoop(null);
    clear();
    landscape.dispose();
    for (const material of Object.values(houses)) material.dispose();
    water.dispose();
    orbit.dispose();
    renderer.dispose();
  }, { once: true });
}

function report(error) {
  status.textContent = error.message;
  console.error(error);
}
main().catch(report);
