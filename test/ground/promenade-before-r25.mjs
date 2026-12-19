import { registerHooks } from 'node:module';

const disabled = new Map([
  ['promenade-coast.js', 'export const claridadeLand = () => undefined; export const promenadeLandcover = (tile, src) => src;'],
  ['promenade-repairs.js', `
    export const promenadeGrade = () => undefined, promenadeDeck = () => undefined, promenadePavement = () => undefined;
    export const promenadeSandEdges = () => [], promenadeWall = () => {}, cascaisPaving = () => undefined;
  `],
]);
registerHooks({
  load(url, context, next) {
    const path = new URL(url).pathname, name = path.split('/').at(-1);
    if (path.includes('/client/ground/') && disabled.has(name)) {
      return { format: 'module', source: disabled.get(name), shortCircuit: true };
    }
    return next(url, context);
  },
});
