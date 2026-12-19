import { registerHooks } from 'node:module';

registerHooks({
  load(url, context, next) {
    const result = next(url, context);
    if (!new URL(url).pathname.endsWith('/client/ground/bridge-span-grade-r26-data.js')) return result;
    return { ...result, source: `
      export const suppressedSpanGrades = new Set();
      export const nativeBridgeGrades = new Set();
      export const pairedAbutmentGrades = [];
      export const lowDeckTerrainCuts = [];
    ` };
  },
});
