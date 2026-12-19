import { centroMaterials } from './materials.js';
import { W288Builder } from './w288-builder.js';
import { W288_SURVEY } from './w288-data.js';
import { addDornesPaving } from './w288-paving.js';
import { centum, dornes, mendo, pinhel } from './w288-sites.js';

const sites = new Map([
  ['torre-de-centum-cellas', [centum, [155, 425]]],
  ['castelo-de-pinhel', [pinhel, [215, 535], 'granite']],
  ['torre-de-dornes', [dornes, [145, 385], 'granite']],
  ['castelo-mendo', [mendo, [205, 535], 'granite']],
]);
const lodNames = ['Near detail', 'Middle detail', 'Far detail'];

export function getW288Parts(id) {
  const site = Object.hasOwn(W288_SURVEY, id) ? W288_SURVEY[id] : undefined;
  return site?.parts.map(part => ({ ...part, id: part.ref, x: part.at[0], z: part.at[1] }));
}

export function createW288(record, ctx, quality, tier) {
  const definition = sites.get(record.id);
  if (!definition) return undefined;
  const [build, distances, palette] = definition, site = W288_SURVEY[record.id];
  const { THREE } = ctx;
  const materials = centroMaterials(record.id, ctx, quality, palette);
  const validTier = Number.isInteger(tier) && tier >= 0 && tier < lodNames.length;
  const root = validTier ? new THREE.Group() : new THREE.LOD();
  const lift = Number.isFinite(ctx.groundZ) ? site.groundM - ctx.groundZ : 0;
  const create = (name, detail) => {
    const builder = new W288Builder(THREE, materials, name, record.radius);
    build(builder, site, detail);
    const group = builder.finish();
    group.position.y = lift;
    return group;
  };
  root.add(create('Surveyed masonry'));
  if (validTier) root.add(create(lodNames[tier], tier));
  else {
    const scale = [.60, .80, 1, 1.10][quality];
    for (const [detail, distance] of [0, ...distances].entries()) {
      const object = create(lodNames[detail], detail);
      object.visible = detail === 0;
      root.addLevel(object, distance * scale, detail === 0 ? 0 : .10);
    }
  }
  if (record.id === 'torre-de-dornes') addDornesPaving(THREE, root, site, materials.stone, lift);
  const used = new Set();
  root.traverse(child => { if (child.isMesh) used.add(child.material); });
  for (const material of new Set(Object.values(materials))) if (!used.has(material)) {
    material.map?.dispose();
    material.dispose();
  }
  root.name = record.name;
  root.userData.landmark = record.id;
  return root;
}
