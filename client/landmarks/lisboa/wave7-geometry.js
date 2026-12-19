import { ModelBuilder } from '../geometry.js';
import { bounds, facade, flushSurfaces, solid } from './geometry.js';
import { regionalMaterials } from './materials.js';

const details = new Map([['low', 0], ['medium', 1], ['high', 2], ['ultra', 3]]);

export function createWave7(record, [build, palette], ctx) {
  const night = ctx.uniforms?.uNight ?? { value: 0 };
  const materials = regionalMaterials(ctx.THREE, palette.split(' '), night, record.id);
  const builder = new ModelBuilder(ctx.THREE, materials, record.name);
  builder.landmarkId = record.id;
  builder.wallAudit = ctx.wallAudit;
  builder.detail = details.get(ctx.settings?.quality) ?? 2;
  builder.geographicElevation = ctx.geographicElevation ?? Number.isFinite(ctx.groundZ);
  builder.surfaces = new Map();
  build(builder, record.parts, record.heightM);
  flushSurfaces(builder);
  const root = builder.finish();
  root.userData.landmark = record.id;
  const used = new Set();
  root.traverse(object => {
    if (!object.isMesh) return;
    used.add(object.material);
    object.castShadow = builder.detail >= 2 && object.material.name !== 'landmark.glass';
    object.receiveShadow = builder.detail >= 1;
  });
  for (const material of Object.values(materials)) {
    if (used.has(material)) continue;
    material.map?.dispose();
    material.dispose();
  }
  return root;
}

export function foundation(g, part, material) {
  if (!g.geographicElevation) return;
  const base = Math.min(part.y, ...part.vertexGround) - 0.35;
  solid(g, part, material, base, part.y - base, material);
}

export function windowRow(g, part, panel, trim, y, height, pitch, { width = pitch * 0.36, margin = 0.6 } = {}) {
  const front = facade(part);
  const count = Math.max(1, Math.floor((front.w - 2 * margin) / (pitch * (g.detail === 0 ? 1.7 : 1))));
  for (let i = 0; i < count; i++) {
    const u = (i + 0.5 - count / 2) * (front.w - 2 * margin) / count;
    const x = front.x + u * Math.cos(front.yaw);
    const z = front.z - u * Math.sin(front.yaw);
    if (trim && g.detail >= 1) g.box(trim, x, y - 0.12, z + 0.065, width + 0.32, height + 0.24, 0.19, front.yaw);
    g.box(panel, x, y, z + 0.2, width, height, 0.11, front.yaw);
  }
}

export function rectangle(part) {
  return bounds(part.points[0]);
}
