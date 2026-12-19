import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { decodeTile } from '../../../shared/tilecodec.js';
import { project, tileOf } from '../../../shared/geo.js';
import { sampleTerrain } from '../../engine/collision.js';
import { createLandmark, disposeLandmark, LANDMARKS } from './index.js';
import { entries as wave7Entries } from './wave7-survey.js';
import { entries as wave8Entries } from './wave8-survey.js';
import { seatArieiro } from './arieiro-seating.js';

const params = new URLSearchParams(location.search);
const viewport = document.getElementById('viewport');
const landmark = document.getElementById('landmark');
const quality = document.getElementById('quality');
const night = document.getElementById('night');
const scaleButton = document.getElementById('scale');
const measurement = document.getElementById('measurement');
const status = document.getElementById('status');
const hint = status.textContent;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 1, 0.02, 10_000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
  throw new Error([program && gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex),
    gl.getShaderInfoLog(fragment)].filter(Boolean).join('\n'));
};
viewport.append(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
const uNight = { value: 0 }, uWetness = { value: 0 };
const uTime = { value: 0 };
const ctx = { THREE, settings: { quality: quality.value, landmarkPreview: !params.has('tiles') }, uniforms: { uNight, uWetness, uTime } };
const sun = new THREE.DirectionalLight(0xffebcc, 2.9);
sun.position.set(-25, 55, 39);
const ambient = new THREE.HemisphereLight(0xe4f1ff, 0x4d5650, 1.5);
scene.add(sun, ambient);

const stage = new THREE.Group();
scene.add(stage);
const plinth = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0x748278 }));
plinth.rotation.x = -Math.PI / 2;
scene.add(plinth);

const scale = new THREE.Group();
const personMaterial = new THREE.MeshStandardMaterial({ color: 0xf3da96 });
function body(geometry, x, y, z) {
  const mesh = new THREE.Mesh(geometry, personMaterial);
  mesh.position.set(x, y, z);
  scale.add(mesh);
}
body(new THREE.SphereGeometry(0.115, 10, 8), 0, 1.685, 0);
body(new THREE.CylinderGeometry(0.20, 0.15, 0.65, 10), 0, 1.19, 0);
for (const side of [-1, 1]) {
  body(new THREE.CylinderGeometry(0.065, 0.060, 0.87, 8), side * 0.09, 0.435, 0);
  body(new THREE.CylinderGeometry(0.050, 0.042, 0.56, 8), side * 0.235, 1.16, 0);
}
scene.add(scale);

function islandOf({ zone, lat, lon }) {
  if (zone === 1) return lat > 32.97 ? 'Porto Santo' : 'Madeira';
  if (zone === 2) return lat > 39.63 ? 'Corvo' : 'Flores';
  if (zone === 4) return lat < 37.2 ? 'Santa Maria' : 'São Miguel';
  if (lon > -27.55) return 'Terceira';
  if (lat > 38.94) return 'Graciosa';
  if (lon < -28.555) return 'Faial';
  return lat > 38.57 ? 'São Jorge' : 'Pico';
}

const wave7 = new Set(wave7Entries.map(row => row.id));
const wave8 = new Set(wave8Entries.map(row => row.id));
for (const label of ['Madeira', 'Porto Santo', 'São Miguel', 'Santa Maria', 'Terceira',
  'Faial', 'Pico', 'São Jorge', 'Graciosa', 'Flores', 'Corvo', 'Wave 7 landmarks', 'Wave 8 landmarks']) {
  const group = document.createElement('optgroup');
  group.label = label;
  const entries = label === 'Wave 8 landmarks' ? wave8Entries : label === 'Wave 7 landmarks' ? wave7Entries :
    LANDMARKS.filter(item => !wave7.has(item.id) && !wave8.has(item.id) && islandOf(item) === label);
  for (const entry of entries) {
    const option = document.createElement('option');
    option.value = entry.id;
    option.textContent = entry.name;
    group.append(option);
  }
  landmark.append(group);
}
if (LANDMARKS.some(entry => entry.id === params.get('id'))) landmark.value = params.get('id');

let root, ground, request, bounds;
let focused = false;
const vec = () => new THREE.Vector3();

function resize() {
  const { clientWidth: width, clientHeight: height } = viewport;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality.value === 'low' ? 1 : 2));
  renderer.setSize(width, height, false);
  camera.aspect = width / Math.max(1, height);
  camera.updateProjectionMatrix();
}

function lights() {
  uNight.value = night.checked ? 1 : 0;
  scene.background = new THREE.Color(night.checked ? 0x101e36 : 0xb9cbd1);
  sun.intensity = night.checked ? 0.12 : 2.9;
  ambient.intensity = night.checked ? 0.46 : 1.5;
}

function clearTerrain() {
  request?.abort();
  if (!ground) return;
  stage.remove(ground);
  ground.geometry.dispose();
  ground.material.dispose();
  ground = undefined;
}

function triangleCount(model) {
  let count = 0;
  model.traverse(mesh => {
    if (!mesh.isMesh) return;
    const geometry = mesh.geometry;
    count += (geometry.index?.count ?? geometry.attributes.position.count) / 3 *
      (mesh.isInstancedMesh ? mesh.count : 1);
  });
  return count;
}

