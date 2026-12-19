import { ARCH, LC, ROAD } from '../../shared/enums.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { buildingColliders } from '../engine/collision.js';
import { FloatingOrigin } from '../engine/origin.js';
import { localTimeToUtc } from '../engine/solar.js';
import { build, SOURCE } from './build.js';
import { DEMO_START, DEMO_TILE, demoTile } from './demo-tile.js';
import { Soundscape, selftest } from './plugin.js';
import { SOUNDS, SURFACE_NAMES } from './synthesis.js';

const byId = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const tilesMode = params.get('tiles') === '1', testMode = params.get('selftest') === '1';
const [zone, tileX, tileY] = DEMO_TILE;
const baseE = tileX * 512, baseN = tileY * 512;
const origin = new FloatingOrigin(baseE + 256, baseN + 256);
const player = { zone, e: baseE + DEMO_START[0], n: baseN + DEMO_START[1], h: 0, mode: 'walk', speed: 0.0, yaw: 0, eye: 1.7 };
const camera = { position: { x: 0, y: 1.7, z: 0 }, quaternion: { x: 0, y: 0, z: 0, w: 1 } };
const ctx = {
  origin, player, camera, world: { sampleGround: () => player.h },
  events: new EventTarget(), settings: { quality: 'high', date: new Date(), timeScale: 20 },
  uniforms: { uNight: { value: 0 } },
  services: {
    ocean: { getSwell: () => ({ height: byId('swell').valueAsNumber, period: 12 }) },
    weather: { getState: () => {
      const rain = Number(byId('rain').value);
      return { rain, wind: 6 + 17 * rain, storm: rain === 1 ? 1 : 0 };
    } },
  },
};
const sound = new Soundscape(ctx);
const previewTiles = [];
const keys = new Set();
let active = false, started = false, renderer, loadStatus = '';

function addTile(tile) {
  const { data } = build(tile);
  const key = `${tile.zone}/0/${tile.x}/${tile.y}`;
  sound.addTile(key, { ...tile, colliders: buildingColliders(tile), plugins: { audio: data } });
  previewTiles.push({ tile, data, key });
}

async function loadTiles() {
  if (tilesMode) {
    const tasks = [];
    for (let y = -1; y <= 1; y++) {
      for (let x = -1; x <= 1; x++) tasks.push((async () => {
        const response = await fetch(`/tiles/${zone}/0/${tileX + x}/${tileY + y}.bin`);
        if (response.status === 404) return null;
        if (!response.ok) throw new Error(`Tile server returned ${response.status}`);
        return decodeTile(await response.arrayBuffer());
      })());
    }
    const results = await Promise.allSettled(tasks);
    for (const result of results) if (result.status === 'fulfilled' && result.value) addTile(result.value);
    if (previewTiles.length) {
      byId('credits').textContent = 'Baked Lisbon tiles · © OpenStreetMap contributors (ODbL). Terrain from Copernicus DEM GLO-30, © DLR e.V. and Airbus Defence and Space GmbH.';
      loadStatus = `${previewTiles.length} baked tiles`;
    } else {
      loadStatus = 'No Lisbon tiles available. Using the synthetic scene.';
    }
  }
  if (!previewTiles.length) addTile(demoTile());
}

function setHour(minutes) {
  const utc = localTimeToUtc(byId('day').value, minutes / 60, 'Europe/Lisbon');
  if (Number.isFinite(utc)) ctx.settings.date = new Date(utc);
}

const civil = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Lisbon', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

