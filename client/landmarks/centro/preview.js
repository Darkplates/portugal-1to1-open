import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { project, tileOf } from '../../../shared/geo.js';
import { decodeTile } from '../../../shared/tilecodec.js';
import { ModelBuilder, figure } from '../geometry.js';
import { centroDam, fitDamSurface } from './dam-sites.js';
import { createLandmark, disposeLandmark, getLandmarkParts, LANDMARKS } from './index.js';
import { plazaHeight } from './wave4-geometry.js';
import { WAVE7_SURVEY } from './wave7-survey-data.js';
import { WAVE8_SURVEY } from './wave8-survey-data.js';

const params = new URLSearchParams(location.search);
const viewport = document.querySelector('#viewport');
const select = document.querySelector('#landmark');
const settings = document.querySelector('#quality');
const nightButton = document.querySelector('#night');
const metrics = document.querySelector('#metrics');
const tileStatus = document.querySelector('#tile-status');
const ctx = { THREE, settings: { quality: 'high' }, uniforms: { uNight: { value: 0 } } };
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
viewport.append(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 1, 0.09, 4500);
const controls = new OrbitControls(camera, renderer.domElement);
controls.maxPolarAngle = Math.PI * 0.515;
const sky = new THREE.HemisphereLight(0xfff0d7, 0x756653, 1.65);
const sun = new THREE.DirectionalLight(0xffe6c6, 2.8);
sun.position.set(-100, 145, 98);
scene.add(sky, sun);
const baseMaterial = new THREE.MeshStandardMaterial({ color: 0x887f68, roughness: 1 });
const seaMaterial = new THREE.MeshStandardMaterial({ color: 0x3f777b, roughness: 0.48 });
const human = new ModelBuilder(THREE, { scale: new THREE.MeshStandardMaterial({ color: 0xea771e }) }, '1.8 metre figure');
figure(human, 'scale', 0, 0, 0, 1.8, 1);
const person = human.finish();
scene.add(person);

let model, base, tileRequest;
function render() { renderer.render(scene, camera); }
function resize() {
  const width = Math.max(1, viewport.clientWidth), height = Math.max(1, viewport.clientHeight);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  render();
}

function dayNight(night, repaint = true) {
  ctx.uniforms.uNight.value = night ? 1 : 0;
  scene.background = new THREE.Color(night ? 0x182338 : 0xd7d1bd);
  sun.intensity = night ? 0.20 : 2.8;
  sky.intensity = night ? 0.27 : 1.65;
  sky.color.setHex(night ? 0x7d9be4 : 0xfff0d7);
  nightButton.setAttribute('aria-pressed', String(night));
  nightButton.textContent = night ? 'Day' : 'Night';
  if (repaint) render();
}

function fallbackHeight(parts, x, z) {
  const surface = parts[0].surface;
  if (surface) return plazaHeight(surface, x, z);
  // Soft interpolation keeps separated components grounded in the gallery.
  let sum = 0, weights = 0;
  for (const part of parts) {
    const distance = Math.hypot(part.x - x, part.z - z);
    const weight = 1 / (0.25 + distance ** 2);
    weights += weight;
    sum += part.y * weight;
  }
  return sum / weights;
}

function tileHeight(tile, record, x, z) {
  if (!tile) return null;
  const a = record.rotationDeg * Math.PI / 180;
  const e = tile.anchorE + x * Math.cos(a) - z * Math.sin(a);
  const n = tile.anchorN - x * Math.sin(a) - z * Math.cos(a);
  const { size, originX, originY, terrain: { n: count, heights } } = tile;
  const u = (e - originX) * (count - 1) / size, v = (n - originY) * (count - 1) / size;
  if (u < 0 || v < 0 || u > count - 1 || v > count - 1) return null;
  const i = Math.min(count - 2, Math.floor(u)), j = Math.min(count - 2, Math.floor(v));
  const xWeight = u - i, yWeight = v - j;
  const lo = heights[j * count + i] * (1 - xWeight) + heights[j * count + i + 1] * xWeight;
  const hi = heights[(j + 1) * count + i] * (1 - xWeight) + heights[(j + 1) * count + i + 1] * xWeight;
  return lo * (1 - yWeight) + hi * yWeight;
}

function ground(record, bounds, tile) {
  if (base) {
    scene.remove(base);
    base.geometry.dispose();
  }
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const plane = new THREE.PlaneGeometry(Math.max(28, size.x + 25), Math.max(28, size.z + 25), 36, 36);
  plane.rotateX(-Math.PI / 2);
  const points = plane.attributes.position;
  const dam = centroDam(record.id);
  const atSeaLevel = record.palette && record.heightRef === 'sea';
  const zero = atSeaLevel || dam ? 0 : tileHeight(tile, record, 0, 0);
  const parts = getLandmarkParts(record.id);
  for (let i = 0; i < points.count; i++) {
    const x = center.x + points.getX(i), z = center.z + points.getZ(i);
    const terrain = tileHeight(tile, record, x, z);
    const y = terrain === null ? dam?.bed ?? (atSeaLevel ? 0 : fallbackHeight(parts, x, z)) : terrain - zero;
    points.setXYZ(i, x, y - 0.16, z);
  }
  if (dam && tile) {
    const local = points.array.slice();
    for (let i = 0; i < local.length; i += 3) {
      local[i] += tile.anchorE - tile.originX;
      local[i + 2] += tile.originY - tile.anchorN;
    }
    const fitted = fitDamSurface(dam, tile, local, 'terrain');
    for (let i = 0; i < points.count; i++) points.setY(i, fitted[3 * i + 1]);
  }
  plane.computeVertexNormals();
  base = new THREE.Mesh(plane, atSeaLevel && !tile ? seaMaterial : baseMaterial);
  scene.add(base);
}

