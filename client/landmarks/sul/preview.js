import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { project, tileOf } from '../../../shared/geo.js';
import { decodeTile } from '../../../shared/tilecodec.js';
import { sampleTerrain } from '../../engine/collision.js';
import { figure, ModelBuilder } from '../geometry.js';
import { LANDMARKS as national } from '../registry.js';
import { createLandmark as createNational } from '../models.js';
import { countTriangles, createLandmark, disposeLandmark, LANDMARKS } from './index.js';
import { WAVE4_LANDMARKS } from './wave4-registry.js';
import { entries as wave7Entries } from './wave7-survey.js';
import { entries as wave8Entries } from './wave8-survey.js';
import { albandeira } from './wave9-survey.js';
import { entries as wave30Entries } from './w234-plans.js';

const query = new URLSearchParams(location.search);
const selftest = query.get('selftest') === '1', withTiles = query.get('tiles') === '1';
const select = document.querySelector('#landmark');
const quality = document.querySelector('#quality');
const night = document.querySelector('#night');
const scale = document.querySelector('#scale');
const metrics = document.querySelector('#metrics');
const viewport = document.querySelector('#viewport');
const terrainStatus = document.querySelector('#terrain-status');
const existing = national.filter(row => row.id === 'templo-romano-de-evora' ||
  row.id === 'farol-do-cabo-de-sao-vicente').map(row => ({ ...row, national: true }));
const choices = new Map([...LANDMARKS, ...existing].map(row => [row.id, row]));
const wave4 = new Set(WAVE4_LANDMARKS.map(row => row.id));
const wave7 = new Set(wave7Entries.map(row => row.id));
const wave8 = new Set(wave8Entries.map(row => row.id));
const wave30 = new Set(wave30Entries.map(row => row.id));
const terrainAware = id => wave4.has(id) || wave7.has(id) || wave8.has(id) || wave30.has(id) || id === 'ponta-da-piedade' ||
  id === albandeira.id || id === 'algar-de-benagil';
for (const [label, rows] of [
  ['Southern landmarks', LANDMARKS.filter(row => !wave4.has(row.id) && !wave7.has(row.id) && !wave8.has(row.id) &&
    !wave30.has(row.id) && row.id !== albandeira.id)],
  ['Wave 4 landmarks', WAVE4_LANDMARKS],
  ['Wave 7 landmarks', wave7Entries],
  ['Wave 8 landmarks', wave8Entries],
  ['Wave 9 landmarks', [albandeira]],
  ['Wave 30 landmarks', wave30Entries],
  ['National landmarks', existing],
]) {
  const group = document.createElement('optgroup');
  group.label = label;
  for (const row of rows) group.append(new Option(row.name, row.id));
  select.append(group);
}
if (choices.has(query.get('id'))) select.value = query.get('id');

try {
  await start();
} catch (error) {
  metrics.textContent = error.message;
  if (selftest) console.error('SELFTEST FAILED', error);
  else console.error(error);
}

