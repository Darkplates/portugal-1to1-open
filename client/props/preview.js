import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PT, ROAD, TERRAIN_N, TREE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { buildProps } from './build.js';
import { CAR_MODELS, LAMP_MODELS, TREE_MODELS } from './catalog.js';
import { createPropModels } from './models.js';

const stage = document.getElementById('stage');
const status = document.getElementById('status');
const buttons = Object.fromEntries(['street', 'models', 'far', 'reset'].map(id => [
  id, document.getElementById(id),
]));
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
stage.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xd2ded3);
scene.fog = new THREE.Fog(0xd2ded3, 110, 330);
scene.add(new THREE.HemisphereLight(0xfff8ec, 0x75796e, 2.0));
const sun = new THREE.DirectionalLight(0xffe6c6, 2.3);
sun.position.set(-36, 62, -45);
scene.add(sun);

const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.minDistance = 3;
controls.maxDistance = 160;
controls.maxPolarAngle = Math.PI * 0.495;

const models = createPropModels({ THREE, renderer, scene, uniforms: {} });
const streetBase = new THREE.Group();
const streetProps = new THREE.Group();
const catalogue = new THREE.Group();
const labels = new THREE.Group();
scene.add(streetBase, streetProps, catalogue, labels);

const materials = new Map();
function block(parent, x, y, z, w, h, d, color) {
  if (!materials.has(color)) materials.set(color, new THREE.MeshStandardMaterial({ color }));
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), materials.get(color));
  mesh.position.set(x, y - h / 2, z);
  parent.add(mesh);
}

const galleryRows = [
  Object.values(TREE_MODELS).slice(0, 9),
  Object.values(TREE_MODELS).slice(9),
  [...LAMP_MODELS, 'bench', 'bus-shelter', 'tram-stop', 'fountain', 'kiosk'],
  ['statue', 'traffic-signals', 'bollard', 'post-box', 'waste-basket', 'pharmacy-cross'],
  ['fuel', 'lighthouse', 'windmill', 'cross', 'viewpoint'],
  CAR_MODELS,
  ['cross-limestone', 'cross-whitewash', 'alminha', 'alminha-whitewash',
    'fountain-wall', 'fountain-wall-limestone', 'stork-nest', 'stork'],
];

function label(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 52;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#283b35';
  ctx.beginPath();
  ctx.roundRect(2, 4, 252, 44, 9);
  ctx.fill();
  ctx.fillStyle = '#f7f3e7';
  ctx.font = '600 23px system-ui';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 27);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false }));
  sprite.scale.set(6.5, 1.32, 1);
  return sprite;
}

block(labels, 0, 0, 0, 128, 0.4, 101, 0xc3c5a9);
const gallerySlots = [];
for (const [j, row] of galleryRows.entries()) {
  const z = (j - (galleryRows.length - 1) / 2) * 15;
  for (const [i, name] of row.entries()) {
    const x = (i - (row.length - 1) / 2) * 11.6;
    gallerySlots.push({ name, x, z });
    block(labels, x, 0.04, z, 10.4, 0.1, 10.1, j < 2 ? 0xb5b991 : 0xd4cbb7);
    const sprite = label(name.replaceAll('-', ' '));
    sprite.position.set(x, 0.55, z - 5.2);
    labels.add(sprite);
  }
}

block(streetBase, 0, -0.02, 0, 132, 0.7, 85, 0xb9be9a);
block(streetBase, 0, 0.05, 0, 115, 0.11, 8.2, 0x5c6363);
block(streetBase, 6, 0.052, 0, 6.9, 0.11, 57, 0x5c6363);
for (const side of [-1, 1]) {
  for (const [x, width] of [[-27.5, 59], [33.8, 47]]) {
    block(streetBase, x, 0.14, side * 5.56, width, 0.16, 2.92, 0xddd4bd);
  }
  for (let x = -54; x <= 54; x += 4) {
    if (Math.abs(x - 6) > 5) block(streetBase, x, 0.062, 0, 1.7, 0.014, 0.09, 0xc8bfa9);
  }
}
for (const x of [-47, -38, -29, -20, -11, 20, 29, 38, 47]) {
  const height = 6.8 + (Math.abs(x) % 4) * 0.7;
  const color = x % 3 === 2 ? 0xdfb2a1 : x % 3 === 1 ? 0xd8bc80 : 0xddcdb3;
  block(streetBase, x, height, 15, 8.6, height, 9, color);
  block(streetBase, x, height + 0.44, 15, 8.88, 0.44, 9.34, 0x976755);
  for (const y of [2.4, 4.65, 6.32]) {
    for (const dx of [-2.4, 0, 2.4]) {
      block(streetBase, x + dx, y, 10.45, 0.92, 1.3, 0.17, 0xe9e0ca);
      block(streetBase, x + dx, y - 0.1, 10.35, 0.65, 1.08, 0.16, 0x65746a);
    }
  }
}

