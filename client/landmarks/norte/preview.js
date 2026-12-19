import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { project, tileOf } from '../../../shared/geo.js';
import { decodeTile } from '../../../shared/tilecodec.js';
import { LANDMARKS, createLandmark, disposeLandmark } from './index.js';
import { WAVE4_PLACEMENTS } from './placements-wave4.js';
import { WAVE8_PLACEMENTS } from './placements-wave8.js';

const params = new URLSearchParams(location.search);
const stage = document.querySelector('#stage');
const select = document.querySelector('#landmark');
const quality = document.querySelector('#quality');
const night = document.querySelector('#night');
const hall = document.querySelector('#hall');
const metrics = document.querySelector('#metrics');
const tileStatus = document.querySelector('#tile');
const uniforms = { uNight: { value: 0 }, uWetness: { value: 0 } };
const settings = { quality: params.get('quality') ?? 'high' };
const format = new Intl.NumberFormat('en');

const groups = [
  ['Norte', id => !WAVE4_PLACEMENTS[id] && !WAVE8_PLACEMENTS[id]],
  ['Norte · Wave 4', id => WAVE4_PLACEMENTS[id]],
  ['Norte · Wave 8', id => WAVE8_PLACEMENTS[id]],
];
for (const [label, includes] of groups) {
  const group = document.createElement('optgroup');
  group.label = label;
  for (const record of LANDMARKS.filter(({ id }) => includes(id))) {
    group.append(new Option(record.name, record.id));
  }
  select.append(group);
}
quality.value = ['low', 'medium', 'high', 'ultra'].includes(settings.quality) ? settings.quality : 'high';
settings.quality = quality.value;
select.value = LANDMARKS.some(record => record.id === params.get('id')) ? params.get('id') : LANDMARKS[0].id;

function measured(model) {
  let triangles = 0;
  const materials = new Set();
  model.traverse(object => {
    if (!object.isMesh) return;
    const data = object.geometry;
    triangles += (object.isInstancedMesh ? object.count : 1) * (data.index?.count ?? data.attributes.position.count) / 3;
    materials.add(object.material);
  });
  return { triangles, materials: materials.size };
}

async function showTile(id) {
  if (params.get('tiles') !== '1') return;
  const record = LANDMARKS.find(entry => entry.id === id);
  const [x, y] = tileOf(0, ...project(0, record.lon, record.lat));
  tileStatus.hidden = false;
  tileStatus.textContent = 'Checking the local tile…';
  try {
    const response = await fetch(`/tiles/0/0/${x}/${y}.bin`);
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const tile = decodeTile(await response.arrayBuffer());
    if (select.value !== id) return;
    const hits = tile.buildings.filter(building => record.buildingIds.includes(building.id)).length;
    tileStatus.textContent = `L0 tile (${x}, ${y}) · ${format.format(tile.buildings.length)} buildings · ${hits} matching footprint IDs`;
  } catch (error) {
    if (select.value !== id) return;
    tileStatus.textContent = `L0 tile (${x}, ${y}) unavailable (${error.message}). The gallery uses its built-in model data.`;
  }
}

