import { project, tileOf } from '../../../shared/geo.js';
import { decodeTile } from '../../../shared/tilecodec.js';
import { sampleTerrain } from '../../engine/collision.js';
import { ModelBuilder, figure } from '../geometry.js';
import { LANDMARKS, createLandmark, disposeLandmark } from './index.js';
import { W233_SURVEY } from './w233-data.js';
import { WAVE7_SURVEY } from './wave7-survey-data.js';
import { WAVE8_SURVEY } from './wave8-survey-data.js';

const view = document.querySelector('#viewport');
const status = document.querySelector('#status');
const landmark = document.querySelector('#landmark');
const quality = document.querySelector('#quality');
const night = document.querySelector('#night');
const well = document.querySelector('#well');
const tileLabel = document.querySelector('#tile');
const args = new URLSearchParams(location.search);
const formatter = new Intl.NumberFormat('en', { maximumFractionDigits: 1 });

const wave7Ids = new Set(WAVE7_SURVEY.map(record => record.id));
const wave8Ids = new Set(WAVE8_SURVEY.map(record => record.id));
const wave7Group = document.createElement('optgroup');
wave7Group.label = 'Wave 7';
const wave8Group = document.createElement('optgroup');
wave8Group.label = 'Wave 8';
for (const { id, name } of LANDMARKS) {
  const group = wave8Ids.has(id) ? wave8Group : wave7Ids.has(id) ? wave7Group : landmark;
  group.append(new Option(name, id));
}
landmark.append(wave7Group, wave8Group);

function measure(model) {
  let triangles = 0;
  const materials = new Set();
  model.traverse(object => {
    if (!object.isMesh) return;
    materials.add(object.material);
    const geometry = object.geometry;
    triangles += (geometry.index?.count ?? geometry.attributes.position.count) / 3 *
      (object.isInstancedMesh ? object.count : 1);
  });
  return { triangles, materials: materials.size };
}

async function elevation(record, signal) {
  const [e, n] = project(0, record.lon, record.lat);
  const [x, y] = tileOf(0, e, n);
  const response = await fetch('/tiles/0/0/' + x + '/' + y + '.bin', { signal });
  if (!response.ok) throw new Error('Tile status ' + response.status);
  const tile = decodeTile(await response.arrayBuffer());
  return record.heightRef === 'sea' ? 0 : sampleTerrain(tile.terrain, tile.size, e - tile.originX, n - tile.originY);
}

