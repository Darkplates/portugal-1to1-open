import { triangulatePolygon } from '../buildings/polygon.js';
import { ModelBuilder } from './geometry.js';
import { bindLandmarkPaving, setPavingGeometry } from './paving-surface.js';
import { fatimaPlan } from './w231-plans.js';

const rings = fatimaPlan.recinto;
const pavingUV = (x, z) => [x / 8, z / 8];

export function addFatimaPaving(THREE, root, materials, streamed = false) {
  const builder = new ModelBuilder(THREE, materials, 'Recinto da Oração');
  const geometry = new THREE.BufferGeometry();
  const mesh = builder.mesh('marble', geometry);
  mesh.name = 'Recinto da Oração paving';
  const positions = [];
  if (!streamed) {
    const { points, indices } = triangulatePolygon(rings[0], rings.slice(1));
    for (let i = 0; i < indices.length; i += 3) {
      for (const j of [indices[i], indices[i + 2], indices[i + 1]]) {
        const [x, z] = points[j];
        positions.push(x, -12.1 + (z - 176) * .007, z);
      }
    }
  }
  setPavingGeometry(THREE, geometry, positions, pavingUV);
  root.add(builder.finish());
  bindLandmarkPaving(THREE, root, mesh, rings, pavingUV, 'gnd.terrain');
}
