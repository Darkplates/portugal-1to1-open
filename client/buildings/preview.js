import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ARCH, STYLE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { createAzulejoLibrary } from '../decor/azulejo.js';
import { buildTerrain, terrainSampler } from '../ground/terrain.js';
import { createCatalogue, REGIONAL_CATALOGUE } from './catalogue.js';
import { buildBuildings } from './build.js';
import { createBuildingMaterials } from './materials.js';

const name = text => text.replace(/_/g, ' ').toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase());
const styleNames = {
  [STYLE.LISBOA_BAIXA_CHIADO]: 'Lisbon · Baixa / Chiado',
  [STYLE.LISBOA_ALFAMA_MOURARIA]: 'Lisbon · Alfama / Mouraria',
  [STYLE.LISBOA_BAIRRO_ALTO]: 'Lisbon · Bairro Alto',
  [STYLE.LISBOA_AVENIDAS]: 'Lisbon · Avenidas Novas',
  [STYLE.LISBOA_MODERN]: 'Lisbon · Modern',
  [STYLE.PORTO_HISTORIC]: 'Porto · Ribeira / Baixa',
  [STYLE.PORTO_MODERN]: 'Porto · Modern',
  [STYLE.COIMBRA]: 'Coimbra · Alta',
  [STYLE.TRAS_OS_MONTES]: 'Trás-os-Montes',
  [STYLE.EVORA_HISTORIC]: 'Évora · Intramuros',
  [STYLE.BELEM]: 'Lisbon · Belém',
};
const arches = Object.entries(ARCH).map(([key, value]) => ({ value, label: name(key) }));
const styles = Object.entries(STYLE).map(([key, value]) => ({ value, label: styleNames[value] ?? name(key) }));
const spacing = 42;
const stats = document.querySelector('#stats');
const styleSelect = document.querySelector('#style');
const archSelect = document.querySelector('#arch');
const detailSelect = document.querySelector('#detail');
const nightButton = document.querySelector('#night');
const labels = document.querySelector('#labels');
const params = new URLSearchParams(location.search);
const baked = params.get('tiles') === '1' ? await fetch('/tiles/0/0/-172/-207.bin').then(async response => {
  if (!response.ok) throw new Error(`The Lisbon sample returned HTTP ${response.status}.`);
  return decodeTile(await response.arrayBuffer());
}) : null;
const camoes = baked ? project(baked.zone, -9.1432, 38.7107) : null;
const groundAt = baked ? terrainSampler(baked) : () => 0;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.7));
renderer.shadowMap.enabled = new URLSearchParams(location.search).get('shadows') !== '0';
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xd0dce1);
scene.fog = new THREE.FogExp2(0xd0dce1, 0.00155);
const camera = new THREE.PerspectiveCamera(51, 1, 0.2, 2000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.maxDistance = 745;
controls.minDistance = .75;
controls.maxPolarAngle = Math.PI * .492;
controls.enableDamping = true;
const ambient = new THREE.HemisphereLight(0xfffaf0, 0x7d7770, 2.0);
const sun = new THREE.DirectionalLight(0xffe6c6, 2.2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -80; sun.shadow.camera.right = 80;
sun.shadow.camera.top = 80; sun.shadow.camera.bottom = -80;
sun.shadow.camera.near = 0.5; sun.shadow.camera.far = 250;
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.normalBias = 0.18;
scene.add(ambient, sun, sun.target);
const uNight = { value: 0 };
const services = {};
const materials = createBuildingMaterials({ THREE, renderer, scene, services, uniforms: { uNight },
  settings: { buildingAA: params.get('aa') !== '0' } });
const azulejo = params.get('azulejo') === '0' ? null : createAzulejoLibrary(THREE);
if (azulejo) services.azulejo = azulejo;
const street = new THREE.Group();
scene.add(street);

const groundGeometry = baked ? new THREE.BufferGeometry() :
  new THREE.PlaneGeometry((arches.length + 2) * spacing, (styles.length + 3) * spacing);
const ground = new THREE.Mesh(groundGeometry, new THREE.MeshStandardMaterial({ color: 0x88867b, roughness: 1 }));
if (baked) {
  const [mesh] = buildTerrain(baked).meshes;
  groundGeometry.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3));
  groundGeometry.setAttribute('normal', new THREE.BufferAttribute(mesh.normals, 3));
  groundGeometry.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
} else {
  ground.rotation.x = -Math.PI / 2;
  ground.position.set((arches.length - 1) * spacing * .5, -.045, -(styles.length - 1) * spacing * .5);
}
ground.receiveShadow = true;
scene.add(ground);
const plots = new THREE.InstancedMesh(
  new THREE.BoxGeometry(spacing - 5, .15, spacing - 5),
  new THREE.MeshStandardMaterial({ color: 0xbfb4a0, roughness: .97 }),
  arches.length * styles.length + REGIONAL_CATALOGUE.length,
);
plots.receiveShadow = true;
if (!baked) scene.add(plots);