try {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  stage.append(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, .04, 10000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  const fill = new THREE.HemisphereLight(0xcfe8ff, 0x77705e, 1.9);
  const sun = new THREE.DirectionalLight(0xffebce, 2.8);
  sun.position.set(65, 92, 82);
  scene.add(fill, sun);
  const stageMaterial = new THREE.MeshStandardMaterial({ color: 0x718078, roughness: .88 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), stageMaterial);
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  const figure = new THREE.Group();
  const figureMaterial = new THREE.MeshStandardMaterial({ color: 0xf2ab4b, roughness: .83 });
  const addFigurePart = (geometry, x, y) => {
    const part = new THREE.Mesh(geometry, figureMaterial);
    part.position.set(x, y, 0);
    figure.add(part);
  };
  addFigurePart(new THREE.SphereGeometry(.115, 10, 7), 0, 1.685);
  addFigurePart(new THREE.BoxGeometry(.37, .58, .25), 0, 1.23);
  for (const sign of [-1, 1]) {
    addFigurePart(new THREE.BoxGeometry(.145, .94, .19), sign * .1, .47);
    addFigurePart(new THREE.BoxGeometry(.11, .59, .12), sign * .24, 1.19);
  }
  scene.add(figure);
  let model, box, focus;

  function resize() {
    const { clientWidth, clientHeight } = stage;
    if (!(clientWidth && clientHeight)) return;
    renderer.setSize(clientWidth, clientHeight, false);
    camera.aspect = clientWidth / clientHeight;
    camera.updateProjectionMatrix();
  }

  function resetView() {
    const size = focus.getSize(new THREE.Vector3()), center = focus.getCenter(new THREE.Vector3());
    const distance = Math.max(size.y, size.z, size.x / Math.min(1.6, camera.aspect)) * 1.56;
    controls.target.copy(center);
    camera.position.copy(center).add(new THREE.Vector3(.7, .52, 1).normalize().multiplyScalar(distance));
    camera.near = .04;
    camera.far = Math.max(1400, distance * 10);
    camera.updateProjectionMatrix();
    controls.update();
  }

  function setLighting(dark) {
    night.setAttribute('aria-pressed', String(dark));
    night.textContent = dark ? 'Day' : 'Night';
    uniforms.uNight.value = dark ? 1 : 0;
    scene.background = new THREE.Color(dark ? 0x111d2c : 0xc9d9e3);
    fill.intensity = dark ? .55 : 1.9;
    sun.intensity = dark ? .36 : 2.8;
  }

  function replaceModel(id) {
    if (model) {
      scene.remove(model);
      disposeLandmark(model);
    }
    model = createLandmark(id, { THREE, settings, uniforms });
    scene.add(model);
    box = new THREE.Box3().setFromObject(model);
    if (box.isEmpty()) throw new Error(`${id} has no renderable bounds`);
    focus = box;
    if (id === 'aqueduto-santa-clara-vila-do-conde' && params.get('overview') !== '1') {
      focus = new THREE.Box3(new THREE.Vector3(-36, -4, -45), new THREE.Vector3(36, 16, 45));
    }
    const { triangles, materials } = measured(model);
    const size = box.getSize(new THREE.Vector3());
    floor.position.set((box.min.x + box.max.x) / 2, box.min.y - .07, (box.min.z + box.max.z) / 2);
    floor.scale.set(Math.max(size.x, size.z) * 3.8, Math.max(size.x, size.z) * 3.8, 1);
    floor.visible = LANDMARKS.find(record => record.id === id).kind !== 'bridge';
    figure.position.set((focus.min.x + focus.max.x) / 2,
      focus === box ? box.min.y : 0, focus === box ? box.max.z + 1.7 : 12);
    metrics.textContent = `${format.format(triangles)} triangles · ${materials} materials · ${size.y.toFixed(1)} m model height`;
    hall.hidden = id !== 'sao-bento';
    resetView();
  }

  function changeModel() {
    replaceModel(select.value);
    void showTile(select.value);
  }

  select.addEventListener('change', changeModel);
  quality.addEventListener('change', () => { settings.quality = quality.value; replaceModel(select.value); });
  night.addEventListener('click', () => setLighting(uniforms.uNight.value === 0));
  document.querySelector('#reset').addEventListener('click', resetView);
  hall.addEventListener('click', () => {
    camera.position.set(2.4, 2.15, 77);
    controls.target.set(-18, 5.2, 70);
    controls.update();
  });
  new ResizeObserver(resize).observe(stage);
  resize();
  setLighting(false);
  changeModel();

  if (params.get('selftest') === '1') {
    const gl = renderer.getContext(), errors = [];
    renderer.debug.onShaderError = (context, program, vertex, fragment) => {
      errors.push(context.getProgramInfoLog(program), context.getShaderInfoLog(vertex), context.getShaderInfoLog(fragment));
    };
    for (const record of LANDMARKS) {
      replaceModel(record.id);
      setLighting(record.id.length % 2 === 0);
      renderer.render(scene, camera);
      if (gl.getError() !== gl.NO_ERROR) errors.push(`WebGL error for ${record.id}`);
      if (!renderer.info.render.triangles) errors.push(`Empty frame for ${record.id}`);
    }
    setLighting(false);
    changeModel();
    if (errors.length) throw new Error(errors.filter(Boolean).join('\n'));
    console.log(`SELFTEST OK — ${LANDMARKS.length} landmarks rendered`);
  }
  renderer.setAnimationLoop(() => {
    controls.update();
    renderer.render(scene, camera);
  });
} catch (error) {
  metrics.textContent = error.message;
  console.error('Norte gallery:', error);
}
