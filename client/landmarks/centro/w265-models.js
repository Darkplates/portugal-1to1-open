import { CentroBuilder } from './geometry.js';
import { centroMaterials } from './materials.js';
import { WAVE4_FOOTPRINTS } from './wave4-footprints.js';
import { WAVE4_WATER } from './wave4-water.js';
import { W265_SURVEY } from './w265-data.js';
import { canalMoliceiros } from './w265-moliceiros.js';
import { rossioMural } from './w265-mural.js';
import { leiriaArcades, viseuTownHall } from './w265-town-halls.js';

const CAIS = 'cais-dos-moliceiros-aveiro';
const sites = new Map([
  ['pacos-do-concelho-viseu', viseuTownHall],
  ['painel-de-azulejos-do-rossio-viseu', rossioMural],
  ['balcoes-da-praca-rodrigues-lobo', leiriaArcades],
  [CAIS, canalMoliceiros],
]);

export function getW265Parts(id) {
  const site = W265_SURVEY[id];
  if (!sites.has(id) || id === CAIS) return undefined;
  if (!site.parts) {
    const [x, y, z] = site.wall[Math.floor(site.wall.length / 2)];
    return [{ id: 377062004, role: 'mural-retaining-wall', path: site.wall, x, y, z, w: 42, d: .46 }];
  }
  return site.parts.map(part => {
    const xs = part.rings[0].map(point => point[0]), zs = part.rings[0].map(point => point[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs);
    return { ...part, id: Number(part.ref.slice(2)), role: 'surveyed-building', x: (minX + maxX) / 2,
      y: part.grade, z: (minZ + maxZ) / 2, w: maxX - minX, d: maxZ - minZ };
  });
}

export function createW265(record, ctx, quality, selected) {
  const build = sites.get(record.id);
  if (!build) return undefined;
  const { THREE } = ctx;
  const site = W265_SURVEY[record.id];
  const materials = centroMaterials(record.id, ctx, quality, record.palette);
  const offset = Number.isFinite(ctx.groundZ) ? site.groundM - ctx.groundZ : 0;
  const make = tier => {
    const builder = new CentroBuilder(THREE, materials, record.name, quality);
    build(builder, site, tier);
    const layer = builder.finish();
    layer.position.y = offset;
    return layer;
  };
  const pickTier = Number.isInteger(selected) && selected >= 0 && selected <= 2;
  const root = pickTier ? new THREE.Group() : new THREE.LOD();
  root.name = record.name;
  root.userData.landmark = record.id;
  // Keep the surveyed shells shared across eye-height and distant tiers.
  if (build !== rossioMural) root.add(make(undefined));
  if (record.id === CAIS) {
    const builder = new CentroBuilder(THREE, materials, 'Surveyed piers', quality);
    for (const part of WAVE4_FOOTPRINTS[CAIS]) WAVE4_WATER[part.role](builder, { ...part, waterM: site.berths[2][1] });
    root.add(builder.finish());
  }
  if (pickTier) root.add(make(selected));
  else {
    // The quay anchor is up to 125 m from the western boats. Keep near detail
    // at both camera banks, with a separate coarse tier for the aerial view.
    const distances = record.id === CAIS ? [0, 190, 450] : [0, 130, 395];
    const scale = [.62, .83, 1, 1.10][quality];
    for (const [tier, distance] of distances.entries()) {
      const layer = make(tier);
      layer.visible = tier === 0;
      root.addLevel(layer, distance * scale, .10);
    }
  }
  const used = new Set();
  root.traverse(child => { if (child.isMesh) used.add(child.material); });
  for (const material of new Set(Object.values(materials))) if (!used.has(material)) {
    material.map?.dispose();
    material.dispose();
  }
  return root;
}
