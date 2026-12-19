import { execFileSync } from 'node:child_process';
import { registerHooks } from 'node:module';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);

// program-audit.mjs's CLI does not enumerate heritage or loaded landmarks.
// Run its same program-signature census over the additional material owners.
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'three') return { url: 'data:text/javascript,export%20%7B%7D', shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.endsWith('?wave27Baseline')) {
      const path = new URL(url).pathname.split('/client/')[1];
      return { format: 'module', source: execFileSync('git', ['show', '11662b2:client/' + path],
        { encoding: 'utf8' }), shortCircuit: true };
    }
    return next(url, context);
  },
});
try {
  const { auditThree, describeProgram } = await import('../../client/render/program-audit.mjs');
  const { patchMaterial } = await import('../../client/sky/chunks.js');
  const { makeMaterials } = await import('../../client/landmarks/materials.js');
  const { CascadedShadows } = await import('../../client/render/shadows.js');
  const { patchWallMasonry } = await import('../../client/heritage/masonry.js');
  for (const [label, suffix] of [['baseline', '?wave27Baseline'], ['candidate', '']]) {
    const { createHeritagePlugin } = await import('../../client/heritage/plugin.js' + suffix);
    const materials = new Map(), ctx = { THREE: auditThree, uniforms: {}, services: {} };
    const shadows = new CascadedShadows(ctx);
    ctx.services.sky = { patchMaterial: material => patchMaterial(material, ctx) };
    ctx.services.materials = { register: (name, material) => materials.set(name, material) };
    const plugin = createHeritagePlugin();
    plugin.init(ctx);
    const genericVariants = new Set();
    for (const material of new Set(materials.values())) {
      shadows.addMaterial(material);
      genericVariants.add(describeProgram(material).signature);
    }
    const { sandstone, lioz } = makeMaterials(auditThree, ['sandstone', 'lioz']);
    const landmarkVariants = new Set();
    for (const material of [sandstone, lioz]) {
      // The audit does not allocate browser canvases. Retain the real map define.
      material.map = {};
      ctx.services.sky.patchMaterial(material);
      if (!suffix) patchWallMasonry(material);
      shadows.addMaterial(material);
      for (const USE_INSTANCING of [false, true]) {
        landmarkVariants.add(describeProgram(material, { USE_INSTANCING }).signature);
      }
    }
    console.log(JSON.stringify({ label, registeredKeys: materials.size, genericPrograms: genericVariants.size,
      obidosStonePrograms: landmarkVariants.size, total: genericVariants.size + landmarkVariants.size }));
    plugin.dispose();
  }
} finally {
  hooks.deregister();
}