async function start() {
  const [THREE, { OrbitControls }] = await Promise.all([import('three'), import('three/addons/controls/OrbitControls.js')]);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.06, 5000);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.debug.onShaderError = (gl, _program, vertex, fragment) => {
    throw new Error('Shader compilation failed: ' + [vertex, fragment].map(shader => gl.getShaderInfoLog(shader)).join(' '));
  };
  view.prepend(renderer.domElement);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.minDistance = 1.3;
  controls.maxPolarAngle = Math.PI * 0.62;
  const hemi = new THREE.HemisphereLight(0xe4f0ff, 0x7d7462, 1.62);
  const sun = new THREE.DirectionalLight(0xffe6c6, 2.75);
  sun.position.set(45, 80, 31);
  scene.add(hemi, sun);
  const uNight = { value: 0 };
  const ctx = { THREE, renderer, scene, uniforms: { uNight }, settings: { quality: quality.value } };
  const personBuilder = new ModelBuilder(THREE, {
    gold: new THREE.MeshStandardMaterial({ color: 0xe9aa31, roughness: 0.82 }),
  }, '1.8 m scale figure');
  figure(personBuilder, 'gold', 0, 0, 0, 1.8);
  const person = personBuilder.finish();
  const grid = new THREE.GridHelper(1, 30, 0x667779, 0x879391);
  scene.add(person, grid);
  let model, record, request, geographic;

  function lighting(enabled) {
    uNight.value = Number(enabled);
    night.setAttribute('aria-pressed', String(enabled));
    hemi.intensity = enabled ? 0.36 : 1.62;
    sun.intensity = enabled ? 0.14 : 2.75;
    scene.background = new THREE.Color(enabled ? 0x182634 : 0xb9cbd2);
  }

  function resize() {
    const w = Math.max(1, view.clientWidth), h = Math.max(1, view.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }

  function frame() {
    const bounds = new THREE.Box3().setFromObject(model);
    const sphere = bounds.getBoundingSphere(new THREE.Sphere());
    const halfY = THREE.MathUtils.degToRad(camera.fov / 2);
    const halfX = Math.atan(camera.aspect * Math.tan(halfY));
    const distance = Math.max(8, sphere.radius * 1.15 / Math.sin(Math.min(halfX, halfY)));
    controls.maxDistance = Math.max(50, distance * 3);
    controls.target.copy(sphere.center);
    const direction = new THREE.Vector3(0.76, 0.58, 1.3).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), model.rotation.y);
    camera.position.copy(sphere.center).addScaledVector(direction, distance);
    controls.update();
  }

  async function show(id, withTiles = args.get('tiles') === '1') {
    request?.abort();
    const controller = new AbortController();
    request = controller;
    const next = LANDMARKS.find(item => item.id === id) ?? LANDMARKS[0];
    let base;
    tileLabel.hidden = !withTiles;
    if (withTiles) {
      tileLabel.textContent = 'Loading placement tile…';
      try {
        base = await elevation(next, controller.signal);
        if (controller.signal.aborted) return;
        tileLabel.textContent = 'Tile base ' + formatter.format(base) + ' m above sea level';
      } catch {
        if (controller.signal.aborted) return;
        tileLabel.textContent = 'Placement tile unavailable';
      }
    }
    if (model) {
      model.removeFromParent();
      disposeLandmark(model);
    }
    record = next;
    geographic = Number.isFinite(base);
    ctx.settings.quality = quality.value;
    model = createLandmark(record.id, { ...ctx, groundZ: base });
    const unrotated = new THREE.Box3().setFromObject(model);
    model.rotation.y = -THREE.MathUtils.degToRad(record.rotationDeg);
    model.position.y = base ?? 0;
    scene.add(model);
    const figureAt = new THREE.Vector3(unrotated.max.x * 0.18, 0, unrotated.max.z + 2.8)
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), model.rotation.y);
    person.position.copy(figureAt);
    person.position.y += model.position.y;
    grid.position.set(0, unrotated.min.y + model.position.y - 0.03, 0);
    grid.scale.setScalar(Math.max(28, record.radius * 2.72));
    frame();
    const totals = measure(model);
    const height = unrotated.max.y - unrotated.min.y;
    if (!Number.isFinite(height) || height <= 0 || !totals.triangles) throw new Error('Invalid geometry for ' + record.id);
    document.querySelector('#height').textContent = formatter.format(height) + ' m';
    document.querySelector('#triangles').textContent = formatter.format(totals.triangles);
    document.querySelector('#materials').textContent = totals.materials;
    well.hidden = record.id !== 'quinta-da-regaleira';
  }

  well.addEventListener('click', () => {
    const { at: [x, z], rim } = W233_SURVEY[record.id].parts.find(part => part.role === 'well');
    const target = new THREE.Vector3(x, model.position.y + (geographic ? rim : .9) - 7, z)
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), model.rotation.y);
    controls.target.copy(target);
    camera.position.copy(target).add(new THREE.Vector3(0.15, 21, 0.78));
    controls.update();
  });
  const fail = error => {
    status.hidden = false;
    status.textContent = error.message;
    console.error(error);
  };
  for (const select of [landmark, quality]) select.addEventListener('change', () => show(landmark.value).catch(fail));
  night.addEventListener('click', () => lighting(uNight.value === 0));
  new ResizeObserver(resize).observe(view);
  resize();
  lighting(false);
  const initialId = args.get('landmark') ?? landmark.value;
  await show(initialId);
  landmark.value = record.id;
  status.hidden = true;
  if (args.get('selftest') === '1') {
    for (const id of [
      'basilica-da-estrela', 'convento-do-carmo', 'gare-do-oriente', 'maat', 'quinta-da-regaleira',
      'mercado-da-ribeira', 'pavilhao-de-portugal', 'telecabine-lisboa', 'boca-do-inferno',
      'casa-das-historias-paula-rego',
      'farol-do-cabo-da-roca', 'convento-da-arrabida', 'convento-velho-da-arrabida', 'portinho-da-arrabida',
      ...wave7Ids,
      ...wave8Ids,
    ]) {
      await show(id, false);
      for (const lights of [false, true]) {
        lighting(lights);
        renderer.render(scene, camera);
        if (renderer.getContext().isContextLost()) throw new Error('WebGL context lost for ' + id);
      }
    }
    lighting(false);
    await show(initialId);
    console.info('SELFTEST OK');
  }
  renderer.setAnimationLoop(() => {
    try {
      controls.update();
      renderer.render(scene, camera);
    } catch (error) {
      renderer.setAnimationLoop(null);
      fail(error);
    }
  });
}

start().catch(error => {
  status.hidden = false;
  status.textContent = 'The 3D gallery could not start: ' + error.message;
  console.error(error);
});
