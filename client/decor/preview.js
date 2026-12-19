import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildBuildings } from '../buildings/build.js';
import { createBuildingMaterials } from '../buildings/materials.js';
import { buildAreas, buildRoads, buildTerrain, terrainSampler } from '../ground/build.js';
import { createGroundMaterials } from '../ground/materials.js';
import { createPropModels } from '../props/models.js';
import { PT } from '../../shared/enums.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { build } from './build.js';
import { makeDemoTile } from './demo.js';
import { createDecorPlugin } from './plugin.js';

const ui = Object.fromEntries(['viewport', 'district', 'season', 'date', 'hour', 'quality', 'status', 'pattern-toggle', 'gallery', 'swatches']
  .map(id => [id, document.getElementById(id)]));
const query = new URLSearchParams(location.search);
const real = query.get('tiles') === '1', selftest = query.get('selftest') === '1';
const scenes = new Map();
const compileErrors = [];
const seasons = { spring: '2026-04-15', june: '2026-06-13', december: '2026-12-18' };

function resize(renderer, camera) {
  const { clientWidth, clientHeight } = ui.viewport;
  renderer.setSize(clientWidth, clientHeight, false);
  camera.aspect = clientWidth / Math.max(1, clientHeight);
  camera.updateProjectionMatrix();
}

function bufferMesh(buffers, materials) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(buffers.positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(buffers.normals, 3));
  if (buffers.uvs) geometry.setAttribute('uv', new THREE.BufferAttribute(buffers.uvs, 2));
  if (buffers.colors) geometry.setAttribute('color', new THREE.BufferAttribute(buffers.colors, 3, true));
  for (const [name, attr] of Object.entries(buffers.attrs ?? {})) {
    geometry.setAttribute(name, new THREE.BufferAttribute(attr.array, attr.itemSize));
  }
  geometry.setIndex(new THREE.BufferAttribute(buffers.indices, 1));
  const mesh = new THREE.Mesh(geometry, materials[buffers.key]);
  mesh.userData.meshKey = buffers.key;
  mesh.receiveShadow = true;
  return mesh;
}

