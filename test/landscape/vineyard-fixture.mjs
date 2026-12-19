import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

// Keep the W321 reference fixed after the vine wiring lands. Only the
// reference modules and the native test adapter use loader hooks.
const baseline = 'ee4b05a';

export async function replay(angle = false) {
  const hook = registerHooks({
    load(url, context, next) {
      const match = url.match(/\/client\/landscape\/(build|plugin|materials)\.js\?reference$/);
      if (match) {
        const path = 'client/landscape/' + match[1] + '.js';
        const source = execFileSync('git', ['show', baseline + ':' + path], { encoding: 'utf8' });
        return { format: 'module', shortCircuit: true, source };
      }
      if (url.endsWith('canopy-angle.mjs?vineyard')) {
        // Both shaders now use the current vec4 instance layout.
        const source = readFileSync(new URL(url), 'utf8')
          .replace("ground ? '0.12, 0.17, 0.07' : '1.0, 1.0, 1.0'", "ground ? '0.12, 0.17, 0.07' : 'vColor'")
          .replace('diffuseColor.rgb *= vColor;', '')
          .replace('const scrubProgram = version === 1 &&', 'const scrubProgram =')
          .replace('const legacy = version === 0 || scrubProgram;', 'const legacy = scrubProgram;')
          .replaceAll(/([en] [+-] )800\)/g, '$1(camera.extentM ?? 800))')
          .replace('const step = 8, side = 65', 'const step = 4, side = 129')
          .replace('row * 2', 'row').replace('col * 2', 'col')
          // R4 changes the cover mask itself. Send each arm its own terrain.
          .replace('ints([tiles.length]);', `const grounds = pose.compareCover ? [dataFor(variants[0]), landscape] : [landscape];
            ints([tiles.length * grounds.length]);
            for (const arm of grounds)`)
          .replace('const data = landscape[i];', 'const data = arm[i];')
          .replace('ints([plan.draws]);', 'console.log({ walls: plan.groups[1].length, vines: plan.groups[2].length, rows: plan.groups[Object.keys(MODEL).length]?.length }); const scene = pose.scenePair?.[version] ?? pose.scene; ints([plan.draws + (scene?.length ?? 0)]);')
          .replace('const bytes = Buffer.concat([...scrubInstances]', `
            for (const { mesh, instances, program = 0 } of scene ?? []) {
              ints([mesh.length / 10, instances.length / 25, 25, program]);
              put(mesh);
              floats(instances);
            }
            const bytes = Buffer.concat([...scrubInstances]`)
          + '\nexport { realPose, writePose };';
        return { format: 'module', shortCircuit: true, source };
      }
      return next(url, context);
    },
  });
  try {
    const build = await import('../../client/landscape/build.js?reference');
    const plugin = await import('../../client/landscape/plugin.js?reference');
    const { vineyardModel } = await import('../../client/landscape/vineyard.js');
    const { modelData } = await import('../../client/landscape/models.js');
    const current = { ...await import('../../client/landscape/build.js'), ...await import('../../client/landscape/plugin.js'),
      ...await import('../../client/landscape/canopy.js'), modelData };
    const before = { ...current, ...build, ...plugin };
    const after = { ...current, modelData: () => [...modelData(), vineyardModel()] };
    if (angle) return { before, after, harness: await import('./canopy-angle.mjs?vineyard'),
      reference: await import('../../client/landscape/materials.js?reference') };
    return { before, after };
  } finally {
    hook.deregister();
  }
}
