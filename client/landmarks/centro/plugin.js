import { LANDMARKS } from './registry.js';
import { fitDamNormals } from './dam-normals.js';
import { damForTile, damSurfaceKind, damWaterIndices, fitDamSurface } from './dam-sites.js';

export { LANDMARKS };

const editedTiles = new Map();
let THREE;

function restoreTile(key) {
  for (const restore of editedTiles.get(key) ?? []) restore();
  editedTiles.delete(key);
}

// W26 places and disposes index.js landmark models as part of the L0 tile lifecycle.
export default {
  id: 'landmarks-centro',
  order: 70,
  init(ctx) { THREE = ctx.THREE; },
  onTileAdded(key, group, payload) {
    const dam = damForTile(payload);
    if (!THREE || !dam) return;
    restoreTile(key);
    const edits = [];
    for (const mesh of group.children) {
      const { geometry } = mesh;
      const kind = damSurfaceKind(mesh.userData.meshKey);
      if (!kind || !geometry) continue;
      const position = geometry.getAttribute('position');
      const normal = geometry.getAttribute('normal');
      const index = geometry.index;
      if (!position || !normal || !index?.array) continue;
      if (kind === 'water') {
        const indices = damWaterIndices(dam, payload, position.array, index.array);
        if (indices !== index.array) {
          const adjusted = new THREE.BufferAttribute(indices, 1);
          geometry.setIndex(adjusted);
          edits.push(() => { if (geometry.index === adjusted) geometry.setIndex(index); });
        }
      }
      const positions = fitDamSurface(dam, payload, position.array, kind);
      if (positions === position.array) continue;
      const adjusted = new THREE.BufferAttribute(positions, 3);
      const normals = fitDamNormals(position.array, positions, geometry.index.array, normal.array);
      const updatedNormal = new THREE.BufferAttribute(normals, 3, normal.normalized);
      geometry.setAttribute('position', adjusted);
      geometry.setAttribute('normal', updatedNormal);
      geometry.boundingBox = geometry.boundingSphere = null;
      edits.push(() => {
        if (geometry.getAttribute('position') !== adjusted) return;
        geometry.setAttribute('position', position);
        if (geometry.getAttribute('normal') === updatedNormal) geometry.setAttribute('normal', normal);
        geometry.boundingBox = geometry.boundingSphere = null;
      });
    }
    if (edits.length) editedTiles.set(key, edits);
  },
  onTileRemoved: restoreTile,
  dispose() {
    for (const key of editedTiles.keys()) restoreTile(key);
    THREE = undefined;
  },
  selftest() {
    return { ok: LANDMARKS.length >= 35, count: LANDMARKS.length };
  },
};
