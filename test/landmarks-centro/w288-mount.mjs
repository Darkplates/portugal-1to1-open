import { HEADLESS_THREE } from '../landmarks/headless-three.js';

const withEvents = Base => class extends Base {
  listeners = new Map();
  addEventListener(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(listener);
  }
  removeEventListener(type, listener) { this.listeners.get(type)?.delete(listener); }
  dispatch(type) { for (const listener of this.listeners.get(type) ?? []) listener(); }
};

export const MOUNT_THREE = { ...HEADLESS_THREE, Group: withEvents(HEADLESS_THREE.Group), LOD: withEvents(HEADLESS_THREE.LOD) };

// Reproduce the engine adding the model after the ground meshes are attached.
export function mountOnTerrain(root, key, terrain) {
  const tile = new MOUNT_THREE.Group();
  tile.userData = { tileKey: key, tileLevel: 0 };
  tile.add({
    userData: { meshKey: terrain.key },
    geometry: {
      attributes: { position: { array: terrain.positions } },
      index: { array: terrain.indices },
    },
  });
  tile.add(root);
  root.dispatch('added');
  return () => {
    tile.remove(root);
    root.dispatch('removed');
  };
}
