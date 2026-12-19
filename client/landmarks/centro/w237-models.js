import { CentroBuilder } from './geometry.js';
import { centroMaterials } from './materials.js';
import { almourol } from './w237-almourol.js';
import { bucaco } from './w237-bucaco.js';
import { piodao, prepareVillage } from './w237-piodao.js';
import { W237_SURVEY } from './w237-data.js';
import { fitWorldGround } from './w344-round26-ground.js';

const sites = new Map([
  ['castelo-de-almourol', { build: almourol, distances: [210, 560] }],
  ['palace-hotel-do-bucaco', { build: bucaco, distances: [180, 520] }],
  ['aldeia-do-piodao', { build: piodao, prepare: prepareVillage, distances: [155, 460] }],
]);

export function getW237Parts(id) {
  if (!sites.has(id)) return undefined;
  return W237_SURVEY[id].parts.map(part => {
    const [x, z] = part.at;
    const vertices = part.rings[0];
    const xs = vertices.map(p => p[0]), zs = vertices.map(p => p[1]);
    return { ...part, id: Number(part.ref.slice(2)), x, z,
      w: Math.max(...xs) - Math.min(...xs), d: Math.max(...zs) - Math.min(...zs) };
  });
}

export function createW237(record, ctx, quality, tier) {
  const config = sites.get(record.id);
  if (!config) return undefined;
  const { THREE } = ctx;
  const original = W237_SURVEY[record.id];
  const fitted = record.id === 'aldeia-do-piodao'
    ? { ...original, parts: fitWorldGround(original.parts, { ...ctx,
      groundZ: Number.isFinite(ctx.groundZ) ? original.groundM : undefined }) }
    : original;
  const survey = config.prepare ? config.prepare(fitted) : fitted;
  const materials = centroMaterials(record.id, ctx, quality);
  const create = (name, detail) => {
    const builder = new CentroBuilder(THREE, materials, name, quality);
    config.build(builder, survey, detail);
    return builder.finish();
  };
  const common = create('Surveyed shells');
  if (Number.isFinite(ctx.groundZ)) common.position.y = survey.groundM - ctx.groundZ;
  const root = Number.isInteger(tier) && tier >= 0 && tier <= 2 ? new THREE.Group() : new THREE.LOD();
  root.add(common);
  if (root.isLOD) {
    const scale = [.60, .80, 1, 1.10][quality];
    for (const [detail, distance] of [0, ...config.distances].entries()) {
      const object = create(['Near detail', 'Middle detail', 'Far detail'][detail], detail);
      object.position.y = common.position.y;
      object.visible = detail === 0;
      root.addLevel(object, distance * scale, .10);
    }
  } else {
    const detail = create('Selected detail', tier);
    detail.position.y = common.position.y;
    root.add(detail);
  }
  const used = new Set();
  root.traverse(child => { if (child.isMesh) used.add(child.material); });
  for (const material of Object.values(materials)) if (!used.has(material)) {
    material.map?.dispose();
    material.dispose();
  }
  root.name = record.name;
  root.userData.landmark = record.id;
  return root;
}
