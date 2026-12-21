import { project, unproject, zoneForLonLat } from '../shared/geo.js';
import { sampleBenchPath, tileAnchor, timingSummary } from './engine/bench.js';
import { createFrameRenderer } from './engine/frame.js';
import { createHud } from './engine/hud.js';
import { admissionBudget, fullFrameDue, loadingModeActive } from './engine/loading-mode.js';
import { createLoadingScreen } from './engine/loading-screen.js';
import { createMap } from './engine/map.js';
import { MOCK_PLACES, START } from './engine/mock.js';
import { Multiplayer } from './engine/multiplayer.js';
import { FloatingOrigin } from './engine/origin.js';
import { Player, bindPlayerInput } from './engine/player.js';
import { carPose, placeChaseCamera } from './engine/chase-camera.js';
import { createLoadGovernor } from './engine/load-governor.js';
import { createMaterialRegistry, createUniforms, drawFrame, loadPlugins } from './engine/plugins.js';
import { TilePool, workerCount } from './engine/pool.js';
import { createFrameProfile } from './engine/profile.js';
import { createTileAdapter } from './engine/render.js';
import { PLUGIN_IDS } from './plugins.js';
import { CREDITS, createSettingsMenu, sourceCredits } from './engine/settings-menu.js';
import { MAX_SCALE, MIN_SCALE, QUALITY, TILE_BUDGET_MB, benchmarkQuality, createClock, loadSettings, saveSettings, validDay } from './engine/settings.js';
import { createSky } from './engine/sky.js';
import { civilTime, goldenHour, localTimeToUtc, timeZoneFor } from './engine/solar.js';
import { World } from './engine/world.js';
import { createProgramCompiler } from './render/programs.js';
import { LOOKS, resolveLook, defaultLookFor } from './render/looks.js';

// Metres above the ground for a flying arrival from the map.
const FLY_ARRIVAL_HEIGHT = 220;

// Takes over the static loading screen as soon as the game code has arrived.
const loading = createLoadingScreen();

