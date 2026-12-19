import { registerHooks } from 'node:module';

registerHooks({
  load(url, context, next) {
    if (new URL(url).pathname.endsWith('/ground/bridge-span-grade-data.js')) {
      return { format: 'module', source: 'export const bridgeSpanGrades = [];', shortCircuit: true };
    }
    return next(url, context);
  },
});
