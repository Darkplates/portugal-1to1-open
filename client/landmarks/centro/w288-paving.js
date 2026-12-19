import { bindLandmarkPaving, setPavingGeometry } from '../paving-surface.js';

const pavingUV = (x, z) => [x / 3, z / 3];

export function addDornesPaving(THREE, root, site, material, lift) {
  const geometry = new THREE.BufferGeometry();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'Dornes adro';
  const point = ([x, z, y]) => [x, y + lift + .12, z];
  const centre = point(site.adroCentre), rim = site.adro.map(point);
  const preview = rim.flatMap((b, i) => [...centre, ...b, ...rim.at(i - 1)]);
  setPavingGeometry(THREE, geometry, preview, pavingUV);
  root.add(mesh);
  bindLandmarkPaving(THREE, root, mesh, [site.adro.map(([x, z]) => [x, z])], pavingUV, 'gnd.terrain');
}
