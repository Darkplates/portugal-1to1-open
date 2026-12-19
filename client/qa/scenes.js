import { project, tileOf, unproject, zoneForLonLat } from '../../shared/geo.js';
import { tileKey } from '../engine/lod.js';
import { START } from '../engine/mock.js';
import { PLUGIN_IDS } from '../plugins.js';

export const LOCATIONS = Object.freeze([
  { id: 'camoes', ...START, yaw: -0.65 },
  { id: 'rossio', name: 'Rossio', lat: 38.71364, lon: -9.13945, yaw: 0.1 },
  { id: 'terreiro-do-paco', name: 'Terreiro do Paço riverside', lat: 38.70691, lon: -9.13654, yaw: Math.PI },
  { id: 'ribeira', name: 'Ribeira, Porto', lat: 41.14048, lon: -8.61342, yaw: -2.35 },
  { id: 'monsaraz', name: 'Monsaraz', lat: 38.44310, lon: -7.38093, yaw: 2.8 },
  { id: 'funchal', name: 'Funchal', lat: 32.64965, lon: -16.90868, yaw: -0.8 },
]);

export const SCENE_CONFIG = Object.freeze({
  width: 960, height: 540, preset: 'high', day: '2026-06-21', hour: 15,
  weather: 'clear_nortada', seed: 0x50543131,
});

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function waitFor(read, timeout, message) {
  const end = performance.now() + timeout;
  while (performance.now() < end) {
    const value = read();
    if (value) return value;
    await delay(150);
  }
  throw new Error(message);
}

export function sceneState(game, requiredKey) {
  const frame = game.stats();
  const visible = [...game.world.adapter.visibleTiles()].filter(tile => tile.level === 0 && !tile.sea);
  const ready = frame.pending === 0 && game.world.streamReady !== false &&
    !game.player.spawning && visible.some(tile => tile.key === requiredKey);
  return { frame, visibleL0: visible.length, ready };
}

function bounded(operation, timeout, message) {
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), timeout);
  });
  return Promise.race([Promise.resolve().then(operation), deadline]).finally(() => clearTimeout(timer));
}

function configure(doc) {
  const { day, weather, preset } = SCENE_CONFIG;
  const settings = doc.querySelector('#settings');
  doc.querySelector('#open-settings').click();
  try {
    const form = settings.querySelector('.settings-grid');
    for (const [name, value] of Object.entries({ day, timeScale: '0', quality: preset, weather })) {
      const field = form.elements.namedItem(name);
      field.value = value;
      if (field.value !== value) throw new Error(`The game settings do not support ${name}=${value}`);
      field.dispatchEvent(new Event('change', { bubbles: true }));
    }
  } finally { settings.close(); }
}

function watchErrors(scope, errors) {
  const console = scope.console;
  const original = console.error;
  console.error = (...args) => {
    errors.push(args.map(value => String(value?.stack ?? value)).join(' '));
    original.apply(console, args);
  };
  scope.addEventListener('error', event => errors.push(event.message));
  scope.addEventListener('unhandledrejection', event => errors.push(String(event.reason?.stack ?? event.reason)));
}

function present(report, scene, status, capture) {
  status.hidden = capture && Boolean(scene.camera);
  status.textContent = `${scene.name} · ${scene.failure ?? 'Scene ready'}`;
  if (!capture) return delay(500);
  return new Promise(resolve => {
    report.capture = scene.id;
    report.resume = id => {
      if (id !== scene.id) return false;
      delete report.capture;
      delete report.resume;
      resolve();
      return true;
    };
  });
}

function checkScene(scene, game) {
  scene.missingPlugins = PLUGIN_IDS.filter(id => !game.plugins.some(plugin => plugin.id === id));
  if (scene.missingPlugins.length) throw new Error(`Unavailable plugins: ${scene.missingPlugins.join(', ')}`);
  if (scene.selftest?.ok !== true) throw new Error('Plugin self-test failed');
}

async function benchmark(game, timeout) {
  const { zone, e, n, yaw, pitch } = game.player;
  const [lon, lat] = unproject(zone, e, n);
  const pose = { lat, lon, height: game.camera.position.y, yaw, pitch };
  // The engine samples 61 frames for this stationary one-leg path.
  return bounded(() => game.bench([pose, pose]), timeout, 'Scene benchmark timed out');
}

