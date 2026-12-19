import { registerHooks } from 'node:module';

const coping = new URL('../../client/ground/quays.js', import.meta.url).href;

// Keep the original quay wall, paving and Ocean mask in the control. Only
// omit the additional Ground coping before the scene builds any meshes.
registerHooks({
  load(url, context, next) {
    if (url !== coping) return next(url, context);
    return { format: 'module', source: 'export const quayDetail = undefined;', shortCircuit: true };
  },
});
