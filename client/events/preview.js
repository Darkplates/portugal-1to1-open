import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { buildBuildings } from '../buildings/build.js';
import { createBuildingMaterials } from '../buildings/materials.js';
import { createUniforms } from '../engine/plugins.js';
import { FloatingOrigin } from '../engine/origin.js';
import { localTimeToUtc, timeZoneFor } from '../engine/solar.js';
import { buildAreas, buildRoads, buildTerrain, terrainSampler } from '../ground/build.js';
import { buildProps } from '../props/build.js';
import { createPropModels } from '../props/models.js';
import { makeFixture, SCENES } from './fixtures.js';
import { build } from './build.js';
import { createEventsPlugin } from './plugin.js';

const params = new URLSearchParams(location.search);
const check = params.has('selftest');
const withTiles = params.has('tiles');
const status = document.querySelector('#status');
const controls = Object.fromEntries(['scene', 'date', 'time', 'quality'].map(id => [id, document.getElementById(id)]));
const issues = [];

function frameTime(hour) {
  const h = Math.floor(hour);
  return `${String(h).padStart(2, '0')}:${String(Math.round((hour - h) * 60)).padStart(2, '0')}`;
}

async function main() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  document.querySelector('#view').append(renderer.domElement);
  renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
    issues.push([gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(fragment)].join('\n'));
    console.error(issues.at(-1));
  };
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x929eae, .00022);
  const camera = new THREE.PerspectiveCamera(54, 1, .2, 19_000);
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.enableDamping = true;
  orbit.maxDistance = 11_000;
  const ambient = new THREE.HemisphereLight(0xfff0cf, 0x536279, 2.4);
  const sunlight = new THREE.DirectionalLight(0xffdba8, 2.5);
  sunlight.position.set(-80, 120, 35);
  scene.add(ambient, sunlight);
  const ctx = { THREE, renderer, scene, camera, origin: new FloatingOrigin(), player: { zone: 0 },
    settings: { quality: controls.quality.value, date: new Date() }, uniforms: createUniforms(THREE), services: {} };
  const buildingMaterials = createBuildingMaterials(ctx);
  const groundMaterials = {
    terrain: new THREE.MeshStandardMaterial({ color: 0x8c8776 }),
    paving: new THREE.MeshStandardMaterial({ color: 0x9f9990, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1 }),
  };
  const models = createPropModels(ctx);
  const events = createEventsPlugin();
  events.init(ctx);
  const mounted = new Map();
  let token = 0, current, previous, currentSource, showOrigin;

  function resize() {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  function mount(tile) {
    const node = new THREE.Group();
    const key = `${tile.zone}/0/${tile.x}/${tile.y}`;
    node.position.set(...ctx.origin.local(tile.originX, tile.originY));
    for (const buffers of [...buildTerrain(tile, { detail: 1 }).meshes, ...buildRoads(tile), ...buildAreas(tile),
      ...buildBuildings(tile, { detail: 1 })]) {
      const { positions, indices, normals, uvs, colors, attrs } = buffers;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
      if (uvs) geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2, uvs instanceof Uint16Array));
      if (colors) geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3, true));
      for (const [name, value] of Object.entries(attrs ?? {})) {
        geometry.setAttribute(name, new THREE.BufferAttribute(value.array, value.itemSize, value.normalized));
      }
      geometry.setIndex(new THREE.BufferAttribute(indices, 1));
      const material = buildingMaterials[buffers.key] ??
        (buffers.key === 'gnd.terrain' ? groundMaterials.terrain : groundMaterials.paving);
      node.add(new THREE.Mesh(geometry, material));
    }
    const count = node.children.length;
    for (const { model, matrices, colors } of buildProps(tile).instances) {
      if (model.endsWith('@far') || !model.includes('jacaranda')) continue;
      const { geometry, material } = models[model];
      const mesh = new THREE.InstancedMesh(geometry, material, matrices.length / 16);
      mesh.instanceMatrix = new THREE.InstancedBufferAttribute(matrices, 16);
      if (colors) mesh.instanceColor = new THREE.InstancedBufferAttribute(colors, 3);
      mesh.userData.meshKey = `prop.${model}`;
      node.add(mesh);
    }
    scene.add(node);
    const payload = { ...tile, plugins: { events: build(tile, { quality: ctx.settings.quality }).data } };
    events.onTileAdded(key, node, payload);
    mounted.set(key, { node, count });
  }

  function clearScene() {
    for (const [key, { node, count }] of mounted) {
      events.onTileRemoved(key);
      node.removeFromParent();
      node.children.forEach((child, i) => i < count ? child.geometry.dispose() : child.dispose?.());
    }
    mounted.clear();
  }

  async function load(id, preserveTime = false) {
    const loadToken = ++token;
    const site = SCENES[id];
    ctx.settings.quality = controls.quality.value;
    let { tile, e, n, h } = makeFixture(id);
    let source = 'Synthetic tiles';
    if (withTiles) {
      [e, n] = project(site.zone, site.lon, site.lat);
      const [x, y] = tileOf(0, e, n);
      const response = await fetch(`/tiles/${site.zone}/0/${x}/${y}.bin`);
      if (response.ok) {
        tile = decodeTile(await response.arrayBuffer());
        h = terrainSampler(tile)(e - tile.originX, n - tile.originY);
        source = 'Baked L0 tile';
      } else if (response.status === 404) {
        ({ tile, e, n, h } = makeFixture(id));
        source = 'Synthetic tiles · baked L0 tile unavailable';
      } else throw new Error(`Tile request failed (${response.status})`);
    }
    if (loadToken !== token) return;
    clearScene();
    ctx.player.zone = site.zone;
    ctx.origin.rebase(e, n, true);
    current = id;
    currentSource = source;
    if (!preserveTime) {
      controls.date.value = site.date;
      controls.time.value = frameTime(site.hour);
    }
    updateDate();
    mount(tile);
    const fire = id === 'fireworks';
    orbit.target.set(0, h + (fire ? 60 : site.tree ? 10 : 4), fire ? 1_600 : 0);
    camera.position.set(fire ? 45 : site.tree ? 34 : -12, h + (fire ? 24 : site.tree ? 10 : 9), fire ? -260 : site.tree ? 43 : 32);
    orbit.update();
  }

  function updateDate() {
    const [hour, minute] = controls.time.value.split(':').map(Number);
    const time = hour + minute / 60;
    const stamp = localTimeToUtc(controls.date.value, time, timeZoneFor(ctx.player.zone));
    if (!Number.isFinite(stamp)) return;
    showOrigin = stamp;
    ctx.settings.date = new Date(stamp);
    const nightStart = controls.date.value.slice(5, 7) === '06' ? 21 : 18;
    const night = time < 7 ? 1 : Math.max(0, Math.min(1, time - nightStart + .6));
    const dark = new THREE.Color(0x0b1425);
    const light = new THREE.Color(0x9cb6cc);
    ctx.uniforms.uNight.value = night;
    scene.background = light.lerp(dark, night);
    scene.fog.color.copy(scene.background);
    ambient.intensity = 2.4 - night * 1.95;
    sunlight.intensity = 2.5 * (1 - night);
    previous = undefined;
  }

  function frame(dt) {
    orbit.update();
    ctx.uniforms.uTime.value += dt;
    if (current === 'fireworks' && showOrigin !== undefined) {
      const elapsed = (previous ?? 0) + dt;
      previous = elapsed % 480;
      ctx.settings.date.setTime(showOrigin + previous * 1_000);
    }
    events.update(dt, ctx);
    renderer.render(scene, camera);
    const report = events.selftest();
    status.value = `${currentSource} · ${report.batches} effect draws · ${report.fireworks} firework particles`;
    return report;
  }

  function fail(error) {
    status.value = error.message;
    window.__eventsQA = { ok: false, error: error.message, issues };
    console.error('SELFTEST FAILED', error);
  }
  controls.scene.addEventListener('change', () => load(controls.scene.value).catch(fail));
  controls.date.addEventListener('input', updateDate);
  controls.time.addEventListener('input', updateDate);
  controls.quality.addEventListener('change', () => load(current, true).catch(fail));
  const cases = [];
  if (check) {
    for (const id of Object.keys(SCENES)) {
      controls.scene.value = id;
      await load(id);
      const a = frame(0), b = frame(.1);
      if (!a.batches && !a.fireworks && !withTiles) throw new Error(`No visible effects in ${id}`);
      if (id === 'fireworks' && !b.fireworks) throw new Error('The Funchal show failed to start');
      cases.push({ id, source: currentSource, ...b });
    }
    controls.date.value = '2027-04-04';
    updateDate();
    const quiet = frame(.1);
    if (quiet.batches || quiet.fireworks || quiet.tint || issues.length) throw new Error('Calendar or shader check failed');
    window.__eventsQA = { ok: true, cases, issues };
    console.info('SELFTEST OK', window.__eventsQA);
  }
  if (!check) await load(controls.scene.value);
  else {
    controls.scene.value = 'santos';
    await load('santos');
  }
  let last = performance.now();
  renderer.setAnimationLoop(now => {
    frame(Math.min(.05, (now - last) * .001));
    last = now;
  });
}

main().catch(error => {
  status.value = error.message;
  window.__eventsQA = { ok: false, error: error.message, issues };
  console.error('SELFTEST FAILED', error);
});
