import { registerHooks } from 'node:module';

registerHooks({
  load(url, context, next) {
    const result = next(url, context);
    if (!new URL(url).pathname.endsWith('/client/ground/bridge-span-grade.js')) return result;
    const source = String(result.source).replace('return byZone[zone]?.get(id);', 'return undefined;');
    return { ...result, source };
  },
});