export async function runScenes(report) {
  const params = new URLSearchParams(location.search);
  const timeout = Math.min(1800_000, Math.max(1000, Number(params.get('timeout')) || 120000));
  const frame = document.querySelector('iframe');
  const status = document.querySelector('output');
  const capture = params.get('capture') === '1';
  report.config = SCENE_CONFIG;
  for (const site of LOCATIONS) {
    const scene = { ...site, ok: false, ready: false, consoleErrors: [] };
    report.scenes.push(scene);
    report.current = site.id;
    report.phase = 'boot';
    window.__qaSceneStarted?.(site.id);
    const started = performance.now();
    const zone = zoneForLonLat(site.lon, site.lat);
    const [e, n] = project(zone, site.lon, site.lat);
    const [x, y] = tileOf(0, e, n);
    const requiredKey = tileKey(zone, 0, x, y);
    scene.tile = requiredKey;
    status.hidden = false;
    status.textContent = `Waiting for ${site.name}`;
    const url = new URL('../', location.href);
    url.search = new URLSearchParams({ preview: '1', manual: '1', 'qa-scene': site.id });
    frame.src = url.href;
    let game;
    try {
      game = await waitFor(() => {
        const scope = frame.contentWindow;
        if (scope.location.href !== url.href) return null;
        if (scope.document.getElementById('boot-state')?.textContent.startsWith('The world could not start')) {
          throw new Error('The game failed to start. See the browser console.');
        }
        return scope.__game;
      }, timeout, 'The game did not start');
      watchErrors(frame.contentWindow, scene.consoleErrors);
      configure(frame.contentDocument);
      if (!game.teleport(site.lat, site.lon)) throw new Error('Teleport was rejected');
      game.setTime(SCENE_CONFIG.hour);
      game.player.yaw = site.yaw;
      game.player.pitch = 0;
      game.step(1, 0);
      report.phase = 'tile';
      const tile = await fetch(`/tiles/${zone}/0/${x}/${y}.bin`, { method: 'HEAD', signal: AbortSignal.timeout(timeout) });
      if (!tile.ok) throw new Error(`Required L0 tile ${requiredKey} returned HTTP ${tile.status}`);
      let consecutive = 0;
      report.phase = 'streaming';
      await waitFor(() => {
        game.step(1, 0);
        Object.assign(scene, sceneState(game, requiredKey));
        consecutive = scene.ready ? consecutive + 1 : 0;
        return consecutive >= 2;
      }, timeout, `Timed out waiting for visible L0 tile ${requiredKey} and an idle stream`);
      // Resolve the camera against the completed terrain and collision set.
      const pose = game.world.spawn(e, n, 0.32);
      if (!pose) throw new Error('No dry, unobstructed camera position at the destination');
      Object.assign(game.player, pose);
      game.setTime(SCENE_CONFIG.hour);
      for (let i = 0; i < 8; i++) game.step(1, 1 / 30);
      Object.assign(scene, sceneState(game, requiredKey));
      if (!scene.ready) throw new Error('The stream changed during the fixed camera warm-up');
      const { e: cameraE, n: cameraN, h, yaw, pitch } = game.player;
      scene.camera = { e: cameraE, n: cameraN, h, zone, yaw, pitch, height: game.camera.position.y };
      if (capture) {
        const style = frame.contentDocument.createElement('style');
        style.textContent = '.overlay, #player-labels { visibility: hidden }';
        frame.contentDocument.head.append(style);
      }
    } catch (error) {
      scene.failure = error.message;
      if (game) Object.assign(scene, sceneState(game, requiredKey));
    }
    scene.readinessMs = Math.round(performance.now() - started);
    report.phase = 'capture';
    await present(report, scene, status, capture);
    if (game) {
      report.phase = 'selftest';
      try {
        scene.selftest = await bounded(() => game.selftest(), timeout, 'Plugin self-test timed out');
        checkScene(scene, game);
      } catch (error) { scene.failure ??= error.message; }
    }
    if (scene.camera && game) {
      report.phase = 'benchmark';
      try {
        scene.bench = await benchmark(game, timeout);
        scene.renderTimings = game.plugins.find(plugin => plugin.id === 'render')?.selftest?.();
        if (scene.bench.quality !== SCENE_CONFIG.preset) throw new Error(`Unexpected preset: ${scene.bench.quality}`);
      } catch (error) { scene.failure ??= error.message; }
    }
    if (scene.consoleErrors.length) scene.failure ??= 'Console errors recorded';
    scene.ok = !scene.failure && scene.ready && scene.selftest?.ok === true && Boolean(scene.bench);
    scene.elapsedMs = Math.round(performance.now() - started);
  }
  delete report.current;
  delete report.phase;
  status.hidden = false;
  const ok = report.scenes.length === LOCATIONS.length && report.scenes.every(scene => scene.ok);
  status.textContent = ok ? 'Scene QA passed' : 'Scene QA failed';
  Object.assign(report, { status: 'done', ok });
}
