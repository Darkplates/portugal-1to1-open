import { appearanceForPlayer, decodeAppearance, encodeAppearance, normalizeAppearance, seededAppearance } from './appearance.js';
import { mountCreator } from './creator.js';
import { createEncounters } from './encounters.js';
import { buildHumanoid } from './geometry.js';
import { createGroundProbe } from './ground.js';
import { createHeroCast } from './heroes.js';
import { Character, createCharacterMaterial } from './model.js';
import { createSceneProps } from './scene-props.js';
import { ShoppingCrowd } from './shopping-crowd.js';

const STORAGE_KEY = 'portugal.characters.appearance';
const buildBudget = { low: 3, medium: 5, high: 7, ultra: 10 };
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const angle = radians => Math.atan2(Math.sin(radians), Math.cos(radians));
const safe = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;

function storedAppearance() {
  try { return decodeAppearance(globalThis.localStorage?.getItem(STORAGE_KEY)) ?? seededAppearance(); }
  catch { return seededAppearance(); }
}

export function cameraClearance(world, player, targetY, offsetX, offsetY, offsetZ) {
  if (![targetY, offsetX, offsetY, offsetZ, player.e, player.n].every(Number.isFinite)) return 0;
  const steps = Math.max(1, Math.ceil(Math.hypot(offsetX, offsetY, offsetZ) / 0.16));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const e = player.e + offsetX * t, n = player.n - offsetZ * t, y = targetY + offsetY * t;
    const ground = world?.sampleGround?.(e, n);
    if ((Number.isFinite(ground) && y - ground < 0.17) ||
      world?.collideCircle?.(e, n, 0.19, y - 0.16, y + 0.16)?.hit) return (i - 1) / steps;
  }
  return 1;
}