async function main() {
  const THREE = await import('three');
  const params = new URLSearchParams(location.search);
  const mock = params.get('mock') === '1';
  const preview = params.get('preview') === '1', testPreview = params.get('selftest') === '1';
  const profile = params.get('profile') === '1' ? createFrameProfile() : undefined;
  let manual = params.get('manual') === '1' || testPreview;
  let storage;
  if (!preview) {
    try { storage = window.localStorage; } catch { /* Storage can be blocked by the browser. */ }
  }
  const preferences = loadSettings(storage);
  const firstRun = !preferences.quality;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  const viewport = document.getElementById('viewport');
  viewport.append(renderer.domElement);
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(preferences.fov, 1, 0.1, 125_000);
  camera.rotation.order = 'YXZ';
  if (firstRun) {
    if (!manual && !preview) {
      document.getElementById('boot-state').textContent = 'Choosing graphics settings…';
      loading.enter('benchmark');
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }
    preferences.quality = manual || preview ? 'high' : benchmarkQuality(THREE, renderer);
    preferences.renderScale = QUALITY[preferences.quality];
    saveSettings(storage, preferences);
  }
  const uniforms = createUniforms(THREE);
  const origin = new FloatingOrigin();
  const player = new Player();
  const settings = { quality: preferences.quality, date: null, timeScale: preferences.timeScale };
  const initialDay = preferences.day ?? (manual || preview ? '2026-06-21' : civilTime(Date.now(), player.zone).day);
  const initialHour = preferences.hour ?? goldenHour(initialDay, START.lat, START.lon, player.zone);
  const clock = createClock(settings, localTimeToUtc(initialDay, initialHour, timeZoneFor(player.zone)));
  const events = new EventTarget(), services = { materials: createMaterialRegistry() };
  const governor = createLoadGovernor();
  const ctx = { load: governor.load, THREE, renderer, scene, camera, world: null, player, origin, settings, events, uniforms, services, profile };
  services.programs = createProgramCompiler(ctx);
  const emit = (type, detail) => events.dispatchEvent(new CustomEvent(type, { detail }));
  const serviceWarnings = new Set();
  let plugins, sky, currentLook = null, lookChosen = false, lookChoice = 'auto';
  let intro = firstRun && !manual ? 0 : null;
  // Where a player first stands and looks: the south edge of the square, down the street with the tram rails,
  // the monument and the square to the right. The square's centre (START) is beside the monument, which fills
  // the first view. The mock world and the QA modes keep START and the direction the teleport service picks.
  const spawn = mock || manual ? START : { ...START, lat: 38.71045, lon: -9.14318, yaw: 1.15 };
  loading.enter('modules');
  const adapter = await createTileAdapter(ctx, mock, () => plugins);
  const world = new World({
    adapter, origin, mock, quality: settings.quality, profile,
    maxBytes: (TILE_BUDGET_MB[settings.quality] ?? 896) * 1024 ** 2,
    createPool: receive => new TilePool(workerCount(navigator.hardwareConcurrency),
      // The worker name carries the hero-detail trial switch to the builders (client/buildings/hero-detail.js).
      () => new Worker(new URL('./workers/tile-worker.js', import.meta.url),
        { type: 'module', ...(params.get('hero') === '1' && { name: 'portugal-tiles hero=1' }) }), receive,
      // A hero tile carries several million modelled triangles: allow its build far longer than a normal tile.
      // The worker announces when its modules are imported; job clocks start only then.
      { awaitReady: true, ...(params.get('hero') === '1' && { jobTimeoutMs: 45_000 }) }),
  });
  ctx.world = world;
  // Until the area around a spawn is complete, frames count the nearby tiles' draws that the program gate
  // still withholds or draws with a stand-in (frameStats.withheldNear, standInNear). Afterwards nothing is counted.
  let watchNear = false, nearDrawnAt = null, nearCompleteAt = null;
  const submitFrame = createFrameRenderer(ctx, adapter.visibleTiles,
    { watchedTiles: () => watchNear ? world.nearTileKeys() : undefined });
  const drawScene = () => drawFrame(ctx, plugins);
  let bootProgramsPending = false, warmPrograms = Boolean(services.programs);
  function renderFrame(detailed = false) {
    if (bootProgramsPending) return { draws: 0, tris: 0, passes: {}, byPrefix: {} };
    const started = profile?.mark();
    adapter.updatePropDetail(services.render?.photo?.camera ?? camera, origin, settings.quality);
    profile?.record('tile.propDetail', started);
    return submitFrame(drawScene, detailed);
  }
  const multiplayer = mock ? null : new Multiplayer({
    THREE, scene, camera, labelLayer: document.getElementById('player-labels'), name: params.get('name') ?? 'Explorer',
    getCharacters: () => services.characters, prepareMaterial: adapter.prepareMaterial,
  });
  const knownPlaces = new Map();
  let civil, civilKey, civilZone;
  let lat = START.lat, lon = START.lon;
  let fps = 0, frameStats = { draws: 0, tris: 0 }, elapsed = 0, hudAt = -Infinity;
  let frame = 0, previousFrame, lastFullFrameAt;
  // Set when the loading screen leaves before the area around the spawn is drawn complete (stats().nearDrawn,
  // the signal the loading screen waits for); cleared once it is.
  let loadingWasActive = loading.active, buildingArea = false;
  // Loading mode: only while the loading screen is up, never in the QA modes (client/engine/loading-mode.js).
  const loadingMode = () => loadingModeActive({ manual, loadingActive: loading.active });
  let debug = false, benchmarking = false;
  const stats = () => {
    const stream = world.stats();
    // nearDrawn: the tiles around the spawn are fully built by every plugin and none of their draws is withheld
    // by the program gate. nearComplete: in addition, none is drawn with a stand-in program (such as the facade
    // without glazing). Both are latched per spawn, keyed by its nearReadyMs, so that frames can stop counting.
    const startup = stream.startup;
    let nearDrawn = false, nearComplete = false;
    if (startup?.nearReady) {
      const spawn = startup.nearReadyMs, gated = Boolean(services.programs);
      nearComplete = nearCompleteAt === spawn || !gated ||
        frameStats.withheldNear === 0 && frameStats.standInNear === 0;
      nearDrawn = nearComplete || nearDrawnAt === spawn || frameStats.withheldNear === 0;
      if (nearComplete) nearCompleteAt = spawn;
      if (nearDrawn) nearDrawnAt = spawn;
    }
    // The QA modes keep their frames exactly as before: nothing is counted there.
    watchNear = !manual && Boolean(startup) && !nearComplete;
    return { fps, ...frameStats, ...stream, nearDrawn, nearComplete, pending: stream.pending + (services.programs?.pending ?? 0),
      ...(profile && { renderTimings: services.render?.timings?.() ?? null }) };
  };
  const hud = createHud({
    mock,
    selectPlace: place => { remember(place); teleport(place.lat, place.lon); },
    changeTime: setTime,
    changeDate: setDate,
  });
  const menu = createSettingsMenu({ update: updatePreference, setDate, setTime, settings, preferences, services,
    getLook: () => lookChoice });
  const map = createMap({
    mock, player, world, places: () => knownPlaces.values(),
    peers: () => multiplayer?.mapPlayers() ?? [], teleport: travel,
  });
  menu.credits(CREDITS);

  function remember(place) {
    const zone = zoneForLonLat(place.lon, place.lat);
    const [e, n] = project(zone, place.lon, place.lat);
    knownPlaces.set(`${zone}/${e}/${n}`, { ...place, e, n, zone });
  }

  for (const place of mock ? MOCK_PLACES : [START]) remember(place);
  for (const landmark of adapter.places) remember(landmark);
  if (!mock) {
    fetch('/api/places?q=&limit=20').then(response => response.ok ? response.json() : [])
      .then(records => { for (const { n: name, lat, lon } of records) if (name && Number.isFinite(lat) && Number.isFinite(lon)) remember({ name, lat, lon }); })
      .catch(() => {});
    fetch('/api/status').then(response => response.ok ? response.json() : null)
      .then(data => menu.credits(sourceCredits(data?.tiles?.sources ?? []))).catch(() => {});
  }

  function teleport(lat, lon, starting = false) {
    if (benchmarking) return false;
    if (![lat, lon].every(Number.isFinite) || Math.abs(lat) > 85 || Math.abs(lon) > 180) return false;
    const zone = zoneForLonLat(lon, lat);
    const [e, n] = project(zone, lon, lat);
    if (![e, n].every(Number.isFinite)) return false;
    if (!starting) intro = null;
    world.setZone(zone);
    player.teleport(zone, e, n);
    world.rebase(e, n, true);
    const now = performance.now();
    world.beginSpawn(e, n, now, starting ? 0 : now);
    if (starting && (intro !== null || spawn.yaw !== undefined)) player.yaw = spawn.yaw ?? -0.65;
    multiplayer?.teleport();
    buildingArea = false;
    hud.ready('Loading ground…');
    hudAt = -Infinity;
    if (civil) syncTime();
    map.schedule();
    emit('teleport', { lat, lon, zone, e, n, ...(starting && spawn.yaw !== undefined && { yaw: spawn.yaw }) });
    return true;
  }

  // Fast travel from the map. On foot is the plain teleport; flying asks the teleport service (client/engine/teleport.js,
  // published as __game.teleport) for a flight arrival above the ground, looking slightly down at the destination.
  function travel(lat, lon, arrival = 'walk') {
    const service = window.__game?.teleport;
    if (arrival !== 'fly' || typeof service !== 'function' || service === teleport) return teleport(lat, lon);
    const accepted = service(lat, lon, { mode: 'fly', h: 0, above: FLY_ARRIVAL_HEIGHT });
    if (accepted) player.pitch = -0.3;
    return accepted;
  }

  function syncTime(force = false) {
    const key = `${player.zone}/${Math.floor(settings.date.getTime() / 60_000)}`;
    if (!force && civilKey === key) return;
    civilKey = key;
    const zoneChanged = civilZone !== player.zone;
    civilZone = player.zone;
    civil = civilTime(settings.date, player.zone);
    hud.setTime(civil.hour, civil.day);
    menu.setTime(civil.day, civil.hour);
    if (force || zoneChanged) emit('timechange', { ...civil, date: new Date(settings.date), timeScale: settings.timeScale });
  }

  function editTime(day, hour) {
    clock.set(localTimeToUtc(day, hour, timeZoneFor(player.zone)));
    Object.assign(preferences, { day, hour });
    saveSettings(storage, preferences);
    syncTime(true);
  }

  function setTime(value) {
    if (!Number.isFinite(value)) return;
    editTime(civil.day, Math.min(1439, Math.max(0, Math.round(value * 60))) / 60);
  }

  function setDate(day) {
    if (validDay(day)) editTime(day, civil.hour);
  }

  function applyService(id, method, value) {
    try { return services[id]?.[method]?.(value) !== false; }
    catch (error) {
      if (!serviceWarnings.has(id)) {
        serviceWarnings.add(id);
        console.warn(`Plugin service ${id}:`, error);
      }
      return false;
    }
  }

  function setWeather(value) {
    const weather = services.weather;
    if (!weather || !value) return false;
    const method = value === 'auto' ? 'setAuto' : 'setPreset';
    if (typeof weather[method] !== 'function') return false;
    const previous = preferences.weather;
    let notified = false;
    const mark = () => { notified = true; };
    events.addEventListener('weatherchange', mark);
    const applied = applyService('weather', method, value);
    events.removeEventListener('weatherchange', mark);
    if (!applied) return false;
    if (!notified) emit('weatherchange', { preset: value, previous });
    return true;
  }

  function updatePreference(name, value) {
    if (benchmarking) return;
    const previous = preferences[name];
    if (name === 'quality') {
      if (!Object.hasOwn(QUALITY, value) || previous === value) return;
      settings.quality = value;
      world.setQuality(value);
      preferences.renderScale = QUALITY[value];
      world.cache.maxBytes = TILE_BUDGET_MB[value] * 1024 ** 2;
      if (!lookChosen) applyLook(defaultLookFor(value), false);
    } else if (name === 'look') {
      if (value !== 'auto' && !Object.hasOwn(LOOKS, value)) return;
      if (value === 'auto') {
        lookChosen = false;
        lookChoice = 'auto';
        applyLook(defaultLookFor(settings.quality), false);
        value = null;
      } else applyLook(value);
    } else if (name === 'timeScale') {
      if (!Number.isFinite(value)) return;
      settings.timeScale = Math.max(0, Math.min(600, value));
      value = settings.timeScale;
    } else if (name === 'weather') {
      if (!setWeather(value)) return;
    } else if (name === 'volume') {
      if (!Number.isFinite(value)) return;
      value = Math.max(0, Math.min(1, value));
      if (!applyService('audio', 'setVolume', value)) return;
    } else if (name === 'muted') {
      if (!applyService('audio', 'setMuted', value)) return;
    } else if (!Number.isFinite(value)) return;
    else if (name === 'renderScale') value = Math.max(MIN_SCALE, Math.min(MAX_SCALE, value));
    else if (name === 'fov') value = Math.max(45, Math.min(100, value));
    preferences[name] = value;
    saveSettings(storage, preferences);
    if (name === 'quality' || name === 'renderScale' || name === 'fov') resize();
    if (name === 'quality' || name === 'renderScale') {
      emit('qualitychange', { quality: settings.quality, previous: name === 'quality' ? previous : settings.quality,
        renderScale: preferences.renderScale });
    }
    if (name === 'timeScale') syncTime(true);
  }

  // The traffic models draw the car of the player (client/life/plugin.js).
  services.carPose = () => carPose(player, world);
  const dialogOpen = () => Boolean(document.querySelector('dialog[open]'));
  function openPanel(panel) {
    if (dialogOpen()) return;
    intro = null;
    player.keys.clear();
    panel.open();
    if (document.pointerLockElement) document.exitPointerLock();
  }
  function openSearch() {
    if (dialogOpen()) return;
    intro = null;
    player.keys.clear();
    hud.openSearch();
  }

  document.getElementById('open-settings').addEventListener('click', () => openPanel(menu));
  document.getElementById('open-map').addEventListener('click', () => openPanel(map));
  document.addEventListener('keydown', event => {
    if (event.repeat || event.defaultPrevented) return;
    if (event.code === 'Escape' && !dialogOpen() && !services.render?.photo?.active) {
      event.preventDefault();
      openPanel(menu);
    } else if (event.code === 'KeyM' && !event.ctrlKey && !event.altKey && !event.metaKey) {
      if (map.dialog.open) { if (!event.target?.matches?.('input, select, textarea')) map.dialog.close(); }
      else if (!dialogOpen() && !event.target?.matches?.('input, select, textarea')) openPanel(map);
    }
  });
  let locked = false;
  document.addEventListener('pointerlockchange', () => {
    const released = locked && document.pointerLockElement !== renderer.domElement;
    locked = document.pointerLockElement === renderer.domElement;
    if (locked) intro = null;
    if (released && document.hasFocus() && !dialogOpen() && !services.render?.photo?.active) openPanel(menu);
  });
  bindPlayerInput(player, renderer.domElement, {
    openSearch,
    isSearching: () => dialogOpen() || benchmarking || services.render?.photo?.active,
    toggleDebug: () => {
      debug = !debug;
      hud.showDebug(debug);
      world.debug(debug);
      hudAt = -Infinity;
    },
  });

  function resize() {
    camera.fov = preferences.fov;
    camera.aspect = viewport.clientWidth / Math.max(1, viewport.clientHeight);
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75) * preferences.renderScale);
    renderer.shadowMap.enabled = settings.quality !== 'low';
    renderer.setSize(viewport.clientWidth, viewport.clientHeight, false);
    map.schedule();
  }
  window.addEventListener('resize', resize);
  resize();
  const [startE, startN] = project(0, spawn.lon, spawn.lat);
  player.teleport(0, startE, startN);
  world.rebase(startE, startN, true);
  camera.position.set(...origin.local(startE, startN, player.eye));
  syncTime();
  document.getElementById('boot-state').textContent = 'Loading world modules…';
  // Debug: ?plugins=-render,-sky drops plugins; ?plugins=render,sky keeps only those.
  const pluginParam = params.get('plugins');
  const pluginIds = !pluginParam ? undefined : pluginParam.split(',').some(id => id.startsWith('-'))
    ? PLUGIN_IDS.filter(id => !pluginParam.split(',').includes(`-${id}`))
    : PLUGIN_IDS.filter(id => pluginParam.split(',').includes(id));
  plugins = await loadPlugins(ctx, pluginIds ? { ids: pluginIds } : undefined);
  const lookParam = params.get('look');
  if (lookParam) {
    try { applyLook(lookParam); } catch (error) { console.warn(error); }
  }
  // Priority: URL ?look= (not saved) > saved choice > per-quality default.
  if (!lookChosen && preferences.look) {
    try { applyLook(preferences.look); } catch (error) { console.warn(error); }
  }
  if (!lookChosen) applyLook(defaultLookFor(settings.quality), false);
  adapter.syncPlugins();
  if (preferences.weather) setWeather(preferences.weather);
  applyService('audio', 'setVolume', preferences.volume);
  applyService('audio', 'setMuted', preferences.muted);
  syncTime(true);
  teleport(spawn.lat, spawn.lon, true);
  bootProgramsPending = warmPrograms && Boolean(services.render?.hdr);
  loading.enter(bootProgramsPending ? 'shaders' : 'map');

  function changeFlightZone(lat, lon) {
    const zone = zoneForLonLat(lon, lat);
    if (player.mode !== 'fly' || zone === player.zone ||
        zoneForLonLat(lon - 0.001, lat) !== zoneForLonLat(lon + 0.001, lat)) return;
    const [e, n] = project(zone, lon, lat);
    const [nextE, nextN] = project(zone, ...unproject(player.zone,
      player.e - Math.sin(player.yaw) * 10, player.n + Math.cos(player.yaw) * 10));
    player.yaw = Math.atan2(e - nextE, nextN - n);
    Object.assign(player, { zone, e, n });
    world.setZone(zone);
    world.rebase(e, n, true);
    multiplayer?.teleport();
    syncTime();
    emit('teleport', { lat, lon, zone, e, n });
  }

  // Look = post-processing grade (render service) + world lighting (sky: IBL, fill, fog). Resolve first so a bad
  // name throws before either half is touched. A fallback sky created later picks up the stored look.
  // An explicit look (URL ?look= or __game.setLook) pins it; the per-quality default passes chosen=false.
  function applyLook(nameOrObject, chosen = true) {
    const look = resolveLook(nameOrObject);
    if (chosen) {
      lookChosen = true;
      lookChoice = typeof nameOrObject === 'string' ? nameOrObject : '';
    }
    const result = services.render?.setLook(look);
    currentLook = look;
    sky?.setLook(look, renderer);
    services.sky?.setLook?.(look, renderer);
    return result;
  }

  function updateFallbackSky() {
    if (!sky) {
      sky = createSky(THREE, scene, uniforms);
      if (currentLook) sky.setLook(currentLook, renderer);
    }
    const view = services.render?.photo?.camera ?? camera;
    view.updateMatrixWorld();
    const [e, n] = tileAnchor(player, origin, services.render?.photo);
    const [skyLon, skyLat] = view === camera ? [lon, lat] : unproject(player.zone, e, n);
    sky.update(view, player, skyLat, skyLon, settings.date.getTime(), settings.quality !== 'low');
  }

  function placeCamera(dt) {
    camera.position.set(player.e - origin.e, player.h + player.eye, origin.n - player.n);
    camera.rotation.set(player.pitch, player.yaw, 0);
    placeChaseCamera(camera, player, world, (e, n, h) => origin.local(e, n, h), dt);
    if (intro !== null) {
      const t = 1 - intro / 3;
      const offset = t * t * (3 - 2 * t);
      camera.position.x -= 27 * offset;
      camera.position.y += 42 * offset;
      camera.position.z += 45 * offset;
      camera.rotation.x -= 0.4 * offset;
    }
    camera.updateMatrixWorld();
  }

  function streamWorld() {
    const photo = services.render?.photo;
    const streamTime = performance.now();
    const { budgetMs, limit } = admissionBudget({ manual, loading: loadingMode() });
    if (photo?.active) {
      const [e, n] = tileAnchor(player, origin, photo);
      world.update(e, n, civil.hour, streamTime, budgetMs, limit);
    } else world.update(player.e, player.n, civil.hour, streamTime, budgetMs, limit);
  }

  // `playerDt` is the real time of the frame: a slow frame must not slow the player down.
  function simulate(dt, now = 0, playerDt = dt) {
    elapsed += dt;
    clock.advance(dt);
    syncTime();
    const photo = services.render?.photo;
    const worldStarted = profile?.mark();
    streamWorld();
    profile?.record('world.update', worldStarted);
    const movementStarted = profile?.mark();
    if (player.keys.size || player.mode !== 'walk') intro = null;
    if (!photo?.active) player.update(dialogOpen() ? 0 : playerDt, world);
    [lon, lat] = unproject(player.zone, player.e, player.n);
    changeFlightZone(lat, lon);
    world.rebase(player.e, player.n);
    uniforms.uTime.value = elapsed;
    // The intro camera move waits for the reveal so that it is seen.
    if (intro !== null && !player.spawning && !loadingMode()) {
      intro += dt;
      if (intro >= 3) intro = null;
    }
    placeCamera(playerDt);
    if (!manual) multiplayer?.tick(now, player, origin);
    profile?.record('playerAndCamera', movementStarted);
    const hasSky = plugins.has('sky');
    if (!hasSky) updateFallbackSky();
    plugins.update(dt);
    if (hasSky && !plugins.has('sky')) updateFallbackSky();
    adapter.syncPlugins();
    if (warmPrograms) {
      warmPrograms = false;
      // The first normal update publishes Sky's environment and lighting.
      adapter.warmPrograms();
      services.programs.prepareWorld(scene);
      const post = services.render?.warmPrograms();
      if (post) post.finally(() => { bootProgramsPending = false; });
      else bootProgramsPending = false;
    }
  }

  function draw() {
    const labelsStarted = profile?.mark();
    multiplayer?.projectLabels();
    profile?.record('hud.labels', labelsStarted);
    frameStats = renderFrame(debug);
    if (elapsed - hudAt < 0.15) return;
    const started = profile?.mark();
    hudAt = elapsed;
    const metrics = stats();
    let { name, distance } = world.nearestPlace(player.e, player.n, 20_000);
    for (const place of knownPlaces.values()) {
      if (place.zone !== player.zone) continue;
      const meters = Math.hypot(player.e - place.e, player.n - place.n);
      if (meters < distance) {
        distance = meters;
        name = place.name;
      }
    }
    hud.update({ lat, lon, name, player, metrics });
    if (loadingWasActive && !loading.active) {
      loadingWasActive = false;
      buildingArea = Boolean(metrics.startup) && !metrics.nearDrawn;
    }
    if (buildingArea && (metrics.nearDrawn || !metrics.startup)) buildingArea = false;
    hud.ready(player.spawning ? (metrics.pending ? 'Loading ground…' : 'No dry ground here · F to change mode')
      : buildingArea ? 'Building this area…' : '');
    if (loading.active) {
      loading.update({ programsPending: bootProgramsPending, programs: services.programs?.pending,
        startup: metrics.startup && { ...metrics.startup, nearReady: metrics.nearDrawn } });
    }
    map.schedule();
    profile?.record('hud.update', started);
  }

  function loop(now) {
    if (manual) return;
    const wallDt = previousFrame === undefined ? 1 / 60 : (now - previousFrame) / 1_000;
    previousFrame = now;
    if (wallDt > 0) fps = fps ? fps + (1 / wallDt - fps) * 0.08 : 1 / wallDt;
    const loadingNow = loadingMode();
    if (!fullFrameDue({ loading: loadingNow, now, lastFullFrameAt })) {
      // Hidden behind the loading screen: spend this frame on the world only.
      streamWorld();
      frame = requestAnimationFrame(loop);
      return;
    }
    lastFullFrameAt = now;
    // Feed the loading screen on every full frame instead of the HUD's game-time cadence.
    if (loadingNow) hudAt = -Infinity;
    profile?.begin(now);
    const started = performance.now();
    try {
      simulate(Math.min(0.06, wallDt), now, Math.min(0.25, wallDt));
      draw();
    } finally { profile?.end(); }
    if (!loadingNow && !dialogOpen() && !services.render?.photo?.active) {
      governor.sample(wallDt * 1000, performance.now() - started);
    }
    frame = requestAnimationFrame(loop);
  }

  function step(n = 1, dt = 1 / 60) {
    if (benchmarking) throw new Error('The benchmark is running.');
    if (!Number.isInteger(n) || n < 0 || !Number.isFinite(dt) || dt < 0 || dt > 1) throw new RangeError('Invalid simulation step');
    manual = true;
    governor.reset();
    intro = null;
    cancelAnimationFrame(frame);
    profile?.begin(performance.now());
    try {
      for (let i = 0; i < n; i++) simulate(dt);
      if (n === 0) {
        placeCamera();
        if (!plugins.has('sky')) updateFallbackSky();
      }
      fps = dt > 0 ? 1 / dt : 0;
      hudAt = -Infinity;
      draw();
    } finally { profile?.end(); }
  }

  async function bench(path, { framesPerLeg = 60 } = {}) {
    if (benchmarking) throw new Error('The benchmark is already running.');
    const poses = sampleBenchPath(path, framesPerLeg);
    const saved = { player: { ...player, keys: new Set(player.keys) }, manual, elapsed, intro, date: settings.date.getTime() };
    const photo = services.render?.photo;
    const photoCamera = photo?.active ? photo.camera.clone() : null;
    photo?.setActive(false);
    const dt = 1 / 60;
    const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));
    const samples = [], timeouts = [];
    manual = benchmarking = true;
    governor.reset();
    intro = null;
    cancelAnimationFrame(frame);
    player.keys.clear();
    world.setZone(poses[0].zone);
    world.rebase(poses[0].e, poses[0].n, true);
    world.debug(false);
    clock.set(localTimeToUtc('2026-06-21', 15, timeZoneFor(poses[0].zone)));
    services.render?.resetHistory?.();
    const streamDeadline = performance.now() + 45_000;
    try {
      for (const [index, pose] of poses.entries()) {
        Object.assign(player, pose, { mode: 'fly', speed: 0, driveSpeed: 0, spawning: false });
        [lon, lat] = unproject(player.zone, player.e, player.n);
        syncTime();
        world.rebase(pose.e, pose.n);
        let tick = await nextFrame();
        const deadline = Math.min(tick + 10_000, streamDeadline);
        do {
          world.update(pose.e, pose.n, civil.hour, performance.now());
          if (world.streamReady) break;
          tick = await nextFrame();
        } while (tick < deadline);
        if (!world.streamReady) timeouts.push(index);
        placeCamera();
        if (!plugins.has('sky')) updateFallbackSky();
        if (index === 0) {
          uniforms.uTime.value = 0;
          plugins.update(0);
          for (let warmup = 0; warmup < 4; warmup++) {
            renderFrame();
            tick = await nextFrame();
          }
        }
        const started = performance.now();
        uniforms.uTime.value = index * dt;
        plugins.update(dt);
        const metrics = renderFrame();
        const cpuMs = performance.now() - started;
        const frameMs = await nextFrame() - tick;
        samples.push({ frame: index, cpuMs, frameMs, ...metrics });
      }
      return {
        quality: settings.quality, frames: samples.length, streamingTimeouts: timeouts,
        width: renderer.domElement.width, height: renderer.domElement.height,
        cpuMs: timingSummary(samples.map(sample => sample.cpuMs)),
        frameMs: timingSummary(samples.map(sample => sample.frameMs)),
        draws: timingSummary(samples.map(sample => sample.draws)),
        tris: timingSummary(samples.map(sample => sample.tris)),
        samples,
      };
    } finally {
      Object.assign(player, saved.player);
      ({ elapsed, intro, manual } = saved);
      clock.set(saved.date);
      world.setZone(player.zone);
      world.rebase(player.e, player.n, true);
      [lon, lat] = unproject(player.zone, player.e, player.n);
      syncTime(true);
      world.debug(debug);
      placeCamera();
      if (photoCamera && photo?.setActive(true)) {
        photo.camera.position.copy(photoCamera.position);
        photo.camera.quaternion.copy(photoCamera.quaternion);
      }
      services.render?.resetHistory?.();
      benchmarking = false;
      previousFrame = undefined;
      if (!manual) frame = requestAnimationFrame(loop);
      else { simulate(0); draw(); }
    }
  }

  window.__game = {
    governor,
    world, scene, camera, player, teleport, setTime, step, stats, bench,
    setLook: applyLook,
    ...(profile && { profile: { start: profile.start, stop: profile.stop } }),
    get plugins() { return plugins.plugins; },
    selftest: () => plugins.selftest(),
  };
  const shaderErrors = [];
  if (testPreview) renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
    shaderErrors.push([gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(fragment)].join('\n'));
  };
  if (manual) step();
  else frame = requestAnimationFrame(loop);
  window.addEventListener('pagehide', event => {
    if (event.persisted) return;
    cancelAnimationFrame(frame);
    map.close();
    world.close();
    multiplayer?.close();
    const compiling = services.programs?.close();
    plugins.dispose();
    sky?.dispose();
    if (compiling) compiling.finally(() => renderer.dispose());
    else renderer.dispose();
  });
  if (testPreview) {
    const deadline = performance.now() + 8_000;
    for (let i = 0; i < 12 || !world.stats().startup?.firstVisibleL0Ms && performance.now() < deadline; i++) {
      await new Promise(resolve => setTimeout(resolve, 40));
      step();
    }
    const result = await plugins.selftest();
    const spawn = world.stats().startup;
    if (!result.ok || shaderErrors.length || spawn?.firstVisibleL0Ms == null) {
      console.error('SELFTEST FAILED', { ...result, spawn }, shaderErrors);
    }
    else console.info('SELFTEST OK', result);
  }
}

main().catch(error => {
  const message = 'The world could not start. Check the browser console for details.';
  document.getElementById('boot-state').textContent = message;
  loading.fail(message);
  console.error('Portugal 1:1:', error);
});
