import { disposeLandmark } from '../models.js';

const cleanup = new WeakMap();
const pending = new Set();
let callback;

function schedule(state) {
  pending.add(state);
  if (callback !== undefined) return;
  callback = globalThis.requestIdleCallback(deadline => {
    callback = undefined;
    const next = pending.values().next().value;
    if (!next) return;
    pending.delete(next);
    if (deadline.didTimeout || deadline.timeRemaining() >= 5) next.prepare();
    else pending.add(next);
    if (pending.size) schedule(pending.values().next().value);
  }, { timeout: 500 });
}

export function stopIslandDetail(root) {
  cleanup.get(root)?.();
}

/** Mount the compact tier, then prepare the camera's tier outside tile mounting. */
export function streamIslandDetail(ctx, entry, distances, makeTier, bootstrap = false) {
  const { THREE } = ctx;
  const root = new THREE.LOD();
  root.name = entry.name;
  root.userData.landmark = entry.id;
  root.autoUpdate = true;
  const active = new Map(), slots = [];
  let closed = false, target = -1, showing = 2, seat;
  for (const [tier, distance] of [0, ...distances].entries()) {
    const slot = new THREE.Group();
    slot.visible = tier === 2;
    slots.push(slot);
    root.addLevel(slot, distance, tier ? .1 : 0);
  }
  const state = {
    prepare() {
      if (closed || active.has(target)) return;
      const tier = target, detail = makeTier(tier);
      if (seat) detail.userData.seatFumaroles?.(seat);
      const materials = new Set();
      detail.traverse(mesh => {
        if (!mesh.isMesh) return;
        mesh.userData.meshKey = 'landmark';
        if (materials.has(mesh.material)) return;
        materials.add(mesh.material);
        if (mesh.material.isMeshStandardMaterial) ctx.services?.sky?.patchMaterial?.(mesh.material);
      });
      if (tier === 2) first.visible = false;
      slots[tier].add(detail);
      slots[tier].updateMatrixWorld(true);
      ctx.services?.render?.prepareTile?.(slots[tier]);
      active.set(tier, detail);
    },
  };
  const first = makeTier(2, bootstrap);
  if (!bootstrap) active.set(2, first);
  slots[2].add(first);
  if (first.userData.seatFumaroles) root.userData.seatFumaroles = sample => {
    seat = sample;
    for (const tier of active.values()) tier.userData.seatFumaroles(sample);
  };
  root.update = camera => {
    if (closed) return;
    const eye = camera.matrixWorld.elements, at = root.matrixWorld.elements;
    const distance = Math.hypot(eye[12] - at[12], eye[13] - at[13], eye[14] - at[14]) / (camera.zoom ?? 1);
    const middle = distances[0] * (target === 1 ? .9 : 1);
    const far = distances[1] * (target === 2 ? .9 : 1);
    target = distance >= far ? 2 : distance >= middle ? 1 : 0;
    if (!active.has(target)) {
      schedule(state);
      return;
    }
    if (showing === target) return;
    slots[showing].visible = false;
    slots[target].visible = true;
    showing = target;
  };
  root.getCurrentLevel = () => showing;

  let sentinel;
  first.traverse(mesh => { if (!sentinel && mesh.geometry?.addEventListener) sentinel = mesh.geometry; });
  const close = () => {
    closed = true;
    pending.delete(state);
    if (!pending.size && callback !== undefined) {
      globalThis.cancelIdleCallback(callback);
      callback = undefined;
    }
    sentinel?.removeEventListener('dispose', evict);
    cleanup.delete(root);
  };
  function evict() {
    close();
    for (const object of active.values()) if (object !== first) disposeLandmark(object);
  }
  sentinel?.addEventListener('dispose', evict);
  cleanup.set(root, close);
  return root;
}