const buildings = baked?.buildings ?? createCatalogue(spacing, { regional: true });
const markers = [];
const matrix = new THREE.Matrix4();
for (const style of baked ? [] : styles) {
  styleSelect.add(new Option(style.label, style.value));
  for (const arch of arches) {
    const x = arch.value * spacing, y = style.value * spacing;
    const building = buildings[markers.length];
    matrix.makeTranslation(x, -.01, -y);
    plots.setMatrixAt(markers.length, matrix);
    const label = document.createElement('div');
    label.className = 'label';
    label.hidden = true;
    label.textContent = arch.label;
    const region = document.createElement('span');
    region.textContent = style.label;
    label.append(region);
    labels.append(label);
    markers.push({ label, anchor: new THREE.Vector3(x, building.height + 2.25, -y) });
  }
}
const markedExamples = [];
for (const [column, [variant]] of (baked ? [] : REGIONAL_CATALOGUE).entries()) {
  const x = column * spacing, y = styles.length * spacing;
  const building = buildings[markers.length];
  matrix.makeTranslation(x, -.01, -y);
  plots.setMatrixAt(markers.length, matrix);
  const label = document.createElement('div');
  label.className = 'label';
  label.hidden = true;
  label.textContent = name(variant.replaceAll('-', ' '));
  labels.append(label);
  markers.push({ label, anchor: new THREE.Vector3(x, building.height + 2.25, -y) });
  markedExamples.push([x, y]);
}
if (!baked) styleSelect.add(new Option('Regional variants', styles.length));
for (const arch of baked ? [] : arches) archSelect.add(new Option(arch.label, arch.value));
if (baked) styleSelect.parentElement.hidden = archSelect.parentElement.hidden = true;
styleSelect.value = STYLE.LISBOA_BAIXA_CHIADO;
archSelect.value = ARCH.POMBALINE_BLOCK;

function rebuild() {
  for (const mesh of [...street.children]) {
    mesh.geometry.dispose();
    street.remove(mesh);
  }
  let triangles = 0;
  const buffers = buildBuildings(baked ?? { level: 0, buildings }, { detail: Number(detailSelect.value) });
  for (const batch of buffers) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(batch.positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(batch.normals, 3));
    if (batch.uvs) geometry.setAttribute('uv', new THREE.BufferAttribute(batch.uvs, 2));
    if (batch.colors) geometry.setAttribute('color', new THREE.BufferAttribute(batch.colors, 3, true));
    for (const [key, { array, itemSize }] of Object.entries(batch.attrs ?? {})) {
      geometry.setAttribute(key, new THREE.BufferAttribute(array, itemSize));
    }
    geometry.setIndex(new THREE.BufferAttribute(batch.indices, 1));
    const mesh = new THREE.Mesh(geometry, materials[batch.key]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    street.add(mesh);
    triangles += batch.indices.length / 3;
  }
  stats.textContent = buildings.length.toLocaleString('en-GB') + ' buildings · ' +
    triangles.toLocaleString('en-GB') + ' building triangles';
}

function focus() {
  const regional = !baked && Number(styleSelect.value) === styles.length;
  const examples = regional ? REGIONAL_CATALOGUE.map(([variant], value) =>
    ({ value, label: name(variant.replaceAll('-', ' ')) })) : arches;
  if (!baked && archSelect.options.length !== examples.length) {
    archSelect.replaceChildren(...examples.map(({ label, value }) => new Option(label, value)));
  }
  const index = Number(archSelect.value);
  const [x, y] = baked ? [camoes[0] - baked.originX, camoes[1] - baked.originY] :
    regional ? markedExamples[index] : [index * spacing, Number(styleSelect.value) * spacing];
  const z = -y;
  const elevation = groundAt(x, -z);
  controls.target.set(x, elevation + 6, z);
  camera.position.set(x + 24, elevation + 24, z + 36);
  controls.update();
}

function changeLighting() {
  const night = !uNight.value;
  uNight.value = Number(night);
  nightButton.setAttribute('aria-pressed', String(night));
  nightButton.textContent = night ? 'Day' : 'Night';
  scene.background.setHex(night ? 0x152139 : 0xd0dce1);
  scene.fog.color.copy(scene.background);
  ambient.intensity = night ? 0.58 : 2;
  ambient.color.setHex(night ? 0x7c9fdb : 0xfffaf0);
  sun.intensity = night ? 0.18 : 2.2;
  sun.color.setHex(night ? 0x99b7ef : 0xffe6c6);
}

function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}

const projected = new THREE.Vector3();
function updateLabels() {
  for (const { label, anchor } of markers) {
    const visible = camera.position.distanceToSquared(anchor) < 112 ** 2;
    if (visible) projected.copy(anchor).project(camera);
    label.hidden = !visible || projected.z < -1 || projected.z > 1 || Math.abs(projected.x) > 1 || Math.abs(projected.y) > 1;
    if (!label.hidden) {
      label.style.left = ((projected.x * .5 + .5) * 100) + '%';
      label.style.top = ((.5 - projected.y * .5) * 100) + '%';
    }
  }
}

styleSelect.addEventListener('change', focus);
archSelect.addEventListener('change', focus);
detailSelect.addEventListener('change', rebuild);
nightButton.addEventListener('click', changeLighting);
window.addEventListener('resize', resize);
resize();
focus();
rebuild();
function render() {
  controls.update();
  sun.target.position.set(controls.target.x, groundAt(controls.target.x, -controls.target.z), controls.target.z);
  sun.position.copy(sun.target.position);
  sun.position.x += 50; sun.position.y += 85; sun.position.z += 38;
  renderer.render(scene, camera);
  updateLabels();
}

if (params.get('selftest') === '1') {
  const errors = [];
  renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
    errors.push(gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(fragment));
  };
  const previous = detailSelect.value;
  for (const detail of ['0', '1', '2']) {
    detailSelect.value = detail;
    rebuild();
    delete services.azulejo;
    render();
    if (azulejo) services.azulejo = azulejo;
    render();
  }
  if (errors.length || !street.children.length) throw new Error(`Building selftest failed: ${errors.join('\n')}`);
  detailSelect.value = previous;
  rebuild();
  console.log('SELFTEST OK');
}
renderer.setAnimationLoop(render);
