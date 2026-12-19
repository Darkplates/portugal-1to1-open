import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { buildAreas, buildRoads, buildTerrain, buildWater, paintGroundTexture } from './build.js';
import { createGroundMaterials, createTerrainMaterial } from './materials.js';
import { makePreviewTile } from './preview-tile.js';

const renderer = new THREE.WebGLRenderer({ antialias: true });
const shaderErrors = [];
renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
  const error = [gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(fragment)].filter(Boolean).join('\n');
  shaderErrors.push(error || 'Shader program failed');
  console.error(error);
};
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color();
scene.fog = new THREE.FogExp2(new THREE.Color(), 0.0007);
const camera = new THREE.PerspectiveCamera(54, 1, 0.25, 3000);
camera.position.set(563, 279, 54);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.target.set(250, 12, -254);
orbit.enableDamping = true;
orbit.minDistance = 11;
orbit.maxDistance = 1020;
orbit.maxPolarAngle = Math.PI * 0.49;

const sun = new THREE.DirectionalLight(0xffe6bc);
const ambient = new THREE.HemisphereLight(0xe4efff, 0xaaa18c);
scene.add(sun, ambient);
const uniforms = {
  uTime: { value: 0 },
  uNight: { value: 0 },
  uSunDir: { value: new THREE.Vector3() },
  uFogColor: { value: scene.fog.color },
  uFogDensity: { value: scene.fog.density },
};
const ctx = { THREE, renderer, scene, uniforms };
const materials = createGroundMaterials(ctx);
const params = new URLSearchParams(location.search);
const status = document.querySelector('#status');
let tile = makePreviewTile();
let dataStatus = '';
if (params.get('tiles') === '1') {
  const x = Number(params.get('x') ?? -172), y = Number(params.get('y') ?? -207);
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y)) throw new Error('Invalid tile coordinates');
  try {
    const response = await fetch(`/tiles/0/0/${x}/${y}.bin`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    tile = decodeTile(await response.arrayBuffer());
    dataStatus = 'Baked Lisbon tile';
  } catch (error) {
    console.warn('Baked Lisbon preview tile unavailable', error);
    dataStatus = 'Baked tile unavailable. Showing the synthetic coast.';
  }
}
const terrain = createTerrainMaterial(ctx, paintGroundTexture(tile));
materials['gnd.terrain'].dispose();
materials['gnd.terrain'] = terrain;

const opts = { detail: 1, level: 0, time: 15 };
for (const mesh of [
  ...buildTerrain(tile, opts).meshes, ...buildRoads(tile, opts), ...buildAreas(tile, opts), ...buildWater(tile, opts),
]) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(mesh.normals, 3));
  if (mesh.uvs) geometry.setAttribute('uv', new THREE.BufferAttribute(mesh.uvs, 2));
  for (const [name, { array, itemSize }] of Object.entries(mesh.attrs ?? {})) {
    geometry.setAttribute(name, new THREE.BufferAttribute(array, itemSize));
  }
  geometry.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
  scene.add(new THREE.Mesh(geometry, materials[mesh.key]));
}

const clock = document.querySelector('#time');
const timeLabel = document.querySelector('output');
const daylight = new THREE.Color(0xb7d4da);
const darkness = new THREE.Color(0x102032);
function updateLighting() {
  const hour = Number(clock.value);
  const minutes = Math.round(hour * 60);
  timeLabel.value = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  const phase = Math.PI * (hour - 6) / 12;
  const elevation = Math.sin(phase);
  const day = THREE.MathUtils.smoothstep(elevation, -0.15, 0.26);
  uniforms.uNight.value = 1 - day;
  uniforms.uSunDir.value.set(Math.cos(phase), Math.max(0.06, elevation), 0.34).normalize();
  sun.position.copy(uniforms.uSunDir.value).multiplyScalar(260);
  sun.intensity = 0.06 + 2.25 * day;
  ambient.intensity = 0.16 + 1.06 * day;
  scene.background.copy(darkness).lerp(daylight, day);
  scene.fog.color.copy(scene.background);
}
clock.addEventListener('input', updateLighting);
updateLighting();
function resize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', resize);
resize();
status.textContent = dataStatus;
if (params.get('selftest') === '1') {
  for (const hour of [15, 20, 2]) {
    clock.value = hour;
    uniforms.uTime.value = hour;
    updateLighting();
    renderer.render(scene, camera);
  }
  if (shaderErrors.length) throw new Error(shaderErrors.join('\n'));
  console.info('SELFTEST OK');
  status.textContent = [dataStatus, 'SELFTEST OK'].filter(Boolean).join(' · ');
}
renderer.setAnimationLoop(time => {
  uniforms.uTime.value = time / 1000;
  orbit.update();
  renderer.render(scene, camera);
});