function createDialog(ctx, service, appearance) {
  const doc = ctx.renderer?.domElement?.ownerDocument ?? globalThis.document;
  if (!doc?.body) return null;
  const dialog = doc.createElement('dialog');
  const header = doc.createElement('header');
  const heading = doc.createElement('h2');
  const close = doc.createElement('button');
  const stylesheet = doc.createElement('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.href = new URL('./creator.css', import.meta.url);
  dialog.className = 'character-creator-dialog';
  dialog.setAttribute('aria-labelledby', 'character-creator-heading');
  heading.id = 'character-creator-heading';
  heading.textContent = 'Your character';
  Object.assign(close, { type: 'button', textContent: 'Done' });
  close.addEventListener('click', () => dialog.close());
  header.append(heading, close);
  dialog.append(header);
  const controls = mountCreator(dialog, appearance, service.setAppearance);
  doc.head.append(stylesheet);
  doc.body.append(dialog);
  return {
    setAppearance: controls.setAppearance,
    open() {
      if (dialog.open || typeof dialog.showModal !== 'function') return;
      ctx.player.keys?.clear();
      if (doc.pointerLockElement) doc.exitPointerLock?.();
      dialog.showModal();
    },
    isOpen: () => dialog.open,
    dispose() { controls.dispose(); dialog.remove(); stylesheet.remove(); },
    document: doc,
  };
}

export function createCharactersService(ctx) {
  const shopping = new ShoppingCrowd(ctx);
  const { THREE, scene, camera, world, player, origin } = ctx;
  const material = createCharacterMaterial(THREE);
  const patchSky = ctx.services?.sky?.patchMaterial;
  if (patchSky) patchSky(material);
  ctx.services?.render?.registerMaterial?.(material);
  const probe = createGroundProbe(ctx);
  let appearance = storedAppearance();
  let appearanceCode = encodeAppearance(appearance);
  let thirdPerson = false, disposed = false, dialog, meshBuilds = 0, farBuilds = 0;
  const local = new Character(THREE, appearance, material);
  const actors = new Set();
  const heroes = createHeroCast(world, player, appearance => makeActor(appearance));
  const encounters = createEncounters(ctx, appearance => makeActor(appearance),
    (role, seats, seed) => createSceneProps(THREE, material, scene, role, seats, seed),
    (appearance, seed, mode) => shopping.createGuest(appearance, seed, mode));
  const position = new THREE.Vector3();
  function allowBuild(lod) {
    if (lod === 'far') {
      if (farBuilds === 0) return false;
      farBuilds--;
    } else {
      if (meshBuilds === 0) return false;
      meshBuilds--;
    }
    return true;
  }
  local.object.visible = false;
  scene.add(local.object);

  function makeActor(initial, playerId) {
    if (disposed) throw new Error('Characters service has been disposed');
    let remoteCode = typeof initial === 'string' ? initial : undefined;
    const actor = new Character(THREE, playerId === undefined
      ? decodeAppearance(initial) ?? normalizeAppearance(initial)
      : appearanceForPlayer(playerId, remoteCode), material);
    const record = { actor, pose: null, previous: null, yaw: null };
    actor.object.visible = false;
    scene.add(actor.object);
    actors.add(record);
    return {
      object: actor.object,
      get height() { return actor.height; },
      get renderCost() { return actor.renderCost; },
      setPose(pose) { record.pose = pose && [pose.e, pose.n, pose.h, pose.yaw].every(Number.isFinite) ? { ...pose } : null; },
      setAppearance(value) {
        if (playerId !== undefined) {
          if (remoteCode === value) return false;
          remoteCode = value;
          return actor.setAppearance(appearanceForPlayer(playerId, value));
        }
        return actor.setAppearance(decodeAppearance(value) ?? value);
      },
      emote(name) { return actor.emote(name); },
      dispose() { actors.delete(record); actor.dispose(); },
    };
  }

  function animate(record, dt, isLocal = false) {
    const { pose, actor } = record;
    actor.object.visible = Boolean(pose && pose.zone === player.zone);
    if (!actor.object.visible) {
      record.previous = null;
      record.yaw = null;
      return;
    }
    const { e, n, h, mode } = pose;
    const old = record.previous;
    const comparable = dt > 0 && old?.zone === pose.zone && old.mode === mode && Math.hypot(e - old.e, n - old.n, h - old.h) < 12;
    const speed = comparable ? Math.hypot(e - old.e, n - old.n) / dt : 0;
    const verticalSpeed = comparable ? (h - old.h) / dt : 0;
    const moving = mode === 'walk' && speed > 0.36;
    const physicalYaw = moving ? Math.atan2(old.e - e, n - old.n) : pose.yaw;
    const previousYaw = record.yaw ?? physicalYaw;
    record.yaw = comparable ? angle(previousYaw + angle(physicalYaw - previousYaw) * (1 - Math.exp(-dt * 13))) : physicalYaw;
    record.previous = { e, n, h, zone: pose.zone, mode };
    const turn = comparable ? angle(record.yaw - previousYaw) / dt : 0;
    const lookYaw = angle(pose.yaw - record.yaw);
    const clearance = pose.grounded === undefined ? world?.sampleGround?.(e, n) : undefined;
    const flying = mode === 'fly';
    const grounded = pose.grounded ?? (!flying && (!Number.isFinite(clearance) || h - clearance < 0.29));
    const adjustedH = mode === 'drive' ? h + 0.22 : flying ? h - 0.80 : h;
    actor.object.position.set(...origin.local(e, n, adjustedH));
    actor.object.rotation.y = record.yaw;
    const distance = isLocal ? 0 : position.copy(actor.object.position).distanceTo(camera.position);
    actor.update(dt, {
      speed: mode === 'walk' ? safe(pose.speed, speed) : 0, turn,
      verticalSpeed: safe(pose.verticalSpeed, verticalSpeed), grounded,
      sit: pose.sit ?? mode === 'drive', look: [-Math.sin(lookYaw), Math.tan(clamp(safe(pose.pitch), -1.2, 1.2)), -Math.cos(lookYaw)],
      activity: pose.activity, activityTime: pose.activityTime, activitySeed: pose.activitySeed,
    }, { quality: ctx.settings?.quality, distance, camera: camera.position, probe: probe.sample,
      allowBuild: isLocal ? undefined : allowBuild });
  }

  const own = { actor: local, pose: null, previous: null, yaw: null };
  const service = {
    local,
    get appearanceCode() { return appearanceCode; },
    get thirdPerson() { return thirdPerson; },
    setAppearance(value) {
      const decoded = typeof value === 'string' ? decodeAppearance(value) : normalizeAppearance(value);
      if (!decoded || disposed) return false;
      appearance = decoded;
      appearanceCode = encodeAppearance(decoded);
      local.setAppearance(decoded);
      dialog?.setAppearance(decoded);
      try { globalThis.localStorage?.setItem(STORAGE_KEY, appearanceCode); } catch { /* Storage is optional. */ }
      return true;
    },
    setThirdPerson(enabled) { thirdPerson = Boolean(enabled) && !disposed; return thirdPerson; },
    openCreator() { dialog?.open(); },
    createRemote(id, code) { return makeActor(code, id); },
    createNpc(value) { return makeActor(value); },
    appearanceAt(seed, position) { return encounters.appearanceAt(seed, position); },
    populationStats() { return encounters.stats(); },
    shoppingStats() { return shopping.stats(); },
    addTile(key, payload) { probe.add(key, payload); encounters.addTile(key, payload); shopping.add(key, payload); },
    removeTile(key) { probe.remove(key); encounters.removeTile(key); shopping.remove(key); },
    placeCamera() {
      if ((!thirdPerson && !dialog?.isOpen()) || player.spawning) return false;
      // The car has its own camera (engine/chase-camera.js).
      if (player.mode === 'drive' && !dialog?.isOpen()) return false;
      const yaw = player.yaw, pitch = safe(player.pitch);
      const base = player.h + (player.mode === 'fly' ? 0.66 : local.height * (player.mode === 'drive' ? 0.68 : 0.79));
      const horizontal = 3.8 * Math.cos(pitch);
      const x = Math.sin(yaw) * horizontal, z = Math.cos(yaw) * horizontal;
      const y = 0.74 - Math.sin(pitch) * 2.8;
      const reach = cameraClearance(world, player, base, x, y, z);
      if (reach <= 0.22) return false;
      camera.position.set(...origin.local(player.e + x * reach, player.n - z * reach, base + y * reach));
      const aim = 6.5 * Math.cos(pitch);
      camera.lookAt(...origin.local(player.e - Math.sin(yaw) * aim, player.n + Math.cos(yaw) * aim,
        base + Math.sin(pitch) * 6.5));
      camera.updateMatrixWorld();
      return true;
    },
    update(dt) {
      if (disposed) return;
      const wetness = safe(ctx.uniforms?.uWetness?.value);
      if (!patchSky) material.roughness = 0.86 - clamp(wetness, 0, 1) * 0.29;
      meshBuilds = buildBudget[ctx.settings?.quality] ?? buildBudget.high;
      farBuilds = Math.max(2, Math.floor(meshBuilds / 2));
      heroes.update(dt);
      encounters.update(dt);
      shopping.update(dt);
      own.pose = service.placeCamera() ? player : null;
      animate(own, dt, true);
      for (const record of actors) animate(record, dt);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      dialog?.document.removeEventListener('keydown', onKey);
      dialog?.dispose();
      local.dispose();
      heroes.dispose();
      encounters.dispose();
      shopping.dispose();
      for (const { actor } of actors) actor.dispose();
      actors.clear();
      probe.clear();
      material.dispose();
    },
  };

  function onKey(event) {
    if (event.defaultPrevented || event.repeat || event.ctrlKey || event.altKey || event.metaKey ||
      dialog?.isOpen() || dialog?.document.querySelector('dialog[open]') ||
      event.target?.matches?.('input, select, textarea, [contenteditable=true]')) return;
    if (event.code === 'KeyV' && player.mode === 'drive') player.chase = !player.chase;
    else if (event.code === 'KeyV') service.setThirdPerson(!thirdPerson);
    else if (event.code === 'KeyB') service.openCreator();
    else if (event.code === 'KeyG' || event.code === 'KeyH') local.emote(event.code === 'KeyG' ? 'wave' : 'point');
    else return;
    event.preventDefault();
  }

  dialog = createDialog(ctx, service, appearance);
  dialog?.document.addEventListener('keydown', onKey);
  return service;
}

let service, services;
export default {
  id: 'characters',
  order: 55,
  init(ctx) {
    service = createCharactersService(ctx);
    services = ctx.services;
    services.characters = service;
  },
  onTileAdded(key, group, payload) { service.addTile(key, payload); },
  onTileRemoved(key) { service.removeTile(key); },
  update(dt) { service.update(dt); },
  selftest() {
    const appearance = seededAppearance(25, 6);
    const near = buildHumanoid(appearance), mid = buildHumanoid(appearance, 'mid');
    if (!decodeAppearance(encodeAppearance(appearance)) || near.indices.length > 24000 || mid.indices.length >= near.indices.length) {
      throw new Error('Character appearance or LOD invariant failed');
    }
    return { nearTriangles: near.indices.length / 3, midTriangles: mid.indices.length / 3 };
  },
  dispose() {
    service?.dispose();
    if (services && services.characters === service) delete services.characters;
    service = undefined;
    services = undefined;
  },
};