function secondsStep(dt) {
  if (active) ctx.settings.date = new Date(ctx.settings.date.getTime() + dt * ctx.settings.timeScale * 1000);
  const [hours, minutes] = civil.format(ctx.settings.date).split(':').map(Number);
  const minute = hours * 60 + minutes;
  const hour = minute / 60;
  byId('hour-label').value = `${String(Math.floor(hour)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
  byId('hour').value = minute;
  ctx.uniforms.uNight.value = hour >= 21 || hour < 6 ? 1 : 0;
  const yaw = byId('heading').valueAsNumber * Math.PI / 180;
  player.yaw = yaw;
  const forward = Number(keys.has('KeyW') || keys.has('ArrowUp')) - Number(keys.has('KeyS') || keys.has('ArrowDown'));
  const strafe = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'));
  player.speed = forward || strafe ? (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 6 : 1.8) : 0;
  const travel = player.speed * dt / (Math.hypot(forward, strafe) || 1);
  player.e += (Math.sin(yaw) * forward + Math.cos(yaw) * strafe) * travel;
  player.n += (Math.cos(yaw) * forward - Math.sin(yaw) * strafe) * travel;
  const tile = previewTiles.find(({ tile }) => player.e >= tile.originX && player.e < tile.originX + tile.size
    && player.n >= tile.originY && player.n < tile.originY + tile.size)?.tile;
  if (tile) {
    const { n, heights } = tile.terrain;
    const i = Math.round((player.e - tile.originX) * (n - 1) / tile.size);
    const j = Math.round((player.n - tile.originY) * (n - 1) / tile.size);
    player.h = heights[j * n + i];
  }
  const [x, y, z] = origin.local(player.e, player.n, player.h + player.eye);
  camera.position = { x, y, z };
  camera.quaternion = { x: 0, y: -Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
  sound.update(dt, active);
}

function status() {
  if (!started && !loadStatus) return;
  const state = sound.stats();
  const voices = Object.keys(state.activeVoices).map(name => labels[name]).join(', ');
  byId('status').textContent = [
    active ? 'Spatial demo' : 'Audition', state.state === 'running' ? `${state.voices}/${state.limit} voices` : 'Audio locked',
    state.surface ? SURFACE_NAMES[state.surface] : '', state.room, voices, loadStatus,
  ].filter(Boolean).join(' · ');
}

const labels = {
  traffic: 'Distant traffic', wind: 'Wind', waves: 'Waves', rain: 'Rain', tramMotor: 'Tram motor',
  tramBell: 'Tram bell', tramCurve: 'Tram curve', gull: 'Seagulls', horn: 'Boat horn',
  church: 'Church bell', cicadas: 'Cicadas', crickets: 'Crickets', bird: 'Birds',
  frog: 'Frogs', thunder: 'Thunder', guitar: 'Portuguese guitar',
  funicularCable: 'Funicular cable', ferryHorn: 'Cacilhas ferry horn', crowd: 'Street crowd',
  rigging: 'Harbour rigging', forestWind: 'Wind through trees', sheepBells: 'Sheep bells',
  cattle: 'Cattle', levada: 'Levada', accordion: 'Arraial accordion', grill: 'Sardine grill',
};

function moveTo(e, n) {
  player.e = e;
  player.n = n;
  ctx.events.dispatchEvent(new Event('teleport'));
}

async function audition(name, surface) {
  if (active) {
    active = false;
    byId('scene').textContent = 'Start soundscape';
    ctx.events.dispatchEvent(new Event('teleport'));
  }
  started = true;
  const angle = player.yaw + 0.62, range = name === 'footstep' ? 0.15 : 12;
  const position = SOUNDS[name].range || name === 'footstep' ? {
    e: player.e + Math.sin(angle) * range, n: player.n + Math.cos(angle) * range,
    h: player.h + (name === 'footstep' ? 0.05 : 2),
  } : undefined;
  const success = await sound.audition(name, { surface, position, duration: name === 'guitar' ? 13 : 7 });
  if (!success) loadStatus = 'The sound could not start. Check Web Audio availability and click again.';
  status();
}

function button(list, label, action) {
  const element = document.createElement('button');
  element.textContent = label;
  element.addEventListener('click', action);
  byId(list).append(element);
}

for (const [name, label] of Object.entries(labels)) button('sounds', label, () => audition(name));
for (const [id, label] of Object.entries(SURFACE_NAMES)) button('surfaces', label, () => audition('footstep', Number(id)));

byId('scene').addEventListener('click', async () => {
  started = true;
  if (active) active = false;
  else active = await sound.unlock();
  ctx.events.dispatchEvent(new Event('teleport'));
  byId('scene').textContent = active ? 'Stop soundscape' : 'Start soundscape';
  status();
});
byId('reset').addEventListener('click', () => moveTo(baseE + DEMO_START[0], baseN + DEMO_START[1]));
byId('hour').addEventListener('input', event => setHour(event.target.valueAsNumber));
byId('day').addEventListener('change', () => setHour(byId('hour').valueAsNumber));
byId('quality').addEventListener('change', event => { ctx.settings.quality = event.target.value; });
byId('volume').addEventListener('input', event => sound.setVolume(event.target.valueAsNumber));
byId('mute').addEventListener('input', event => sound.setMuted(event.target.checked));
addEventListener('keydown', event => {
  if (event.target !== document.body && event.target !== renderer?.domElement) return;
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'ShiftLeft', 'ShiftRight'].includes(event.code)) {
    keys.add(event.code);
    event.preventDefault();
  }
});
addEventListener('keyup', event => keys.delete(event.code));
addEventListener('blur', () => keys.clear());
addEventListener('pagehide', () => sound.dispose(), { once: true });

const palette = {
  [LC.SEA]: 0x306171, [LC.WATER]: 0x497e87, [LC.SAND]: 0xcbb998, [LC.GRASS]: 0x6a8a62,
  [LC.FOREST_MIXED]: 0x4d755d, [LC.FOREST_BROADLEAF]: 0x58785e, [LC.FOREST_CONIFER]: 0x456754,
  [LC.PLAZA]: 0xc2b0a1, [LC.RESIDENTIAL]: 0x967f6d, [LC.BUILTUP]: 0x9a8274, [LC.ROAD_SURFACE]: 0x7d7770,
};
const markers = { [SOURCE.CHURCH]: 0xffcb83, [SOURCE.CHAPEL]: 0xffcb83, [SOURCE.HARBOUR]: 0x78cedf,
  [SOURCE.FOOD]: 0xe698bc, [SOURCE.TRAM_STOP]: 0xeab8a0 };

function mapView(THREE) {
  const view = byId('viewport');
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  view.append(renderer.domElement);
  renderer.domElement.tabIndex = 0;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x243b44);
  const viewCamera = new THREE.PerspectiveCamera(54, 1, 0.5, 2700);
  const directional = new THREE.DirectionalLight(0xfff1d8, 2.1);
  directional.position.set(-110, 200, -90);
  scene.add(directional, new THREE.HemisphereLight(0xfff3dd, 0x68776c, 1.35));
  const marker = new THREE.Mesh(new THREE.ConeGeometry(3.75, 12, 10), new THREE.MeshBasicMaterial({ color: 0xfff3b7 }));
  marker.geometry.rotateX(-Math.PI / 2);
  scene.add(marker);
  const color = new THREE.Color();
  const matrix = new THREE.Matrix4();

  for (const { tile, data } of previewTiles) {
    const group = new THREE.Group();
    group.position.set(...origin.local(tile.originX, tile.originY, 0));
    scene.add(group);
    const { size, terrain, landcover } = tile;
    const grid = new THREE.PlaneGeometry(size, size, 32, 32);
    grid.rotateX(-Math.PI / 2);
    grid.translate(size / 2, 0, -size / 2);
    const pos = grid.getAttribute('position'), colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) / size, y = -pos.getZ(i) / size;
      const tx = Math.round(x * (terrain.n - 1)), ty = Math.round(y * (terrain.n - 1));
      pos.setY(i, terrain.heights[ty * terrain.n + tx] - 0.12);
      const lc = landcover.cls[Math.min(landcover.n - 1, Math.floor(y * landcover.n)) * landcover.n
        + Math.min(landcover.n - 1, Math.floor(x * landcover.n))];
      color.setHex(palette[lc] ?? 0x87987c).toArray(colors, i * 3);
    }
    grid.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    grid.computeVertexNormals();
    group.add(new THREE.Mesh(grid, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })));

    const buildings = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ roughness: 0.88 }),
      tile.buildings.length);
    let b = 0;
    for (const { ring, groundZ, height, archetype } of tile.buildings) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < ring.length; i += 2) {
        x0 = Math.min(x0, ring[i]); y0 = Math.min(y0, ring[i + 1]);
        x1 = Math.max(x1, ring[i]); y1 = Math.max(y1, ring[i + 1]);
      }
      if (!Number.isFinite(x0 + y0 + x1 + y1) || x1 <= x0 || y1 <= y0 || height <= 0) continue;
      matrix.makeScale(x1 - x0, height, y1 - y0);
      matrix.setPosition((x0 + x1) / 2, groundZ + height / 2, -(y0 + y1) / 2);
      buildings.setMatrixAt(b, matrix);
      buildings.setColorAt(b++, color.setHex(archetype === ARCH.CHURCH || archetype === ARCH.CHAPEL ? 0xe8c5a1 : 0xbb8b75));
    }
    buildings.count = b;
    group.add(buildings);
    for (const isTram of [false, true]) {
      const lines = [];
      for (const { pts, z, cls } of tile.roads) {
        if ((cls === ROAD.TRAM) !== isTram) continue;
        for (let i = 0; i + 3 < pts.length; i += 2) {
          lines.push(pts[i], z[i / 2] + 0.25, -pts[i + 1], pts[i + 2], z[i / 2 + 1] + 0.25, -pts[i + 3]);
        }
      }
      const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
      group.add(new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: isTram ? 0xffae6c : 0xd7cab0 })));
    }
    const sources = new THREE.InstancedMesh(new THREE.SphereGeometry(3.2, 10, 7), new THREE.MeshBasicMaterial(),
      data.sources.length);
    data.sources.forEach(({ x, y, z, kind }, i) => {
      sources.setMatrixAt(i, matrix.makeTranslation(x, z + 4, -y));
      sources.setColorAt(i, color.setHex(markers[kind]));
    });
    group.add(sources);
  }

  const ray = new THREE.Raycaster();
  const mouse = new THREE.Vector2(), hit = new THREE.Vector3();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  renderer.domElement.addEventListener('pointerdown', event => {
    const box = view.getBoundingClientRect();
    mouse.set((event.clientX - box.left) * 2 / box.width - 1, 1 - (event.clientY - box.top) * 2 / box.height);
    ray.setFromCamera(mouse, viewCamera);
    if (ray.ray.intersectPlane(plane, hit)) moveTo(...origin.absolute(hit.x, hit.y, hit.z));
  });

  let width = 0, height = 0;
  return () => {
    const w = view.clientWidth, h = view.clientHeight;
    if (w !== width || h !== height) {
      renderer.setSize(w, h, false);
      viewCamera.aspect = w / h;
      viewCamera.updateProjectionMatrix();
      width = w;
      height = h;
    }
    const [x, y, z] = origin.local(player.e, player.n, player.h);
    marker.position.set(x, y + 6, z);
    marker.rotation.y = -player.yaw;
    viewCamera.position.set(x + 25, y + 286, z + 205);
    viewCamera.lookAt(x, y, z);
    renderer.render(scene, viewCamera);
  };
}

setHour(719);
let render = () => {};
let last = performance.now(), lastStatus = last;
function frame(now) {
  secondsStep(Math.max(0, Math.min(0.1, (now - last) / 1000)));
  render();
  last = now;
  if (now - lastStatus > 600) { status(); lastStatus = now; }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

const three = import('three').then(value => ({ value }), error => ({ error }));
await loadTiles();
try {
  const { value, error } = await three;
  if (error) throw error;
  render = mapView(value);
} catch (error) {
  loadStatus = [loadStatus, '3D map unavailable. Keyboard movement and audio remain available.'].filter(Boolean).join(' · ');
  console.warn(error);
}
status();

if (testMode) {
  try {
    const result = await selftest();
    if (!renderer) throw new Error('WebGL renderer unavailable');
    for (let i = 0; i < 3; i++) { secondsStep(1 / 60); render(); }
    const gl = renderer.getContext();
    if (gl.getError() !== gl.NO_ERROR) throw new Error('WebGL error during preview render');
    console.log('SELFTEST OK', result);
  } catch (error) { console.error('SELFTEST FAILED', error); }
}