const [e, n] = project(0, -9.141, 38.711);
const anchor = 128;
const tile = {
  zone: 0, x: -220, y: -205, level: 0, size: 512, originX: e - anchor, originY: n - anchor,
  terrain: { n: TERRAIN_N, heights: new Float32Array(TERRAIN_N ** 2) },
  points: [],
  roads: [
    { id: 21, cls: ROAD.RESIDENTIAL, width: 8.2, pts: new Float32Array([71, 128, 185, 128]),
      z: new Float32Array(2) },
    { id: 26, cls: ROAD.RESIDENTIAL, width: 6.9, pts: new Float32Array([134, 100, 134, 156]),
      z: new Float32Array(2) },
  ],
};
function point(kind, x, z, attr = 0, dir = 0, height = 0.14) {
  tile.points.push({ id: 700 + tile.points.length, kind, x: x + anchor, y: anchor - z,
    z: height, attr, dir });
}
for (const x of [-48, -34, -20, -7, 19, 34, 48]) {
  point(PT.STREET_LAMP, x, 4.95);
  if (x % 2 === 0) point(PT.STREET_LAMP, x + 3, -4.95);
}
point(PT.BENCH, -16, -6.31, 0, 180);
point(PT.BOLLARD, 2, -4.95);
point(PT.BOLLARD, 10, -4.95);
point(PT.POST_BOX, 17, -6.05, 0, 30);
point(PT.BUS_STOP, 28, -6.31, 0, 180);
point(PT.KIOSK, -29, -12.4, 0, 140, 0);
point(PT.FOUNTAIN, -18.2, -16.3, 0, 0, 0);
point(PT.PHARMACY, 21, 10.45);
point(PT.STREET_LAMP, -38, 10.45, 1);
point(PT.TREE, -43, -13.1, TREE.STONE_PINE, -1, 0);
point(PT.TREE, 16, -15.1, TREE.JACARANDA, -1, 0);
point(PT.TREE, 38, -15.1, TREE.PLANE, -1, 0);
point(PT.TREE, 48, -12.8, TREE.OLIVE, -1, 0);
point(PT.TREE, -7, -16.2, TREE.PALM, -1, 0);

let view = 'street';
let far = false;
function updateModels() {
  for (const mesh of streetProps.children) mesh.dispose();
  streetProps.clear();
  catalogue.clear();
  if (view === 'models') {
    for (const { name, x, z } of gallerySlots) {
      const { geometry, material } = models[far ? name + '@far' : name];
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, 0.04, z);
      catalogue.add(mesh);
    }
    status.textContent = gallerySlots.length + (far ? ' far-LOD models' : ' models');
  } else {
    const matrices = new THREE.Matrix4();
    const color = new THREE.Color();
    const { instances } = buildProps(tile, { detail: far ? 0 : 1 });
    let count = 0;
    for (const group of instances) {
      const { geometry, material } = models[group.model];
      const quantity = group.matrices.length / 16;
      const mesh = new THREE.InstancedMesh(geometry, material, quantity);
      for (let i = 0; i < quantity; i++) {
        matrices.fromArray(group.matrices, i * 16);
        mesh.setMatrixAt(i, matrices);
        if (group.colors) mesh.setColorAt(i, color.fromArray(group.colors, i * 3));
      }
      mesh.position.set(-anchor, 0, anchor);
      streetProps.add(mesh);
      count += quantity;
    }
    status.textContent = count + (far ? ' far-LOD instances' : ' prop instances');
  }
}

function resetView() {
  if (view === 'street') {
    camera.position.set(13, 19, -36);
    controls.target.set(0, 1.6, 0);
  } else {
    camera.position.set(22, 105, -112);
    controls.target.set(0, 0, 0);
  }
  controls.update();
}

function show(next) {
  view = next;
  streetBase.visible = streetProps.visible = view === 'street';
  labels.visible = catalogue.visible = view === 'models';
  buttons.street.setAttribute('aria-pressed', String(view === 'street'));
  buttons.models.setAttribute('aria-pressed', String(view === 'models'));
  updateModels();
  resetView();
}

buttons.street.onclick = () => show('street');
buttons.models.onclick = () => show('models');
buttons.reset.onclick = resetView;
buttons.far.onclick = () => {
  far = !far;
  buttons.far.setAttribute('aria-pressed', String(far));
  updateModels();
};
for (const button of Object.values(buttons)) button.disabled = false;
new ResizeObserver(() => {
  const { clientWidth, clientHeight } = stage;
  if (!clientWidth || !clientHeight) return;
  camera.aspect = clientWidth / clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(clientWidth, clientHeight, false);
}).observe(stage);

show('street');
renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
});