async function start() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  viewport.append(renderer.domElement);
  const gl = renderer.getContext();
  const shaderErrors = [];
  renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
    shaderErrors.push([gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(fragment)].join('\n'));
  };
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 4_000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.maxPolarAngle = Math.PI * 0.88;
  controls.enableDamping = true;
  const sun = new THREE.DirectionalLight(0xffebcc, 2.6);
  sun.position.set(45, 70, 30);
  const ambient = new THREE.HemisphereLight(0xd8e9ff, 0xb9a181, 2.1);
  scene.add(sun, ambient);
  const uNight = { value: 0 };
  const context = { THREE, renderer, scene, camera, uniforms: { uNight }, settings: {} };
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1, 96), new THREE.MeshStandardMaterial({ color: 0xa39a81 }));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  const personBuilder = new ModelBuilder(THREE, { scale: new THREE.MeshStandardMaterial({ color: 0xffab4c }) }, 'Scale figure');
  figure(personBuilder, 'scale', 0, 0, 0, 1.8);
  const person = personBuilder.finish();
  scene.add(person);
  let model, overview, landscape, pending, selected;

  function resize() {
    const { clientWidth: width, clientHeight: height } = viewport;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    if (overview && scale.getAttribute('aria-pressed') !== 'true') {
      overview.distance = overviewDistance(overview.span);
      view(false);
    }
  }
  const observer = new ResizeObserver(resize);
  observer.observe(viewport);
  resize();

  function lighting() {
    uNight.value = night.checked ? 1 : 0;
    scene.background = new THREE.Color(night.checked ? 0x182439 : 0xa8bec5);
    sun.color.setHex(night.checked ? 0x91afdf : 0xffebcc);
    sun.intensity = night.checked ? 0.26 : 2.6;
    ambient.intensity = night.checked ? 0.22 : 2.1;
  }

  function view(focus) {
    scale.setAttribute('aria-pressed', String(focus));
    scale.textContent = focus ? 'Fit landmark' : 'Focus on scale figure';
    const target = focus ? person.position.clone().add(new THREE.Vector3(0, 1.1, -0.5)) : overview.center;
    const distance = focus ? 5.2 : overview.distance;
    controls.target.copy(target);
    camera.position.copy(target).add(new THREE.Vector3(distance * 0.69, distance * 0.47, distance));
    controls.maxDistance = Math.max(100, overview.distance * 3);
    controls.update();
  }

  function clearLandscape() {
    pending?.abort();
    pending = undefined;
    if (landscape) {
      scene.remove(landscape);
      landscape.geometry.dispose();
      landscape.material.dispose();
      landscape = undefined;
    }
    floor.visible = true;
  }

  function loadLandscape(row) {
    if (!withTiles) return;
    const request = new AbortController();
    pending = request;
    terrainStatus.textContent = 'Loading surveyed tile…';
    const [e, n] = project(0, row.lon, row.lat);
    const [x, y] = tileOf(0, e, n);
    void fetch('/tiles/0/0/' + x + '/' + y + '.bin', { signal: request.signal }).then(async response => {
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const tile = decodeTile(await response.arrayBuffer());
      if (request.signal.aborted) return;
      const grid = new THREE.PlaneGeometry(tile.size, tile.size, tile.terrain.n - 1, tile.terrain.n - 1);
      grid.rotateX(-Math.PI / 2);
      const a = grid.attributes.position;
      const edge = tile.terrain.n - 1;
      const vertical = row.heightRef === 'sea' ? 0 :
        sampleTerrain(tile.terrain, tile.size, e - tile.originX, n - tile.originY);
      const angle = row.rotationDeg * Math.PI / 180;
      const sin = Math.sin(angle), cos = Math.cos(angle);
      for (let j = 0; j <= edge; j++) for (let i = 0; i <= edge; i++) {
        const index = j * (edge + 1) + i;
        const de = tile.originX + i * tile.size / edge - e;
        const dn = tile.originY + (edge - j) * tile.size / edge - n;
        a.setXYZ(index, de * cos - dn * sin, tile.terrain.heights[(edge - j) * (edge + 1) + i] - vertical,
          -de * sin - dn * cos);
      }
      grid.computeVertexNormals();
      landscape = new THREE.Mesh(grid, new THREE.MeshStandardMaterial({ color: 0x8e9671 }));
      scene.add(landscape);
      floor.visible = false;
      terrainStatus.textContent = 'Showing baked L0 terrain';
    }).catch(() => {
      if (!request.signal.aborted) terrainStatus.textContent = 'Local tile unavailable · Gallery terrain';
    });
  }

  function overviewDistance(span) {
    return Math.max(12, span * (camera.aspect < 0.9 ? 1.6 : 1.14));
  }

  function show(id, tiles = true) {
    selected = choices.get(id);
    if (model) {
      scene.remove(model);
      disposeLandmark(model);
    }
    clearLandscape();
    context.settings.quality = quality.value;
    model = (selected.national ? createNational : createLandmark)(id, context);
    scene.add(model);
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const span = Math.max(size.x, size.y, size.z);
    const floorY = id === 'barragem-de-alqueva' ? 57.96 :
      terrainAware(id) ? Math.min(-0.04, box.min.y - 0.045) : -0.04;
    floor.position.set(center.x, floorY, center.z);
    floor.scale.set(Math.max(50, span * 2.4), Math.max(50, span * 2.4), 1);
    floor.material.color.setHex(selected.heightRef === 'sea' ? 0x649198 : 0xa39a81);
    const figureY = id === 'barragem-de-alqueva' ? 154 : id === 'ponte-internacional-do-guadiana' ? 24.7 :
      id === 'ponte-antiga-de-tavira' ? 6.46 : terrainAware(id) ? floorY + 0.045 : 0;
    const figureX = id === 'barragem-de-alqueva' ? 0 : center.x;
    const figureZ = figureY && !terrainAware(id) ? 0 : box.max.z + Math.min(7, Math.max(1.7, span * 0.06));
    person.position.set(figureX, figureY, figureZ);
    overview = { center, span, distance: overviewDistance(span) };
    metrics.textContent = countTriangles(model).toLocaleString('en') + ' triangles · ' + size.y.toFixed(1) + ' m model height';
    view(false);
    if (tiles) loadLandscape(selected);
  }

  select.addEventListener('change', () => show(select.value));
  quality.addEventListener('change', () => show(select.value));
  night.addEventListener('change', lighting);
  scale.addEventListener('click', () => view(scale.getAttribute('aria-pressed') !== 'true'));
  lighting();
  show(select.value);
  if (selftest) {
    for (const [id, preset, dark] of [
      ['se-de-evora', 'low', false], ['algar-de-benagil', 'high', true], ['ponte-internacional-do-guadiana', 'ultra', false],
      ['muralhas-e-aqueduto-de-serpa', 'low', false], ['falesia-do-peneco', 'medium', false],
      ['praca-marques-de-pombal-vrsa', 'high', true], ['farol-do-cabo-de-santa-maria', 'ultra', true],
      ...wave7Entries.map((entry, i) => [entry.id, i % 2 ? 'high' : 'low', i % 3 === 0]),
      ['ponta-da-piedade', 'high', false],
      ...wave8Entries.map((entry, i) => [entry.id, i % 2 ? 'high' : 'low', i % 3 === 0]),
    ]) {
      quality.value = preset;
      night.checked = dark;
      lighting();
      show(id, false);
      renderer.compile(scene, camera);
      renderer.render(scene, camera);
      if (gl.getError() !== gl.NO_ERROR || renderer.info.render.triangles === 0 || shaderErrors.length) {
        throw new Error('WebGL render failed for ' + id + '\n' + shaderErrors.join('\n'));
      }
      await new Promise(resolve => requestAnimationFrame(resolve));
    }
    quality.value = 'high';
    night.checked = false;
    lighting();
    show(select.value);
    console.info('SELFTEST OK');
  }
  renderer.setAnimationLoop(() => {
    controls.update();
    renderer.render(scene, camera);
  });
}