function frame() {
  scaleButton.setAttribute('aria-pressed', String(focused));
  scaleButton.textContent = focused ? 'View whole landmark' : 'View scale figure';
  const center = bounds.getCenter(vec());
  const length = bounds.getSize(vec()).length();
  if (focused) {
    controls.target.copy(scale.position).add(new THREE.Vector3(0, 1.05, 0));
    camera.position.copy(controls.target).add(new THREE.Vector3(3.2, 1.8, 4.1));
  } else {
    controls.target.copy(center);
    const direction = new THREE.Vector3(0.72, 0.54, 1).normalize();
    const aspect = Math.max(0.3, Math.min(1, camera.aspect));
    camera.position.copy(center).addScaledVector(direction, Math.max(3, length) * 1.26 / aspect);
  }
  controls.maxDistance = Math.max(150, length * 4);
  controls.update();
}

function terrainMesh(tile, easting, northing, rotationDeg, base) {
  const geometry = new THREE.BufferGeometry();
  const { n, heights } = tile.terrain, side = tile.size;
  const step = side / (n - 1);
  const theta = rotationDeg * Math.PI / 180, c = Math.cos(theta), s = Math.sin(theta);
  const points = [], indices = [];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      points.push(i * step, heights[j * n + i], -j * step);
      if (i < n - 1 && j < n - 1) {
        const index = j * n + i;
        indices.push(index, index + 1, index + n, index + 1, index + n + 1, index + n);
      }
    }
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0x72816b }));
  const e = tile.originX - easting, north = tile.originY - northing;
  mesh.position.set(e * c - north * s, -base, -e * s - north * c);
  mesh.rotation.y = theta;
  return mesh;
}

async function loadTile(entry) {
  request = new AbortController();
  const { signal } = request;
  const [e, n] = project(entry.zone, entry.lon, entry.lat);
  const [tx, ty] = tileOf(0, e, n);
  try {
    const response = await fetch(`/tiles/${entry.zone}/0/${tx}/${ty}.bin`, { signal });
    if (response.status === 404) {
      if (!signal.aborted) status.textContent = 'Island tile unavailable · Standalone model';
      return;
    }
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const tile = decodeTile(await response.arrayBuffer());
    if (signal.aborted) return;
    const base = entry.heightRef === 'sea' ? 0 :
      sampleTerrain(tile.terrain, tile.size, e - tile.originX, n - tile.originY);
    ground = terrainMesh(tile, e, n, entry.rotationDeg, base);
    if (root.userData.seatArieiro) {
      seatArieiro(root, tile, {
        position: ground.geometry.attributes.position.array, index: ground.geometry.index.array,
      }, { x: e - tile.originX, y: base, z: tile.originY - n }, -entry.rotationDeg * Math.PI / 180);
      bounds.setFromObject(root);
    }
    stage.add(ground);
    plinth.visible = false;
    status.textContent = 'Baked L0 terrain · ' + hint;
  } catch (error) {
    if (!signal.aborted) status.textContent = 'Tile unavailable (' + error.message + ') · Standalone model';
  }
}

function select(id, withTiles = params.has('tiles')) {
  clearTerrain();
  if (root) {
    stage.remove(root);
    disposeLandmark(root);
  }
  const entry = LANDMARKS.find(item => item.id === id);
  ctx.settings.quality = quality.value;
  ctx.settings.landmarkPreview = !withTiles;
  resize();
  root = createLandmark(id, ctx);
  stage.position.y = 0;
  stage.add(root);
  bounds = new THREE.Box3().setFromObject(root);
  const size = bounds.getSize(vec());
  const groundY = entry.heightRef === 'ground' ? Math.min(0, bounds.min.y) : bounds.min.y;
  stage.position.y = -groundY;
  bounds.translate(new THREE.Vector3(0, -groundY, 0));
  plinth.scale.set(Math.max(size.x, size.z, 7) * 3, Math.max(size.x, size.z, 7) * 3, 1);
  plinth.position.y = -0.035;
  plinth.visible = true;
  scale.position.set(1.4, -groundY + (entry.heightRef === 'sea' ? bounds.max.y + groundY - entry.heightM : 0), 2.2);
  if (entry.radius < 120) scale.position.set(1.4, Math.max(0, scale.position.y), bounds.max.z + 1.75);
  focused = false;
  measurement.textContent = `${entry.heightM.toLocaleString('en-GB')} m reference · ${triangleCount(root).toLocaleString('en-GB')} triangles`;
  status.textContent = hint;
  frame();
  if (withTiles) void loadTile(entry);
}

landmark.addEventListener('change', () => select(landmark.value));
quality.addEventListener('change', () => select(landmark.value));
night.addEventListener('change', lights);
scaleButton.addEventListener('click', () => { focused = !focused; frame(); });
new ResizeObserver(resize).observe(viewport);
lights();

async function run() {
  if (params.get('selftest') === '1') {
    try {
      for (const entry of LANDMARKS) {
        select(entry.id, false);
        renderer.render(scene, camera);
      }
      night.checked = true;
      lights();
      renderer.render(scene, camera);
      night.checked = false;
      lights();
      console.info('SELFTEST OK — ' + LANDMARKS.length + ' island landmarks');
    } catch (error) {
      console.error('SELFTEST ERROR', error);
      status.textContent = error.message;
      return;
    }
  }
  select(landmark.value);
  renderer.setAnimationLoop(time => {
    uTime.value = time / 1000;
    controls.update();
    renderer.render(scene, camera);
  });
}

void run();