async function loadTile(key) {
  if (scenes.has(key)) return scenes.get(key);
  const entry = makeDemoTile(key);
  if (real) {
    const url = `/tiles/0/0/${entry.tile.x}/${entry.tile.y}.bin`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url} returned HTTP ${response.status}`);
    entry.tile = decodeTile(await response.arrayBuffer());
    entry.ground = terrainSampler(entry.tile)(entry.x, entry.y);
  }
  scenes.set(key, entry);
  return entry;
}

function patterns(library) {
  const atlas = library.texture.image;
  for (const item of library.patterns) {
    const [u0, v0, u1, v1] = item.uv;
    const figure = document.createElement('figure');
    const canvas = document.createElement('canvas');
    const caption = document.createElement('figcaption');
    canvas.width = canvas.height = 128;
    canvas.setAttribute('aria-label', item.description);
    canvas.getContext('2d').drawImage(atlas, u0 * atlas.width, (1 - v1) * atlas.height,
      (u1 - u0) * atlas.width, (v1 - v0) * atlas.height, 0, 0, 128, 128);
    caption.textContent = item.id.split('-').join(' ');
    figure.append(canvas, caption);
    ui.swatches.append(figure);
  }
}

async function main() {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
    compileErrors.push([gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(fragment)]
      .filter(Boolean).join('\n') || 'Shader program failed to link');
  };
  ui.viewport.append(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xc0d8e2);
  scene.fog = new THREE.FogExp2(0xc0d8e2, .0026);
  const camera = new THREE.PerspectiveCamera(54, 1, .10, 680);
  resize(renderer, camera);
  window.addEventListener('resize', () => resize(renderer, camera));
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.minDistance = .7;
  controls.maxDistance = 205;
  controls.maxPolarAngle = Math.PI * .505;
  const sky = new THREE.HemisphereLight(0xdbedff, 0x9f846f, 1.52);
  const sun = new THREE.DirectionalLight(0xffebcc, 2.45);
  scene.add(sky, sun);
  const ctx = {
    THREE, scene, camera, renderer, services: {},
    settings: { quality: ui.quality.value, date: new Date(`${ui.date.value}T12:00:00Z`), timeScale: 1 },
    uniforms: { uNight: { value: 0 }, uWetness: { value: 0 }, uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(1, 1, 0) }, uFogColor: { value: scene.fog.color }, uFogDensity: { value: .0026 } },
  };
  const decor = createDecorPlugin();
  await decor.init(ctx);
  const propModels = createPropModels(ctx);
  const groundMaterials = createGroundMaterials(ctx);
  const materials = { ...createBuildingMaterials(ctx), ...groundMaterials };
  const kiosk = propModels.kiosk;
  let group, data, district, generation = 0;
  const recordId = 'preview';
  patterns(ctx.services.azulejo);
  ui['pattern-toggle'].addEventListener('click', () => {
    ui.gallery.hidden = !ui.gallery.hidden;
    ui['pattern-toggle'].setAttribute('aria-expanded', String(!ui.gallery.hidden));
  });

  function updateTime() {
    ctx.settings.date = new Date(`${ui.date.value}T12:00:00Z`);
    const hour = Number(ui.hour.value);
    const day = Math.max(0, Math.sin((hour - 6) * Math.PI / 13));
    const clock = (hour - 9) * Math.PI / 12;
    ctx.uniforms.uTime.value = hour;
    ctx.uniforms.uNight.value = 1 - Math.min(1, day * 3);
    sky.intensity = .22 + 1.18 * day;
    sun.intensity = 2.5 * day;
    sun.position.set(Math.cos(clock) * 55, 10 + day * 42, Math.sin(clock) * 53);
    ctx.uniforms.uSunDir.value.copy(sun.position).normalize();
    scene.background.setHex(day > .08 ? 0xb9d7e4 : 0x172b46);
    scene.fog.color.copy(scene.background);
  }

  async function show(key, reset = true) {
    const requested = ++generation;
    ui.status.value = 'Loading street…';
    const { tile, x, y, ground } = await loadTile(key);
    if (requested !== generation) return;
    const opts = { detail: 1, quality: ui.quality.value };
    ctx.settings.quality = opts.quality;
    data = build(tile, opts).data;
    decor.onTileRemoved(recordId);
    if (group) {
      group.removeFromParent();
      group.traverse(object => { if (object.geometry && object.geometry !== kiosk.geometry) object.geometry.dispose(); });
    }
    group = new THREE.Group();
    group.position.set(-x, 0, y);
    scene.add(group);
    for (const buffers of [
      ...buildTerrain(tile, { ...opts, resolution: 65 }).meshes, ...buildRoads(tile, opts),
      ...buildAreas(tile, opts), ...buildBuildings(tile, opts),
    ]) if (buffers.indices.length && materials[buffers.key]) group.add(bufferMesh(buffers, materials));
    for (const p of tile.points.filter(point => point.kind === PT.KIOSK)) {
      const mesh = new THREE.Mesh(kiosk.geometry, kiosk.material);
      mesh.position.set(p.x, p.z, -p.y);
      mesh.rotation.y = Math.PI - (p.dir < 0 ? 180 : p.dir) * Math.PI / 180;
      group.add(mesh);
    }
    decor.onTileAdded(recordId, group, { plugins: { decor: data } });
    district = key;
    if (reset) {
      camera.position.set(real ? -2 : -1.4, ground + (real ? 8 : 2.15), real ? 28 : 23);
      controls.target.set(.6, ground + (real ? 2 : 2.7), -16);
      controls.update();
    }
    ui.status.value = `${real ? 'Baked tile' : 'Synthetic street'} · ${data?.draws ?? 0} decor batches · ${(data?.triangles ?? 0).toLocaleString('en-GB')} triangles · Drag to orbit, scroll to zoom`;
  }

  function draw() {
    controls.update();
    decor.update(1 / 60, ctx);
    renderer.render(scene, camera);
  }

  updateTime();
  await show(ui.district.value);
  if (selftest) {
    for (const key of ['alfama', 'baixa']) {
      await show(key);
      if (!data?.draws || data.draws > 20 || data.triangles > 60000) throw new Error(`Invalid decor payload in ${key}`);
      for (const [season, date] of Object.entries(seasons)) {
        ui.date.value = date;
        if (season === 'december') ui.hour.value = '18';
        updateTime();
        draw();
        const status = decor.selftest();
        const expected = season === 'spring' ? '' : season;
        if (!status.ok || status.season !== expected || !status.batches) throw new Error(`Decor state failed in ${key} during ${season}`);
        if (compileErrors.length) throw new Error(compileErrors.join('\n'));
        const gl = renderer.getContext();
        const error = gl.getError();
        if (error !== gl.NO_ERROR) throw new Error(`WebGL error ${error}`);
      }
    }
    decor.dispose();
    ui.status.value = 'SELFTEST OK';
    console.info('SELFTEST OK');
    return;
  }
  function showScene(key, reset) {
    show(key, reset).catch(error => {
      ui.status.value = error.message;
      console.error(error);
    });
  }
  ui.district.addEventListener('change', () => showScene(ui.district.value, true));
  ui.quality.addEventListener('change', () => showScene(district, false));
  ui.date.addEventListener('change', () => { ui.season.value = ''; updateTime(); });
  ui.hour.addEventListener('input', updateTime);
  ui.season.addEventListener('change', () => {
    if (seasons[ui.season.value]) ui.date.value = seasons[ui.season.value];
    updateTime();
  });
  renderer.setAnimationLoop(draw);
}

main().catch(error => {
  ui.status.value = error.message;
  console.error(selftest ? 'SELFTEST FAILED' : 'Preview failed', error);
});
