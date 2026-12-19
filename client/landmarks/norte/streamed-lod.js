// The engine snapshots tile resources immediately after mounting. Later
// levels inherit the same materials and release their geometry with the tile.
const stopStreaming = new WeakMap();

export function stopStreamedLandmark(object) {
  stopStreaming.get(object)?.();
}

export function streamedLandmarkLOD(ctx, name, distances, makeLevel, measure) {
  const { THREE, camera, origin, e, n, groundZ } = ctx;
  const root = new THREE.LOD();
  root.name = name;
  const distance = (measure ?? Math.hypot)(camera.position.x - (e - origin.e), camera.position.y - groundZ,
    camera.position.z - (origin.n - n)) / (camera.zoom ?? 1);
  const initial = distance >= distances[1] ? 2 : distance >= distances[0] ? 1 : 0;
  const built = new Set();
  const lateGeometries = new Set(), lateInstances = new Set();
  let resource;
  let closed = false, firstUpdate = true;
  const stop = () => {
    closed = true;
    resource?.removeEventListener('dispose', evict);
    stopStreaming.delete(root);
  };
  const evict = () => {
    stop();
    for (const mesh of lateInstances) mesh.dispose();
    for (const geometry of lateGeometries) geometry.dispose();
  };
  const ensure = (tier, late) => {
    if (built.has(tier)) return;
    const level = makeLevel(tier);
    level.traverse(child => {
      if (!child.isMesh) return;
      if (!late && !resource && child.geometry.addEventListener) resource = child.geometry;
      if (!late) return;
      child.userData.meshKey = 'landmark';
      child.castShadow = child.receiveShadow = true;
      lateGeometries.add(child.geometry);
      if (child.isInstancedMesh) lateInstances.add(child);
    });
    const slot = root.levels[tier].object;
    slot.add(level);
    if (late) {
      slot.updateMatrixWorld(true);
      ctx.services?.render?.prepareTile?.(level);
    }
    built.add(tier);
  };
  for (const [tier, threshold] of [0, ...distances].entries()) {
    const slot = new THREE.Group();
    slot.name = ['Near', 'Middle', 'Far'][tier];
    slot.visible = tier === initial;
    root.addLevel(slot, threshold, tier === 0 ? 0 : .10);
  }
  ensure(initial, false);
  resource?.addEventListener('dispose', evict);
  stopStreaming.set(root, stop);
  if (measure) {
    let active = initial;
    root.getCurrentLevel = () => active;
    root.update = function (camera) {
      if (closed) return;
      const eye = camera.matrixWorld.elements, anchor = this.matrixWorld.elements;
      const range = measure(eye[12] - anchor[12], eye[13] - anchor[13], eye[14] - anchor[14]) / (camera.zoom ?? 1);
      active = 0;
      for (let tier = 1; tier < this.levels.length; tier++) {
        const { object, distance, hysteresis } = this.levels[tier];
        if (range < distance * (object.visible ? 1 - hysteresis : 1)) break;
        active = tier;
      }
      this.levels.forEach(({ object }, tier) => { object.visible = tier === active; });
      ensure(active, true);
    };
    return root;
  }
  const update = root.update;
  root.update = function (camera) {
    if (closed) return;
    if (firstUpdate) {
      root.levels[initial].object.visible = false;
      root.levels[0].object.visible = true;
      firstUpdate = false;
    }
    update.call(this, camera);
    ensure(root.getCurrentLevel(), true);
  };
  return root;
}
