import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { project, tileOf, tileBounds } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { buildBuildings } from '../buildings/build.js';
import { createBuildingMaterials } from '../buildings/materials.js';
import { FloatingOrigin } from '../engine/origin.js';
import { buildTerrain, buildRoads, buildAreas, buildWater } from '../ground/build.js';
import { createGroundMaterials } from '../ground/materials.js';
import { build } from './build.js';
import { demoServices, demoTile } from './demo.js';
import { createLifePlugin } from './plugin.js';

const params = new URLSearchParams(location.search);
const elements = Object.fromEntries(['view','source','traffic','crowd','hour','quality','street','stats','error']
  .map(id => [id, document.getElementById(id)]));

async function getTiles(real) {
  const tiles = [];
  if (real) {
    const [e, n] = project(0, -9.1432, 38.7107);
    const [x, y] = tileOf(0, e, n);
    const requests = [];
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      requests.push(fetch(`/tiles/0/0/${x + dx}/${y + dy}.bin`).then(async response => {
        if (response.status === 404) return null;
        if (!response.ok) throw new Error('Tile request returned HTTP ' + response.status);
        return decodeTile(await response.arrayBuffer());
      }));
    }
    const loaded = (await Promise.all(requests)).filter(Boolean);
    if (!loaded.length) throw new Error('No Lisbon tiles were returned. Start the server with the Lisbon slice.');
    return { tiles: loaded, e, n };
  }
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) tiles.push(demoTile(x, y));
  return { tiles, e: 256, n: 256 };
}

function addBufferMeshes(group, buffers, materials) {
  for (const buffer of buffers) {
    const material = materials[buffer.key];
    if (!material) continue;
    const geometry = new THREE.BufferGeometry();
    for (const [name, array, size, normalized] of [
      ['position', buffer.positions, 3], ['normal', buffer.normals, 3],
      ['uv', buffer.uvs, 2], ['color', buffer.colors, 3, true],
    ]) if (array) geometry.setAttribute(name, new THREE.BufferAttribute(array, size, normalized));
    for (const [key, { array, itemSize }] of Object.entries(buffer.attrs ?? {})) {
      geometry.setAttribute(key, new THREE.BufferAttribute(array, itemSize));
    }
    geometry.setIndex(new THREE.BufferAttribute(buffer.indices, 1));
    group.add(new THREE.Mesh(geometry, material));
  }
}