async function loadTile(record, bounds) {
  if (params.get('tiles') !== '1') return;
  tileRequest?.abort();
  const request = new AbortController();
  tileRequest = request;
  tileStatus.hidden = false;
  tileStatus.textContent = 'Checking the landmark’s terrain tile…';
  try {
    const [anchorE, anchorN] = project(0, record.lon, record.lat);
    const [x, y] = tileOf(0, anchorE, anchorN);
    const response = await fetch('/tiles/0/0/' + x + '/' + y + '.bin', { signal: request.signal });
    if (response.status === 404) {
      tileStatus.textContent = 'This tile is outside the available bake. Using gallery terrain.';
      return;
    }
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const tile = decodeTile(await response.arrayBuffer());
    if (request.signal.aborted) return;
    const terrainBounds = wave7Ids.has(record.id) || wave8Ids.has(record.id) ? show(record, false, true).bounds : bounds;
    ground(record, terrainBounds, { ...tile, anchorE, anchorN });
    tileStatus.textContent = 'Using the baked terrain at the placement anchor.';
    render();
  } catch (error) {
    if (!request.signal.aborted) tileStatus.textContent = 'Tile unavailable. Using gallery terrain.';
  }
}

function show(record, repaint = true, geographicElevation = false) {
  if (model) {
    scene.remove(model);
    disposeLandmark(model);
  }
  ctx.settings.quality = settings.value;
  model = createLandmark(record.id, { ...ctx, geographicElevation });
  scene.add(model);
  const bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const scale = Math.max(size.x, size.y, size.z);
  ground(record, bounds);
  const primary = getLandmarkParts(record.id)[0];
  if (centroDam(record.id)) person.position.set(primary.x, primary.y, primary.z);
  else person.position.set(primary.x + 1.2, primary.y, primary.z + Math.min(primary.d / 2 + 1.7, 11));
  controls.target.copy(center);
  controls.maxDistance = scale * 5 + 15;
  camera.position.copy(center).add(new THREE.Vector3(scale * 0.68, scale * 0.49, scale * 1.22));
  controls.update();
  let triangles = 0;
  model.traverse(object => {
    if (object.isMesh) triangles += (object.geometry.index?.count ?? object.geometry.attributes.position.count)
      * (object.isInstancedMesh ? object.count : 1) / 3;
  });
  metrics.textContent = triangles.toLocaleString('en-GB') + ' triangles · ' + size.y.toFixed(1) + ' m model height · 1.8 m scale';
  select.value = record.id;
  if (repaint) {
    render();
    void loadTile(record, bounds);
  }
  return { triangles, size, bounds };
}

const wave7Ids = new Set(WAVE7_SURVEY.map(record => record.id));
const wave8Ids = new Set(WAVE8_SURVEY.map(record => record.id));
const wave7Group = document.createElement('optgroup');
wave7Group.label = 'Wave 7';
const wave8Group = document.createElement('optgroup');
wave8Group.label = 'Wave 8';
for (const record of LANDMARKS) {
  const group = wave8Ids.has(record.id) ? wave8Group : wave7Ids.has(record.id) ? wave7Group : select;
  group.append(new Option(record.name, record.id));
}
select.append(wave7Group, wave8Group);
const selected = () => LANDMARKS.find(record => record.id === select.value) ?? LANDMARKS[0];
select.addEventListener('change', () => show(selected()));
settings.addEventListener('change', () => show(selected()));
nightButton.addEventListener('click', () => dayNight(ctx.uniforms.uNight.value === 0));
controls.addEventListener('change', render);
window.addEventListener('resize', resize);
dayNight(false, false);
resize();

if (params.get('selftest') === '1') {
  renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
    throw new Error([gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(fragment)].join('\n'));
  };
  for (const record of LANDMARKS) {
    const { triangles, size } = show(record, false);
    const budget = record.kind === 'building' ? 60_000 : 120_000;
    if (!(triangles > 0 && triangles <= budget && Number.isFinite(size.y) && size.y > 0)) throw new Error(record.id);
    render();
  }
  dayNight(true, false);
  for (const id of [
    'mosteiro-de-alcobaca', 'forte-sao-joao-baptista-berlenga', 'santa-maria-maior-covilha',
    ...wave7Ids,
    ...wave8Ids,
  ]) {
    show(LANDMARKS.find(record => record.id === id), false);
    render();
  }
  if (renderer.getContext().isContextLost()) throw new Error('WebGL context lost');
  console.info('SELFTEST OK', LANDMARKS.length + ' Centro landmarks');
  dayNight(false, false);
}
show(LANDMARKS.find(record => record.id === params.get('landmark')) ?? LANDMARKS[0]);
