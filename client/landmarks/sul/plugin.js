import { countTriangles, createLandmark, disposeLandmark } from './index.js';
import { alquevaWaterIndices, fitAlquevaNormals, fitAlquevaSurface, isAlquevaTile } from './alqueva-site.js';
import { isVilaFormosaTile, vilaFormosaId, vilaFormosaRoadIndices } from './w287-bridge.js';
import { isRochaTile, mountRochaGround, rochaId } from './w287-rocha.js';
import { isRochaBeachTile, mountRochaBeach, rochaBeachGround } from './rocha-beach.js';

const alquevaSurfaces = new Map([
  ['gnd.terrain', 'terrain'], ['fallback.terrain', 'terrain'],
  ['gnd.asphalt', 'road'], ['gnd.bank', 'bank'],
]);
const editedTiles = new Map();
const rochaTiles = new Map();
let THREE;
let rochaKey, rochaGround, restoreGround;

function restoreTile(key) {
  for (const restore of editedTiles.get(key) ?? []) restore();
  editedTiles.delete(key);
}

// The engine's landmark adapter owns placement, tile visibility and resource release.
export default {
  id: 'landmarks-sul',
  order: 70,
  init(ctx) {
    THREE = ctx.THREE;
    restoreGround = mountRochaGround(ctx.world, ctx.player, () => rochaGround, rochaBeachGround);
  },
  onTileAdded(key, group, payload) {
    if (!THREE || !payload) return;
    if (isRochaTile(payload)) {
      const root = group.children.find(child => child.userData?.landmark === rochaId && child.visible !== false);
      rochaKey = key;
      rochaGround = (root?.levels?.[0]?.object ?? root)?.userData.rochaGround;
    }
    if (isRochaBeachTile(payload)) {
      rochaTiles.get(key)?.dispose();
      rochaTiles.set(key, mountRochaBeach(THREE, group, payload));
    }
    const alqueva = isAlquevaTile(payload);
    const vilaFormosa = isVilaFormosaTile(payload) &&
      group.children.some(child => child.userData.landmark === vilaFormosaId && child.visible !== false);
    if (!alqueva && !vilaFormosa) return;
    restoreTile(key);
    const edits = [];
    for (const mesh of group.children) {
      const meshKey = mesh.userData.meshKey, kind = alquevaSurfaces.get(meshKey);
      if (!meshKey || (alqueva && !kind && meshKey !== 'gnd.water')) continue;
      const { geometry } = mesh;
      const position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal');
      if (vilaFormosa || meshKey === 'gnd.water') {
        const index = geometry.index;
        if (!index?.array || !position) continue;
        const indices = vilaFormosa ? vilaFormosaRoadIndices(payload, meshKey, position.array, index.array)
          : alquevaWaterIndices(payload, position.array, index.array);
        if (indices === index.array) continue;
        const adjusted = new THREE.BufferAttribute(indices, 1);
        geometry.setIndex(adjusted);
        edits.push(() => { if (geometry.index === adjusted) geometry.setIndex(index); });
        continue;
      }
      if (!position || !normal || !geometry.index?.array) continue;
      const positions = fitAlquevaSurface(payload, position.array, kind);
      if (positions === position.array) continue;
      const adjusted = new THREE.BufferAttribute(positions, 3);
      const normals = fitAlquevaNormals(position.array, positions, geometry.index.array, normal.array);
      geometry.setAttribute('position', adjusted);
      geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3, normal.normalized));
      geometry.boundingBox = geometry.boundingSphere = null;
      edits.push(() => {
        // Ocean and Landscape also own terrain attributes. Restore only our own edit.
        if (geometry.getAttribute('position') !== adjusted) return;
        geometry.setAttribute('position', position);
        geometry.setAttribute('normal', normal);
        geometry.boundingBox = geometry.boundingSphere = null;
      });
    }
    if (edits.length) editedTiles.set(key, edits);
  },
  update() {
    if (rochaGround) for (const beach of rochaTiles.values()) beach.update();
  },
  onTileRemoved(key) {
    rochaTiles.get(key)?.dispose();
    rochaTiles.delete(key);
    if (key === rochaKey) {
      rochaKey = rochaGround = undefined;
      for (const beach of rochaTiles.values()) beach.dispose();
    }
    restoreTile(key);
  },
  dispose() {
    for (const key of editedTiles.keys()) restoreTile(key);
    for (const beach of rochaTiles.values()) beach.dispose();
    rochaTiles.clear();
    restoreGround?.();
    rochaKey = rochaGround = restoreGround = undefined;
    THREE = undefined;
  },
  selftest(ctx) {
    const cases = ['se-de-evora', 'ponte-internacional-do-guadiana', 'algar-de-benagil',
      'muralhas-e-aqueduto-de-serpa', 'falesia-do-peneco', 'farol-do-cabo-de-santa-maria'];
    const triangles = cases.map(id => {
      const model = createLandmark(id, ctx);
      try {
        return countTriangles(model);
      } finally {
        disposeLandmark(model);
      }
    });
    return { ok: triangles.every(count => count > 0 && count <= 60_000), triangles };
  },
};