async function start() {
  const real = params.get('tiles') === '1', selftest = params.get('selftest') === '1';
  const { tiles, e, n } = await getTiles(real);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.28;
  elements.view.append(renderer.domElement);
  const shaderErrors = [];
  renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
    shaderErrors.push([gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(fragment)].join('\n'));
  };

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xc5d5db);
  scene.fog = new THREE.FogExp2(0xc5d5db, 0.001);
  scene.add(new THREE.HemisphereLight(0xfff0db, 0x9daaa6, 2.4));
  const sun = new THREE.DirectionalLight(0xffedcc, 2.65);
  sun.position.set(-90, 150, -85);
  scene.add(sun);
  const camera = new THREE.PerspectiveCamera(54, 1, 0.3, 2800);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.minDistance = 11;
  controls.maxDistance = 700;
  controls.maxPolarAngle = Math.PI * 0.49;
  const origin = new FloatingOrigin(e, n), player = { zone: 0, e, n, h: 0 };
  const events = new EventTarget();
  const settings = { quality: elements.quality.value, date: new Date(), timeScale: 1, lifePreview: true };
  const uniforms = {
    uTime: { value: 0 }, uNight: { value: 0 }, uSunDir: { value: sun.position.clone().normalize() },
    uFogColor: { value: scene.fog.color }, uFogDensity: { value: scene.fog.density }, uWetness: { value: 0 },
  };
  const ctx = { THREE, scene, camera, renderer, origin, player, settings, uniforms, events, services: {} };
  const life = createLifePlugin({ routes: real ? undefined : demoServices() });
  await life.init(ctx);
  const ground = createGroundMaterials(ctx), buildings = createBuildingMaterials(ctx);
  ground['gnd.terrain'] = new THREE.MeshStandardMaterial({ color: real ? 0xb7ae9b : 0xc2b7a0 });
  for (const tile of tiles) {
    const group = new THREE.Group();
    group.position.set(...origin.local(tile.originX, tile.originY));
    const opts = {};
    const meshes = [...buildTerrain(tile, opts).meshes, ...buildRoads(tile, opts), ...buildAreas(tile, opts), ...buildWater(tile)];
    addBufferMeshes(group, meshes, ground);
    addBufferMeshes(group, buildBuildings(tile, { detail: 0 }), buildings);
    scene.add(group);
    const { originX, originY, size, terrain } = tile;
    life.onTileAdded(`${tile.zone}/0/${tile.x}/${tile.y}`, group,
      { zone: tile.zone, level: tile.level, originX, originY, size, terrain, meshes, plugins: { life: build(tile).data } });
  }
  if (!real) {
    const surround = new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 0.3, 36),
      new THREE.MeshStandardMaterial({ color: 0xe3d5bd }));
    surround.position.y = 0.14;
    scene.add(surround);
    const pool = new THREE.Mesh(new THREE.CylinderGeometry(9.7, 9.7, 0.13, 36),
      new THREE.MeshStandardMaterial({ color: 0x67a3a6, metalness: 0.28, roughness: 0.20 }));
    pool.position.y = 0.29;
    scene.add(pool);
  }
  const [tileX, tileY] = tileOf(0, e, n);
  const bounds = tileBounds(0, tileX, tileY);
  const central = tiles.find(tile => tile.x === tileX && tile.y === tileY);
  const s = central?.terrain.n ?? 0;
  if (s > 1) {
    const row = Math.round(((n - bounds.minY) / bounds.size) * (s - 1));
    const col = Math.round(((e - bounds.minX) / bounds.size) * (s - 1));
    player.h = central.terrain.heights[row * s + col];
  }
  let street = false;
  function setView() {
    controls.target.set(street ? -19 : 0, player.h + (street ? 2 : 1), street ? 59 : 0);
    camera.position.set(street ? 31 : 134, player.h + (street ? 8.5 : 144), street ? 87 : 186);
    controls.update();
    elements.street.textContent = street ? 'Overview' : 'Street view';
  }
  elements.street.addEventListener('click', () => { street = !street; setView(); });
  setView();
  function resize() {
    camera.aspect = innerWidth / Math.max(1, innerHeight);
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight, false);
  }
  addEventListener('resize', resize); resize();
  elements.source.textContent = real ? 'Baixa–Chiado · Lisbon' : 'Street grid and plaza';

  const base = Date.UTC(2026, 5, 21, -1), startHour = () => Number(elements.hour.value);
  let millis = base + startHour() * 3_600_000, elapsed = 0, lastDisplay = -1;
  elements.hour.addEventListener('input', () => { millis = base + startHour() * 3_600_000; });
  function tick(dt, draw) {
    elapsed += dt;
    millis += dt * 1000;
    settings.date.setTime(millis);
    settings.quality = elements.quality.value;
    const hour = ((millis - base) / 3_600_000) % 24;
    const day = Math.max(0, Math.sin(Math.PI * (hour - 6) / 14));
    uniforms.uTime.value = elapsed;
    uniforms.uNight.value = 1 - day;
    sun.intensity = 0.35 + day * 2.8;
    scene.fog.color.setHex(day > 0.1 ? 0xc5d5db : 0x354352);
    scene.background.copy(scene.fog.color);
    ctx.services.life.setDensity(Number(elements.traffic.value), Number(elements.crowd.value));
    if (draw) { controls.update(); camera.updateMatrixWorld(); }
    life.update(dt, ctx);
    if (!draw) return;
    renderer.render(scene, camera);
    if (shaderErrors.length) throw new Error(shaderErrors.join('\n'));
    if (elapsed - lastDisplay > 0.22) {
      const info = ctx.services.life.stats();
      elements.stats.textContent = `${info.vehicles} vehicles · ${info.walkers} pedestrians · ${info.transit} transit units`;
      lastDisplay = elapsed;
    }
  }

  if (selftest) {
    for (let i = 0; i < 144; i++) tick(1 / 12, i % 36 === 0);
    tick(1 / 60, true);
    const report = life.selftest();
    const gl = renderer.getContext();
    if (!report.ok || !report.vehicles || !report.walkers || !report.tiles || !report.draws ||
        (!real && !report.transit) || gl.getError() !== gl.NO_ERROR || renderer.info.render.triangles === 0) {
      throw new Error('Life self-test failed: ' + JSON.stringify(report));
    }
    console.info('SELFTEST OK', report);
    return;
  }
  let previous;
  renderer.setAnimationLoop(time => {
    try { tick(previous === undefined ? 0 : Math.min(0.1, (time - previous) / 1000), true); }
    catch (error) { renderer.setAnimationLoop(null); showError(error); }
    previous = time;
  });
  addEventListener('pagehide', () => {
    renderer.setAnimationLoop(null); life.dispose(); controls.dispose();
    scene.traverse(object => object.geometry?.dispose());
    for (const material of new Set([...Object.values(ground), ...Object.values(buildings)])) material.dispose();
    renderer.dispose();
  }, { once: true });
}

function showError(error) {
  console.error(error);
  elements.error.textContent = error.message;
  elements.error.hidden = false;
}

start().catch(showError);
